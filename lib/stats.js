// Win and loss report for the trades made by the 24/7 scanner.
import { guard } from './guard.js';
const FEE = 0.0005; // 0.05% for buying and selling together
export function report(rows) {
  const add = (o, x) => {
    if (x.status === 'open') { o.open++; return; }
    const risk = Math.abs(x.entry - x.stop); if (!(risk > 0)) return;
    o.n++; if (x.status === 'win') o.win++;
    o.r += (x.status === 'win' ? Math.abs(x.target - x.entry) / risk : -1) - x.entry * FEE / risk;
  };
  const mk = () => ({ n: 0, win: 0, open: 0, r: 0 }), all = mk(), ai = mk(), rule = mk(), strat = mk(), by = {};
  for (const x of rows) {
    if (!['open', 'win', 'loss'].includes(x.status)) continue;
    add(all, x); add(/^Momentum rule/.test(x.reason || '') ? rule : /^Strategy rule/.test(x.reason || '') ? strat : ai, x); add(by[x.sym + '|' + x.tf] ??= mk(), x);
  }
  const fin = o => ({ ...o, r: Math.round(o.r * 10) / 10 });
  return { all: fin(all), ai: fin(ai), rule: fin(rule), strat: fin(strat), by: Object.entries(by).map(([k, o]) => ({ sym: k.split('|')[0], tf: k.split('|')[1], ...fin(o) })).sort((a, b) => b.n - a.n) };
}
// Served by /api/signals?report=1: the free Vercel plan allows only 12 files in api/.
export async function statsHandler(req, res) {
  if (guard(req, res, 'stats', { perMin: 30 })) return;
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return res.status(200).json(report([]));
  try {
    const r = await fetch(`${url}/rest/v1/signals?select=sym,tf,entry,stop,target,status,reason&order=created_at.desc&limit=1000`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('status ' + r.status);
    const out = report(await r.json());
    res.setHeader('Cache-Control', 'private, max-age=30');
    res.status(200).json(out);
  } catch (e) { res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'unavailable' }); }
}
