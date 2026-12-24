// 24/7 trade scanner. Called every 5 minutes by a scheduler (cron-job.org).
// Needs in Vercel: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, CRON_SECRET.
// It checks open trades (target/stop hit) and, only when price sits at a zone,
// asks Claude whether there is a clean setup. Saves trades in the "signals" table.
import { sameSecret } from '../lib/guard.js';
import { readHistory, historyText } from '../lib/history.js';
import { verdict, votesText } from '../lib/strategies.js';
export const config = { maxDuration: 60 };

// Markets and timeframes to scan. Override in Vercel with SCAN_SYMS / SCAN_TFS (comma separated).
const SYMS = (process.env.SCAN_SYMS || 'XAUUSD,BTCUSDT').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
const TFS = (process.env.SCAN_TFS || '1m,5m,15m,1h').split(',').map(s => s.trim()).filter(Boolean);
// Ethereum only on 15m: that is the one chart where the strategy rule was tested on it.
const EXTRA = (process.env.SCAN_EXTRA ?? 'ETHUSDT|15m').split(',').map(s => s.trim().split('|')).filter(x => x[1]).map(([sym, tf]) => ({ sym, tf }));
const PAIRS = [...SYMS.flatMap(sym => TFS.map(tf => ({ sym, tf }))), ...EXTRA.filter(x => !SYMS.includes(x.sym) || !TFS.includes(x.tf))];
const MAX_AI = +(process.env.SCAN_MAX_AI || 300); // AI calls per day, all markets together
const SEC = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400 };
const HTF = { '1m': '15m', '5m': '1h', '15m': '1h', '1h': '4h' };
const FUT = { XAUUSD: 'XAUUSDT', XAGUSD: 'XAGUSDT' };

async function getJSON(url, opt) {
  const r = await fetch(url, { ...(opt || {}), headers: { 'User-Agent': 'Mozilla/5.0 TradingT', ...((opt && opt.headers) || {}) } });
  if (!r.ok) throw new Error(url.split('?')[0] + ' ' + r.status);
  return r.json();
}

// Old candles would mean a wrong entry price and trades closed late, so stale data is an error.
// If nobody traded since the last candle closed, the running candle is added at the last price.
export function fresh(C, sec, now = Date.now() / 1000) {
  const L = C[C.length - 1]; if (!L) return C;
  if (now - L.t > sec * 2 + 60) throw new Error('old price data, last candle ' + new Date(L.t * 1000).toISOString());
  const cur = Math.floor(now / sec) * sec;
  return L.t < cur ? [...C, { t: cur, o: L.c, h: L.c, l: L.c, c: L.c, v: 0 }] : C;
}
async function candles(sym, tf) {
  if (FUT[sym]) {
    const j = await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${FUT[sym]}&interval=${tf}&limit=300`);
    return j.map(k => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }));
  }
  if (['1m', '5m', '15m', '1h'].includes(tf)) {
    // Without start and end Coinbase answers from a cache that can be minutes old.
    const prod = sym.replace(/USDT$/, '-USD'), now = Math.floor(Date.now() / 1000), from = now - SEC[tf] * 299;
    const j = await getJSON(`https://api.exchange.coinbase.com/products/${prod}/candles?granularity=${SEC[tf]}&start=${new Date(from * 1000).toISOString()}&end=${new Date(now * 1000).toISOString()}`);
    return fresh(j.map(k => ({ t: +k[0], o: +k[3], h: +k[2], l: +k[1], c: +k[4], v: +k[5] })).sort((x, y) => x.t - y.t), SEC[tf]);
  }
  const pair = sym.replace(/USDT$/, 'usd').toLowerCase();
  const j = await getJSON(`https://www.bitstamp.net/api/v2/ohlc/${pair}/?step=${SEC[tf]}&limit=300`);
  return j.data.ohlc.map(k => ({ t: +k.timestamp, o: +k.open, h: +k.high, l: +k.low, c: +k.close, v: +k.volume }));
}

const ema = (a, n) => { const k = 2 / (n + 1); let e = a[0]; return a.map(v => (e = v * k + e * (1 - k))); };
function rsi(c, n = 14) {
  let g = 0, l = 0;
  for (let i = c.length - n; i < c.length; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
function atr(C, n = 14) {
  let s = 0;
  for (let i = C.length - n; i < C.length; i++) s += Math.max(C[i].h - C[i].l, Math.abs(C[i].h - C[i - 1].c), Math.abs(C[i].l - C[i - 1].c));
  return s / n;
}
function swings(C, w = 3) {
  const hi = [], lo = [];
  for (let i = w; i < C.length - w; i++) {
    let H = true, L = true;
    for (let j = 1; j <= w; j++) { if (C[i].h < C[i - j].h || C[i].h < C[i + j].h) H = false; if (C[i].l > C[i - j].l || C[i].l > C[i + j].l) L = false; }
    if (H) hi.push(C[i].h); if (L) lo.push(C[i].l);
  }
  return { hi, lo };
}
function sweepOf(c) {
  const r = { long: false, short: false, lo: null, hi: null }, n = c.length; if (n < 40) return r;
  const last = c[n - 2];
  for (let j = n - 2; j >= n - 4; j--) {
    const pr = c.slice(j - 30, j), lo = Math.min(...pr.map(k => k.l)), hi = Math.max(...pr.map(k => k.h));
    const va = c.slice(j - 20, j).reduce((s, k) => s + (k.v || 0), 0) / 20, vmax = Math.max(...c.slice(j, n - 1).map(k => k.v || 0)), rg = c.slice(j - 20, j).reduce((s, k) => s + k.h - k.l, 0) / 20, spike = va > 0 ? vmax >= va * 1.8 : c[j].h - c[j].l >= rg * 1.5;
    if (c[j].l < lo && last.c > lo && last.c > last.o && spike) { r.long = true; r.lo = lo; }
    if (c[j].h > hi && last.c < hi && last.c < last.o && spike) { r.short = true; r.hi = hi; }
  }
  return r;
}
// Momentum: a closed candle breaks the previous 20 candles with a strong body and more volume than usual,
// or is a very strong push on very high volume. "back" looks at an older closed candle (0 = the last one).
export function momOf(c, atr, back = 0) {
  const n = c.length - back, none = { dir: null, big: false, level: null }; if (n < 40 || !(atr > 0)) return none;
  const L = c[n - 2], p = c.slice(n - 22, n - 2), hi = Math.max(...p.map(k => k.h)), lo = Math.min(...p.map(k => k.l));
  const v = p.reduce((s, k) => s + (k.v || 0), 0) / 20, b = L.c - L.o, z = Math.abs(b) / atr, vr = v > 0 ? (L.v || 0) / v : 2; // forex and indices have no volume
  const brk = b > 0 ? L.c > hi : L.c < lo, push = z >= 1.2 && vr >= 2.5;
  if (!b || (!brk && !push) || z < 0.6 || vr < 1.2) return none;
  const dir = b > 0 ? 'long' : 'short';
  return { dir, brk, big: push || (z >= 1.3 && vr >= 1.8), level: !brk ? L.o : dir === 'long' ? hi : lo };
}
// The newest big momentum candle among the last n closed ones, if price has not already run away or come back.
export function burstOf(c, atr, n) {
  const px = c[c.length - 1].c;
  for (let b = 0; b < n; b++) {
    const m = momOf(c, atr, b); if (!m.big) continue;
    const k = c[c.length - 2 - b], run = (px - k.c) / atr * (m.dir === 'long' ? 1 : -1);
    return run > -0.5 && run < 1.5 ? { ...m, t: k.t } : null;
  }
  return null;
}
function analyse(C) {
  const cl = C.map(k => k.c), last = cl[cl.length - 1], a = atr(C), e20 = ema(cl, 20), e50 = ema(cl, 50);
  const sw = swings(C.slice(-150));
  const below = sw.lo.filter(p => p < last).sort((x, y) => y - x), above = sw.hi.filter(p => p > last).sort((x, y) => x - y);
  const liqDn = below[0], liqUp = above[0];
  const buy = below.length ? { lo: below[0] - a * 0.15, hi: below[0] + a * 0.35 } : null;
  const sell = above.length ? { lo: above[0] - a * 0.35, hi: above[0] + a * 0.15 } : null;
  const n = cl.length - 1;
  const trend = e20[n] > e50[n] && last > e50[n] ? 'up' : e20[n] < e50[n] && last < e50[n] ? 'down' : 'side';
  return { sweep: sweepOf(C), mom: momOf(C, a), last, atr: a, e20: e20[n], e50: e50[n], rsi: rsi(cl), trend, buy, sell, liqUp, liqDn, nextUp: above[1], nextDn: below[1] };
}

const SB = () => ({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY });
async function sb(path, method = 'GET', body) {
  const { url, key } = SB();
  const r = await fetch(`${url}/rest/v1/${path}`, {
    method, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined
  });
  const t = await r.text();
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}

async function askClaude(sym, tf, a, h, C, past) {
  const key = process.env.ANTHROPIC_API_KEY; if (!key) throw new Error('ANTHROPIC_API_KEY not set');
  const rows = C.slice(-40).map(k => `${new Date(k.t * 1000).toISOString().slice(11, 16)} ${k.o} ${k.h} ${k.l} ${k.c}`).join('\n');
  const f = v => v == null ? 'n/a' : (+v).toFixed(2);
  const prompt = `You are a professional ${sym} trader on the ${tf} chart. Price now ${f(a.last)}. ATR ${f(a.atr)}. EMA20 ${f(a.e20)}, EMA50 ${f(a.e50)}, RSI ${a.rsi.toFixed(0)}, ${tf} trend ${a.trend}. Higher timeframe trend: ${h.trend}.${a.sweep.long ? ` IMPORTANT: a bullish liquidity sweep just happened (price took out the recent low ${f(a.sweep.lo)} and closed back above it on a volume spike) - a strong long reversal even against the bigger trend.` : ''}${a.sweep.short ? ` IMPORTANT: a bearish liquidity sweep just happened (price took out the recent high ${f(a.sweep.hi)} and closed back below it on a volume spike) - a strong short reversal even against the bigger trend.` : ''}${a.mom.dir ? ` IMPORTANT: a ${a.mom.big ? 'big' : 'small'} ${a.mom.dir === 'long' ? 'bullish' : 'bearish'} momentum candle just closed ${a.mom.brk ? `${a.mom.dir === 'long' ? 'above the high' : 'below the low'} of the last 20 candles (${f(a.mom.level)})` : 'inside the recent range'} with a strong body and higher volume. A ${a.mom.dir} in this direction passes check 1 even away from a zone; wait if the move already looks exhausted or runs straight into a nearby opposite level.` : ''}
Buy zone ${a.buy ? f(a.buy.lo) + '-' + f(a.buy.hi) : 'none'}; sell zone ${a.sell ? f(a.sell.lo) + '-' + f(a.sell.hi) : 'none'}; liquidity below ${f(a.liqDn)}, above ${f(a.liqUp)}; next levels ${f(a.nextDn)} / ${f(a.nextUp)}.
${past}
Last 40 candles (UTC time open high low close):
${rows}

Score the setup with 5 checks, one point each: 1) price is at the buy zone for a long or the sell zone for a short, or it just swept liquidity, or a momentum breakout just closed in that direction; 2) the higher timeframe trend agrees; 3) a confirmation candle closed (rejection wick, engulfing, or break of the last swing); 4) momentum (RSI turning, EMA side) supports it; 5) the target at the next liquidity or zone is at least 1.5 times the stop distance. Give a trade only when the score is 3 or more and check 1 passes, otherwise wait. The entry is the current price (market). Put the stop beyond the level that proves the idea wrong, at least one ATR away.
Reply with only JSON: {"direction":"long|short|wait","stop":number,"target":number,"confidence":0-100,"score":0-5,"reason":"2 short sentences in plain English"}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    signal: AbortSignal.timeout(45000),
    // The model thinks before it answers and thinking counts towards max_tokens, so leave plenty of room.
    body: JSON.stringify({ model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5', max_tokens: 6000, output_config: { effort: 'low' }, messages: [{ role: 'user', content: prompt }] })
  });
  const j = await r.json(); if (!r.ok) throw new Error('claude ' + (j?.error?.message || r.status));
  const out = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const i = out.indexOf('{'), k = out.lastIndexOf('}');
  if (i < 0 || k < i) throw new Error('claude gave no answer, stop_reason ' + j.stop_reason);
  return JSON.parse(out.slice(i, k + 1));
}

async function state(k) { const r = await sb(`scan_state?k=eq.${encodeURIComponent(k)}&select=v`); return r[0] ? +r[0].v : 0; }
async function setState(k, v) { await sb('scan_state?on_conflict=k', 'POST', { k, v }).catch(() => sb(`scan_state?k=eq.${encodeURIComponent(k)}`, 'PATCH', { v })); }
let aiLeft = 0;

// Did price reach the stop or the target after the trade opened? 1m candles are used where we have them, so the
// minutes right after the entry count too. If one candle touches both, it counts as a loss.
export function outcome(s, C, M) {
  const at = Date.parse(s.created_at) / 1000, L = s.dir === 'long', m0 = M && M.length ? M[0].t : Infinity;
  for (const k of [...C.filter(k => k.t < m0), ...(M || [])]) {
    if (k.t < at) continue;
    const sl = L ? k.l <= s.stop : k.h >= s.stop, tp = L ? k.h >= s.target : k.l <= s.target;
    if (sl || tp) return { status: sl ? 'loss' : 'win', closed_at: new Date(k.t * 1000).toISOString() };
  }
  return null;
}
async function closeOpen(sym, tf, C) {
  const open = await sb(`signals?sym=eq.${sym}&tf=eq.${tf}&status=eq.open&select=*`);
  const M = open.length && tf !== '1m' ? await candles(sym, '1m').catch(() => null) : null;
  for (const s of open) { const r = outcome(s, C, M); if (r) await sb(`signals?id=eq.${s.id}`, 'PATCH', r); }
  return open.length;
}

async function justFailed(sym, tf, dir, a) {
  const last = await sb(`signals?sym=eq.${sym}&tf=eq.${tf}&status=eq.loss&dir=eq.${dir}&order=closed_at.desc&limit=1&select=*`);
  return !!last[0] && Date.now() - Date.parse(last[0].closed_at) < SEC[tf] * 1000 * 24 && Math.abs(a.last - last[0].entry) < a.atr * 2;
}

// Asks the AI. Returns { row } for a trade or { why } for no trade.
async function aiTrade({ sym, tf, a, H, C, V, canLong, canShort, nearBuy, nearSell, done }) {
  const past = historyText(await readHistory(sym, sym, tf).catch(() => null), tf);
  const g = await askClaude(sym, tf, a, H, C, [votesText(V), past].filter(Boolean).join('\n'));
  await done(); // only after a real answer, so a failed call is tried again next run
  const dir = String((g && g.direction) || '').toLowerCase(), L = dir === 'long';
  if (dir !== 'long' && dir !== 'short') return { why: g && g.reason };
  if (L ? !canLong : !canShort) return { why: 'direction not at its zone' };
  if ((L && H.trend === 'down' && !a.sweep.long) || (!L && H.trend === 'up' && !a.sweep.short)) return { why: 'against the bigger trend' };
  const need = (L ? nearBuy : nearSell) || a.mom.big || V.dir === dir ? 3 : 4; // small momentum away from a zone needs a stronger setup
  if ((+g.score || 0) < need || (+g.confidence || 0) < 50) return { why: 'weak score' };
  if (await justFailed(sym, tf, dir, a)) return { why: 'just failed here' };
  const px = a.last; let stop = +g.stop;
  const dist = L ? px - stop : stop - px;
  if (!isFinite(stop) || stop <= 0 || dist < a.atr || dist > a.atr * 4) stop = L ? px - a.atr * 1.2 : px + a.atr * 1.2;
  const r = Math.abs(px - stop); let target = +g.target;
  if (!isFinite(target) || (L ? target <= px : target >= px) || Math.abs(target - px) / r < 1.5) target = L ? px + r * 2 : px - r * 2;
  if (Math.abs(target - px) / r > 3) target = L ? px + r * 3 : px - r * 3;
  return { row: { sym, tf, dir, entry: px, stop, target, conf: Math.round(+g.confidence || 0), score: Math.round(+g.score || 0), reason: String(g.reason || '').slice(0, 400) } };
}

async function scanOne({ sym, tf }) {
  const C = await candles(sym, tf); if (!C || C.length < 80) return { sym, tf, skip: 'few candles' };
  const closedBefore = await closeOpen(sym, tf, C);
  const nowOpen = await sb(`signals?sym=eq.${sym}&tf=eq.${tf}&status=eq.open&select=id`);
  if (nowOpen.length) return { sym, tf, open: true };
  const a = analyse(C), pad = a.atr;
  const nearBuy = a.sweep.long || (a.buy && a.last >= a.buy.lo - pad && a.last <= a.buy.hi + pad) || (a.liqDn && a.last - a.liqDn <= pad);
  const nearSell = a.sweep.short || (a.sell && a.last >= a.sell.lo - pad && a.last <= a.sell.hi + pad) || (a.liqUp && a.liqUp - a.last <= pad);
  // All classic strategies vote on the closed candles. Not on 1m: every one of them lost money there after fees.
  const none = { dir: null, up: [], down: [], core: [] }, V = tf === '1m' ? none : verdict(C.slice(0, -1));
  const canLong = nearBuy || a.mom.dir === 'long' || V.dir === 'long', canShort = nearSell || a.mom.dir === 'short' || V.dir === 'short';
  const closedT = C[C.length - 2].t, sk = `ask|${sym}|${tf}`, mk = `mom|${sym}|${tf}`, vk = `strat|${sym}|${tf}`;
  const strat = V.dir && (await state(vk)) < closedT ? V.dir : null;
  // The scan runs every 5 minutes, so on 1m it looks back over the 5 candles closed since the last run.
  let burst = burstOf(C, a.atr, tf === '1m' ? 5 : 2);
  if (burst && (await state(mk)) >= burst.t) burst = null;
  // 1m uses the momentum rule only: asking the AI about every 1m candle would cost too much.
  const wantAI = tf !== '1m' && (canLong || canShort) && (await state(sk)) !== closedT;
  if (!burst && !strat && !wantAI) return { sym, tf, skip: 'nothing new' };
  const H = analyse(await candles(sym, HTF[tf] || '1h'));
  const okLong = canLong && (H.trend !== 'down' || a.sweep.long), okShort = canShort && (H.trend !== 'up' || a.sweep.short);
  let row = null, why = 'against the bigger trend';
  if (wantAI && !okLong && !okShort) await setState(sk, closedT);
  else if (wantAI && aiLeft <= 0) why = 'daily AI limit reached';
  else if (wantAI) {
    aiLeft--;
    try { ({ row = null, why } = await aiTrade({ sym, tf, a, H, C, V, canLong, canShort, nearBuy, nearSell, done: () => setState(sk, closedT) })); }
    catch (e) { if (!burst && !strat) throw e; console.error('AI failed, fixed rules only', sym, tf, String(e.message || e).slice(0, 200)); }
  }
  const byRule = (dir, reason) => { const L = dir === 'long', px = a.last, r = a.atr * 1.5; return { sym, tf, dir, entry: px, stop: L ? px - r : px + r, target: L ? px + 2 * r : px - 2 * r, conf: 0, score: 0, reason }; };
  const free = async dir => H.trend !== (dir === 'long' ? 'down' : 'up') && !(await justFailed(sym, tf, dir, a));
  // The tested combination of strategies gives a trade by rule when it is not against the bigger trend.
  if (!row && strat && await free(strat)) {
    const agree = strat === 'long' ? V.up : V.down;
    row = byRule(strat, `Strategy rule: ${agree.length} strategies agree (${agree.join(', ')}). This trade follows a fixed rule and the AI did not confirm it.`.slice(0, 400));
  }
  // A big momentum candle that is not against the bigger trend gives a trade by rule, even when the AI waits.
  if (!row && burst && await free(burst.dir)) row = byRule(burst.dir, 'Momentum rule: a big momentum candle closed on high volume. This trade follows a fixed rule and the AI did not confirm it, so the risk is high.');
  if (row) await sb('signals', 'POST', row);
  if (burst) await setState(mk, burst.t);
  if (strat) await setState(vk, closedT);
  return row ? { sym, tf, created: row, closedBefore } : { sym, tf, wait: why };
}

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  const given = req.query.key || String(req.headers.authorization || '').replace(/^Bearer /, '');
  if (!sameSecret(given, secret)) return res.status(401).json({ error: 'unauthorized' });
  if (!SB().url || !SB().key) return res.status(500).json({ error: 'supabase_not_set' });
  const day = 'ai|' + new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  let used = 0; try { used = await state(day); } catch (e) { return res.status(500).json({ error: 'tables_missing', detail: String(e.message).slice(0, 200) }); }
  aiLeft = Math.max(0, MAX_AI - used);
  const before = aiLeft;
  const out = await Promise.all(PAIRS.map(p => scanOne(p).then(async r => { await setState(`ok|${p.sym}|${p.tf}`, Math.floor(Date.now() / 1000)); return r; }).catch(e => ({ sym: p.sym, tf: p.tf, error: String(e.message || e).slice(0, 200) }))));
  const spent = before - aiLeft; if (spent) await setState(day, used + spent);
  out.filter(o => o.error).forEach(o => console.error('scan failed', o.sym, o.tf, o.error));
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ at: new Date().toISOString(), out });
}
