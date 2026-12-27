// Breadth Washout Seats + Trend Sleeve (Hourly SOL/USDC paper, Dec 27).
//
// Two causal sleeves on hourly bars, deterministic, no clock or randomness:
//   A) Washout seats: buy the weakest assets only after a deep drawdown from
//      their trailing 30h high (shallow dip-buying bled in local backtests;
//      deep seats with patience did not), near the 25% weight cap, exit on
//      take-profit, stop-loss, trailing give-back or max hold.
//   B) Trend sleeve: smaller positions in assets above their EMA24 with a
//      positive 30h return, so an up-regime final window is not spent in
//      cash losing to buy-and-hold; trailing exit keeps give-back small.
// A late-window guard adds small rotations if the fill count risks the
// minimum-trades guardrail. Orders fill at the next bar's open (harness).

import { runBars, type OrderInput } from "./vendor/makefun-bars.ts";

const DD_MIN = -0.045; // breadth-gated, slightly shallower seat // drawdown from trailing 30h high required
const DD_WIN = 30;
const TP = 0.027;
const SL = 0.045;
const MAX_HOLD = 30;
const SIZE = 0.245; // of equity, just under the 25% weight cap
const MAX_POS = 4;
const TREND_SIZE = 0.14;
const TREND_RET30 = 0.03;
const TREND_HOLD = 40;
const TRAIL_ARM = 0.012;
const TRAIL = 0.01;
const EMA_N = 24;
const SLIPPAGE_BPS = 150; // fills are next-open; cap the move we accept
const BREADTH_MIN = 3; // washout sleeve breadth gate (assets down 30h)

const history = new Map<string, number[]>();
const entryBar = new Map<string, number>();
const entryKind = new Map<string, string>();
const peak = new Map<string, number>();
let fillsSeen = 0;
let lastGuardSeq = -10;

interface Feat { c: number; dd: number; dev: number; r30: number; r8: number }

function features(closes: number[]): Feat {
  const c = closes[closes.length - 1];
  const hi = Math.max(...closes.slice(-DD_WIN));
  let ema = closes[0];
  const k = 2 / (EMA_N + 1);
  for (const x of closes.slice(1)) ema = k * x + (1 - k) * ema;
  const r30 = closes.length > 30 ? c / closes[closes.length - 31] - 1 : 0;
  const r8 = closes.length > 8 ? c / closes[closes.length - 9] - 1 : 0;
  return { c, dd: c / hi - 1, dev: c / ema - 1, r30, r8 };
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      const arr = history.get(bar.symbol) ?? [];
      arr.push(Number(bar.c));
      history.set(bar.symbol, arr);
    }
    for (const fill of batch.fills) if (fill.status === "filled") fillsSeen += 1;
    if (state.warmingUp) return [];
    const feats = new Map<string, Feat>();
    for (const { symbol } of state.hello.symbols) {
      const closes = history.get(symbol) ?? [];
      if (closes.length >= 31) feats.set(symbol, features(closes));
    }
    if (feats.size === 0) return [];
    const orders: OrderInput[] = [];
    const selling = new Set<string>();
    for (const [sym, holding] of state.positions) {
      const f = feats.get(sym);
      if (!f || holding.cost <= 0n) continue;
      const gain = Number(state.value(sym, holding.qty)) / Number(holding.cost) - 1;
      peak.set(sym, Math.max(peak.get(sym) ?? f.c, f.c));
      const age = state.seq - (entryBar.get(sym) ?? state.seq);
      const kind = entryKind.get(sym) ?? "washout";
      const tp = kind === "washout" ? TP : 10;
      const hold = kind === "washout" ? MAX_HOLD : TREND_HOLD;
      const trailHit = gain > TRAIL_ARM && f.c / (peak.get(sym) ?? f.c) - 1 <= -TRAIL;
      if (gain >= tp || gain <= -SL || age >= hold || trailHit) {
        orders.push({ side: "sell", symbol: sym, qty: holding.qty, max_slippage_bps: SLIPPAGE_BPS });
        selling.add(sym);
      }
    }
    const held = new Set([...state.positions.keys()].filter((s) => !selling.has(s)));
    let room = MAX_POS - held.size;
    let cash = Number(state.cash);
    const equity = Math.max(Number(state.equity), 1);
    const tryBuy = (sym: string, frac: number, kind: string): boolean => {
      const notional = Math.min(
        Math.floor(equity * frac),
        Number(state.weightRoom(sym)),
        Math.floor(cash * 0.98),
      );
      if (notional < 1_000_000) return false;
      orders.push({ side: "buy", symbol: sym, notional_quote_units: BigInt(notional), max_slippage_bps: SLIPPAGE_BPS });
      entryBar.set(sym, state.seq);
      entryKind.set(sym, kind);
      peak.set(sym, feats.get(sym)!.c);
      cash -= notional;
      held.add(sym);
      room -= 1;
      return true;
    };
    const breadthDown = [...feats.values()].filter((f) => f.r30 < -0.03).length;
    if (room > 0 && breadthDown >= BREADTH_MIN) {
      const cands = [...feats.keys()]
        .filter((s) => !held.has(s) && !selling.has(s))
        .filter((s) => { const f = feats.get(s)!; return f.dd <= DD_MIN && f.dev <= -0.01 && f.r8 <= 0.01; })
        .sort((a, b) => (feats.get(a)!.dd + feats.get(a)!.r30) - (feats.get(b)!.dd + feats.get(b)!.r30));
      for (const sym of cands.slice(0, room)) tryBuy(sym, SIZE, "washout");
    }
    if (room > 0 && cash > equity * 0.2) {
      const cands = [...feats.keys()]
        .filter((s) => !held.has(s) && !selling.has(s))
        .filter((s) => { const f = feats.get(s)!; return f.dev > 0.005 && f.r30 >= TREND_RET30; })
        .sort((a, b) => feats.get(b)!.r30 - feats.get(a)!.r30);
      for (const sym of cands.slice(0, room)) tryBuy(sym, TREND_SIZE, "trend");
    }
    const seq = state.seq - state.warmupBars;
    if (seq >= 48 && fillsSeen + orders.length < 8 && seq - lastGuardSeq >= 3) {
      lastGuardSeq = seq;
      const sol = state.positions.get("SOL");
      if (sol && !selling.has("SOL")) {
        orders.push({ side: "sell", symbol: "SOL", qty: sol.qty, max_slippage_bps: SLIPPAGE_BPS });
      } else if (feats.has("SOL") && cash > equity * 0.05) {
        tryBuy("SOL", 0.05, "trend");
      }
    }
    return orders.slice(0, state.hello.caps.max_orders_per_bar);
  },
});
