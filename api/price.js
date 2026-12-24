import { guard } from '../lib/guard.js';
// Three jobs:
//  ?fut=XAUUSDT      latest gold or silver price from Binance futures, for browsers that cannot reach Binance themselves
//  ?raw=XAUUSD       latest price, about once a second, for gold, silver and forex (needs OANDA_TOKEN)
//  ?list=BTCUSDT,... price, change base and a small line for the market list (max 24 markets)
const OAN = { XAUUSD: 'XAU_USD', XAGUSD: 'XAG_USD', EURUSD: 'EUR_USD', GBPUSD: 'GBP_USD', USDJPY: 'USD_JPY', AUDUSD: 'AUD_USD', USDCAD: 'USD_CAD', USDCHF: 'USD_CHF', NZDUSD: 'NZD_USD', EURJPY: 'EUR_JPY', GBPJPY: 'GBP_JPY' };
async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error('status ' + r.status);
  return r.json();
}
// o = price the change is measured from: 24 hours ago for crypto, the previous close for everything else
async function quote(s) {
  if (/USDT$/.test(s)) {
    for (const host of ['https://data-api.binance.vision', 'https://api.binance.us']) {
      try {
        const k = await getJSON(`${host}/api/v3/klines?symbol=${s}&interval=1h&limit=25`);
        if (Array.isArray(k) && k.length > 2) return { p: +k[k.length - 1][4], o: +k[0][4], s: k.map(x => +x[4]) };
      } catch (e) {}
    }
    try {
      const k = await getJSON(`https://api.exchange.coinbase.com/products/${s.replace(/USDT$/, '-USD')}/candles?granularity=3600`);
      if (Array.isArray(k) && k.length > 2) { const c = k.slice(0, 25).reverse().map(x => +x[4]); return { p: c[c.length - 1], o: c[0], s: c }; }
    } catch (e) {}
    return null;
  }
  for (const host of ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com']) {
    try {
      const j = await getJSON(`${host}/v8/finance/chart/${encodeURIComponent(s)}?interval=30m&range=1d`), q = j?.chart?.result?.[0];
      const c = (q?.indicators?.quote?.[0]?.close || []).filter(v => v != null), p = q?.meta?.regularMarketPrice ?? c[c.length - 1];
      if (p > 0) return { p, o: q.meta.chartPreviousClose ?? c[0] ?? p, s: c.map(v => +v.toPrecision(7)) };
    } catch (e) {}
  }
  return null;
}
async function list(req, res) {
  if (guard(req, res, 'quotes', { perMin: 30, origin: false })) return;
  const L = [...new Set(String(req.query.list).toUpperCase().split(','))].filter(s => /^[A-Z0-9.^=-]{1,16}$/.test(s)).slice(0, 24);
  if (!L.length) return res.status(400).json({ error: 'bad_list' });
  const r = await Promise.all(L.map(quote)), q = {};
  L.forEach((s, i) => { if (r[i]) q[s] = r[i]; });
  res.setHeader('Cache-Control', Object.keys(q).length ? 's-maxage=30, stale-while-revalidate=120' : 'no-store');
  res.status(200).json({ q });
}
const FUTS = new Set(['XAUUSDT', 'XAGUSDT']);
async function future(req, res) {
  if (guard(req, res, 'fut', { perMin: 100, origin: false })) return;
  const s = String(req.query.fut).toUpperCase();
  if (!FUTS.has(s)) return res.status(400).json({ error: 'bad_symbol' });
  try {
    const j = await getJSON(`https://fapi.binance.com/fapi/v1/ticker/bookTicker?symbol=${s}`), p = (+j.bidPrice + +j.askPrice) / 2;
    if (!(p > 0)) throw new Error('no price');
    res.setHeader('Cache-Control', 's-maxage=1');
    return res.status(200).json({ p, t: j.time || Date.now() });
  } catch (e) { res.setHeader('Cache-Control', 'no-store'); return res.status(502).json({ error: 'upstream' }); }
}
export default async function handler(req, res) {
  if (req.query.fut) return future(req, res);
  if (req.query.list) return list(req, res);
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
