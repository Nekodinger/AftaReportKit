const { token, safeEqual, sessionCookie, readBody, MAX_AGE } = require('./_auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
  const expected = process.env.APP_PASSWORD;
  if (!expected) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'APP_PASSWORD belum diatur di Vercel.' }));
  }
  const body = await readBody(req);
  const ok = safeEqual(String(body.password || ''), expected);
  if (!ok) {
    await new Promise((r) => setTimeout(r, 700)); // slow down guessing
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: 'Password salah.' }));
  }
  res.setHeader('Set-Cookie', sessionCookie(token(), MAX_AGE));
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ok: true }));
};
