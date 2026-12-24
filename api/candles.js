// Live candles for every market. Crypto: Binance (two addresses), then Yahoo.
// Stocks, indices, gold, forex: Yahoo Finance. Vercel caches each answer ~30-60 s.
// timeframe -> [Yahoo interval, range, seconds to merge into (0 = none)]
const YTF = {
  '1m': ['1m', '5d', 0], '2m': ['2m', '5d', 0], '3m': ['1m', '5d', 180], '5m': ['5m', '5d', 0],
  '15m': ['15m', '1mo', 0], '30m': ['30m', '1mo', 0], '1h': ['60m', '3mo', 0], '2h': ['60m', '6mo', 7200],
  '4h': ['60m', '1y', 14400], '1d': ['1d', '2y', 0], '1w': ['1wk', '10y', 0]
};
const BIN = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w'];
function merge(c, sec) {
  if (!sec) return c;
  const o = [];
  for (const x of c) {
    const b = Math.floor(x.t / sec) * sec, L = o[o.length - 1];
    if (L && L.t === b) { L.h = Math.max(L.h, x.h); L.l = Math.min(L.l, x.l); L.c = x.c; L.v += x.v || 0; }
    else o.push({ t: b, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v || 0 });
  }
  return o;
}

async function getJSON(url) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 7000);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('status ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function binance(symbol, tf) {
  for (const host of ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us']) {
    try {
      const native = BIN.includes(tf), iv = native ? tf : '1m';
      const j = await getJSON(`${host}/api/v3/klines?symbol=${symbol}&interval=${iv}&limit=${native ? 300 : 600}`);
      if (Array.isArray(j) && j.length > 30) {
        const c = j.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
        return { source: 'Binance', candles: native ? c : merge(c, 120) };
      }
    } catch (e) {}
  }
  return null;
}

async function yahoo(symbol, tf) {
  const [interval, range, sec] = YTF[tf] || YTF['1h'];
  for (const host of ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com']) {
    try {
      const j = await getJSON(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`);
      const q = j?.chart?.result?.[0];
      if (!q || !q.timestamp) continue;
      const o = q.indicators.quote[0];
      const candles = q.timestamp
        .map((t, i) => ({ t, o: o.open[i], h: o.high[i], l: o.low[i], c: o.close[i], v: o.volume?.[i] || 0 }))
        .filter(c => c.o != null && c.h != null && c.l != null && c.c != null);
      const IVS = { '1m': 60, '2m': 120, '5m': 300, '15m': 900, '30m': 1800, '60m': 3600, '1d': 0, '1wk': 0 };
      // Yahoo adds a live point that is not on the bar grid; fold it into its bar.
      const candles2 = merge(merge(candles, IVS[interval] || 0), sec).slice(-300);
      if (candles2.length > 30) return { source: 'Yahoo Finance', candles: candles2 };
    } catch (e) {}
  }
  return null;
}

// OANDA (free demo account token) gives near real-time gold, silver and forex.
const OAN = { XAUUSD: 'XAU_USD', XAGUSD: 'XAG_USD', EURUSD: 'EUR_USD', GBPUSD: 'GBP_USD', USDJPY: 'USD_JPY', AUDUSD: 'AUD_USD', USDCAD: 'USD_CAD', USDCHF: 'USD_CHF', NZDUSD: 'NZD_USD', EURJPY: 'EUR_JPY', GBPJPY: 'GBP_JPY' };
const OTF = { '1m': ['M1', 0], '2m': ['M2', 0], '3m': ['M1', 180], '5m': ['M5', 0], '15m': ['M15', 0], '30m': ['M30', 0], '1h': ['H1', 0], '2h': ['H2', 0], '4h': ['H4', 0], '1d': ['D', 0], '1w': ['W', 0] };
async function oanda(raw, tf) {
  const tok = process.env.OANDA_TOKEN, ins = OAN[raw];
  if (!tok || !ins) return null;
  const host = process.env.OANDA_LIVE === '1' ? 'https://api-fxtrade.oanda.com' : 'https://api-fxpractice.oanda.com';
  const [g, sec] = OTF[tf] || OTF['1h'];
  try {
    const r = await fetch(`${host}/v3/instruments/${ins}/candles?granularity=${g}&count=${sec ? 900 : 300}&price=M`, { headers: { Authorization: `Bearer ${tok}` } });
    if (!r.ok) return null;
    const j = await r.json();
    const c = (j.candles || []).map(k => ({ t: Date.parse(k.time) / 1000, o: +k.mid.o, h: +k.mid.h, l: +k.mid.l, c: +k.mid.c, v: k.volume || 0 }));
    const out = merge(c, sec).slice(-300);
    return out.length > 30 ? { source: 'OANDA', candles: out } : null;
  } catch (e) { return null; }
}

// Bitstamp spot USD (same feed TradingView shows as BITSTAMP:BTCUSD).
const BST = { '1m': [60, 0], '2m': [60, 120], '3m': [180, 0], '5m': [300, 0], '15m': [900, 0], '30m': [1800, 0], '1h': [3600, 0], '2h': [7200, 0], '4h': [14400, 0], '1d': [86400, 0] };
async function bitstamp(pair, tf, end) {
  const st = BST[tf]; if (!st || !/^[a-z0-9]{4,12}$/.test(pair)) return null;
  try {
    const r = await fetch(`https://www.bitstamp.net/api/v2/ohlc/${pair}/?step=${st[0]}&limit=${st[1] ? 1000 : 500}${end ? '&end=' + end : ''}`, { headers: { 'User-Agent': 'Mozilla/5.0 TradingT' } });
    if (!r.ok) return null;
    const j = await r.json(); const o = j && j.data && j.data.ohlc;
    if (!Array.isArray(o) || o.length < (end ? 1 : 60)) return null;
    let c = o.map(k => ({ t: +k.timestamp, o: +k.open, h: +k.high, l: +k.low, c: +k.close, v: +k.volume })).filter(k => isFinite(k.c));
    if (st[1]) c = merge(c, st[1]);
    return { source: 'Bitstamp', candles: end ? c : c.slice(-500) };
  } catch (e) { return null; }
}

// Coinbase spot USD: dense candles for short timeframes. [time, low, high, open, close, volume]
const CBT = { '1m': [60, 0], '2m': [60, 120], '3m': [60, 180], '5m': [300, 0], '15m': [900, 0], '30m': [900, 1800], '1h': [3600, 0], '2h': [3600, 7200] };
async function coinbase(prod, tf, end) {
  const st = CBT[tf]; if (!st || !/^[A-Z0-9]{2,10}-USD$/.test(prod)) return null;
  const g = st[0], pages = st[1] ? 3 : 1; let to = end ? end + 1 : Math.floor(Date.now() / 1000), all = [];
  try {
    for (let i = 0; i < pages; i++) {
      const from = to - g * 300;
      const r = await fetch(`https://api.exchange.coinbase.com/products/${prod}/candles?granularity=${g}&start=${new Date(from * 1000).toISOString()}&end=${new Date(to * 1000).toISOString()}`, { headers: { 'User-Agent': 'Mozilla/5.0 TradingT' } });
      if (!r.ok) break; const j = await r.json(); if (!Array.isArray(j) || !j.length) break;
      all = all.concat(j); to = from;
    }
    let c = all.map(k => ({ t: +k[0], o: +k[3], h: +k[2], l: +k[1], c: +k[4], v: +k[5] })).filter(k => isFinite(k.c) && (!end || k.t <= end)).sort((x, y) => x.t - y.t);
    c = c.filter((k, i) => !i || k.t !== c[i - 1].t);
    if (st[1]) c = merge(c, st[1]);
    if (c.length < (end ? 1 : 60)) return null;
    return { source: 'Coinbase', candles: end ? c : c.slice(-500) };
  } catch (e) { return null; }
}

const FUTS = new Set(['XAUUSDT', 'XAGUSDT']);
async function futures(symbol, tf, end) {
  const native = BIN.includes(tf);
  try {
    const j = await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=${native ? tf : '1m'}&limit=${end ? 1000 : native ? 300 : 600}${end ? `&endTime=${end * 1000}` : ''}`);
    if (!Array.isArray(j) || (!end && j.length < 60)) return null;
    const c = j.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
    return { source: 'Binance', candles: native ? c : merge(c, 120) };
  } catch (e) { return null; }
}

export default async function handler(req, res) {
  const symbol = String(req.query.symbol || '').toUpperCase().slice(0, 30);
  const tf = YTF[req.query.tf] ? String(req.query.tf) : '1h';
  if (!/^[\^A-Z0-9.=&-]+$/.test(symbol)) return res.status(400).json({ error: 'bad_symbol' });
  let out = null;
  const raw = String(req.query.raw || '').toUpperCase();
  if (OAN[raw]) out = await oanda(raw, tf);
  const cb = String(req.query.cb || '').toUpperCase();
  if (!out && cb && CBT[tf]) { const end = /^\d{9,11}$/.test(String(req.query.end || '')) ? +req.query.end : 0; const o2 = await coinbase(cb, tf, end); if (o2) { res.setHeader('Cache-Control', 's-maxage=2, stale-while-revalidate=10'); return res.status(200).json({ symbol: raw, ...o2 }); } }
  // Gold and silver futures from Binance through our server: some networks cannot reach Binance directly.
  if (!out && FUTS.has(String(req.query.fut || ''))) { const end = /^\d{9,11}$/.test(String(req.query.end || '')) ? +req.query.end : 0; out = await futures(req.query.fut, tf, end); if (out) { res.setHeader('Cache-Control', 's-maxage=2, stale-while-revalidate=10'); return res.status(200).json({ symbol: raw, ...out }); } }
  const bs = String(req.query.bs || '').toLowerCase();
  if (!out && bs) { const end = /^\d{9,11}$/.test(String(req.query.end || '')) ? +req.query.end : 0; out = await bitstamp(bs, tf, end); if (out) { res.setHeader('Cache-Control', 's-maxage=2, stale-while-revalidate=10'); return res.status(200).json({ symbol: raw, ...out }); } }
  if (out) { res.setHeader('Cache-Control', 's-maxage=1, stale-while-revalidate=5'); return res.status(200).json({ symbol: raw, ...out }); }
  if (/USDT$/.test(symbol)) {
    out = await binance(symbol, tf);
    if (!out) out = await yahoo(symbol.replace(/USDT$/, '-USD'), tf);
  } else {
    out = await yahoo(symbol, tf);
  }
  if (!out) return res.status(502).json({ error: 'no_data' });
  const fast = req.query.fast === '1';
  res.setHeader('Cache-Control', `s-maxage=${/USDT$/.test(symbol) ? (fast ? 2 : 10) : (fast ? 10 : 30)}, stale-while-revalidate=60`);
  res.status(200).json({ symbol, ...out });
}
