// TradingT overlay: a small orb on the page; tapping it opens TradingT analysis
// for the symbol shown on this page. Analysis only — it never places trades.
(() => {
  if (window.__tradingtLoaded) return;
  window.__tradingtLoaded = true;

  const SITE = 'https://thetradingt.com/';
  const host = document.createElement('div');
  host.id = 'tradingt-host';
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483646;inset:auto 0 0 auto;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    .orb{position:fixed;right:18px;bottom:22px;width:52px;height:52px;border-radius:50%;border:0;cursor:pointer;
      background:radial-gradient(circle at 34% 30%,#d6e4ff 0,#5b8cff 34%,#2962ff 68%,#0b1f5c 100%);
      box-shadow:0 6px 22px rgba(41,98,255,.55);display:grid;place-items:center;color:#fff;font:700 15px system-ui,sans-serif}
    .orb:hover{transform:scale(1.06)}
    .panel{position:fixed;top:0;right:0;width:min(440px,100vw);height:100vh;background:#131722;border-left:1px solid #2a2e39;
      box-shadow:-12px 0 32px rgba(0,0,0,.45);display:none;flex-direction:column}
    .panel.on{display:flex}
    .bar{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #2a2e39;color:#d1d4dc;font:600 13px system-ui,sans-serif}
    .bar b{color:#fff;font-size:14px}.bar .sym{margin-left:auto;color:#787b86;font-weight:500}
    .bar button{background:#1e222d;color:#d1d4dc;border:1px solid #2a2e39;border-radius:4px;padding:4px 9px;cursor:pointer;font:600 12px system-ui}
    iframe{flex:1;border:0;width:100%;background:#131722}
    .note{padding:6px 10px;color:#787b86;font:11px system-ui;border-top:1px solid #2a2e39}
  </style>
  <button class="orb" title="TradingT AI analysis" aria-label="Open TradingT AI analysis">T</button>
  <div class="panel" role="dialog" aria-label="TradingT analysis">
    <div class="bar"><b>TradingT</b><span>AI analysis</span><span class="sym"></span>
      <button class="re" title="Detect symbol again">↻</button><button class="x" title="Close">✕</button></div>
    <iframe allow="microphone; autoplay; clipboard-write" title="TradingT"></iframe>
    <div class="note">Analysis only · not investment advice · TradingT never places trades</div>
  </div>`;
  document.documentElement.appendChild(host);

  const orb = root.querySelector('.orb'), panel = root.querySelector('.panel'),
        frame = root.querySelector('iframe'), symEl = root.querySelector('.sym');

  // Work out the symbol from the page title and address (BTCUSDT, BTC/USDT, BTC_INR, XAUUSDm, EURUSD…)
  function detect() {
    const text = (document.title + ' ' + decodeURIComponent(location.pathname + ' ' + location.search + ' ' + location.hash)).toUpperCase();
    const fx = text.match(/\b(XAU|XAG|EUR|GBP|USD|AUD|NZD|CAD|CHF|JPY)[\/_\- ]?(USD|JPY|CHF|CAD|GBP|EUR|INR)M?\b/);
    if (fx) return fx[1] + fx[2];
    const oil = text.match(/\b(USOIL|UKOIL|WTI|BRENT|XTIUSD|XBRUSD)\b/);
    if (oil) return /BRENT|UKOIL|XBR/.test(oil[1]) ? 'UKOIL' : 'USOIL';
    const c = text.match(/\b([A-Z0-9]{2,10})[\/_\- ]?(USDT|USDC|FDUSD|INR|USD)\b/);
    if (c && !['USD', 'EUR'].includes(c[1])) return c[1] + 'USDT';
    const idx = text.match(/\b(NIFTY|BANKNIFTY|SENSEX|NAS100|US30|SPX500)\b/);
    if (idx) return { NAS100: 'NDX', US30: 'DJI', SPX500: 'SPX' }[idx[1]] || idx[1];
    return '';
  }
  function load() {
    const s = detect();
    symEl.textContent = s || 'pick a symbol';
    const url = SITE + '?embed=1' + (s ? '&sym=' + encodeURIComponent(s) : '');
    if (frame.src !== url) frame.src = url;
  }
  function toggle(force) {
    const on = force != null ? force : !panel.classList.contains('on');
    panel.classList.toggle('on', on);
    orb.style.display = on ? 'none' : 'grid';
    if (on) load();
  }
  orb.onclick = () => toggle(true);
  root.querySelector('.x').onclick = () => toggle(false);
  root.querySelector('.re').onclick = () => { frame.src = 'about:blank'; load(); };
  chrome.runtime.onMessage.addListener(m => { if (m && m.type === 'tradingt-toggle') toggle(); });

  // Follow symbol changes on single-page apps
  let last = detect();
  setInterval(() => { const s = detect(); if (s && s !== last) { last = s; if (panel.classList.contains('on')) load(); } }, 2500);
})();
