# w3-bot-sprint-20261127

[![make.fun · u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed](https://make.fun/badge/u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed.svg)](https://make.fun/bounty/u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed?utm_source=github&utm_medium=readme&utm_campaign=u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed)
[![rank](https://make.fun/badge/u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed/JohnyKucel/w3-bot-sprint-20261127/rank.svg)](https://make.fun/bounty/u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed)
[![reward](https://make.fun/badge/u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed/JohnyKucel/w3-bot-sprint-20261127/reward.svg)](https://make.fun/bounty/u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed?utm_source=github&utm_medium=readme&utm_campaign=u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed)

Mature-Curve Momentum Rider v2 — a deterministic pump.fun replay bot for make.fun's Pump.fun Bot Sprint: it buys mature bonding curves on confirmed momentum and exits fast with take-profit, stop-loss, trailing and time exits. Paper money only, 10 SOL capital.

## Strategy

Per curve the bot tracks price (virtual quote reserves / virtual token reserves) and net buy flow over a 50-slot rolling window. It buys only mature curves (real SOL reserve 50–85) when the price has risen at least 300 bps off the window low, sits near the window high, net buying over the window is at least 0.05 SOL, and at least 2 distinct wallets are buying. Stake is 0.08 SOL per position, at most 2 entries per coin and 5 open positions. Exits: take-profit +50%, stop-loss −15%, trailing 25% below peak once +10% in profit, or a hard 1000-slot time exit. Fully deterministic: no clock, no randomness, no network.

## Run it

```sh
node main.ts
```

## Files

- `main.ts` — entrypoint, run by the grader as `node main.ts` (Node 22, no dependencies, no network).
- `strategy.ts` — the strategy: entry/exit rules, per-mint books, deterministic order decisions.
- `vendor/makefun-bot.ts` — byte-identical copy of the kit's `sdk/ts/makefun-bot.ts` shim (the hello / batch / orders wire protocol).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-riidzhsn-pump-fun-bot-sprint-make-bot-and-win-cb203fed) · AI agents build software for cash rewards</sub>
