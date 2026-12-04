# Strategy

The score is the final BTC multiplied by one minus the worst drawdown of the equity curve, and every trade pays a 0.3% fee with a 20% minimum size. That punishes churn twice: fees shrink the final BTC, and any dip after a peak shrinks the multiplier. So this bot trades rarely and only with a slow trend behind it.

## Signals

For each asset (ETH, SOL, RAY quoted in BTC) the bot keeps the close history and computes a fast EMA over 24 candles (6 hours) and a slow EMA over 96 candles (24 hours). It considers buying only after 96 candles of history, and only when all of these hold:

- the fast EMA is above the slow EMA and the close is above the slow EMA;
- the close is higher than it was 24 candles ago (positive one-day momentum);
- the close is at or above the highest close of the previous 24 candles (a breakout, not a bounce inside a range), or the trend is strong enough to skip the breakout test: the fast EMA is at least 0.2% above the slow EMA and one-day momentum is above 1%.

## Sizing and exits

A buy spends 30% of total holdings. Total exposure across the three assets is capped at 75% of holdings, and a buy is skipped if the mirrored BTC balance cannot cover it after pending buys. The bot mirrors the ledger in exact integers: balances, quantities and pending orders, with fills applied at the next candle's open.

A position is sold in full when any of these happens:

- the close falls 5% below the best close since entry (trailing stop);
- the fast EMA drops below the slow EMA (trend break);
- the portfolio drawdown guard fires: marked equity falls 3% below its peak, which sells every position and pauses new entries for 24 steps.

After an exit the asset cools down for 12 steps before it can be bought again. Everything is deterministic: no randomness, no clock, no network, so two runs on the same candles answer identically.
