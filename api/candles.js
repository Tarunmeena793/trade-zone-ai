// Fetches candles for stocks, indices, gold and forex from Yahoo Finance.
// Vercel caches each answer for 60 seconds, so many visitors share one fetch.
const TF = { '15m': ['15m', '5d'], '1h': ['60m', '1mo'], '1d': ['1d', '1y'] };

export default async function handler(req, res) {
  const symbol = String(req.query.symbol || '').slice(0, 30);
  if (!/^[\^A-Za-z0-9.=&-]+$/.test(symbol)) return res.status(400).json({ error: 'bad_symbol' });
  const [interval, range] = TF[req.query.tf] || TF['1h'];
  try {
    const r = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );
    if (!r.ok) return res.status(502).json({ error: 'upstream_' + r.status });
    const j = await r.json();
    const q = j?.chart?.result?.[0];
    if (!q || !q.timestamp) return res.status(404).json({ error: 'not_found' });
    const o = q.indicators.quote[0];
    const candles = q.timestamp
      .map((t, i) => ({ t, o: o.open[i], h: o.high[i], l: o.low[i], c: o.close[i], v: o.volume?.[i] || 0 }))
      .filter(c => c.o != null && c.h != null && c.l != null && c.c != null)
      .slice(-300);
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json({ symbol, currency: q.meta?.currency, candles });
  } catch (e) {
    res.status(500).json({ error: 'fetch_failed' });
  }
}
