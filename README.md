# makefun-btc-ledger-keeper

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/sambob0606/makefun-btc-ledger-keeper/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/sambob0606/makefun-btc-ledger-keeper/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

make.fun entry for "BTC Ledger: Trade 14 Assets, Keep the Most BTC": a Node bot that trades ETH, SOL and RAY against BTC on 15-minute candles, starting from 1 BTC of paper money and paying a 0.3% fee per trade. It follows slow trends with a trailing stop and a portfolio drawdown guard, because the score is the final BTC times one minus the worst drawdown. See STRATEGY.md for how it decides.

## Run it

```sh
node main.ts
```

It reads one JSON candle line per asset on stdin and answers each with one JSON decision line on stdout, until stdin closes. No dependencies beyond Node 22.
