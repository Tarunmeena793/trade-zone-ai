// Sends the visitor's question (and an optional chart screenshot) to Claude.
// Needs the ANTHROPIC_API_KEY setting in Vercel. CLAUDE_MODEL is optional.
import { guard } from '../lib/guard.js';
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'post_only' });
  if (guard(req, res, 'ask', { perMin: 15, perDay: 400 })) return;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ error: 'no_key' });

  const body = req.body || {};
  const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-8).map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || '').slice(0, 15000)
  }));
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return res.status(400).json({ error: 'bad_request' });

  const images = (Array.isArray(body.images) ? body.images : []).slice(0, 2).map(d => {
    const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(String(d));
    return m && { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
  }).filter(Boolean);
  if (images.length) {
    const last = msgs[msgs.length - 1];
    last.content = [...images, { type: 'text', text: last.content }];
  }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: 4000, messages: msgs })
    });
    const j = await r.json();
    if (!r.ok) console.error('ask failed', r.status, j?.error?.message);
    if (!r.ok) return res.status(r.status === 429 ? 429 : 502).json({ error: 'api_error' });
    const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    res.status(200).json({ text });
  } catch (e) {
    res.status(500).json({ error: 'fetch_failed' });
  }
}
