import { runBot } from "./vendor/makefun-bot.ts";
import type { BotState } from "./vendor/makefun-bot.ts";
import { MomentumRider, V6C } from "./strategy.ts";

const rider = new MomentumRider(V6C);

await runBot({
  onHello(state: BotState) {
    console.error(`hello seed=${state.hello.seed} capital=${state.hello.capital.lamports} maxPositions=${state.hello.caps.max_open_positions}`);
  },
  onBatch(state: BotState, batch) {
    return rider.decide(state, batch);
  },
  onDone(state: BotState, done) {
    console.error(`done reason=${done.reason} batches=${state.seq + 1} cash=${state.cash}`);
  },
});
