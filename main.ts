// BTC Ledger keeper: a slow trend follower for ETH, SOL and RAY quoted in BTC.
//
// Protocol (agent-fun/btc-ledger/v1): one JSON candle line per 15-minute step and asset on stdin,
// answered with exactly one JSON decision line on stdout before the next line is read. Prices are
// integer strings in pBTC per whole unit. Decisions are {"action":"hold"} or
// {"action":"buy"|"sell","pct":N} with N a whole number from 20 to 100. Orders fill at the next
// candle's open with a 0.3% fee; the score is final BTC times one minus the worst drawdown, so
// this bot trades rarely, sizes each position at 30% of holdings, and exits on a trend break or
// a 5% trailing stop from the best close since entry. A portfolio drawdown guard sells everything
// and pauses entries if marked equity falls 3% from its peak.
//
// The bot mirrors the ledger in exact integers (BigInt): BTC balance, quantities, pending orders.
// A pending order fills at the open of the asset's next candle (t + 15 minutes); a later next
// candle means the order was rejected and the mirror clears it. Signal math uses floats on closes
// scaled by 1e12, which only decides entries and exits, never amounts.

const STEP_MS = 15 * 60_000;
const SCALE = 1_000_000_000_000n;
const START_PBTC = 1_000_000_000_000n;
const FAST_N = 24;
const SLOW_N = 96;
const WARMUP = 96;
const MOM_N = 24;
const BREAKOUT_N = 24;
const BUY_PCT = 30;
const TRAIL_STOP = 0.05;
const COOLDOWN = 12;
const DD_GUARD = 0.03;
const DD_PAUSE = 24;
const MAX_EXPOSURE = 0.75;
const HOLD_LINE = '{"action":"hold"}\n';

interface Pending {
  side: 'buy' | 'sell';
  amount: bigint; // buy: spend in pBTC; sell: quantity in 1e-12 units
  t: number;
}

interface AssetState {
  closes: number[];
  qty: bigint;
  latest: bigint;
  pending: Pending | null;
  peakClose: number;
  cooldownUntil: number;
}

const assets = new Map<string, AssetState>();
let btc = START_PBTC;
let equityPeak = Number(START_PBTC);
let pauseUntilStep = -1;
let stepIndex = 0;
let lastStepT = -1;

function stateFor(asset: string): AssetState {
  let s = assets.get(asset);
  if (s === undefined) {
    s = { closes: [], qty: 0n, latest: 0n, pending: null, peakClose: 0, cooldownUntil: 0 };
    assets.set(asset, s);
  }
  return s;
}

function value(qty: bigint, price: bigint): bigint {
  return (qty * price) / SCALE;
}

function afterFee(x: bigint): bigint {
  return (x * 9970n) / 10000n;
}

function equity(): bigint {
  let e = btc;
  for (const s of assets.values()) {
    if (s.qty > 0n && s.latest > 0n) e += value(s.qty, s.latest);
  }
  return e;
}

function ema(closes: number[], n: number): number {
  const k = 2 / (n + 1);
  let v = closes[0] as number;
  for (let i = 1; i < closes.length; i++) v = (closes[i] as number) * k + v * (1 - k);
  return v;
}

function applyPending(s: AssetState, t: number, open: bigint): void {
  const p = s.pending;
  if (p === null) return;
  s.pending = null;
  if (t !== p.t + STEP_MS) return; // no candle at the next step: the order was rejected
  if (p.side === 'buy') {
    const q = (afterFee(p.amount) * SCALE) / open;
    if (q === 0n) return;
    btc -= p.amount;
    s.qty += q;
    s.peakClose = s.closes.length > 0 ? (s.closes[s.closes.length - 1] as number) : 0;
  } else {
    const proceeds = afterFee(value(p.amount, open));
    btc += proceeds;
    s.qty -= p.amount;
    if (s.qty < 0n) s.qty = 0n;
  }
}

function decide(asset: string, t: number, open: bigint, close: bigint): string {
  const s = stateFor(asset);
  applyPending(s, t, open);
  s.latest = close;
  const closeF = Number(close) / 1e12;
  s.closes.push(closeF);
  const idx = s.closes.length - 1;
  if (s.qty > 0n && closeF > s.peakClose) s.peakClose = closeF;

  const eq = Number(equity());
  if (eq > equityPeak) equityPeak = eq;
  const drawdown = equityPeak > 0 ? 1 - eq / equityPeak : 0;
  if (drawdown >= DD_GUARD && pauseUntilStep < stepIndex) {
    pauseUntilStep = stepIndex + DD_PAUSE;
  }
  const paused = stepIndex < pauseUntilStep;

  if (s.closes.length < WARMUP) return HOLD_LINE;
  const fast = ema(s.closes, FAST_N);
  const slow = ema(s.closes, SLOW_N);

  if (s.qty > 0n) {
    const trailBroke = s.peakClose > 0 && closeF < s.peakClose * (1 - TRAIL_STOP);
    if (trailBroke || fast < slow || paused) {
      const e = equity();
      const want = (e * 100n) / 100n;
      let q = close > 0n ? (want * SCALE) / close : 0n;
      if (q > s.qty) q = s.qty;
      if (q > 0n) s.pending = { side: 'sell', amount: q, t };
      s.cooldownUntil = idx + COOLDOWN;
      return '{"action":"sell","pct":100}\n';
    }
    return HOLD_LINE;
  }

  if (paused || idx < s.cooldownUntil) return HOLD_LINE;
  const momBase = s.closes[idx - MOM_N] as number;
  const mom = momBase > 0 ? closeF / momBase - 1 : 0;
  let priorHigh = 0;
  for (let i = idx - BREAKOUT_N; i < idx; i++) {
    const v = s.closes[i] as number;
    if (v > priorHigh) priorHigh = v;
  }
  const breakout = closeF >= priorHigh;
  const strongTrend = fast > slow * 1.002 && mom > 0.01;
  if (fast > slow && closeF > slow && mom > 0 && (breakout || strongTrend)) {
    const e = equity();
    const spend = (e * BigInt(BUY_PCT)) / 100n;
    let waiting = 0n;
    let exposure = 0n;
    for (const other of assets.values()) {
      if (other.pending !== null && other.pending.side === 'buy') waiting += other.pending.amount;
      if (other.qty > 0n && other.latest > 0n) exposure += value(other.qty, other.latest);
    }
    if (spend > 0n && spend <= btc - waiting && Number(exposure + spend) <= MAX_EXPOSURE * Number(e)) {
      s.pending = { side: 'buy', amount: spend, t };
      return `{"action":"buy","pct":${BUY_PCT}}\n`;
    }
  }
  return HOLD_LINE;
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  let answer = HOLD_LINE;
  try {
    const c = JSON.parse(line) as { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
    if (
      c !== null &&
      typeof c === 'object' &&
      typeof c.asset === 'string' &&
      Number.isSafeInteger(c.t) &&
      typeof c.open === 'string' &&
      typeof c.close === 'string' &&
      /^[0-9]{1,20}$/.test(c.open) &&
      /^[0-9]{1,20}$/.test(c.close)
    ) {
      const t = c.t as number;
      if (t !== lastStepT) {
        lastStepT = t;
        stepIndex++;
      }
      answer = decide(c.asset, t, BigInt(c.open), BigInt(c.close));
    }
  } catch {
    answer = HOLD_LINE;
  }
  if (!process.stdout.write(answer)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
