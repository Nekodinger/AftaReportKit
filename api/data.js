// Returns the dashboard data to a signed-in session.
// Live mode: when EDUNAV_USERNAME and EDUNAV_PASSWORD are set, the data is read from EduNav
// and kept for 5 minutes. Without them (or if EduNav fails) the encrypted snapshot is used.
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { isAuthed } = require('./_auth');

let payload = null;
try { payload = require('./_payload'); } catch (e) { payload = null; }

const TTL = 5 * 60 * 1000;
let live = null;       // { at, json }
let livePromise = null;
let snapshot = null;

function decryptSnapshot() {
  if (snapshot) return snapshot;
  if (!payload) return null;
  const [salt, iv, tag, enc] = payload.split('.').map((s) => Buffer.from(s, 'base64'));
  const key = crypto.scryptSync(process.env.APP_PASSWORD, salt, 32);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  snapshot = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(enc), d.final()])).toString('utf8'));
  return snapshot;
}

async function readLive() {
  const { DOMParser } = require('linkedom');
  const { fetchText } = require('../lib/edunav');
  const { scrapeAll } = require('../lib/scrape');
  const ids = (process.env.EDUNAV_COURSES || '').split(',').map((x) => +x.trim()).filter(Boolean);
  const courses = await scrapeAll(fetchText, DOMParser, ids);
  return { meta: { snapshot: new Date().toISOString(), source: 'EduNav live', live: true }, courses };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (!isAuthed(req)) { res.statusCode = 401; return res.end(JSON.stringify({ error: 'login' })); }

  const wantsRefresh = /[?&]refresh=1/.test(req.url || '');
  const liveOn = process.env.EDUNAV_USERNAME && process.env.EDUNAV_PASSWORD;
  if (liveOn) {
    const fresh = live && Date.now() - live.at < TTL;
    if (!fresh || wantsRefresh) {
      try {
        if (!livePromise) livePromise = readLive().finally(() => { livePromise = null; });
        const data = await livePromise;
        live = { at: Date.now(), json: JSON.stringify(data) };
      } catch (e) {
        console.error('EduNav live failed:', e && e.message);
        if (!live) {
          let snap = null;
          try { snap = decryptSnapshot(); } catch (_) { snap = null; }
          if (snap) { snap.meta = { ...snap.meta, live: false, liveError: String(e && e.message || e) }; return res.end(JSON.stringify(snap)); }
          res.statusCode = 502;
          return res.end(JSON.stringify({ error: 'Tidak bisa mengambil data dari EduNav: ' + (e && e.message) }));
        }
      }
    }
    return res.end(live.json);
  }

  try {
    const snap = decryptSnapshot();
    if (!snap) { res.statusCode = 503; return res.end(JSON.stringify({ error: 'Belum ada data. Atur EDUNAV_USERNAME dan EDUNAV_PASSWORD di Vercel.' })); }
    res.end(JSON.stringify(snap));
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'Data tidak bisa dibuka. Pastikan APP_PASSWORD sama dengan password saat data dienkripsi.' }));
  }
};
