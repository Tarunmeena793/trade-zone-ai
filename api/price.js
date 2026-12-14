// Latest price, about once a second, for gold, silver and forex (needs OANDA_TOKEN).
const OAN = { XAUUSD: 'XAU_USD', XAGUSD: 'XAG_USD', EURUSD: 'EUR_USD', GBPUSD: 'GBP_USD', USDJPY: 'USD_JPY', AUDUSD: 'AUD_USD', USDCAD: 'USD_CAD', USDCHF: 'USD_CHF', NZDUSD: 'NZD_USD', EURJPY: 'EUR_JPY', GBPJPY: 'GBP_JPY' };
export default async function handler(req, res) {
  const tok = process.env.OANDA_TOKEN, ins = OAN[String(req.query.raw || '').toUpperCase()];
  res.setHeader('Cache-Control', 's-maxage=1, stale-while-revalidate=2');
  if (!tok || !ins) return res.status(501).json({ error: 'not_available' });
  const host = process.env.OANDA_LIVE === '1' ? 'https://api-fxtrade.oanda.com' : 'https://api-fxpractice.oanda.com';
  try {
    const r = await fetch(`${host}/v3/instruments/${ins}/candles?granularity=S5&count=1&price=M`, { headers: { Authorization: `Bearer ${tok}` } });
    const j = await r.json();
    const k = j.candles && j.candles[j.candles.length - 1];
    if (!r.ok || !k) return res.status(502).json({ error: 'upstream' });
    return res.status(200).json({ p: +k.mid.c, t: Date.parse(k.time) });
  } catch (e) { return res.status(500).json({ error: 'failed' }); }
}
