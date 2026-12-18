// Shared helpers: the password lives only in the APP_PASSWORD environment variable.
const crypto = require('node:crypto');

const COOKIE = 'ark_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function token() {
  const pw = process.env.APP_PASSWORD || '';
  return crypto.createHmac('sha256', pw).update('aftareportkit-session-v1').digest('hex');
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function isAuthed(req) {
  if (!process.env.APP_PASSWORD) return false;
  return safeEqual(readCookie(req, COOKIE), token());
}

function sessionCookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}

function readBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object') return resolve(req.body);
    if (typeof req.body === 'string') { try { return resolve(JSON.parse(req.body)); } catch { return resolve({}); } }
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e4) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}

module.exports = { COOKIE, MAX_AGE, token, isAuthed, safeEqual, sessionCookie, readBody };
