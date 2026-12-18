// Local preview that mimics Vercel: static files from public/, functions from api/.
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const port = process.env.PORT || 3000;
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/api\/([a-z]+)$/);
  if (m && existsSync(`api/${m[1]}.js`)) {
    res.status = (c) => { res.statusCode = c; return res; };
    return require(`../api/${m[1]}.js`)(req, res);
  }
  const f = 'public' + (url.pathname === '/' ? '/index.html' : url.pathname);
  if (existsSync(f)) { res.setHeader('Content-Type', f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); return res.end(readFileSync(f)); }
  res.statusCode = 404; res.end('not found');
}).listen(port, () => console.log('http://localhost:' + port));
