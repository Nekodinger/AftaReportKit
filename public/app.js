'use strict';
/* Afta Report Kit · simple Course 360 dashboard with charts for report-day presentations */
let DB = null;
const UI = { q: '', cls: 'all', sort: null, thr: 80 };
const CHARTS = [];

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tc = s => /[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b\p{L}/gu, m => m.toUpperCase());
const nameOf = s => tc(String(s).replace(/\s+/g, ' ').trim());
const fmt = (n, d = 1) => n == null || isNaN(n) ? '—' : Number(n).toFixed(d);
const avg = a => { const v = a.filter(x => typeof x === 'number'); return v.length ? v.reduce((p, c) => p + c, 0) / v.length : null; };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 1800); }
function parseNum(s) { const m = String(s).match(/(-?[\d.]+)/); return m ? parseFloat(m[1]) : null; }
function parseAbs(s) { const m = String(s).match(/(\d+)%\s*(\d+)\/(\d+)/); return m ? { pct: +m[1], n: +m[2], of: +m[3] } : { pct: null, n: 0, of: 0 }; }
const shortA = n => n.replace(/EASE 2 STEAM Grade 11 \(\d{4}\/\d{4}\): Final Project Video/, 'EASE 2 Final Project Video').replace(/Progress Report Weekly #(\d)( \(Week \d+\))?/, 'Weekly Report #$1').replace(/Common Ass?ess?ment/i, 'Common Assessment');
const CAT_ID = { 'Homework': 'PR', 'Class Assignment': 'Tugas kelas', 'Project': 'Proyek', 'Common Assessment': 'Ujian (CA)', 'Participation': 'Partisipasi' };
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
function dateKey(s) { const m = String(s).match(/(\d+)\s+([A-Z][a-z]{2})/); return m ? MON[m[2]] * 100 + +m[1] : 9999; }
const COL = { green: '#1f9d63', amber: '#ee8c16', red: '#e0483d', dark: '#2b3142', brand: '#6d4fe0', brand2: '#b9a7f7', grey: '#c5cad6', teal: '#0f8b8d' };

/* ---------- model ---------- */
function build(raw) {
  const courses = raw.courses.map(c => {
    const isPhy = /Physics/.test(c.subject);
    const A = c.A.map((a, i) => {
      const targeted = /for \d+ students?/.test(a[1]);
      return { i, name: a[0], short: shortA(a[0]), cat: a[1].split(' · ')[0] || 'Lainnya', targeted, date: a[2], dk: dateKey(a[2]) };
    });
    const S = c.S.map((s, k) => {
      const marks = s[10];
      const tasks = A.map((a, i) => {
        const v = marks[i];
        let st;
        if (v === null || v === undefined || v === '') st = a.targeted ? 'na' : 'miss';
        else if (typeof v !== 'number') st = 'ok';
        else if (v < c.kkm) st = 'below';
        else if (v < 80) st = 'low';
        else st = 'ok';
        return { a, v, st };
      });
      const abs = parseAbs(s[3]);
      const report = parseNum(s[6]);
      const miss = tasks.filter(t => t.st === 'miss'), below = tasks.filter(t => t.st === 'below'), low = tasks.filter(t => t.st === 'low');
      return { k, name: nameOf(s[0]), raw: s[0], cls: s[1], nis: s[2], abs, present: abs.pct == null ? null : 100 - abs.pct, report, record: parseNum(s[7]),
        marks, tasks, miss, below, low, todo: [...miss, ...below, ...low], hist: s[13] || [] };
    });
    A.forEach(a => {
      a.avg = avg(S.map(s => s.marks[a.i]).filter(v => typeof v === 'number'));
      a.todo = S.filter(s => ['miss', 'below', 'low'].includes(s.tasks[a.i].st)).length;
    });
    return { id: c.id, subject: c.subject, isPhy, classes: c.classes, classList: [...new Set(S.map(s => s.cls))].sort(), kkm: c.kkm, A, S, histLabels: c.histLabels || [] };
  });
  courses.sort((a, b) => (a.isPhy - b.isPhy) || a.classes.localeCompare(b.classes) || a.subject.localeCompare(b.subject));
  return { meta: raw.meta || {}, courses };
}
const courseById = id => DB.courses.find(c => String(c.id) === String(id));
const shortSubj = c => c.isPhy ? c.subject.replace(' (Physics)', '').replace('Science', 'Physics') : 'STEAM';
const courseTitle = c => c.isPhy ? `${c.subject} · Kelas 12` : `STEAM · ${c.classes}`;
const badgeText = c => c.isPhy ? shortSubj(c) : c.classes;
const navLabel = c => c.isPhy ? shortSubj(c) + ' · 12' : c.classes;

/* ---------- charts ---------- */
function clearCharts() { while (CHARTS.length) { try { CHARTS.pop().destroy(); } catch (e) { } } }
function chart(id, cfg) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  Chart.defaults.font.family = 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
  Chart.defaults.color = '#566074';
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.responsive = true;
  CHARTS.push(new Chart(el, cfg));
}
const kkmLine = (kkm, n) => ({ type: 'line', label: `KKM ${kkm}`, data: Array(n).fill(kkm), borderColor: COL.red, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0, fill: false, order: 0 });
const yAxis = (min = 0) => ({ min, max: 100, ticks: { stepSize: 10 }, grid: { color: '#eef0f4' } });
const legendBottom = { position: 'bottom', labels: { boxWidth: 12, boxHeight: 12, usePointStyle: true, padding: 14 } };
const statusCounts = tasks => [tasks.filter(t => t.st === 'ok').length, tasks.filter(t => t.st === 'low').length, tasks.filter(t => t.st === 'below').length, tasks.filter(t => t.st === 'miss').length];
function doughnut(id, counts, kkm) {
  chart(id, { type: 'doughnut', data: { labels: ['80 ke atas', `${kkm}–79`, `Di bawah ${kkm}`, 'Belum ada nilai'], datasets: [{ data: counts, backgroundColor: [COL.green, COL.amber, COL.red, COL.dark], borderWidth: 2, borderColor: '#fff' }] },
    options: { cutout: '62%', plugins: { legend: legendBottom } } });
}

/* ---------- nav & top bar ---------- */
function renderNav(h) {
  const items = [['#/', 'Ringkasan'], ['#/rekap', 'Rekap tugas'], ...DB.courses.map(c => [`#/course/${c.id}`, navLabel(c)])];
  $('#nav').innerHTML = items.map(([href, t]) => `<a href="${href}" class="${(h === href || (href !== '#/' && h.startsWith(href)) || (href.startsWith('#/course/') && h.startsWith('#/siswa/' + href.split('/')[2] + '/'))) ? 'on' : ''}">${esc(t)}</a>`).join('');
}
function snapText() { try { return new Date(DB.meta.snapshot).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } }
function renderSnap() {
  const live = DB.meta.live;
  $('#snap').innerHTML = `<span class="dot ${live ? 'on' : ''}"></span>${live ? 'Live EduNav' : 'Data EduNav'} · ${esc(snapText())}`;
  $('#snap').title = DB.meta.liveError ? 'Live gagal: ' + DB.meta.liveError : '';
}

/* ---------- home ---------- */
function viewHome() {
  const all = DB.courses.flatMap(c => c.S.map(s => ({ c, s })));
  const allTasks = all.flatMap(x => x.s.tasks.filter(t => t.st !== 'na'));
  const cnt = statusCounts(allTasks);
  const card = c => {
    const rep = avg(c.S.map(s => s.report));
    const done = c.S.filter(s => !s.todo.length).length;
    const pres = avg(c.S.map(s => s.present));
    return `<a class="card cc" href="#/course/${c.id}">
      <div class="top"><div class="bd ${c.isPhy ? 'phy' : ''}">${esc(badgeText(c))}</div><div><div class="nm">${esc(courseTitle(c))}</div><div class="sub">${c.S.length} siswa · KKM ${c.kkm}</div></div></div>
      <div class="mini"><div><b>${fmt(rep)}</b><span>Rata-rata rapor</span></div><div><b>${pres == null ? '—' : Math.round(pres) + '%'}</b><span>Kehadiran</span></div><div><b>${done}/${c.S.length}</b><span>Tugas tuntas</span></div></div>
    </a>`;
  };
  setTimeout(() => {
    chart('chHome', { type: 'bar', data: { labels: DB.courses.map(navLabel), datasets: [{ label: 'Rata-rata rapor', data: DB.courses.map(c => +fmt(avg(c.S.map(s => s.report)))), backgroundColor: DB.courses.map(c => c.isPhy ? COL.teal : COL.brand), borderRadius: 8, maxBarThickness: 46 }, kkmLine(75, DB.courses.length)] },
      options: { plugins: { legend: { display: false } }, scales: { y: yAxis(50) } } });
    doughnut('chHomeTasks', cnt, 75);
  });
  return `
  <div class="hero"><div class="badge">11 · 12</div>
    <div class="t"><div class="k">Semester 1 · 2026/2027</div><h1>Insight siswa &amp; rekap tugas</h1>
    <div class="chips"><span class="chip"><b>${DB.courses.length}</b> course</span><span class="chip"><b>${all.length}</b> siswa</span><span class="chip">STEAM 11 · Physics 12</span></div></div></div>
  <div class="grid g4" style="margin-top:16px">
    <div class="tile"><div class="l">Rata-rata rapor</div><div class="v">${fmt(avg(all.map(x => x.s.report)))}</div></div>
    <div class="tile"><div class="l">Kehadiran rata-rata</div><div class="v">${Math.round(avg(all.map(x => x.s.present)) || 0)}%</div></div>
    <div class="tile green"><div class="l">Siswa tuntas semua tugas</div><div class="v">${all.filter(x => !x.s.todo.length).length}<small>/${all.length}</small></div></div>
    <div class="tile red"><div class="l">Tugas belum ada nilai</div><div class="v">${cnt[3]}</div></div>
  </div>
  <div class="grid g2b" style="margin-top:16px">
    <div class="card"><h3>Rata-rata nilai rapor per kelas</h3><div class="cv"><canvas id="chHome"></canvas></div></div>
    <div class="card"><h3>Status semua nilai tugas</h3><div class="cv sm"><canvas id="chHomeTasks"></canvas></div></div>
  </div>
  <div class="sec">STEAM kelas 11</div><div class="grid g3">${DB.courses.filter(c => !c.isPhy).map(card).join('')}</div>
  <div class="sec">Physics kelas 12</div><div class="grid g3">${DB.courses.filter(c => c.isPhy).map(card).join('')}</div>`;
}

/* ---------- course ---------- */
function viewCourse(c, tab) {
  tab = tab || 'overview';
  const tabs = [['overview', 'Ringkasan'], ['students', 'Siswa'], ['tasks', 'Peta nilai'], ['recap', 'Rekap tugas']];
  const head = `
  <div class="hero"><div class="badge ${c.isPhy ? 'phy' : ''}">${esc(badgeText(c))}</div>
    <div class="t"><div class="k">Course 360 · Semester 1 2026/2027</div><h1>${esc(c.isPhy ? c.subject : 'STEAM')}</h1>
    <div class="chips"><span class="chip">${esc(c.classes)}</span><span class="chip"><b>${c.S.length}</b> siswa</span><span class="chip">KKM <b>${c.kkm}</b></span></div></div>
    <div class="noprint"><button class="btn" onclick="window.print()">Cetak</button></div></div>
  <div class="tabs">${tabs.map(([k, t]) => `<a href="#/course/${c.id}/${k}" class="${tab === k ? 'on' : ''}">${t}</a>`).join('')}</div>`;
  if (tab === 'students') return head + `<div class="card">${studentTable(c)}</div>`;
  if (tab === 'tasks') return head + `<div class="card">${heatmap(c)}</div>`;
  if (tab === 'recap') return head + recapBlock([c]);

  const rep = avg(c.S.map(s => s.report));
  const tasks = c.S.flatMap(s => s.tasks.filter(t => t.st !== 'na'));
  const cnt = statusCounts(tasks);
  const A = [...c.A].filter(a => a.avg != null && !a.targeted).sort((x, y) => x.dk - y.dk);
  const bins = [0, 0, 0, 0]; c.S.forEach(s => { const v = s.report; if (v == null) return; bins[v < c.kkm ? 0 : v < 85 ? 1 : v < 90 ? 2 : 3]++; });
  const attention = [...c.S].filter(s => s.todo.length).sort((a, b) => (b.miss.length * 3 + b.below.length * 2 + b.low.length) - (a.miss.length * 3 + a.below.length * 2 + a.low.length)).slice(0, 6);
  setTimeout(() => {
    chart('chDist', { type: 'bar', data: { labels: [`< ${c.kkm}`, `${c.kkm}–84`, '85–89', '90+'], datasets: [{ label: 'Siswa', data: bins, backgroundColor: [COL.red, COL.amber, COL.brand2, COL.green], borderRadius: 8, maxBarThickness: 60 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#eef0f4' } } } } });
    doughnut('chTasks', cnt, c.kkm);
    chart('chAssess', { type: 'line', data: { labels: A.map(a => a.short), datasets: [{ label: 'Rata-rata kelas', data: A.map(a => +fmt(a.avg)), borderColor: c.isPhy ? COL.teal : COL.brand, backgroundColor: c.isPhy ? COL.teal : COL.brand, tension: .3, pointRadius: 4 }, kkmLine(c.kkm, A.length)] },
      options: { plugins: { legend: legendBottom }, scales: { y: yAxis(Math.max(0, Math.floor(Math.min(...A.map(a => a.avg), c.kkm) / 10) * 10 - 10)), x: { ticks: { display: A.length <= 20, maxRotation: 60, minRotation: 40, autoSkip: false, font: { size: 10 } } } } } });
  });
  return head + `
  <div class="grid g4">
    <div class="tile"><div class="l">Rata-rata rapor</div><div class="v">${fmt(rep)}</div><div class="s">${c.S.filter(s => s.report != null && s.report < c.kkm).length} siswa di bawah KKM</div></div>
    <div class="tile"><div class="l">Kehadiran</div><div class="v">${Math.round(avg(c.S.map(s => s.present)) || 0)}%</div></div>
    <div class="tile green"><div class="l">Tuntas semua tugas</div><div class="v">${c.S.filter(s => !s.todo.length).length}<small>/${c.S.length}</small></div></div>
    <div class="tile red"><div class="l">Belum ada nilai</div><div class="v">${cnt[3]}</div><div class="s">nilai tugas</div></div>
  </div>
  <div class="grid g2b" style="margin-top:16px">
    <div class="card"><h3>Sebaran nilai rapor</h3><div class="cv"><canvas id="chDist"></canvas></div></div>
    <div class="card"><h3>Status nilai tugas</h3><div class="cv sm"><canvas id="chTasks"></canvas></div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>Rata-rata kelas per tugas</h3><div class="cv tall"><canvas id="chAssess"></canvas></div></div>
  <div class="card" style="margin-top:16px"><h3>Perlu perhatian<a class="more" href="#/course/${c.id}/recap">Rekap lengkap →</a></h3>
    ${attention.length ? attention.map(s => `<a class="todo" href="#/siswa/${c.id}/${s.k}"><div><div class="nm">${esc(s.name)}</div><div class="sub">${esc(s.cls)}</div></div><span class="b ${s.miss.length || s.below.length ? 't-red' : 't-amber'}">${s.todo.length} tugas</span></a>`).join('') : '<div class="muted">Semua siswa sudah tuntas.</div>'}
  </div>`;
}

function studentTable(c) {
  let S = c.S;
  if (UI.cls !== 'all') S = S.filter(s => s.cls === UI.cls);
  if (UI.q) S = S.filter(s => s.name.toLowerCase().includes(UI.q.toLowerCase()));
  if (UI.sort) { const [k, d] = UI.sort; const key = s => ({ name: s.name, present: s.present ?? -1, report: s.report ?? -1, todo: s.miss.length * 100 + s.todo.length })[k]; S = [...S].sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * d; }); }
  const th = (k, t, cls = '') => `<th data-sort="${k}" class="${cls}">${t}${UI.sort && UI.sort[0] === k ? (UI.sort[1] > 0 ? ' ↑' : ' ↓') : ''}</th>`;
  return `<div class="tbar">${classSelect(c.classList)}<input class="search" placeholder="Cari nama siswa" value="${esc(UI.q)}" data-q></div>
  <div class="tw"><table><thead><tr>${th('name', 'Siswa')}${th('present', 'Kehadiran', 'num')}${th('report', 'Nilai rapor', 'num')}${th('todo', 'Tugas &lt;80', 'num')}</tr></thead><tbody>
  ${S.map(s => `<tr class="row" data-go="#/siswa/${c.id}/${s.k}"><td><div class="nm">${esc(s.name)}</div><div class="sub">${esc(s.cls)}</div></td>
    <td class="num">${s.present == null ? '—' : `<span class="b ${s.present < 90 ? 't-red' : s.present < 95 ? 't-amber' : 't-green'}">${s.present}%</span>`}</td>
    <td class="num">${markBadge(s.report, c.kkm)}</td>
    <td class="num">${s.todo.length ? `<span class="b ${s.miss.length || s.below.length ? 't-red' : 't-amber'}">${s.todo.length}</span>` : '<span class="b t-green">✓</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Tidak ada siswa yang cocok.</td></tr>'}
  </tbody></table></div>`;
}
const markBadge = (v, kkm) => v == null ? '<span class="muted">—</span>' : `<span class="b ${v < kkm ? 't-red' : v < 80 ? 't-amber' : 't-green'}">${fmt(v)}</span>`;
const classSelect = list => list.length > 1 ? `<select class="search" data-cls>${['all', ...list].map(k => `<option value="${esc(k)}" ${UI.cls === k ? 'selected' : ''}>${k === 'all' ? 'Semua kelas' : esc(k)}</option>`).join('')}</select>` : '';

const cellHtml = t => t.st === 'na' ? '<span class="cell c-na">·</span>' : t.st === 'miss' ? '<span class="cell c-miss">–</span>' : `<span class="cell c-${t.st}">${esc(typeof t.v === 'number' ? Math.round(t.v) : t.v)}</span>`;
function heatmap(c) {
  let S = c.S; if (UI.cls !== 'all') S = S.filter(s => s.cls === UI.cls);
  return `<div class="tbar">${classSelect(c.classList)}</div>
  <div class="tw hm"><table><thead><tr><th class="sticky">Siswa</th>${c.A.map(a => `<th class="v" title="${esc(a.name)}">${esc(a.short)}</th>`).join('')}</tr></thead><tbody>
  ${S.map(s => `<tr><td class="sticky"><a href="#/siswa/${c.id}/${s.k}" class="nm">${esc(s.name)}</a></td>${s.tasks.map(t => `<td class="c">${cellHtml(t)}</td>`).join('')}</tr>`).join('')}
  </tbody></table></div>
  <div class="legend"><span><i class="c-ok"></i>80+</span><span><i class="c-low"></i>${c.kkm}–79</span><span><i class="c-below"></i>&lt; ${c.kkm}</span><span><i class="c-miss"></i>Belum ada nilai</span></div>`;
}

/* ---------- recap ---------- */
function recapBlock(courses) {
  const rows = [];
  courses.forEach(c => c.S.forEach(s => {
    if (UI.cls !== 'all' && s.cls !== UI.cls) return;
    if (UI.q && !s.name.toLowerCase().includes(UI.q.toLowerCase())) return;
    const items = s.tasks.filter(t => t.st === 'miss' || (typeof t.v === 'number' && t.v < UI.thr));
    if (items.length) rows.push({ c, s, items });
  }));
  rows.sort((a, b) => a.s.cls.localeCompare(b.s.cls) || b.items.length - a.items.length || a.s.name.localeCompare(b.s.name));
  const classes = [...new Set(courses.flatMap(c => c.S.map(s => s.cls)))].sort();
  return `<div class="card">
    <div class="tbar">${[80, 75].map(v => `<button class="pill ${UI.thr === v ? 'on' : ''}" data-thr="${v}">${v === 80 ? 'Di bawah 80' : 'Di bawah KKM'}</button>`).join('')}
      ${classSelect(classes)}<input class="search" placeholder="Cari nama siswa" value="${esc(UI.q)}" data-q><button class="btn noprint" data-copyall>Salin semua</button></div>
    <div class="muted" style="margin-bottom:10px"><b>${rows.length}</b> siswa · <b>${rows.reduce((p, r) => p + r.items.length, 0)}</b> tugas</div>
    <div class="grid g2">${rows.map(r => `<div class="rc"><div class="h"><a href="#/siswa/${r.c.id}/${r.s.k}" class="nm">${esc(r.s.name)}</a><span class="sub">${esc(r.s.cls)}${courses.length > 1 ? ' · ' + esc(shortSubj(r.c)) : ''}</span><button class="btn sm noprint" data-copy="${r.c.id}:${r.s.k}">Salin</button></div>
      <div class="chipsx">${r.items.map(t => `<span class="tk ${t.st}">${esc(t.a.short)} <b>${t.st === 'miss' ? '–' : Math.round(t.v)}</b></span>`).join('')}</div></div>`).join('') || '<div class="muted">Tidak ada tugas yang perlu ditindaklanjuti.</div>'}</div>
  </div>`;
}
function chatText(c, s) {
  const items = s.tasks.filter(t => t.st === 'miss' || (typeof t.v === 'number' && t.v < UI.thr));
  return `Hi ${s.name.split(' ')[0]}, here are the ${c.isPhy ? c.subject : 'STEAM'} assignments that still need your attention:\n` + items.map(t => `- ${t.a.short}${t.st === 'miss' ? ' (no score yet)' : ' (' + Math.round(t.v) + ')'}`).join('\n') + `\n\nPlease complete or improve them in early January. Thank you!`;
}
function viewRecap() {
  return `<div class="hero"><div class="badge">Rekap</div><div class="t"><div class="k">Semua kelas 11 dan 12</div><h1>Tugas belum tuntas</h1></div><div class="noprint"><button class="btn" onclick="window.print()">Cetak</button></div></div><div style="height:14px"></div>` + recapBlock(DB.courses);
}

/* ---------- student page (for parents) ---------- */
function viewStudent(c, k) {
  const s = c.S[k];
  if (!s) return '<div class="card">Siswa tidak ditemukan.</div>';
  const list = (UI.cls !== 'all' ? c.S.filter(x => x.cls === UI.cls) : c.S).slice().sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
  const pos = list.indexOf(s);
  const prev = list[(pos - 1 + list.length) % list.length], next = list[(pos + 1) % list.length];
  const done = s.tasks.filter(t => t.st !== 'na');
  const finished = done.filter(t => t.st !== 'miss').length;
  const classAvg = avg(c.S.map(x => x.report));
  // per category: student vs class
  const cats = [...new Set(c.A.map(a => a.cat))];
  const catMine = cats.map(cat => avg(s.tasks.filter(t => t.a.cat === cat).map(t => t.v)));
  const catClass = cats.map(cat => avg(c.S.flatMap(x => x.tasks.filter(t => t.a.cat === cat).map(t => t.v))));
  // timeline
  const tl = s.tasks.filter(t => typeof t.v === 'number').sort((a, b) => a.a.dk - b.a.dk);
  // history
  const hl = c.histLabels.map(l => { const [g, sm] = l.split('.'); return `Kls ${g} Sem ${sm}`; });
  const hv = s.hist.slice(0, hl.length);
  const hasHist = hv.some(v => v != null);
  const histLabels = [...hl, 'Sekarang'], histVals = [...hv, s.report];
  const ring = (v, max, color) => `<svg viewBox="0 0 36 36" class="ring"><circle cx="18" cy="18" r="15.9" fill="none" stroke="#eef0f4" stroke-width="3.2"/><circle cx="18" cy="18" r="15.9" fill="none" stroke="${color}" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="${Math.max(0, Math.min(100, v / max * 100))} 100" transform="rotate(-90 18 18)"/></svg>`;
  const repColor = s.report == null ? COL.grey : s.report < c.kkm ? COL.red : s.report < 80 ? COL.amber : COL.green;
  const presColor = s.present == null ? COL.grey : s.present < 90 ? COL.red : s.present < 95 ? COL.amber : COL.green;
  setTimeout(() => {
    if (hasHist) chart('chHist', { type: 'line', data: { labels: histLabels, datasets: [{ label: 'Nilai rapor', data: histVals, borderColor: COL.brand, backgroundColor: COL.brand, tension: .3, pointRadius: 6, pointHoverRadius: 8, spanGaps: true }, kkmLine(c.kkm, histLabels.length)] },
      options: { plugins: { legend: legendBottom }, scales: { y: yAxis(Math.max(0, Math.floor(Math.min(...histVals.filter(v => v != null), c.kkm) / 10) * 10 - 10)) } } });
    chart('chCat', { type: 'bar', data: { labels: cats.map(x => CAT_ID[x] || x), datasets: [{ label: s.name.split(' ')[0], data: catMine.map(v => v == null ? null : +fmt(v)), backgroundColor: c.isPhy ? COL.teal : COL.brand, borderRadius: 8, maxBarThickness: 38 }, { label: 'Rata-rata kelas', data: catClass.map(v => v == null ? null : +fmt(v)), backgroundColor: COL.grey, borderRadius: 8, maxBarThickness: 38 }] },
      options: { plugins: { legend: legendBottom }, scales: { y: yAxis(Math.max(0, Math.floor(Math.min(...catMine.filter(v => v != null), ...catClass.filter(v => v != null), c.kkm) / 10) * 10 - 10)) } } });
    chart('chTime', { type: 'line', data: { labels: tl.map(t => t.a.short), datasets: [{ label: 'Nilai tugas', data: tl.map(t => t.v), borderColor: c.isPhy ? COL.teal : COL.brand, backgroundColor: tl.map(t => t.st === 'ok' ? COL.green : t.st === 'low' ? COL.amber : COL.red), pointBackgroundColor: tl.map(t => t.st === 'ok' ? COL.green : t.st === 'low' ? COL.amber : COL.red), pointRadius: 5, tension: .25 }, kkmLine(c.kkm, tl.length)] },
      options: { plugins: { legend: { display: false } }, scales: { y: yAxis(Math.max(0, Math.floor(Math.min(...tl.map(t => t.v), c.kkm) / 10) * 10 - 10)), x: { ticks: { display: tl.length <= 20, maxRotation: 60, minRotation: 40, autoSkip: false, font: { size: 10 } } } } } });
    doughnut('chStatus', statusCounts(done), c.kkm);
  });
  return `
  <div class="phead">
    <a class="btn" href="#/course/${c.id}/students">← ${esc(navLabel(c))}</a>
    <div class="sp"></div>
    <a class="btn noprint" href="#/siswa/${c.id}/${prev.k}" title="Sebelumnya (←)">‹</a>
    <span class="muted">${pos + 1} / ${list.length}</span>
    <a class="btn noprint" href="#/siswa/${c.id}/${next.k}" title="Berikutnya (→)">›</a>
    <button class="btn noprint" data-full>⛶ Layar penuh</button>
  </div>
  <div class="hero student">
    <div class="av big">${esc(s.name.split(' ').slice(0, 2).map(w => w[0]).join(''))}</div>
    <div class="t"><div class="k">${esc(c.isPhy ? c.subject : 'STEAM')} · Semester 1 2026/2027</div><h1>${esc(s.name)}</h1><div class="chips"><span class="chip">${esc(s.cls)}</span><span class="chip">NIS ${esc(s.nis)}</span></div></div>
  </div>
  <div class="grid g3 kpis">
    <div class="kpi">${ring(s.report || 0, 100, repColor)}<div><div class="l">Nilai rapor</div><div class="v">${fmt(s.report)}</div><div class="s">KKM ${c.kkm} · rata-rata kelas ${fmt(classAvg)}</div></div></div>
    <div class="kpi">${ring(s.present || 0, 100, presColor)}<div><div class="l">Kehadiran di pelajaran ini</div><div class="v">${s.present == null ? '—' : s.present + '%'}</div><div class="s">${s.abs.of ? `${s.abs.of - s.abs.n} dari ${s.abs.of} pertemuan` : ''}</div></div></div>
    <div class="kpi">${ring(finished, done.length || 1, finished === done.length ? COL.green : COL.amber)}<div><div class="l">Tugas sudah dinilai</div><div class="v">${finished}<small>/${done.length}</small></div><div class="s">${s.todo.length ? s.todo.length + ' tugas perlu ditingkatkan' : 'Semua tugas tuntas'}</div></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    ${hasHist ? `<div class="card"><h3>Perkembangan nilai rapor</h3><div class="cv"><canvas id="chHist"></canvas></div></div>` : ''}
    <div class="card"><h3>Nilai per jenis tugas</h3><div class="cv"><canvas id="chCat"></canvas></div></div>
    ${hasHist ? '' : `<div class="card"><h3>Status tugas</h3><div class="cv sm"><canvas id="chStatus"></canvas></div></div>`}
  </div>
  <div class="grid g2b" style="margin-top:16px">
    <div class="card"><h3>Nilai tugas sepanjang semester</h3><div class="cv"><canvas id="chTime"></canvas></div></div>
    ${hasHist ? `<div class="card"><h3>Status tugas</h3><div class="cv sm"><canvas id="chStatus"></canvas></div></div>` : `<div class="card"><h3>Yang perlu ditingkatkan</h3>${todoList(s)}</div>`}
  </div>
  ${hasHist ? `<div class="card" style="margin-top:16px"><h3>Yang perlu ditingkatkan</h3>${todoList(s)}</div>` : ''}`;
}
const todoList = s => s.todo.length ? `<div class="chipsx">${s.todo.map(t => `<span class="tk ${t.st}">${esc(t.a.short)} <b>${t.st === 'miss' ? 'belum ada nilai' : Math.round(t.v)}</b></span>`).join('')}</div>` : '<div class="good">Semua tugas sudah bernilai 80 ke atas. 🎉</div>';

/* ---------- router ---------- */
function route() {
  clearCharts();
  const h = location.hash || '#/';
  renderNav(h);
  let m, html;
  if ((m = h.match(/^#\/siswa\/(\d+)\/(\d+)/))) { const c = courseById(m[1]); html = c ? viewStudent(c, +m[2]) : ''; document.body.classList.add('present'); }
  else {
    document.body.classList.remove('present');
    if ((m = h.match(/^#\/course\/(\d+)(?:\/(\w+))?/))) { const c = courseById(m[1]); html = c ? viewCourse(c, m[2]) : '<div class="card">Course tidak ditemukan.</div>'; }
    else if (h.startsWith('#/rekap')) html = viewRecap();
    else html = viewHome();
  }
  $('#view').innerHTML = html;
}
let lastBase = '';
window.addEventListener('hashchange', () => {
  const base = (location.hash.match(/^#\/(course\/\d+|rekap|siswa\/\d+)?/) || [''])[0].replace('siswa', 'course');
  if (base !== lastBase) { UI.q = ''; UI.sort = null; if (!location.hash.startsWith('#/siswa') && !lastBase.startsWith('#/course')) UI.cls = 'all'; lastBase = base; }
  route(); window.scrollTo(0, 0);
});
document.addEventListener('click', e => {
  const t = e.target.closest('[data-go],[data-sort],[data-copy],[data-copyall],[data-thr],[data-full],[data-refresh]');
  if (!t) return;
  if (t.dataset.go) { location.hash = t.dataset.go; return; }
  if (t.dataset.thr) { UI.thr = +t.dataset.thr; return route(); }
  if (t.dataset.sort) { const k = t.dataset.sort; UI.sort = UI.sort && UI.sort[0] === k ? [k, -UI.sort[1]] : [k, k === 'name' ? 1 : -1]; return route(); }
  if (t.dataset.copy) { const [cid, k] = t.dataset.copy.split(':'); const c = courseById(cid); return copy(chatText(c, c.S[+k])); }
  if (t.dataset.copyall !== undefined) {
    return copy([...document.querySelectorAll('[data-copy]')].map(el => { const [cid, k] = el.dataset.copy.split(':'); const c = courseById(cid), s = c.S[+k]; return `${s.name} (${s.cls})\n` + chatText(c, s); }).join('\n\n---\n\n'));
  }
  if (t.dataset.full !== undefined) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); return; }
  if (t.dataset.refresh !== undefined) { load(true); }
});
document.addEventListener('input', e => { if (e.target.matches('[data-q]')) { UI.q = e.target.value; const p = e.target.selectionStart; route(); const el = $('[data-q]'); if (el) { el.focus(); el.setSelectionRange(p, p); } } });
document.addEventListener('change', e => { if (e.target.matches('[data-cls]')) { UI.cls = e.target.value; route(); } });
document.addEventListener('keydown', e => {
  if (!location.hash.startsWith('#/siswa/') || e.target.matches('input,select,textarea')) return;
  const nav = document.querySelectorAll('.phead a.btn[title]');
  if (e.key === 'ArrowLeft' && nav[0]) location.hash = nav[0].getAttribute('href');
  if (e.key === 'ArrowRight' && nav[1]) location.hash = nav[1].getAttribute('href');
});
function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Tersalin'), () => { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); toast('Tersalin'); }); }

/* ---------- boot ---------- */
async function load(refresh) {
  const btn = $('[data-refresh]'); if (btn) { btn.disabled = true; btn.classList.add('spin'); }
  if (!DB) $('#view').innerHTML = '<div class="loading">Mengambil data dari EduNav…</div>';
  const r = await fetch('/api/data' + (refresh ? '?refresh=1' : ''), { credentials: 'same-origin', cache: 'no-store' });
  if (btn) { btn.disabled = false; btn.classList.remove('spin'); }
  if (r.status === 401) { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#pw').focus(); return; }
  if (!r.ok) { const j = await r.json().catch(() => ({})); $('#app').classList.remove('hidden'); $('#login').classList.add('hidden'); $('#view').innerHTML = `<div class="card"><h3>Data tidak bisa dimuat</h3><p>${esc(j.error || r.status)}</p></div>`; return; }
  DB = build(await r.json());
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  renderSnap();
  if (refresh) toast('Data diperbarui');
  route();
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('#err').textContent = '';
  const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Memeriksa…';
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pw').value }) });
  btn.disabled = false; btn.textContent = 'Masuk';
  if (r.ok) { $('#pw').value = ''; load(false); } else { const j = await r.json().catch(() => ({})); $('#err').textContent = j.error || 'Gagal masuk.'; }
});
setInterval(() => { if (DB && DB.meta.live && document.visibilityState === 'visible' && !location.hash.startsWith('#/siswa/')) load(false); }, 5 * 60 * 1000);
load(false);
