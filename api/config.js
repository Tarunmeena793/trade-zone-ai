// Tells the website whether sign-up/login is switched on.
// Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel settings to turn it on.
// The anon key is meant to be public; never put the service_role key here.
export default function handler(req, res) {
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_ANON_KEY || '';
  res.setHeader('Cache-Control', 's-maxage=300');
  res.status(200).json(url && key ? { url, key } : {});
}
