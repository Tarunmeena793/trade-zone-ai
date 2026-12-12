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
      const candles2 = merge(candles, sec).slice(-300);
      if (candles2.length > 30) return { source: 'Yahoo Finance', candles: candles2 };
    } catch (e) {}
  }
  return null;
}

export default async function handler(req, res) {
  const symbol = String(req.query.symbol || '').toUpperCase().slice(0, 30);
  const tf = YTF[req.query.tf] ? String(req.query.tf) : '1h';
  if (!/^[\^A-Z0-9.=&-]+$/.test(symbol)) return res.status(400).json({ error: 'bad_symbol' });
  let out = null;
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
