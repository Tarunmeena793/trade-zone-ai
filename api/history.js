// What the older chart says: similar past places and what price did after them, plus candle and structure reading.
import { guard } from '../lib/guard.js';
import { readHistory, historyText } from '../lib/history.js';
export const config = { maxDuration: 30 };
export default async function handler(req, res) {
  if (guard(req, res, 'history', { perMin: 30, origin: false })) return;
  const raw = String(req.query.raw || '').toUpperCase(), symbol = String(req.query.symbol || raw).toUpperCase().slice(0, 30), tf = String(req.query.tf || '');
  if (!/^[\^A-Z0-9.=&-]{1,30}$/.test(symbol) || !/^[\^A-Z0-9.=&-]{1,30}$/.test(raw) || !/^[0-9]{1,2}[mhdw]$/.test(tf)) return res.status(400).json({ error: 'bad_request' });
  let h = null; try { h = await readHistory(raw, symbol, tf); } catch (e) { console.error('history failed', raw, tf, String(e.message || e)); }
  res.setHeader('Cache-Control', h ? 's-maxage=60, stale-while-revalidate=120' : 'no-store');
  res.status(200).json(h ? { ...h, text: historyText(h, tf) } : { match: null, reading: [], text: '' });
}
