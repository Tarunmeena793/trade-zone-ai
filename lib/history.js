// Reads the older chart: finds past places that looked like the chart does now
// (same shape of the last 20 candles, same kind of last candle, similar volume)
// and measures what price did after them. Also names candle patterns and structure.
export const LEN = 20, AHEAD = 12;
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map(v => (e = v * k + e * (1 - k))); };

// ATR(14) at every candle, from past candles only.
function atrs(C) {
  const tr = C.map((k, i) => i ? Math.max(k.h - k.l, Math.abs(k.h - C[i - 1].c), Math.abs(k.l - C[i - 1].c)) : k.h - k.l), o = []; let s = 0;
  tr.forEach((v, i) => { s += v - (i >= 14 ? tr[i - 14] : 0); o.push(s / Math.min(i + 1, 14)); });
  return o;
}
// The chart up to candle i as numbers, measured in ATR so that old and new prices compare.
function shape(C, A, i) {
  const a = A[i]; if (!(a > 0) || i < LEN * 2) return null;
  const c = C[i].c, v = []; for (let j = i - LEN; j < i; j++) v.push((C[j].c - c) / a / 2);
  for (let j = i - 1; j <= i; j++) { const k = C[j]; v.push((k.c - k.o) / a * 1.5, (k.h - Math.max(k.o, k.c)) / a, (Math.min(k.o, k.c) - k.l) / a); }
  const av = mean(C.slice(i - LEN, i).map(k => k.v || 0)); v.push(av > 0 ? Math.min(3, (C[i].v || 0) / av) / 2 : 0.5);
  return v;
}
// C must hold closed candles only. Compares the last one with everything before it.
export function analogs(C, K = 20) {
  const n = C.length - 1; if (n < 400) return null;
  const A = atrs(C), now = shape(C, A, n); if (!now) return null;
  const all = [];
  for (let i = LEN * 2; i <= n - AHEAD - 1; i++) { const s = shape(C, A, i); if (!s) continue; let d = 0; for (let j = 0; j < s.length; j++) d += (s[j] - now[j]) ** 2; all.push([d, i]); }
  all.sort((x, y) => x[0] - y[0]);
  const pick = []; for (const [, i] of all) { if (pick.every(p => Math.abs(p - i) >= AHEAD)) pick.push(i); if (pick.length >= K) break; }
  if (pick.length < 10) return null;
  const R = pick.map(i => { const f = C.slice(i + 1, i + 1 + AHEAD), c = C[i].c, a = A[i]; return { t: C[i].t, move: (f[f.length - 1].c - c) / a, up: (Math.max(...f.map(k => k.h)) - c) / a, dn: (c - Math.min(...f.map(k => k.l))) / a }; });
  const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; }, r2 = v => Math.round(v * 100) / 100;
  let bu = 0, bn = 0; for (let i = LEN * 2; i < n - AHEAD; i++) { bn++; if (C[i + AHEAD].c > C[i].c) bu++; }
  const up = R.filter(r => r.move > 0).length;
  return { n: R.length, up, down: R.length - up, upPct: Math.round(up / R.length * 100), basePct: Math.round(bu / bn * 100), move: r2(med(R.map(r => r.move))), maxUp: r2(med(R.map(r => r.up))), maxDn: r2(med(R.map(r => r.dn))), ahead: AHEAD, candles: C.length, best: R.slice(0, 5).map(r => ({ t: r.t, move: r2(r.move) })) };
}
export function reading(C) {
  const n = C.length - 1; if (n < 60) return [];
  const o = [], a = atrs(C)[n], k = C[n], p = C[n - 1], q = C[n - 2], b = k.c - k.o, pb = p.c - p.o, up = k.h - Math.max(k.o, k.c), lw = Math.min(k.o, k.c) - k.l, rg = k.h - k.l || 1e-9;
  if (b > 0 && pb < 0 && k.c >= p.o && k.o <= p.c) o.push('bullish engulfing candle');
  if (b < 0 && pb > 0 && k.c <= p.o && k.o >= p.c) o.push('bearish engulfing candle');
  if (lw > rg * 0.6 && up < rg * 0.2) o.push('hammer (long lower wick)');
  if (up > rg * 0.6 && lw < rg * 0.2) o.push('shooting star (long upper wick)');
  if (Math.abs(b) < rg * 0.1) o.push('doji (indecision)');
  if (k.h < p.h && k.l > p.l) o.push('inside candle');
  if (q.c < q.o && Math.abs(pb) < a * 0.3 && b > 0 && k.c > (q.o + q.c) / 2) o.push('morning star');
  if (q.c > q.o && Math.abs(pb) < a * 0.3 && b < 0 && k.c < (q.o + q.c) / 2) o.push('evening star');
  const H = [], L = [], W = C.slice(-150), cl = C.map(x => x.c), g = [], w = 3; let ag = 0, al = 0;
  cl.forEach((c, i) => { const d = i ? c - cl[i - 1] : 0; ag = (ag * 13 + Math.max(d, 0)) / 14; al = (al * 13 + Math.max(-d, 0)) / 14; g.push(al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al)); });
  const off = C.length - W.length;
  for (let i = w; i < W.length - w; i++) { const s = W.slice(i - w, i + w + 1); if (s.every(x => x.h <= W[i].h)) H.push(off + i); if (s.every(x => x.l >= W[i].l)) L.push(off + i); }
  if (H.length > 1 && L.length > 1) {
    const [h1, h2] = H.slice(-2), [l1, l2] = L.slice(-2), hh = C[h2].h > C[h1].h, hl = C[l2].l > C[l1].l;
    o.push('structure: ' + (hh && hl ? 'higher highs and higher lows (up)' : !hh && !hl ? 'lower highs and lower lows (down)' : hh ? 'widening range' : 'tightening range'));
    if (k.c > C[h2].h && p.c <= C[h2].h) o.push('just broke the last swing high'); if (k.c < C[l2].l && p.c >= C[l2].l) o.push('just broke the last swing low');
    if (hh && g[h2] < g[h1] - 3) o.push('bearish RSI divergence'); if (!hl && g[l2] > g[l1] + 3) o.push('bullish RSI divergence');
  }
  const e12 = ema(cl, 12), e26 = ema(cl, 26), m = cl.map((_, i) => e12[i] - e26[i]), sg = ema(m, 9), hi = m.map((v, i) => v - sg[i]);
  o.push(`MACD histogram ${hi[n] > 0 ? 'positive' : 'negative'} and ${Math.abs(hi[n]) > Math.abs(hi[n - 1]) ? 'growing' : 'fading'}`);
  const b20 = cl.slice(-20), mid = mean(b20), sd = Math.sqrt(mean(b20.map(v => (v - mid) ** 2)));
  if (sd > 0) o.push(`Bollinger position ${Math.round((k.c - (mid - 2 * sd)) / (4 * sd) * 100)}% (0 lower band, 100 upper band)`);
  const vw = C.slice(-100), vs = vw.reduce((s, x) => s + (x.v || 0), 0); if (vs > 0) { const vp = vw.reduce((s, x) => s + (x.h + x.l + x.c) / 3 * (x.v || 0), 0) / vs; o.push(`${Math.abs((k.c - vp) / a).toFixed(1)} ATR ${k.c > vp ? 'above' : 'below'} the 100-candle VWAP`); }
  return o;
}
export function historyText(h, tf) {
  if (!h) return '';
  const s = []; if (h.reading && h.reading.length) s.push(`Chart reading: ${h.reading.join('; ')}.`);
  const x = h.match; if (x) s.push(`Past chart: among the last ${x.candles} ${tf} candles, the ${x.n} places that looked most like now were followed over the next ${x.ahead} candles by a rise ${x.up} times and a fall ${x.down} times (any random place rose ${x.basePct}% of the time). Typical result ${x.move} ATR; typical best move up ${x.maxUp} ATR, down ${x.maxDn} ATR. In our own test on months of old BTC candles this kind of match was right only about half the time, so give it no point in the score and never use it as the reason for a trade; use it only as background for a realistic target size.`);
  return s.join('\n');
}

// Long candle history for any market: Coinbase for crypto, Binance futures for gold and silver, Yahoo for the rest.
const SEC = { '1m': 60, '2m': 120, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '2h': 7200, '4h': 14400, '1d': 86400, '1w': 604800 };
const YH = { '1m': ['1m', '5d', 0], '2m': ['2m', '1mo', 0], '3m': ['1m', '5d', 180], '5m': ['5m', '1mo', 0], '15m': ['15m', '1mo', 0], '30m': ['30m', '1mo', 0], '1h': ['60m', '1y', 0], '2h': ['60m', '1y', 7200], '4h': ['60m', '2y', 14400], '1d': ['1d', '10y', 0], '1w': ['1wk', 'max', 0] };
const FUT = { XAUUSD: 'XAUUSDT', XAGUSD: 'XAGUSDT' };
async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 TradingT' } });
  if (!r.ok) throw new Error('status ' + r.status); return r.json();
}
function merge(c, sec) {
  if (!sec) return c; const o = [];
  for (const x of c) { const b = Math.floor(x.t / sec) * sec, L = o[o.length - 1]; if (L && L.t === b) { L.h = Math.max(L.h, x.h); L.l = Math.min(L.l, x.l); L.c = x.c; L.v += x.v || 0; } else o.push({ ...x, t: b }); }
  return o;
}
const kl = j => j.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
async function coinbase(prod, sec) {
  const now = Math.floor(Date.now() / 1000), page = i => getJSON(`https://api.exchange.coinbase.com/products/${prod}/candles?granularity=${sec}&start=${new Date((now - (i + 1) * 300 * sec) * 1000).toISOString()}&end=${new Date((now - i * 300 * sec) * 1000).toISOString()}`);
  const got = await Promise.all([0, 1, 2, 3, 4].map(i => page(i).catch(() => page(i)).catch(() => null)));
  let all = []; for (const g of got) { if (!Array.isArray(g) || !g.length) break; all = all.concat(g); } // stop at a gap
  return [...new Map(all.map(k => [+k[0], { t: +k[0], o: +k[3], h: +k[2], l: +k[1], c: +k[4], v: +k[5] }])).values()].sort((x, y) => x.t - y.t);
}
async function yahoo(symbol, tf) {
  const [iv, range, sec] = YH[tf];
  const j = await getJSON(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${iv}&range=${range}`);
  const q = j.chart.result[0], o = q.indicators.quote[0];
  return merge(q.timestamp.map((t, i) => ({ t, o: o.open[i], h: o.high[i], l: o.low[i], c: o.close[i], v: o.volume?.[i] || 0 })).filter(c => c.o != null && c.h != null && c.l != null && c.c != null), sec);
}
export async function longCandles(raw, symbol, tf) {
  if (!SEC[tf]) return [];
  const tries = [], m = /^([A-Z0-9]{2,10})USDT$/.exec(raw);
  if (m && ['1m', '5m', '15m', '1h'].includes(tf)) tries.push(() => coinbase(m[1] + '-USD', SEC[tf]));
  if (FUT[raw] && tf !== '2m') tries.push(async () => kl(await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${FUT[raw]}&interval=${tf}&limit=1500`)));
  if (m && tf !== '2m') tries.push(async () => kl(await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${raw}&interval=${tf}&limit=1000`)));
  tries.push(() => yahoo(m ? m[1] + '-USD' : symbol, tf));
  for (const t of tries) { try { const c = await t(); if (c.length > 400) return c.slice(-3000); } catch (e) {} }
  return [];
}
export async function readHistory(raw, symbol, tf) {
  const now = Date.now() / 1000, C = (await longCandles(raw, symbol, tf)).filter(k => k.t + SEC[tf] <= now); // closed candles only
  return C.length > 400 ? { match: analogs(C), reading: reading(C) } : null;
}
