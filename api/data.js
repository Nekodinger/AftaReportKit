// Returns the decrypted EduNav snapshot, only to a signed-in session.
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { isAuthed } = require('./_auth');
let payload = null;
try { payload = require('./_payload'); } catch (e) { payload = null; }

let cache = null;

function decrypt(pw) {
  const [salt, iv, tag, enc] = payload.split('.').map((s) => Buffer.from(s, 'base64'));
  const key = crypto.scryptSync(pw, salt, 32);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return zlib.gunzipSync(Buffer.concat([d.update(enc), d.final()])).toString('utf8');
}

module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  if (!isAuthed(req)) { res.statusCode = 401; return res.end(JSON.stringify({ error: 'login' })); }
  if (!payload) { res.statusCode = 503; return res.end(JSON.stringify({ error: 'Data siswa belum diunggah (api/_payload.js belum ada). Jalankan npm run encrypt lalu unggah file itu.' })); }
  try {
    if (!cache) cache = decrypt(process.env.APP_PASSWORD);
    res.end(cache);
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: 'Data tidak bisa dibuka. Pastikan APP_PASSWORD sama dengan password saat data dienkripsi.' }));
  }
};
