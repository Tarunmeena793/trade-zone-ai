// Sends a trade signal to a WhatsApp number through Meta's official WhatsApp Cloud API.
// Needs in Vercel settings: WA_TOKEN, WA_PHONE_ID, WA_TEMPLATE (an approved template whose
// body has 6 variables: {{1}} symbol, {{2}} direction, {{3}} entry, {{4}} stop, {{5}} target, {{6}} timeframe).
// Optional: WA_LANG (template language code, default en).
// Only fixed-format signal messages can be sent, and each number is rate-limited.
const sent = new Map();
const num = v => Number.isFinite(+v) ? (+v).toLocaleString('en-IN', { maximumFractionDigits: 4 }) : '';
import { guard } from '../lib/guard.js';
export default async function handler(req, res) {
  const { WA_TOKEN, WA_PHONE_ID, WA_TEMPLATE } = process.env;
  if (!WA_TOKEN || !WA_PHONE_ID || !WA_TEMPLATE) return res.status(501).json({ error: 'not_configured' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'post_only' });
  if (guard(req, res, 'wa', { perMin: 6, perDay: 60 })) return;
  const b = req.body || {};
  const to = String(b.to || '').replace(/[^\d]/g, '');
  const kind = ['open', 'win', 'loss'].includes(b.kind) ? b.kind : null;
  const dir = ['long', 'short'].includes(b.dir) ? b.dir : null;
  const sym = String(b.sym || '').toUpperCase();
  if (!/^\d{10,15}$/.test(to) || !kind || !dir || !/^[A-Z0-9.^=&-]{1,24}$/.test(sym)) return res.status(400).json({ error: 'bad_request' });
  const now = Date.now(), hist = (sent.get(to) || []).filter(t => now - t < 3600e3);
  if (hist.length >= 20) return res.status(429).json({ error: 'too_many' });
  hist.push(now); sent.set(to, hist);
  const label = kind === 'open' ? (dir === 'long' ? 'LONG (buy)' : 'SHORT (sell)') : kind === 'win' ? 'TARGET HIT' : 'STOP-LOSS HIT';
  const params = [sym, label, num(b.entry), num(b.stop), num(b.target), String(b.tf || '').slice(0, 4) || '-'].map(text => ({ type: 'text', text }));
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${WA_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name: WA_TEMPLATE, language: { code: process.env.WA_LANG || 'en' }, components: [{ type: 'body', parameters: params }] } })
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: 'whatsapp_error' });
    return res.status(200).json({ ok: true });
  } catch (e) { return res.status(500).json({ error: 'failed' }); }
}
