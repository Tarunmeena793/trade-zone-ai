// Live candles for every market. Crypto: Binance (two addresses), then Yahoo.
// Stocks, indices, gold, forex: Yahoo Finance. Vercel caches each answer ~30-60 s.
const YTF = { '15m': ['15m', '5d'], '1h': ['60m', '1mo'], '1d': ['1d', '1y'] };
const BTF = { '15m': '15m', '1h': '1h', '1d': '1d' };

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
      const j = await getJSON(`${host}/api/v3/klines?symbol=${symbol}&interval=${BTF[tf] || '1h'}&limit=300`);
      if (Array.isArray(j) && j.length > 30) {
        return { source: 'Binance', candles: j.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })) };
      }
    } catch (e) {}
  }
  return null;
}

async function yahoo(symbol, tf) {
  const [interval, range] = YTF[tf] || YTF['1h'];
  for (const host of ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com']) {
    try {
      const j = await getJSON(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`);
      const q = j?.chart?.result?.[0];
      if (!q || !q.timestamp) continue;
      const o = q.indicators.quote[0];
      const candles = q.timestamp
        .map((t, i) => ({ t, o: o.open[i], h: o.high[i], l: o.low[i], c: o.close[i], v: o.volume?.[i] || 0 }))
        .filter(c => c.o != null && c.h != null && c.l != null && c.c != null)
        .slice(-300);
      if (candles.length > 30) return { source: 'Yahoo Finance', candles };
    } catch (e) {}
  }
  return null;
}

export default async function handler(req, res) {
  const symbol = String(req.query.symbol || '').toUpperCase().slice(0, 30);
  const tf = String(req.query.tf || '1h');
  if (!/^[\^A-Z0-9.=&-]+$/.test(symbol)) return res.status(400).json({ error: 'bad_symbol' });
  let out = null;
  if (/USDT$/.test(symbol)) {
    out = await binance(symbol, tf);
    if (!out) out = await yahoo(symbol.replace(/USDT$/, '-USD'), tf);
  } else {
    out = await yahoo(symbol, tf);
  }
  if (!out) return res.status(502).json({ error: 'no_data' });
  res.setHeader('Cache-Control', `s-maxage=${/USDT$/.test(symbol) ? 15 : 60}, stale-while-revalidate=120`);
  res.status(200).json({ symbol, ...out });
}
