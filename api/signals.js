import { statsHandler } from '../lib/stats.js';
// Public list of the server-made trades for one symbol and timeframe.
// "scan" is when the server scanner last finished without an error (unix seconds, 0 = never).
// The website makes its own trades when the scanner is not running.
async function lastScan(url, sym, tf) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!key) return 0;
  try {
    const r = await fetch(`${url}/rest/v1/scan_state?k=eq.${encodeURIComponent(`ok|${sym}|${tf}`)}&select=v`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    const j = r.ok ? await r.json() : []; return j[0] ? +j[0].v || 0 : 0;
  } catch (e) { return 0; }
}
export default async function handler(req, res) {
  if (req.query.report) return statsHandler(req, res);
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  const sym = String(req.query.sym || '').toUpperCase(), tf = String(req.query.tf || '');
  if (!url || !key) return res.status(200).json({ rows: [], scan: 0 });
  // Newest trades of all markets together, for the list under "Latest trade".
  if (req.query.latest) {
    try {
      const r = await fetch(`${url}/rest/v1/signals?order=created_at.desc&limit=6&select=id,sym,tf,dir,entry,stop,target,status,created_at`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      const rows = r.ok ? await r.json() : null;
      if (!Array.isArray(rows)) return res.status(502).json({ error: 'unavailable' });
      res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
      return res.status(200).json({ rows });
    } catch (e) { return res.status(502).json({ error: 'unavailable' }); }
  }
  if (!/^[A-Z0-9]{3,15}$/.test(sym) || !/^[0-9]{1,2}[mhdw]$/.test(tf)) return res.status(400).json({ error: 'bad_request' });
  try {
    const [r, scan] = await Promise.all([fetch(`${url}/rest/v1/signals?sym=eq.${sym}&tf=eq.${tf}&order=created_at.desc&limit=1000&select=*`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }), lastScan(url, sym, tf)]);
    const rows = r.ok ? await r.json() : [];
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.status(200).json({ rows: Array.isArray(rows) ? rows : [], scan });
  } catch (e) { res.status(200).json({ rows: [], scan: 0 }); }
}
