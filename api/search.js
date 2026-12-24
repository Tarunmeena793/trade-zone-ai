// Symbol search: every Binance USDT coin, plus stocks, indices, forex and
// commodities (gold, silver, oil, gas…) from Yahoo Finance. No key needed.
// GET /api/search?q=doge  ->  { items: [{ s, name, m, src }] }
let coins = null, coinsAt = 0;

async function getJSON(url, ms = 6000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error('status ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

async function binanceCoins() {
  if (coins && Date.now() - coinsAt < 6 * 3600e3) return coins;
  for (const host of ['https://data-api.binance.vision', 'https://api.binance.com', 'https://api.binance.us']) {
    try {
      const j = await getJSON(`${host}/api/v3/ticker/price`);
      if (Array.isArray(j) && j.length > 50) {
        coins = j.map(x => x.symbol).filter(s => /^[A-Z0-9]{2,15}USDT$/.test(s));
        coinsAt = Date.now();
        return coins;
      }
    } catch (e) {}
  }
  return coins || [];
}

const MAP = { CURRENCY: 'forex', FUTURE: 'forex', COMMODITY: 'forex' };
// Indian shares and indices are not offered on this site.
const indian = q => /\.(NS|BO)$/.test(q.symbol) || /^\^(NSE|BSE|CNX)/.test(q.symbol) || ['NSI', 'BSE', 'NSE'].includes(q.exchange);
function market(q) {
  if (MAP[q.quoteType]) return MAP[q.quoteType];
  return 'us';
}

export default async function handler(req, res) {
  const q = String(req.query.q || '').trim().slice(0, 40);
  if (q.length < 1) return res.status(200).json({ items: [] });
  const Q = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const out = [], seen = new Set();
  const add = x => { if (!seen.has(x.s)) { seen.add(x.s); out.push(x); } };

  const [list, yh] = await Promise.all([
    binanceCoins().catch(() => []),
    getJSON(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0`).catch(() => null)
  ]);

  if (Q) {
    const base = s => s.replace(/USDT$/, '');
    const hits = list.filter(s => base(s).includes(Q))
      .sort((a, b) => (base(a) === Q ? -1 : 0) - (base(b) === Q ? -1 : 0) || (base(a).startsWith(Q) ? -1 : 0) - (base(b).startsWith(Q) ? -1 : 0) || a.length - b.length)
      .slice(0, 8);
    hits.forEach(s => add({ s, name: base(s) + ' / Tether', m: 'crypto', src: 'Binance' }));
  }

  for (const x of (yh && yh.quotes) || []) {
    if (!x.symbol || !/^[\^A-Z0-9.=&-]{1,25}$/.test(x.symbol)) continue;
    if (!['EQUITY', 'ETF', 'INDEX', 'CURRENCY', 'FUTURE', 'CRYPTOCURRENCY', 'MUTUALFUND'].includes(x.quoteType) || indian(x)) continue;
    if (x.quoteType === 'CRYPTOCURRENCY') {
      const b = x.symbol.replace(/-USD$/, '') + 'USDT';
      if (list.includes(b)) { add({ s: b, name: (x.shortname || x.longname || b), m: 'crypto', src: 'Binance' }); continue; }
    }
    add({ s: x.symbol, name: x.shortname || x.longname || x.symbol, m: x.quoteType === 'CRYPTOCURRENCY' ? 'crypto' : market(x), src: x.exchDisp || 'Yahoo' });
  }

  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.status(200).json({ items: out.slice(0, 15) });
}
