// Turns EduNav pages into the dashboard's course format.
// Works in Node (with linkedom's DOMParser) and in a browser (native DOMParser).
// fetchText(path) must return the HTML of an EduNav page for the signed-in teacher.

const COURSES = [14674, 14676, 14678, 14679, 14680, 14673, 14883];

const T = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const norm = (s) => decodeEntities(String(s)).toLowerCase().replace(/[^a-z0-9]/g, '');

function decodeEntities(s) {
  return String(s)
    .replace(/&#0*39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
}

function jsString(lit) {
  // lit includes its quotes: '...' or "..."
  const q = lit[0];
  let out = '';
  for (let i = 1; i < lit.length - 1; i++) {
    const c = lit[i];
    if (c === '\\') {
      const n = lit[++i];
      if (n === 'u') { out += String.fromCharCode(parseInt(lit.substr(i + 1, 4), 16)); i += 4; }
      else if (n === 'n') out += '\n';
      else if (n === 't') out += '\t';
      else out += n;
    } else out += c;
  }
  return q ? out : out;
}

// Reads the jexcel script that /course/{id}/gradebook/table returns.
function parseGradebook(js) {
  const start = js.indexOf("$('#excel').jexcel(");
  if (start < 0) throw new Error('gradebook table not found');
  const dStart = js.indexOf('data:', start);
  const dEnd = js.indexOf('colHeaders:', dStart);
  const block = js.slice(js.indexOf('[', dStart) + 1, dEnd);
  const rows = [];
  const rowRe = /\[((?:\s*(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")\s*,?)+)\s*\]/g;
  let m;
  while ((m = rowRe.exec(block))) {
    const cells = m[1].match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g).map(jsString);
    rows.push(cells);
  }
  // assessment columns in order of appearance
  const heads = [];
  const seen = new Set();
  const hRe = /'data-assessment-id':\s*"(\d+)",\s*'data-assessment-name':\s*"((?:[^"\\]|\\.)*)"/g;
  while ((m = hRe.exec(js))) {
    if (seen.has(m[1])) continue;
    seen.add(m[1]);
    heads.push({ id: m[1], name: decodeEntities(jsString('"' + m[2] + '"')) });
  }
  // student ids per row
  const ids = {};
  const sRe = /\$\('#excel \.r(\d+)'\)\.attr\('data-student',\s*(\d+)\)/g;
  while ((m = sRe.exec(js))) ids[+m[1]] = m[2];
  const scores = {};
  rows.forEach((r, i) => {
    if (!ids[i]) return; // average row has no student id
    const s = {};
    heads.forEach((h, k) => { s[h.id] = [T(r[k + 2] ?? ''), null]; });
    scores[ids[i]] = { name: T(decodeEntities(r[0])), s };
  });
  return { heads, scores };
}

function parse360(html, DOMParserImpl) {
  const d = new DOMParserImpl().parseFromString(html, 'text/html');
  const tb = [...d.querySelectorAll('table')];
  const head = (t) => T([...t.querySelectorAll('thead th')].map((th) => th.textContent).join(' '));
  const fT = (k) => tb.find((t) => head(t).startsWith(k));
  const full = T(d.querySelector('body') ? d.querySelector('body').textContent : d.textContent);
  const kids = (el) => (el ? [...el.children] : []);
  const txt = (el) => T(el ? el.textContent : '');
  const q = (el, s) => (el ? el.querySelector(s) : null);
  const st = fT('Student A');
  const students = st ? [...st.querySelectorAll('tbody tr')].map((r) => {
    const x = kids(r);
    const notes = x[8] ? [...x[8].querySelectorAll('*')].filter((e) => e.children.length === 0)
      .map((e) => T(e.getAttribute('title') || e.textContent)).filter(Boolean) : [];
    return { name: txt(q(x[0], 'b')), sub: txt(q(x[0], 'small')), absent: txt(x[1]), mark: txt(x[2]), missing: txt(x[3]), report: txt(x[4]), record: txt(x[5]), status: txt(x[7]), notes };
  }) : [];
  const at = fT('Assessment Date');
  const assess = at ? [...at.querySelectorAll('tbody tr')].map((r) => {
    const x = kids(r);
    return { name: txt(q(x[0], 'b')), cat: txt(q(x[0], 'small')), date: txt(x[1]), handed: txt(x[3]), avg: txt(x[5]) };
  }) : [];
  const ct = fT('Class Students');
  const classes = ct ? [...ct.querySelectorAll('tbody tr')].map((r) => kids(r).map(txt)) : [];
  const ht = tb.find((t) => head(t).startsWith('Student Grade'));
  let history = { labels: [], rows: {} };
  if (ht) {
    const ths = [...ht.querySelectorAll('thead th')].map(txt);
    const semIdx = ths.map((h, i) => (/^Grade \d+ · Sem \d/.test(h) ? i : -1)).filter((i) => i >= 0);
    history.labels = semIdx.map((i) => ths[i].match(/^Grade (\d+) · Sem (\d)/).slice(1).join('.'));
    [...ht.querySelectorAll('tbody tr')].forEach((r) => {
      const x = kids(r);
      const nm = txt(q(x[0], 'b')) || txt(x[0]);
      history.rows[norm(nm)] = semIdx.map((i) => { const m = txt(x[i]).match(/^(\d+(?:\.\d+)?)/); return m ? +m[1] : null; });
    });
  }
  const grab = (a, b) => { const i = full.indexOf(a); if (i < 0) return ''; const j = full.indexOf(b, i + a.length); return full.slice(i + a.length, j > 0 ? j : i + 1500); };
  const h1 = d.querySelector('h1,h2');
  return { title: txt(h1), head: grab('Course 360 —', 'Overview'), follow: grab('To follow up', 'Course record').trim(), tiles: grab('Course average', 'Students in this course').trim(), students, assess, classes, history };
}

function combine(id, p, g) {
  const cls = (p.head.match(/SMA (.*?) \d+ students/) || [])[1] || '';
  const amap = {};
  p.assess.forEach((a) => { amap[norm(a.name)] = a; });
  const A = g.heads.map((h) => { const a = amap[norm(h.name)] || {}; return [h.name, a.cat || '', a.date || '', a.handed || '', a.avg || '']; });
  const gb = {};
  Object.values(g.scores).forEach((v) => { gb[norm(v.name)] = v; });
  const S = p.students.map((s) => {
    const row = gb[norm(s.name)];
    const marks = g.heads.map((h) => {
      const x = row && row.s[h.id];
      if (!x || x[0] === '') return null;
      const n = Number(x[0]);
      return isNaN(n) ? x[0] : n;
    });
    const sub = s.sub.split(' · ');
    return [s.name, sub.length > 1 ? sub[0] : cls, sub[sub.length - 1], s.absent, s.mark, s.missing, s.report, s.record, s.status, s.notes.map((n) => n.replace(/\.\.\.$/, '…')), marks, 0, !!row, p.history.rows[norm(s.name)] || []];
  });
  return { id, subject: p.title, classes: cls, kkm: +((p.head.match(/KKM (\d+)/) || [])[1] || 75), lessons: (p.head.match(/(\d+) lessons \/ week/) || [])[1] || '', follow: p.follow, tiles: p.tiles, classRows: p.classes, histLabels: p.history.labels, A, S };
}

// Finds the Grade 11 and 12 courses in the "Go to another course" list of any Course 360 page.
async function discover(fetchText, seed = COURSES[0]) {
  const html = await fetchText(`/course/${seed}/360`);
  const ids = [];
  const re = /\/course\/(\d+)\/360"[^>]*>\s*(1[12]) /g;
  let m;
  while ((m = re.exec(html))) if (!ids.includes(+m[1])) ids.push(+m[1]);
  return ids.length ? ids : COURSES;
}

async function scrapeAll(fetchText, DOMParserImpl, ids) {
  if (!ids || !ids.length) ids = await discover(fetchText);
  return Promise.all(ids.map(async (id) => {
    const [h360, gjs] = await Promise.all([fetchText(`/course/${id}/360`), fetchText(`/course/${id}/gradebook/table`)]);
    return combine(id, parse360(h360, DOMParserImpl), parseGradebook(gjs));
  }));
}

if (typeof module !== 'undefined') module.exports = { scrapeAll, discover, parseGradebook, parse360, COURSES };
