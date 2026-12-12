// Today's market headlines from Google News (no key needed), cached 10 minutes.
// GET /api/news?m=crypto|forex|india|us&lang=hi
const Q = {
  crypto: 'bitcoin OR crypto market when:1d',
  forex: 'gold price OR dollar forex when:1d',
  india: 'Sensex OR Nifty stock market when:1d',
  us: 'Wall Street OR "S&P 500" OR Nasdaq stocks when:1d'
};
const dec = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

export default async function handler(req, res) {
  const m = Q[req.query.m] ? req.query.m : 'crypto';
  const hi = req.query.lang === 'hi';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(Q[m])}&hl=${hi ? 'hi' : 'en-IN'}&gl=IN&ceid=IN:${hi ? 'hi' : 'en'}`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return res.status(502).json({ error: 'news_' + r.status });
    const xml = await r.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 12).map(([, it]) => {
      const g = tag => { const x = it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return x ? dec(x[1]) : ''; };
      return { title: g('title'), link: g('link'), source: g('source'), date: g('pubDate') };
    }).filter(x => x.title && /^https:\/\//.test(x.link));
    res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=1200');
    res.status(200).json({ items });
  } catch (e) {
    res.status(500).json({ error: 'news_failed' });
  }
}
