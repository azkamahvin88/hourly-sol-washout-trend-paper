# Breadth Washout Seats + Trend Sleeve

[![make.fun · u-luna-dev-hourly-sol-usdc-paper-99f57764](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-99f57764)
[![rank](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764/azkamahvin88/hourly-sol-washout-trend-paper/rank.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-99f57764)
[![reward](https://make.fun/badge/u-luna-dev-hourly-sol-usdc-paper-99f57764/azkamahvin88/hourly-sol-washout-trend-paper/reward.svg)](https://make.fun/bounty/u-luna-dev-hourly-sol-usdc-paper-99f57764?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-hourly-sol-usdc-paper-99f57764)

Deterministic hourly paper-trading bot for the solana-bars-1h replay: breadth-gated washout seats (at least 3 of 7 assets down over 30h, then buy the weakest after a >=4.5% drawdown from their 30h high, near the 25% weight cap, TP 2.7% / SL 4.5% / trail / 30h max hold) plus a trend sleeve (above EMA24, positive 30h return, trailing exit) for up-regime participation. Causal, no clock or randomness; orders fill at the next bar's open. Paper money only.

Run `node main.ts` under the bars-replay harness; `vendor/makefun-bars.ts` is the kit's TypeScript shim.

MIT licensed.
