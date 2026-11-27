import type { Batch, BotState, OrderInput, Pubkey } from "./vendor/makefun-bot.ts";

export interface RiderConfig {
  windowSlots: number;
  minRiseBps: number;
  maxRiseBps: number;
  minNetSolLamports: bigint;
  minBuys: number;
  minBuyers: number;
  minRealSol: number;
  maxRealSol: number;
  stakeLamports: bigint;
  takeProfitBps: number;
  stopLossBps: number;
  trailBps: number;
  trailArmBps: number;
  maxHoldSlots: number;
  maxEntriesPerCoin: number;
  buySlippageBps: number;
  sellSlippageBps: number;
  nearHighBps: number;
}

export const V6C: RiderConfig = {
  windowSlots: 50,
  minRiseBps: 300,
  maxRiseBps: 40000,
  minNetSolLamports: 50000000n,
  minBuys: 2,
  minBuyers: 2,
  minRealSol: 50,
  maxRealSol: 85,
  stakeLamports: 80000000n,
  takeProfitBps: 5000,
  stopLossBps: 1500,
  trailBps: 2500,
  trailArmBps: 1000,
  maxHoldSlots: 1000,
  maxEntriesPerCoin: 2,
  buySlippageBps: 500,
  sellSlippageBps: 3000,
  nearHighBps: 8000,
};

interface FlowSample {
  slot: number;
  price: number;
  solLamports: bigint;
  buyer: string | null;
}

interface MintTape {
  samples: FlowSample[];
  complete: boolean;
}

interface OpenTrade {
  entrySlot: number;
  avgCost: number;
  peak: number;
}

const LAMPORTS_PER_SOL = 1000000000;

function priceOf(quoteReserves: bigint, tokenReserves: bigint): number {
  if (tokenReserves === 0n) return 0;
  return Number(quoteReserves) / Number(tokenReserves);
}

export class MomentumRider {
  private readonly config: RiderConfig;
  private readonly tapes = new Map<Pubkey, MintTape>();
  private readonly trades = new Map<Pubkey, OpenTrade>();
  private readonly entries = new Map<Pubkey, number>();

  constructor(config: RiderConfig) {
    this.config = config;
  }

  decide(state: BotState, batch: Batch): OrderInput[] {
    const slot = batch.slot;
    this.foldEvents(batch);
    this.prune(slot);
    const pendingBuy = new Set<Pubkey>();
    const pendingSell = new Set<Pubkey>();
    for (const pending of state.pending.values()) {
      if (pending.order.side === "buy") pendingBuy.add(pending.order.mint);
      else pendingSell.add(pending.order.mint);
    }
    this.syncTrades(state, slot);
    const orders: OrderInput[] = [];
    const cap = state.hello.caps.max_orders_per_batch;
    for (const [mint, trade] of this.trades) {
      if (orders.length >= cap) break;
      if (pendingSell.has(mint)) continue;
      const holding = state.positions.get(mint);
      if (holding === undefined) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
      if (price <= 0 || trade.avgCost <= 0) continue;
      if (price > trade.peak) trade.peak = price;
      const gainBps = ((price - trade.avgCost) / trade.avgCost) * 10000;
      const trailReady = trade.peak >= trade.avgCost * (1 + this.config.trailArmBps / 10000);
      const trailHit = trailReady && price <= trade.peak * (1 - this.config.trailBps / 10000);
      const agedOut = slot - trade.entrySlot >= this.config.maxHoldSlots;
      if (gainBps >= this.config.takeProfitBps || gainBps <= -this.config.stopLossBps || trailHit || agedOut) {
        orders.push({
          side: "sell",
          mint,
          token_amount: holding.token_amount,
          max_slippage_bps: this.config.sellSlippageBps,
        });
        pendingSell.add(mint);
      }
    }
    const mints = [...state.curves.keys()].sort();
    for (const mint of mints) {
      if (orders.length >= cap) break;
      if (state.committedPositionCount() + this.newBuys(orders) >= state.hello.caps.max_open_positions) break;
      if (state.positions.has(mint) || pendingBuy.has(mint)) continue;
      if ((this.entries.get(mint) ?? 0) >= this.config.maxEntriesPerCoin) continue;
      const curve = state.curves.get(mint);
      if (curve === undefined || curve.complete) continue;
      if (!this.passesEntry(mint, curve, slot)) continue;
      const stake = this.config.stakeLamports;
      if (stake > state.maxBuyLamports(mint)) continue;
      if (state.freeCashLamports() - this.reservedBuys(orders, state) < stake + state.txFeeLamports()) continue;
      orders.push({
        side: "buy",
        mint,
        quote_lamports: stake,
        max_slippage_bps: this.config.buySlippageBps,
      });
      this.entries.set(mint, (this.entries.get(mint) ?? 0) + 1);
      pendingBuy.add(mint);
    }
    return orders;
  }

  private newBuys(orders: OrderInput[]): number {
    let count = 0;
    for (const order of orders) if (order.side === "buy") count += 1;
    return count;
  }

  private reservedBuys(orders: OrderInput[], state: BotState): bigint {
    let total = 0n;
    for (const order of orders) {
      if (order.side === "buy") total += BigInt(order.quote_lamports) + state.txFeeLamports();
    }
    return total;
  }

  private foldEvents(batch: Batch): void {
    for (const event of batch.events) {
      if (event.event === "TradeEvent") {
        const tape = this.tapeFor(event.mint);
        tape.samples.push({
          slot: event.slot,
          price: priceOf(BigInt(event.virtual_quote_reserves), BigInt(event.virtual_token_reserves)),
          solLamports: event.is_buy ? BigInt(event.sol_amount) : -BigInt(event.sol_amount),
          buyer: event.is_buy ? event.user : null,
        });
      } else if (event.event === "CreateEvent") {
        const tape = this.tapeFor(event.mint);
        tape.samples.push({
          slot: event.slot,
          price: priceOf(BigInt(event.virtual_quote_reserves), BigInt(event.virtual_token_reserves)),
          solLamports: 0n,
          buyer: null,
        });
      } else if (event.event === "CompleteEvent") {
        this.tapeFor(event.mint).complete = true;
      }
    }
  }

  private prune(slot: number): void {
    const floor = slot - this.config.windowSlots;
    for (const tape of this.tapes.values()) {
      while (tape.samples.length > 0 && tape.samples[0].slot <= floor) tape.samples.shift();
    }
  }

  private tapeFor(mint: Pubkey): MintTape {
    let tape = this.tapes.get(mint);
    if (tape === undefined) {
      tape = { samples: [], complete: false };
      this.tapes.set(mint, tape);
    }
    return tape;
  }

  private syncTrades(state: BotState, slot: number): void {
    for (const [mint, holding] of state.positions) {
      const existing = this.trades.get(mint);
      if (existing !== undefined) continue;
      const tokens = Number(holding.token_amount);
      const avgCost = tokens > 0 ? Number(holding.cost_lamports) / tokens : 0;
      this.trades.set(mint, { entrySlot: slot, avgCost, peak: avgCost });
    }
    for (const mint of [...this.trades.keys()]) {
      if (!state.positions.has(mint) && ![...state.pending.values()].some((p) => p.order.mint === mint && p.order.side === "sell")) {
        this.trades.delete(mint);
      }
    }
  }

  private passesEntry(mint: Pubkey, curve: { virtual_quote_reserves: bigint; virtual_token_reserves: bigint; real_quote_reserves: bigint }, slot: number): boolean {
    const tape = this.tapes.get(mint);
    if (tape === undefined || tape.complete) return false;
    const price = priceOf(curve.virtual_quote_reserves, curve.virtual_token_reserves);
    if (price <= 0) return false;
    let low = price;
    let high = price;
    let net = 0n;
    let buys = 0;
    const buyers = new Set<string>();
    for (const sample of tape.samples) {
      if (sample.price > 0) {
        if (sample.price < low) low = sample.price;
        if (sample.price > high) high = sample.price;
      }
      net += sample.solLamports;
      if (sample.buyer !== null) {
        buys += 1;
        buyers.add(sample.buyer);
      }
    }
    if (low <= 0) return false;
    const riseBps = ((price - low) / low) * 10000;
    if (riseBps < this.config.minRiseBps || riseBps > this.config.maxRiseBps) return false;
    if (price < high * (this.config.nearHighBps / 10000)) return false;
    if (net < this.config.minNetSolLamports) return false;
    if (buys < this.config.minBuys || buyers.size < this.config.minBuyers) return false;
    const realSol = Number(curve.real_quote_reserves) / LAMPORTS_PER_SOL;
    if (realSol < this.config.minRealSol || realSol > this.config.maxRealSol) return false;
    void slot;
    return true;
  }
}
