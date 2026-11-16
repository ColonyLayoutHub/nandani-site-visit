// Talks to the back-office Google Apps Script web app (see apps-script/Code.gs)
async function post(url, body, ms = 120000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: ctl.signal });
    const txt = await r.text();
    try { return JSON.parse(txt); } catch (e) { throw new Error('Server se galat jawab: ' + txt.slice(0, 80)); }
  } finally { clearTimeout(t); }
}
export const ping = (cfg) => post(cfg.url, { action: 'ping', secret: cfg.secret }, 20000);
export const submitVisit = (cfg, p) => post(cfg.url, { action: 'submit', secret: cfg.secret, ...p });
export const aiSketch = (cfg, p) => post(cfg.url, { action: 'sketch', secret: cfg.secret, ...p }, 120000);
export const updateVisit = (cfg, p) => post(cfg.url, { action: 'update', secret: cfg.secret, ...p });
