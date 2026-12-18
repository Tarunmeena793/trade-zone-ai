// Public list of the server-made trades for one symbol and timeframe.
export default async function handler(req, res) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  const sym = String(req.query.sym || '').toUpperCase(), tf = String(req.query.tf || '');
  if (!url || !key) return res.status(200).json({ rows: [] });
  if (!/^[A-Z0-9]{3,15}$/.test(sym) || !/^[0-9]{1,2}[mhdw]$/.test(tf)) return res.status(400).json({ error: 'bad_request' });
  try {
    const r = await fetch(`${url}/rest/v1/signals?sym=eq.${sym}&tf=eq.${tf}&order=created_at.desc&limit=300&select=*`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
    const rows = r.ok ? await r.json() : [];
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.status(200).json({ rows: Array.isArray(rows) ? rows : [] });
  } catch (e) { res.status(200).json({ rows: [] }); }
}
