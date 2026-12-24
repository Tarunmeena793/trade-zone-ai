// The well-known ways to read a chart, each as a small rule on closed candles.
// all(C) gives one array per strategy: 1 = buy signal, -1 = sell signal, 0 = nothing, for every candle.
// A signal at candle i uses only candles up to i.
const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map(v => (e = v * k + e * (1 - k))); };
const rma = (a, n) => { let e = a[0]; return a.map((v, i) => (e = i < n ? (e * i + v) / (i + 1) : (e * (n - 1) + v) / n)); };
const roll = (a, n, f) => a.map((_, i) => i < n - 1 ? null : f(a.slice(i - n + 1, i + 1)));
const max = a => Math.max(...a), min = a => Math.min(...a), avg = a => a.reduce((s, v) => s + v, 0) / a.length;
const sma = (a, n) => { let s = 0; return a.map((v, i) => { s += v - (i >= n ? a[i - n] : 0); return i < n - 1 ? null : s / n; }); };

export function base(C) {
  const o = C.map(k => k.o), h = C.map(k => k.h), l = C.map(k => k.l), c = C.map(k => k.c), v = C.map(k => k.v || 0), N = c.length;
  const tr = C.map((k, i) => i ? Math.max(k.h - k.l, Math.abs(k.h - c[i - 1]), Math.abs(k.l - c[i - 1])) : k.h - k.l), atr = rma(tr, 14);
  const up = rma(c.map((x, i) => i ? Math.max(x - c[i - 1], 0) : 0), 14), dn = rma(c.map((x, i) => i ? Math.max(c[i - 1] - x, 0) : 0), 14);
  const rsi = up.map((u, i) => dn[i] === 0 ? (u === 0 ? 50 : 100) : 100 - 100 / (1 + u / dn[i]));
  const m20 = sma(c, 20), sd = roll(c, 20, a => { const m = avg(a); return Math.sqrt(avg(a.map(x => (x - m) ** 2))); });
  // Swing points become known only 3 candles later.
  const sh = Array(N).fill(null), sl = Array(N).fill(null), H = [], L = []; // last known swing highs and lows at each candle
  for (let i = 0; i < N; i++) {
    const p = i - 3;
    if (p >= 3) { const w = C.slice(p - 3, p + 4); if (w.every(x => x.h <= h[p])) H.push(p); if (w.every(x => x.l >= l[p])) L.push(p); }
    sh[i] = H.slice(-2); sl[i] = L.slice(-2);
  }
  return { o, h, l, c, v, N, tr, atr, rsi, m20, sd, sh, sl, e9: ema(c, 9), e20: ema(c, 20), e21: ema(c, 21), e50: ema(c, 50), e200: ema(c, 200), va: sma(v, 20), t: C.map(k => k.t) };
}

const S = {
  ema_cross: ['EMA 9/21 cross', b => i => cross(b.e9, b.e21, i)],
  ema_pullback: ['Pullback to EMA 20 in a trend', b => i => { const u = b.e20[i] > b.e50[i] && b.e50[i] > b.e200[i], d = b.e20[i] < b.e50[i] && b.e50[i] < b.e200[i]; return u && b.l[i] <= b.e20[i] && b.c[i] > b.e20[i] && b.c[i] > b.o[i] ? 1 : d && b.h[i] >= b.e20[i] && b.c[i] < b.e20[i] && b.c[i] < b.o[i] ? -1 : 0; }],
  golden_cross: ['EMA 50/200 golden or death cross', b => i => cross(b.e50, b.e200, i)],
  macd: ['MACD cross', b => { const a = ema(b.c, 12), z = ema(b.c, 26), m = a.map((x, i) => x - z[i]), s = ema(m, 9); return i => cross(m, s, i); }],
  rsi_reversal: ['RSI leaves oversold or overbought', b => i => b.rsi[i - 1] < 30 && b.rsi[i] >= 30 ? 1 : b.rsi[i - 1] > 70 && b.rsi[i] <= 70 ? -1 : 0],
  rsi_divergence: ['RSI divergence', b => i => { const [a, z] = b.sl[i], [p, q] = b.sh[i]; return z === i - 3 && a != null && b.l[z] < b.l[a] && b.rsi[z] > b.rsi[a] + 3 ? 1 : q === i - 3 && p != null && b.h[q] > b.h[p] && b.rsi[q] < b.rsi[p] - 3 ? -1 : 0; }],
  bollinger_revert: ['Bollinger band reversal', b => i => { const lo = j => b.m20[j] - 2 * b.sd[j], hi = j => b.m20[j] + 2 * b.sd[j]; return b.c[i - 1] < lo(i - 1) && b.c[i] > lo(i) ? 1 : b.c[i - 1] > hi(i - 1) && b.c[i] < hi(i) ? -1 : 0; }],
  bollinger_squeeze: ['Bollinger squeeze breakout', b => i => { const w = b.sd.slice(i - 100, i); if (!(b.sd[i - 1] <= [...w].sort((x, y) => x - y)[25])) return 0; return b.c[i] > b.m20[i] + 2 * b.sd[i] ? 1 : b.c[i] < b.m20[i] - 2 * b.sd[i] ? -1 : 0; }],
  keltner: ['Keltner channel breakout', b => i => { const f = (j, s) => b.c[j] * s > b.e20[j] * s + 2 * b.atr[j]; return f(i, 1) && !f(i - 1, 1) ? 1 : f(i, -1) && !f(i - 1, -1) ? -1 : 0; }],
  supertrend: ['Supertrend flip', b => { const d = [1]; let U = Infinity, L = -Infinity; for (let i = 1; i < b.N; i++) { const m = (b.h[i] + b.l[i]) / 2, u = m + 3 * b.atr[i], w = m - 3 * b.atr[i]; U = u < U || b.c[i - 1] > U ? u : U; L = w > L || b.c[i - 1] < L ? w : L; d.push(d[i - 1] > 0 ? (b.c[i] < L ? -1 : 1) : (b.c[i] > U ? 1 : -1)); } return i => d[i] !== d[i - 1] ? d[i] : 0; }],
  donchian: ['Donchian 20 breakout (Turtle)', b => i => brk(b, i, 20)],
  donchian55: ['Donchian 55 breakout (Turtle)', b => i => brk(b, i, 55)],
  ichimoku: ['Ichimoku cloud breakout', b => { const mid = (n, i) => (max(b.h.slice(i - n + 1, i + 1)) + min(b.l.slice(i - n + 1, i + 1))) / 2, side = i => { if (i < 80) return 0; const a = (mid(9, i - 26) + mid(26, i - 26)) / 2, z = mid(52, i - 26); return b.c[i] > Math.max(a, z) ? 1 : b.c[i] < Math.min(a, z) ? -1 : 0; }; return i => { const s = side(i); return s && side(i - 1) !== s && (mid(9, i) - mid(26, i)) * s > 0 ? s : 0; }; }],
  adx: ['ADX trend start (DMI)', b => { const p = [0], m = [0]; for (let i = 1; i < b.N; i++) { const u = b.h[i] - b.h[i - 1], d = b.l[i - 1] - b.l[i]; p.push(u > d && u > 0 ? u : 0); m.push(d > u && d > 0 ? d : 0); } const P = rma(p, 14), M = rma(m, 14), x = rma(P.map((v, i) => 100 * Math.abs(v - M[i]) / ((v + M[i]) || 1)), 14); return i => x[i] > 25 && x[i - 1] <= 25 ? (P[i] > M[i] ? 1 : -1) : 0; }],
  stochastic: ['Stochastic cross', b => { const k = b.c.map((c, i) => { if (i < 13) return 50; const H = max(b.h.slice(i - 13, i + 1)), L = min(b.l.slice(i - 13, i + 1)); return H > L ? (c - L) / (H - L) * 100 : 50; }), K = sma(k, 3).map(v => v ?? 50), D = sma(K, 3).map(v => v ?? 50); return i => { const s = cross(K, D, i); return s > 0 && D[i] < 25 ? 1 : s < 0 && D[i] > 75 ? -1 : 0; }; }],
  psar: ['Parabolic SAR flip', b => { const d = [1]; let s = b.l[0], ep = b.h[0], af = .02; for (let i = 1; i < b.N; i++) { let D = d[i - 1]; s += af * (ep - s); if (D > 0 ? b.l[i] < s : b.h[i] > s) { D = -D; s = ep; ep = D > 0 ? b.h[i] : b.l[i]; af = .02; } else if (D > 0 ? b.h[i] > ep : b.l[i] < ep) { ep = D > 0 ? b.h[i] : b.l[i]; af = Math.min(.2, af + .02); } d.push(D); } return i => d[i] !== d[i - 1] ? d[i] : 0; }],
  vwap: ['Day VWAP reclaim', b => { const w = []; let D = -1, pv = 0, V = 0; for (let i = 0; i < b.N; i++) { const d = Math.floor(b.t[i] / 86400); if (d !== D) { D = d; pv = V = 0; } pv += (b.h[i] + b.l[i] + b.c[i]) / 3 * b.v[i]; V += b.v[i]; w.push(V > 0 ? pv / V : null); } return i => w[i] == null || w[i - 1] == null ? 0 : b.v[i] > 1.3 * b.va[i] ? cross(b.c, w, i) : 0; }],
  obv: ['Volume flow (OBV) breakout', b => { let s = 0; const q = b.c.map((c, i) => (s += i ? Math.sign(c - b.c[i - 1]) * b.v[i] : 0)); return i => { const p = q.slice(i - 30, i), r = b.c.slice(i - 30, i); return q[i] > max(p) && b.c[i] > avg(r) && q[i - 1] <= max(q.slice(i - 31, i - 1)) ? 1 : q[i] < min(p) && b.c[i] < avg(r) && q[i - 1] >= min(q.slice(i - 31, i - 1)) ? -1 : 0; }; }],
  heikin: ['Heikin Ashi colour change', b => { let O = b.o[0]; const d = b.c.map((c, i) => { const C = (b.o[i] + b.h[i] + b.l[i] + c) / 4; const r = C > O ? 1 : -1; O = (O + C) / 2; return r; }); return i => d[i] === d[i - 1] && d[i - 1] !== d[i - 2] && (b.c[i] - b.e50[i]) * d[i] > 0 ? d[i] : 0; }],
  engulfing: ['Engulfing candle', b => i => { const x = b.c[i] - b.o[i], p = b.c[i - 1] - b.o[i - 1]; if (Math.abs(x) < b.atr[i] * .6) return 0; return x > 0 && p < 0 && b.c[i] > b.o[i - 1] && b.l[i] <= min(b.l.slice(i - 10, i)) + b.atr[i] * .3 ? 1 : x < 0 && p > 0 && b.c[i] < b.o[i - 1] && b.h[i] >= max(b.h.slice(i - 10, i)) - b.atr[i] * .3 ? -1 : 0; }],
  pin_bar: ['Pin bar at a swing level', b => i => { const r = b.h[i] - b.l[i], a = b.atr[i], lw = Math.min(b.o[i], b.c[i]) - b.l[i], uw = b.h[i] - Math.max(b.o[i], b.c[i]); if (r < a) return 0; return lw > r * .6 && b.sl[i].some(j => Math.abs(b.l[i] - b.l[j]) < a * .5) ? 1 : uw > r * .6 && b.sh[i].some(j => Math.abs(b.h[i] - b.h[j]) < a * .5) ? -1 : 0; }],
  structure: ['Break of structure', b => i => { const q = b.sh[i].at(-1), z = b.sl[i].at(-1); return q != null && b.c[i] > b.h[q] && b.c[i - 1] <= b.h[q] ? 1 : z != null && b.c[i] < b.l[z] && b.c[i - 1] >= b.l[z] ? -1 : 0; }],
  fvg: ['Fair value gap retest', b => i => { for (let j = i - 2; j > i - 25; j--) { const u = b.l[j + 1] - b.h[j - 1], d = b.l[j - 1] - b.h[j + 1], a = b.atr[j]; if (u > a * .3 && j + 1 < i) { const e = b.l[j + 1]; if (b.l[i] <= e && b.c[i] > b.h[j - 1] && b.c[i] > b.o[i] && min(b.l.slice(j + 2, i).concat(Infinity)) > e) return 1; } if (d > a * .3 && j + 1 < i) { const e = b.h[j + 1]; if (b.h[i] >= e && b.c[i] < b.l[j - 1] && b.c[i] < b.o[i] && max(b.h.slice(j + 2, i).concat(-Infinity)) < e) return -1; } } return 0; }],
  order_block: ['Order block retest', b => i => { for (let j = i - 3; j > i - 40; j--) { const a = b.atr[j], mv = b.c[j + 2] - b.c[j]; if (b.c[j] < b.o[j] && mv > 2 * a) { if (b.l[i] <= b.h[j] && b.c[i] > b.l[j] && b.c[i] > b.o[i] && min(b.l.slice(j + 3, i).concat(Infinity)) > b.h[j]) return 1; } if (b.c[j] > b.o[j] && mv < -2 * a) { if (b.h[i] >= b.l[j] && b.c[i] < b.h[j] && b.c[i] < b.o[i] && max(b.h.slice(j + 3, i).concat(-Infinity)) < b.l[j]) return -1; } } return 0; }],
  sweep: ['Liquidity sweep', b => i => { const lo = min(b.l.slice(i - 30, i)), hi = max(b.h.slice(i - 30, i)), sp = b.v[i] >= 1.8 * b.va[i]; return sp && b.l[i] < lo && b.c[i] > lo && b.c[i] > b.o[i] ? 1 : sp && b.h[i] > hi && b.c[i] < hi && b.c[i] < b.o[i] ? -1 : 0; }],
  fibonacci: ['Fibonacci 50-61.8% pullback', b => i => { const q = b.sh[i].at(-1), z = b.sl[i].at(-1); if (q == null || z == null) return 0; const H = b.h[q], L = b.l[z], r = H - L; if (r < 3 * b.atr[i]) return 0; if (q > z) { const f = H - r * .5, g = H - r * .65; return b.l[i] <= f && b.c[i] > g && b.c[i] > b.o[i] && min(b.l.slice(q + 1, i).concat(Infinity)) > f ? 1 : 0; } const f = L + r * .5, g = L + r * .65; return b.h[i] >= f && b.c[i] < g && b.c[i] < b.o[i] && max(b.h.slice(z + 1, i).concat(-Infinity)) < f ? -1 : 0; }],
  session_break: ['London / New York opening range', b => i => { const d = Math.floor(b.t[i] / 86400) * 86400, g = b.t[1] - b.t[0]; for (const s of [7, 13.5]) { const a = d + s * 3600, e = a + 3600; if (b.t[i] < e || b.t[i] >= e + 3 * 3600) continue; const n = Math.round((b.t[i] - a) / g), k = Math.round(3600 / g); if (k < 2 || n > i) continue; const H = max(b.h.slice(i - n, i - n + k)), L = min(b.l.slice(i - n, i - n + k)), P = b.c.slice(i - n + k, i); if (b.c[i] > H && P.every(x => x <= H)) return 1; if (b.c[i] < L && P.every(x => x >= L)) return -1; } return 0; }],
  momentum: ['Big momentum candle', b => i => { const x = b.c[i] - b.o[i], z = Math.abs(x) / b.atr[i - 1], w = b.va[i] > 0 ? b.v[i] / b.va[i] : 2; return z >= 1.3 && w >= 1.8 ? Math.sign(x) : 0; }],
  // Our own ideas
  failed_break: ['Failed breakout trap (own)', b => i => { const lo = min(b.l.slice(i - 33, i - 3)), hi = max(b.h.slice(i - 33, i - 3)), p = b.c.slice(i - 3, i); return p.some(x => x < lo) && b.c[i] > lo + .3 * b.atr[i] && b.c[i] > b.o[i] && b.c[i - 1] <= lo + .3 * b.atr[i] ? 1 : p.some(x => x > hi) && b.c[i] < hi - .3 * b.atr[i] && b.c[i] < b.o[i] && b.c[i - 1] >= hi - .3 * b.atr[i] ? -1 : 0; }],
  quiet_pullback: ['Quiet pullback, then volume returns (own)', b => i => { const u = b.e20[i] > b.e50[i] ? 1 : -1, w = b.va[i]; if (!(w > 0) || Math.abs(b.e20[i] - b.e50[i]) < .5 * b.atr[i]) return 0; for (let j = i - 3; j < i; j++) if ((b.c[j] - b.o[j]) * u > 0 || b.v[j] > w) return 0; return (b.c[i] - b.o[i]) * u > .5 * b.atr[i] && b.v[i] > w ? u : 0; }],
  stretch: ['Stretched price snaps back (own)', b => i => { const z = j => (b.c[j] - b.e50[j]) / b.atr[j]; return z(i - 1) < -4 && b.c[i] > b.h[i - 1] ? 1 : z(i - 1) > 4 && b.c[i] < b.l[i - 1] ? -1 : 0; }]
};
function cross(a, b, i) { return a[i] > b[i] && a[i - 1] <= b[i - 1] ? 1 : a[i] < b[i] && a[i - 1] >= b[i - 1] ? -1 : 0; }
function brk(b, i, n) { const H = max(b.h.slice(i - n, i)), L = min(b.l.slice(i - n, i)); return b.c[i] > H && b.c[i - 1] <= H ? 1 : b.c[i] < L && b.c[i - 1] >= L ? -1 : 0; }

export const NAMES = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]]));
const WARM = 110;
export function all(C, from = WARM) {
  const b = base(C), out = {};
  for (const [k, [, mk]] of Object.entries(S)) { const f = mk(b); out[k] = b.c.map((_, i) => i < Math.max(WARM, from) ? 0 : f(i) || 0); }
  return out;
}
// Signals from the last n closed candles: [{ key, name, dir, ago }], newest signal of each strategy.
export function votes(C, n = 3) {
  if (C.length < WARM + 5) return [];
  const s = all(C, C.length - n), o = [];
  for (const k in s) for (let i = C.length - 1; i >= C.length - n; i--) if (s[k][i]) { o.push({ key: k, name: NAMES[k], dir: s[k][i] > 0 ? 'long' : 'short', ago: C.length - 1 - i }); break; }
  return o;
}

// The rule that held up best in our own test on old candles (BTC 5m, 15m, 1h and ETH 15m): one of these five
// signals on the last closed candle, and all strategies together leaning the same way by 3 votes or more.
export const CORE = ['ema_pullback', 'golden_cross', 'rsi_divergence', 'failed_break', 'sweep'];
export function verdict(C) {
  const v = votes(C), up = v.filter(x => x.dir === 'long'), dn = v.filter(x => x.dir === 'short'), net = up.length - dn.length;
  const core = v.filter(x => x.ago === 0 && CORE.includes(x.key)), d = core.length && core.every(x => x.dir === core[0].dir) ? core[0].dir : null;
  return { dir: d && (d === 'long' ? net : -net) >= 3 ? d : null, core: core.map(x => x.name), up: up.map(x => x.name), down: dn.map(x => x.name), net };
}
export function votesText(r) {
  if (!r.up.length && !r.down.length) return '';
  return `Strategy votes from the last 3 candles (${Object.keys(S).length} classic strategies checked). Buy: ${r.up.join(', ') || 'none'}. Sell: ${r.down.join(', ') || 'none'}.${r.dir ? ` The tested combination rule gives a ${r.dir} signal now (${r.core.join(', ')}); in our own test on old candles it had a small profit after fees.` : ''} Most single strategies lost money after fees in our own test, so do not trade on one vote alone; weigh them together with the zones, the trend and the momentum.`;
}
