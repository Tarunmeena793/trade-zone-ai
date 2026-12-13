// Today's economic calendar (CPI, jobs, Fed, RBI…) from the free ForexFactory weekly feed.
// GET /api/calendar  ->  { items: [{ time, country, title, impact, forecast, previous, actual }] }
export default async function handler(req, res) {
  try {
    const r = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return res.status(502).json({ error: 'cal_' + r.status });
    const all = await r.json();
    // "today" in India time
    const ist = d => new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const today = ist(Date.now());
    const items = (Array.isArray(all) ? all : [])
      .filter(e => e && e.date && ist(e.date) === today && e.impact !== 'Holiday')
      .map(e => ({ time: e.date, country: e.country || '', title: e.title || '', impact: e.impact || '', forecast: e.forecast || '', previous: e.previous || '', actual: e.actual || '' }))
      .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
      .slice(0, 40);
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
    res.status(200).json({ date: today, items });
  } catch (e) {
    res.status(500).json({ error: 'cal_failed' });
  }
}
