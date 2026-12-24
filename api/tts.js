// Clear, natural voices from Google Cloud Text-to-Speech.
// Add GOOGLE_TTS_KEY in Vercel settings to switch them on; without it the
// website uses the voices built into the visitor's browser.
// GET  /api/tts?lang=hi-IN  -> up to 8 best voices for that language
// POST /api/tts {text, voice, lang, rate} -> {audio: base64 mp3}
const RANK = n => /Chirp3-HD|Chirp-HD/.test(n) ? 0 : /Neural2/.test(n) ? 1 : /Wavenet/.test(n) ? 2 : /Studio/.test(n) ? 1 : 3;

import { guard } from '../lib/guard.js';
export default async function handler(req, res) {
  const key = process.env.GOOGLE_TTS_KEY;
  if (!key) return res.status(501).json({ error: 'no_key' });
  if (guard(req, res, 'tts', { perMin: 60, perDay: 1500, origin: req.method !== 'GET' })) return;
  try {
    if (req.method === 'GET') {
      const lang = String(req.query.lang || 'hi-IN').slice(0, 12);
      const r = await fetch(`https://texttospeech.googleapis.com/v1/voices?languageCode=${encodeURIComponent(lang)}&key=${key}`);
      const j = await r.json();
      if (!r.ok) return res.status(502).json({ error: 'tts_error' });
      const voices = (j.voices || [])
        .filter(v => v.languageCodes?.includes(lang))
        .sort((a, b) => RANK(a.name) - RANK(b.name) || a.name.localeCompare(b.name))
        .slice(0, 8)
        .map(v => ({ name: v.name, gender: v.ssmlGender, hd: RANK(v.name) < 2 }));
      res.setHeader('Cache-Control', 's-maxage=86400');
      return res.status(200).json({ voices });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'bad_method' });
    const { text = '', voice = '', lang = 'hi-IN', rate = 1 } = req.body || {};
    const body = {
      input: { text: String(text).slice(0, 1500) },
      voice: { languageCode: String(lang).slice(0, 12), name: String(voice).slice(0, 60) },
      audioConfig: { audioEncoding: 'MP3', speakingRate: Math.max(0.7, Math.min(1.5, +rate || 1)) }
    };
    let r = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { // some voices do not accept a speaking rate: try once without it
      delete body.audioConfig.speakingRate;
      r = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    }
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: 'tts_error' });
    return res.status(200).json({ audio: j.audioContent });
  } catch (e) {
    return res.status(500).json({ error: 'tts_failed' });
  }
}
