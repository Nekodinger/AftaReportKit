// Signs in to EduNav with EDUNAV_USERNAME / EDUNAV_PASSWORD and fetches pages with that session.
const BASE = (process.env.EDUNAV_URL || 'https://kharismabangsa.edunav.net').replace(/\/$/, '');
const UA = 'Mozilla/5.0 (AftaReportKit; +https://aftareportkit.vercel.app)';

let jar = {}; // cookie name -> value, kept while the function instance lives

function cookieHeader() {
  return Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
}

function storeCookies(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  for (const c of list) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
}

async function request(path, opts = {}, hops = 0) {
  const url = path.startsWith('http') ? path : BASE + path;
  const res = await fetch(url, {
    method: opts.method || 'GET',
    body: opts.body,
    redirect: 'manual',
    headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*', Cookie: cookieHeader(), ...(opts.headers || {}) },
  });
  storeCookies(res);
  if (res.status >= 300 && res.status < 400 && res.headers.get('location') && hops < 6) {
    const loc = new URL(res.headers.get('location'), url).toString();
    return request(loc, {}, hops + 1);
  }
  const text = await res.text();
  return { status: res.status, url, text };
}

const onLoginPage = (r) => /\/login(\?|$)/.test(r.url) || /name="password"/.test(r.text) && /name="_token"/.test(r.text) && /name="username"/.test(r.text);

async function login() {
  const user = process.env.EDUNAV_USERNAME, pass = process.env.EDUNAV_PASSWORD;
  if (!user || !pass) throw new Error('EDUNAV_USERNAME / EDUNAV_PASSWORD belum diatur di Vercel.');
  jar = {};
  const page = await request('/login');
  const token = (page.text.match(/name="_token"\s+value="([^"]+)"/) || page.text.match(/value="([^"]+)"\s+name="_token"/) || [])[1];
  if (!token) throw new Error('Halaman login EduNav tidak dikenali.');
  const body = new URLSearchParams({ _token: token, username: user, password: pass }).toString();
  const res = await request('/login', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: BASE + '/login', Origin: BASE } });
  if (onLoginPage(res)) throw new Error('Login EduNav gagal. Periksa EDUNAV_USERNAME dan EDUNAV_PASSWORD.');
}

let pending = null; // one login at a time, even when pages are fetched in parallel
function ensureLogin(force) {
  if (!force && Object.keys(jar).length && !pending) return Promise.resolve();
  if (!pending) pending = login().finally(() => { pending = null; });
  return pending;
}

// Returns the page HTML; signs in first, and again once if the session has expired.
async function fetchText(path) {
  await ensureLogin(false);
  let r = await request(path, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  if (onLoginPage(r)) { await ensureLogin(true); r = await request(path, { headers: { 'X-Requested-With': 'XMLHttpRequest' } }); }
  if (onLoginPage(r)) throw new Error('Sesi EduNav tidak bisa dibuka.');
  if (r.status >= 400) throw new Error(`EduNav ${r.status} untuk ${path}`);
  return r.text;
}

module.exports = { fetchText, login };
