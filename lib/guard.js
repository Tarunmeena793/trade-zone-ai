// Protection for the API: only this website may call it, and each visitor has a limit.
// The counters live in memory of one server instance, so they slow abuse down but are not a hard cap;
// keep a monthly spend limit in the Anthropic Console as well.
import { timingSafeEqual, createHash } from 'node:crypto';
const hits = new Map();
const HOSTS = ['thetradingt.com', 'www.thetradingt.com', 'trade-zone-ai.vercel.app'];
const hostOf = u => { try { return new URL(u).host.toLowerCase(); } catch (e) { return ''; } };
function over(key, max, ms) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  if (hits.size > 20000) hits.clear();
  const h = hits.get(key); if (!h || h.until < now) { hits.set(key, { n: 1, until: now + ms }); return false; }
  return ++h.n > max;
}
// Returns true when the request was refused (the answer is already sent).
export function guard(req, res, name, { perMin = 30, perDay = 0, origin = true } = {}) {
  const H = req.headers || {}, own = String(H.host || '').toLowerCase();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (origin) {
    const from = hostOf(H.origin || H.referer || '');
    if (!from || !(from === own || HOSTS.includes(from))) { res.setHeader('Cache-Control', 'no-store'); res.status(403).json({ error: 'forbidden' }); return true; }
  }
  const ip = String(H['x-real-ip'] || H['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  if (over(`${name}|m|${ip}`, perMin, 60e3) || (perDay && over(`${name}|d|${ip}`, perDay, 86400e3))) {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Retry-After', '60'); res.status(429).json({ error: 'too_many' }); return true;
  }
  return false;
}
export function sameSecret(a, b) {
  const h = s => createHash('sha256').update(String(s)).digest();
  return !!a && !!b && timingSafeEqual(h(a), h(b));
}
