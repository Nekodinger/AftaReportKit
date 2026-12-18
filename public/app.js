'use strict';
/* ---------- state ---------- */
let DB = null;              // {meta, courses}
const UI = {filter:'all', q:'', cls:'all', sort:null, thr:80};

/* ---------- helpers ---------- */
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tc = s => /[a-z]/.test(s) ? s : s.toLowerCase().replace(/\b\p{L}/gu, m => m.toUpperCase());
const nameOf = s => tc(String(s).replace(/\s+/g,' ').trim()).replace(/\b(Al|El|Lee)\b/g, m=>m);
const fmt = (n, d=1) => n==null || isNaN(n) ? '—' : Number(n).toFixed(d);
const avg = a => { const v = a.filter(x => typeof x === 'number'); return v.length ? v.reduce((p,c)=>p+c,0)/v.length : null; };
const pct = (a,b) => b ? Math.round(a/b*100) : 0;
function toast(t){ const d=document.createElement('div'); d.className='toast'; d.textContent=t; document.body.appendChild(d); setTimeout(()=>d.remove(),1800); }
function parseTrend(s){ const m = String(s).match(/(-?[\d.]+)\s*([▲▼])?\s*(\d+)?/); if(!m) return {v:null,t:0}; return {v:parseFloat(m[1]), t:m[2]? (m[2]==='▲'?1:-1)*(+m[3]||0):0}; }
function parseAbs(s){ const m = String(s).match(/(\d+)%\s*(\d+)\/(\d+)/); return m? {pct:+m[1], n:+m[2], of:+m[3]} : {pct:null,n:0,of:0}; }
function parseMissing(s){ const m = String(s).match(/(\d+)\/(\d+)(?:\s*\+(\d+) late)?/); return m? {miss:+m[1], of:+m[2], late:+(m[3]||0)} : {miss:0,of:0,late:0}; }
const shortA = n => n.replace(/EASE 2 STEAM Grade 11 \(2026\/2027\): Final Project Video/,'EASE 2 Final Project Video').replace(/Progress Report Weekly #(\d)( \(Week \d+\))?/,'Weekly Report #$1').replace(/Common Ass?ess?ment/i,'Common Assessment');

/* ---------- model ---------- */
function build(raw){
  const courses = raw.courses.map(c => {
    const isPhy = /Physics/.test(c.subject);
    const A = c.A.map((a,i) => {
      const parts = a[1].split(' · ');
      const targeted = /for \d+ students?/.test(a[1]);
      return {i, name:a[0], short:shortA(a[0]), cat:parts[0], online:/online/.test(a[1]), quiz:/LMS quiz/.test(a[1]), targeted, date:a[2], handed:a[3], avgEdu:a[4]};
    });
    const S = c.S.map((s,k) => {
      const marks = s[10];
      const tasks = A.map((a,i) => {
        const v = marks[i];
        let st;
        if (v === null || v === undefined || v === '') st = a.targeted ? 'na' : 'miss';
        else if (typeof v !== 'number') st = 'ok';
        else if (v < c.kkm) st = 'below';
        else if (v < 80) st = 'low';
        else st = 'ok';
        return {a, v, st};
      });
      const mark = parseTrend(s[4]), rec = parseTrend(s[7]);
      const abs = parseAbs(s[3]);
      const miss = tasks.filter(t=>t.st==='miss');
      const below = tasks.filter(t=>t.st==='below');
      const low = tasks.filter(t=>t.st==='low');
      const report = parseFloat(s[6]);
      return {k, name:nameOf(s[0]), raw:s[0], cls:s[1], nis:s[2], abs, mark, report:isNaN(report)?null:report, rec, edu:parseMissing(s[5]),
        status:s[8], notes:s[9], marks, tasks, miss, below, low, todo:[...miss,...below,...low], unpub:s[11]};
    });
    S.forEach(s => { s.workSt = (s.miss.length || s.below.length >= 2) ? 'red' : s.todo.length ? 'amber' : 'green'; });
    A.forEach(a => {
      const vals = S.map(s => s.marks[a.i]).filter(v => typeof v === 'number');
      a.avg = avg(vals); a.n = vals.length;
      a.miss = S.filter(s => s.tasks[a.i].st==='miss').length;
      a.below = S.filter(s => s.tasks[a.i].st==='below').length;
      a.low = S.filter(s => s.tasks[a.i].st==='low').length;
      a.applies = S.filter(s => s.tasks[a.i].st!=='na').length;
    });
    const tiles = c.tiles || '';
    const num = re => { const m = tiles.match(re); return m ? m : null; };
    const follow = String(c.follow||'').replace(/^\d+\s+/,'').split(/\s(?=\d+ (?:student\(s\)|handed-in|timetabled|mark\(s\)|past assessment)|"[^"]+" is missing|No category|Teaching journal)/).map(x=>x.trim()).filter(Boolean);
    return {id:c.id, subject:c.subject, isPhy, classes:c.classes, classList:[...new Set(S.map(s=>s.cls))].sort(), kkm:c.kkm, lessons:c.lessons, A, S, follow, tilesRaw:tiles,
      registers: num(/Registers taken (\d+)% (\d+ of \d+ lessons)/), attendance: num(/Attendance here (\d+)%/), late: num(/· (\d+) late/), toMark: num(/(\d+) waiting to be marked/), classRows:c.classRows,
      label: c.classes.split(' ').length>2 ? (isPhy? c.subject.replace(' (Physics)','') : c.subject) : c.classes};
  });
  courses.sort((a,b) => (a.isPhy - b.isPhy) || a.label.localeCompare(b.label));
  return {meta:raw.meta, courses};
}
const courseById = id => DB.courses.find(c => String(c.id) === String(id));
const courseTitle = c => c.isPhy ? `${c.subject} · Kelas 12` : `STEAM · ${c.classes}`;
const badgeText = c => c.isPhy ? c.subject.replace(' (Physics)','').replace('Science','Physics') : c.classes;

/* ---------- small renderers ---------- */
const statusPill = s => { const m={'At risk':['t-red','Perlu tindak lanjut'],'Watch':['t-amber','Pantau'],'On track':['t-green','Aman']}[s]||['t-grey',s]; return `<span class="st ${m[0]}">● ${esc(m[1])}</span>`; };
const workPill = s => { const m={red:['t-red','Banyak'],amber:['t-amber','Sedikit'],green:['t-green','Tuntas']}[s.workSt]; return `<span class="st ${m[0]}">${s.todo.length? s.todo.length+' tugas':'Tuntas'}</span>`; };
const markBadge = (v,kkm) => v==null? '<span class="muted">—</span>' : `<span class="b ${v<kkm?'t-red':v<80?'t-amber':'t-green'}">${fmt(v)}</span>`;
const absBadge = a => a.pct==null? '—' : `<span class="b ${a.pct>=10?'t-red':a.pct>=5?'t-amber':'t-green'}">${a.pct}%</span><div class="sub">${a.n}/${a.of}</div>`;
const trend = t => t>0? `<span class="up">▲${t}</span>` : t<0? `<span class="dn">▼${-t}</span>` : '';
const cellHtml = t => {
  if (t.st==='na') return '<span class="cell c-na">·</span>';
  if (t.st==='miss') return '<span class="cell c-miss" title="Kosong">–</span>';
  return `<span class="cell c-${t.st}">${esc(typeof t.v==='number'? Math.round(t.v): t.v)}</span>`;
};
const taskLine = t => `${esc(t.a.short)} <span class="b ${t.st==='miss'?'c-miss':t.st==='below'?'t-red':'t-amber'}" style="font-size:11.5px">${t.st==='miss'?'kosong':Math.round(t.v)}</span>`;

/* ---------- nav ---------- */
function renderNav(route){
  const items = [['#/','Ringkasan'],['#/rekap','Rekap tugas'],...DB.courses.map(c=>[`#/course/${c.id}`, c.isPhy? c.subject.replace(' (Physics)',' · 12') : c.classes])];
  $('#nav').innerHTML = items.map(([h,t]) => `<a href="${h}" class="${(route===h || (h!=='#/' && route.startsWith(h)))?'on':''}">${esc(t)}</a>`).join('');
}

/* ---------- views ---------- */
function viewHome(){
  const all = DB.courses.flatMap(c => c.S.map(s => ({c,s})));
  const totMiss = all.reduce((p,x)=>p+x.s.miss.length,0);
  const totBelow = all.reduce((p,x)=>p+x.s.below.length,0);
  const totLow = all.reduce((p,x)=>p+x.s.low.length,0);
  const clean = all.filter(x=>!x.s.todo.length).length;
  const g11 = DB.courses.filter(c=>!c.isPhy), g12 = DB.courses.filter(c=>c.isPhy);
  const worst = [...all].sort((a,b)=> (b.s.miss.length*3+b.s.below.length*2+b.s.low.length) - (a.s.miss.length*3+a.s.below.length*2+a.s.low.length)).slice(0,8);
  const lowReport = all.filter(x=>x.s.report!=null && x.s.report < x.c.kkm);
  const card = c => {
    const atr = c.S.filter(s=>s.status==='At risk').length, w=c.S.filter(s=>s.status==='Watch').length, ok=c.S.filter(s=>s.status==='On track').length;
    const rep = avg(c.S.map(s=>s.report)); const todo = c.S.filter(s=>s.todo.length).length;
    return `<a class="card cc" href="#/course/${c.id}">
      <div class="top"><div class="bd ${c.isPhy?'phy':''}">${esc(badgeText(c))}</div><div><div class="nm">${esc(courseTitle(c))}</div><div class="sub">${c.S.length} siswa · ${c.A.length} assessment · KKM ${c.kkm}</div></div></div>
      <div class="band" style="height:30px">${seg(atr,'red')}${seg(w,'amber')}${seg(ok,'green')}</div>
      <div class="mini"><div><b>${fmt(rep)}</b><span>Rata-rata rapor</span></div><div><b>${c.attendance?c.attendance[1]+'%':'—'}</b><span>Kehadiran</span></div><div><b>${todo}</b><span>Siswa punya tugas</span></div></div>
    </a>`;
    function seg(n,col){ return n? `<div class="bg-${col}" style="flex:${n};padding:4px 9px"><b style="font-size:14px">${n}</b></div>`:''; }
  };
  return `
  <div class="hero">
    <div class="badge">11 · 12</div>
    <div class="t"><div class="k">Course 360 — semua kelas yang Ms ajar · Semester 1 2026/2027</div><h1>Insight siswa &amp; rekap tugas</h1>
      <div class="chips"><span class="chip"><b>${DB.courses.length}</b> course</span><span class="chip"><b>${all.length}</b> siswa</span><span class="chip">STEAM kelas 11 · Physics kelas 12</span><span class="chip">Data EduNav ${esc(snapText())}</span></div></div>
  </div>
  <div class="grid g4" style="margin-top:16px">
    <div class="tile red"><div class="l">Tugas kosong</div><div class="v">${totMiss}</div><div class="s">belum ada nilai (belum dikumpulkan/dinilai)</div></div>
    <div class="tile amber"><div class="l">Di bawah KKM (75)</div><div class="v">${totBelow}</div><div class="s">nilai tugas</div></div>
    <div class="tile"><div class="l">75–79</div><div class="v">${totLow}</div><div class="s">nilai tugas, masih bisa diperbaiki</div></div>
    <div class="tile green"><div class="l">Siswa tuntas semua</div><div class="v">${clean}</div><div class="s">dari ${all.length} siswa, semua nilai ≥ 80</div></div>
  </div>
  <div class="sec">STEAM kelas 11</div>
  <div class="grid g3">${g11.map(card).join('')}</div>
  <div class="sec">Physics kelas 12</div>
  <div class="grid g3">${g12.map(card).join('')}</div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3><span class="ic">!</span>Paling banyak tugas belum tuntas</h3>
      <div class="tw"><table><thead><tr><th>Siswa</th><th>Course</th><th class="num">Kosong</th><th class="num">&lt;75</th><th class="num">75–79</th><th class="num">Rapor</th></tr></thead><tbody>
      ${worst.map(({c,s})=>`<tr class="row" data-open="${c.id}:${s.k}"><td><div class="nm">${esc(s.name)}</div><div class="sub">${esc(s.cls)}</div></td><td>${esc(c.isPhy?c.subject.replace(' (Physics)',''):'STEAM')}</td><td class="num">${s.miss.length||'·'}</td><td class="num">${s.below.length||'·'}</td><td class="num">${s.low.length||'·'}</td><td class="num">${markBadge(s.report,c.kkm)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="note">Urutan: tugas kosong dihitung paling berat, lalu nilai di bawah KKM, lalu 75–79. Klik nama untuk melihat insight siswa.</div>
    </div>
    <div class="card"><h3><span class="ic">i</span>Catatan cepat</h3>
      <div class="find"><div class="ic t-red">▼</div><div><b>${lowReport.length}</b> nilai rapor di bawah KKM: ${lowReport.map(x=>esc(x.s.name)+' ('+esc(x.c.isPhy?x.c.subject.replace(' (Physics)',''):x.s.cls)+')').join(', ')||'tidak ada'}.</div></div>
      ${DB.courses.map(c=>{ const a=[...c.A].filter(a=>a.avg!=null).sort((x,y)=>x.avg-y.avg)[0]; return a? `<div class="find"><div class="ic t-amber">≈</div><div><b>${esc(c.isPhy?c.subject.replace(' (Physics)',''):c.classes)}</b>: assessment terendah <b>${esc(a.short)}</b>, rata-rata ${fmt(a.avg)}.</div></div>`:''; }).join('')}
    </div>
  </div>`;
}

function snapText(){ try{ return new Date(DB.meta.snapshot).toLocaleString('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch{ return DB.meta.snapshot; } }

function viewCourse(c, tab){
  tab = tab || 'overview';
  const atr = c.S.filter(s=>s.status==='At risk').length, w=c.S.filter(s=>s.status==='Watch').length, ok=c.S.filter(s=>s.status==='On track').length;
  const rep = avg(c.S.map(s=>s.report));
  const belowKKM = c.S.filter(s=>s.report!=null && s.report<c.kkm).length;
  const absR = c.S.filter(s=>s.abs.pct>=10).length, absA = c.S.filter(s=>s.abs.pct>=5 && s.abs.pct<10).length, absG = c.S.length-absR-absA;
  const markR = c.S.filter(s=>(s.report??s.mark.v)<c.kkm).length, markA = c.S.filter(s=>{const v=s.report??s.mark.v; return v>=c.kkm && v<c.kkm+5;}).length, markG=c.S.length-markR-markA;
  const workR = c.S.filter(s=>s.workSt==='red').length, workA=c.S.filter(s=>s.workSt==='amber').length, workG=c.S.length-workR-workA;
  const totalTasks = c.S.reduce((p,s)=>p+s.tasks.filter(t=>t.st!=='na').length,0);
  const missT = c.S.reduce((p,s)=>p+s.miss.length,0);
  const lowT = c.S.reduce((p,s)=>p+s.below.length+s.low.length,0);
  const weakA = [...c.A].filter(a=>a.avg!=null).sort((x,y)=>x.avg-y.avg).slice(0,3);
  const tabs = [['overview','Ringkasan'],['students','Siswa'],['tasks','Peta nilai'],['assess','Assessment'],['recap','Rekap tugas']];
  const head = `
  <div class="hero">
    <div class="badge ${c.isPhy?'phy':''}">${esc(badgeText(c))}</div>
    <div class="t"><div class="k">Course 360 — status &amp; tindak lanjut · Semester 1 2026/2027</div>
      <h1>${esc(c.isPhy? c.subject : 'STEAM')}</h1>
      <div class="chips"><span class="chip">SMA</span><span class="chip">${esc(c.classes)}</span><span class="chip"><b>${c.S.length}</b> siswa</span><span class="chip"><b>${esc(c.lessons)}</b> jp / minggu</span><span class="chip">KKM <b>${c.kkm}</b></span><span class="chip">${c.A.length} assessment</span></div></div>
    <div class="noprint" style="display:flex;gap:8px"><button class="btn" onclick="window.print()">Cetak</button></div>
  </div>
  <div class="nav" style="background:transparent;border:0;margin:12px 0 4px"><div class="in" style="padding:0">${tabs.map(([k,t])=>`<a href="#/course/${c.id}/${k}" class="${tab===k?'on':''}">${t}</a>`).join('')}</div></div>`;

  if (tab==='overview') return head + `
  <div class="grid g2">
    <div class="grid" style="gap:16px">
      <div class="card"><h3><span class="ic">◎</span>Status course <span class="st ${atr? 't-red':'t-green'}" style="margin-left:auto">${atr} dari ${c.S.length} perlu tindak lanjut</span></h3>
        <div class="band">${atr?`<div class="bg-red" style="flex:${atr}"><b>${atr}</b><span>Perlu tindak lanjut</span></div>`:''}${w?`<div class="bg-amber" style="flex:${w}"><b>${w}</b><span>Pantau</span></div>`:''}${ok?`<div class="bg-green" style="flex:${ok}"><b>${ok}</b><span>Aman</span></div>`:''}</div>
        <div class="grid g4" style="margin-top:14px">
          ${triTile('A','Kehadiran di course',absR,absA,absG,'absen 10%+ / 5–10% / di bawah 5%')}
          ${triTile('C','Nilai rapor',markR,markA,markG,'di bawah KKM / ≤5 di atas KKM / lebih tinggi')}
          ${triTile('E','Tugas',workR,workA,workG,'ada yang kosong atau ≥2 di bawah KKM / ada 75–79 / tuntas')}
          <div class="tile"><div class="l">Nilai rapor</div><div class="v">${fmt(rep)}</div><div class="s">${belowKKM} dari ${c.S.length} di bawah KKM</div></div>
        </div>
        <div class="sec" style="margin-top:16px">Temuan</div>
        ${findings(c, {missT, lowT, totalTasks, weakA, absR})}
        <div class="note">Status A, C, E dihitung dari data course ini saja. Status warna di pita atas diambil langsung dari EduNav Course 360 (kehadiran, nilai, dan tugas). Kolom "Tugas" memakai ambang 80, sama seperti pesan rapor yang sudah dikirim ke siswa.</div>
      </div>
      <div class="grid g5">
        <div class="tile"><div class="l">Rata-rata rapor</div><div class="v">${fmt(rep)}</div><div class="s">${belowKKM} di bawah KKM</div></div>
        <div class="tile"><div class="l">Kehadiran</div><div class="v">${c.attendance?c.attendance[1]+'%':'—'}</div><div class="s">${absR} kronis · ${absA} pantau</div></div>
        <div class="tile"><div class="l">Tugas terisi</div><div class="v">${pct(totalTasks-missT,totalTasks)}%</div><div class="s">${missT} kosong · ${c.late?c.late[1]:0} terlambat</div></div>
        <div class="tile"><div class="l">Nilai &lt; 80</div><div class="v">${lowT}</div><div class="s">dari ${totalTasks} nilai</div></div>
        <div class="tile"><div class="l">Absen diisi</div><div class="v">${c.registers?c.registers[1]+'%':'—'}</div><div class="s">${c.registers?esc(c.registers[2].replace('of','dari').replace('lessons','pertemuan')):''}</div></div>
      </div>
      <div class="card"><h3><span class="ic">👥</span>Siswa di course ini<a class="muted" style="margin-left:auto" href="#/course/${c.id}/students">Lihat tabel lengkap →</a></h3>${studentTable(c, true)}</div>
    </div>
    <div class="grid" style="gap:16px;align-content:start">
      <div class="card"><h3><span class="ic">🔔</span>Perlu ditindaklanjuti</h3><ul class="follow">${c.follow.map(f=>`<li>${esc(translateFollow(f))}</li>`).join('')}</ul><div class="muted">Dari EduNav Course 360.</div></div>
      ${c.classRows && c.classRows.length? `<div class="card"><h3><span class="ic">≡</span>Per kelas</h3><div class="tw"><table><thead><tr><th>Kelas</th><th class="num">Siswa</th><th class="num">Nilai</th><th class="num">&lt;KKM</th><th class="num">Hadir</th></tr></thead><tbody>${c.classRows.map(r=>`<tr><td>${esc(r[0])}</td><td class="num">${esc(r[1])}</td><td class="num">${esc(r[2])}</td><td class="num">${esc(r[3])}</td><td class="num">${esc(r[4])}</td></tr>`).join('')}</tbody></table></div></div>`:''}
      <div class="card"><h3><span class="ic">▤</span>Assessment terlemah</h3>${weakA.map(a=>`<div class="todo"><div><div class="nm">${esc(a.short)}</div><div class="sub">${esc(a.cat)} · ${esc(a.date)}</div></div><div class="num">${markBadge(a.avg,c.kkm)}<div class="sub">${a.below+a.low} siswa &lt;80</div></div></div>`).join('')}</div>
      <div class="card"><h3><span class="ic">⇅</span>Sebaran nilai rapor</h3>${spread(c)}</div>
    </div>
  </div>`;

  if (tab==='students') return head + `<div class="card">${studentTable(c,false)}</div>`;
  if (tab==='tasks') return head + `<div class="card">${heatmap(c)}</div>`;
  if (tab==='assess') return head + `<div class="card">${assessTable(c)}</div>`;
  if (tab==='recap') return head + recapBlock([c]);
}

function triTile(k,label,r,a,g,cap){
  const cls = r? 'red' : a? 'amber':'green';
  return `<div class="tile ${cls}"><div class="l"><span class="b t-grey" style="font-size:11px">${k}</span>${esc(label)}</div><div class="tri"><span class="t-red">${r}</span><span class="t-amber">${a}</span><span class="t-green">${g}</span></div><div class="s">${esc(cap)}</div></div>`;
}

function translateFollow(f){
  return f
    .replace(/(\d+) student\(s\) need follow-up in this course:/,'$1 siswa perlu tindak lanjut di course ini:')
    .replace(/(\d+) handed-in assignment\(s\) waiting to be marked, the oldest for (\d+) day\(s\)/,'$1 tugas yang dikumpulkan belum dinilai, paling lama $2 hari')
    .replace(/(\d+) student message\(s\) on assessments without a reply for 2\+ days:/,'$1 pesan siswa di assessment belum dibalas 2+ hari:')
    .replace(/(\d+) timetabled lesson\(s\) in the last 14 days have no register/,'$1 pertemuan dalam 14 hari terakhir belum diabsen')
    .replace(/Teaching journal filled for (\d+)% of lessons held/,'Jurnal mengajar baru terisi $1% dari pertemuan')
    .replace(/(\d+) student\(s\) miss this course's lessons more than school days:/,'$1 siswa lebih sering absen di course ini daripada absen sekolah:')
    .replace(/(\d+) mark\(s\) in (\d+) assessment\(s\) are not published to students and parents yet/,'$1 nilai di $2 assessment belum dipublish ke siswa dan orang tua')
    .replace(/No category percentages set in the gradebook: the gradebook total stays empty until they are/,'Persentase kategori di gradebook belum diatur, jadi total gradebook masih kosong')
    .replace(/(\d+) student\(s\) to keep an eye on/,'$1 siswa perlu dipantau')
    .replace(/(\d+) past assessment\(s\) have no marks yet/,'$1 assessment yang sudah lewat belum ada nilainya')
    .replace(/"([^"]+)" is missing from (\d+) student\(s\) past the deadline/,'"$1" belum dikumpulkan $2 siswa padahal sudah lewat tenggat')
    .replace(/(\d+) student\(s\) were below KKM in Grade 10 & 11 and still are:/,'$1 siswa di bawah KKM sejak kelas 10 dan 11 dan masih di bawah KKM:')
    .replace(/ and (\d+) more/,' dan $1 lainnya');
}

function findings(c, o){
  const f = [];
  const chronic = c.S.filter(s=>s.abs.pct>=20).sort((a,b)=>b.abs.pct-a.abs.pct);
  f.push(['t-blue','▦', `Rata-rata nilai rapor ${fmt(avg(c.S.map(s=>s.report)))}; tertinggi ${esc(c.S.reduce((a,b)=>(b.report??0)>(a.report??0)?b:a).name)} (${fmt(Math.max(...c.S.map(s=>s.report??0)))}).`]);
  if (o.missT) f.push(['t-red','–', `${o.missT} nilai tugas masih kosong, dimiliki ${c.S.filter(s=>s.miss.length).length} siswa.`]);
  f.push(['t-amber','!', `${o.lowT} dari ${o.totalTasks} nilai tugas di bawah 80 (${pct(o.lowT,o.totalTasks)}%). ${c.S.filter(s=>!s.todo.length).length} siswa sudah tuntas semua.`]);
  if (o.weakA[0]) f.push(['t-amber','≈', `Assessment terlemah: ${esc(o.weakA.map(a=>a.short+' ('+fmt(a.avg)+')').join(', '))}.`]);
  if (chronic.length) f.push(['t-red','⌂', `${chronic.length} siswa absen 20%+ di course ini, terbanyak ${esc(chronic.slice(0,3).map(s=>s.name+' '+s.abs.pct+'%').join(', '))}.`]);
  const down = c.S.filter(s=>s.report!=null && s.rec.v!=null && s.report - s.rec.v <= -5);
  if (down.length) f.push(['t-red','▼', `${down.length} siswa turun 5+ poin dari rata-rata rapor sebelumnya: ${esc(down.slice(0,4).map(s=>s.name).join(', '))}${down.length>4?' dan lainnya':''}.`]);
  return f.map(([cl,ic,t])=>`<div class="find"><div class="ic ${cl}">${ic}</div><div>${t}</div></div>`).join('');
}

function spread(c){
  const b=[0,0,0,0]; c.S.forEach(s=>{const v=s.report; if(v==null) return; b[v<65?0:v<75?1:v<85?2:3]++;});
  const lab=['< 65','65–75','75–85','85+'], col=['var(--red)','var(--amber)','#8f6cf0','var(--green)'], mx=Math.max(...b,1);
  return `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;align-items:end;height:120px">${b.map((n,i)=>`<div style="text-align:center"><div style="font-weight:700">${n}</div><div style="height:${8+80*n/mx}px;background:${col[i]};border-radius:6px 6px 0 0;opacity:.85"></div><div class="sub">${lab[i]}</div></div>`).join('')}</div>`;
}

function studentTable(c, compact){
  let S = c.S.filter(s => UI.filter==='all' || (UI.filter==='todo' ? s.todo.length : UI.filter==='miss' ? s.miss.length : s.status===UI.filter));
  if (UI.cls!=='all') S = S.filter(s=>s.cls===UI.cls);
  if (UI.q) S = S.filter(s=>s.name.toLowerCase().includes(UI.q.toLowerCase()));
  S = sortRows(S);
  const cnt = k => c.S.filter(s=>s.status===k).length;
  const bar = `<div class="tbar">
    ${pill('all','Semua',c.S.length)}${pill('At risk','Perlu tindak lanjut',cnt('At risk'),'var(--red)')}${pill('Watch','Pantau',cnt('Watch'),'var(--amber)')}${pill('On track','Aman',cnt('On track'),'var(--green)')}${pill('todo','Ada tugas',c.S.filter(s=>s.todo.length).length,'#2b3142')}
    ${c.classList.length>1?`<select class="search" data-cls>${['all',...c.classList].map(k=>`<option value="${esc(k)}" ${UI.cls===k?'selected':''}>${k==='all'?'Semua kelas':esc(k)}</option>`).join('')}</select>`:''}
    <input class="search" placeholder="Cari nama siswa" value="${esc(UI.q)}" data-q>
  </div>`;
  const th = (k,t,cls='') => `<th data-sort="${k}" class="${cls}">${t}${UI.sort&&UI.sort[0]===k?(UI.sort[1]>0?' ↑':' ↓'):''}</th>`;
  return bar + `<div class="tw"><table><thead><tr>${th('name','Siswa')}${th('abs','Absen','num')}${th('mark','Nilai berjalan','num')}${th('report','Rapor','num')}${th('rec','Rekor','num')}${th('todo','Tugas <80','num')}${th('status','Status')}${compact?'':'<th>Catatan</th>'}</tr></thead><tbody>
  ${S.map(s=>`<tr class="row" data-open="${c.id}:${s.k}"><td><div class="nm">${esc(s.name)}</div><div class="sub">${esc(s.cls)} · ${esc(s.nis)}</div></td>
    <td class="num">${absBadge(s.abs)}</td><td class="num">${fmt(s.mark.v)} ${trend(s.mark.t)}</td><td class="num">${markBadge(s.report,c.kkm)}</td><td class="num">${fmt(s.rec.v)} ${s.report!=null&&s.rec.v!=null? trend(Math.round(s.report-s.rec.v)):''}</td>
    <td class="num">${s.todo.length? `<span class="b ${s.miss.length||s.below.length?'t-red':'t-amber'}">${s.todo.length}</span>${s.miss.length?`<div class="sub">${s.miss.length} kosong</div>`:''}`:'<span class="b t-green">✓</span>'}</td>
    <td>${statusPill(s.status)}</td>${compact?'':`<td><div class="tags">${s.notes.map(n=>`<span class="tag ${/Misses|down|below|Down/.test(n)?'r':/struggling/.test(n)?'a':''}">${esc(noteId(n))}</span>`).join('')}</div></td>`}</tr>`).join('') || '<tr><td colspan="8" class="muted">Tidak ada siswa yang cocok.</td></tr>'}
  </tbody></table></div><div class="note">"Nilai berjalan" = nilai gradebook di EduNav dengan ▲▼ untuk 3 nilai terakhir. "Rekor" = rata-rata rapor semester sebelumnya, ▲▼ = rapor sekarang dibanding rekor. Klik baris untuk insight siswa.</div>`;
  function pill(k,t,n,col){ return `<button class="pill ${UI.filter===k?'on':''}" data-filter="${esc(k)}">${col?`<i style="background:${col}"></i>`:''}${t} <b>${n}</b></button>`; }
}
function noteId(n){
  return n.replace('Also struggling outside this c…','Juga kesulitan di course lain').replace('Only in this course','Hanya di course ini').replace(/Misses this course more \((\d+)%.*$/,'Absen di course ini $1%').replace(/Marks down (\d+) points/,'Nilai turun $1 poin').replace(/(\d+) below own average elsewhere/,'$1 di bawah rata-rata di course lain').replace(/Down (\d+) from the record/,'Turun $1 dari rekor').replace(/(\d+) to mark/,'$1 belum dinilai').replace('Record also below KKM','Rekor juga di bawah KKM').replace(/Joined in Grade (\d+) \(transfer\)/,'Siswa pindahan kelas $1').replace('Today: School duty','Hari ini: tugas sekolah');
}
function sortRows(S){
  if (!UI.sort) return S;
  const [k,d] = UI.sort;
  const key = s => ({name:s.name, abs:s.abs.pct??-1, mark:s.mark.v??-1, report:s.report??-1, rec:s.rec.v??-1, todo:s.miss.length*100+s.todo.length, status:{'At risk':0,'Watch':1,'On track':2}[s.status]??3})[k];
  return [...S].sort((a,b)=>{const x=key(a),y=key(b); return (x>y?1:x<y?-1:0)*d;});
}

function heatmap(c){
  let S = c.S; if (UI.cls!=='all') S = S.filter(s=>s.cls===UI.cls);
  return `<div class="tbar">${c.classList.length>1?`<select class="search" data-cls>${['all',...c.classList].map(k=>`<option value="${esc(k)}" ${UI.cls===k?'selected':''}>${k==='all'?'Semua kelas':esc(k)}</option>`).join('')}</select>`:''}<span class="muted">Setiap kotak adalah nilai satu tugas. Klik nama untuk detail.</span></div>
  <div class="tw hm" style="max-height:72vh;overflow:auto"><table><thead><tr><th class="sticky">Siswa</th>${c.A.map(a=>`<th class="v" title="${esc(a.name)}">${esc(a.short)}</th>`).join('')}<th class="num">&lt;80</th></tr></thead><tbody>
  ${S.map(s=>`<tr><td class="sticky"><a href="javascript:void 0" data-open="${c.id}:${s.k}" class="nm" style="text-decoration:none">${esc(s.name)}</a><div class="sub">${esc(s.cls)}</div></td>${s.tasks.map(t=>`<td class="c">${cellHtml(t)}</td>`).join('')}<td class="num"><b>${s.todo.length||''}</b></td></tr>`).join('')}
  <tr><td class="sticky sub">Rata-rata</td>${c.A.map(a=>`<td class="c sub">${a.avg==null?'':Math.round(a.avg)}</td>`).join('')}<td></td></tr>
  </tbody></table></div>${legend(c)}`;
}
const legend = c => `<div class="legend"><span><i class="c-ok"></i>≥ 80</span><span><i class="c-low"></i>${c.kkm}–79</span><span><i class="c-below"></i>&lt; ${c.kkm} (KKM)</span><span><i class="c-miss"></i>Kosong (belum dikumpulkan/dinilai)</span><span><i class="c-na"></i>Tidak ditugaskan ke siswa ini</span></div>`;

function assessTable(c){
  const A = [...c.A].sort((a,b)=>(a.avg??999)-(b.avg??999));
  return `<div class="tw"><table><thead><tr><th>Assessment</th><th>Tanggal</th><th>Dikumpulkan (EduNav)</th><th class="num">Rata-rata</th><th style="min-width:160px">Sebaran</th><th class="num">Kosong</th><th class="num">&lt;80</th></tr></thead><tbody>
  ${A.map(a=>{ const tot=a.applies||1; const ok=a.applies-a.miss-a.below-a.low; return `<tr><td><div class="nm">${esc(a.name)}</div><div class="sub">${esc(a.cat)}${a.online?' · online':''}${a.quiz?' · LMS quiz':''}${a.targeted?' · hanya sebagian siswa':''}</div></td><td>${esc(a.date)}</td><td>${esc(a.handed)}</td><td class="num">${markBadge(a.avg,c.kkm)}</td>
  <td><div class="bar"><i style="width:${ok/tot*100}%;background:var(--green)"></i><i style="width:${a.low/tot*100}%;background:var(--amber)"></i><i style="width:${a.below/tot*100}%;background:var(--red)"></i><i style="width:${a.miss/tot*100}%;background:#2b3142"></i></div></td>
  <td class="num">${a.miss||'·'}</td><td class="num">${(a.below+a.low)||'·'}</td></tr>`;}).join('')}
  </tbody></table></div><div class="note">Diurutkan dari rata-rata terendah. "Dikumpulkan" adalah hitungan EduNav untuk assessment online (termasuk yang terlambat); assessment offline ditandai "—".</div>`;
}

/* ---------- recap ---------- */
function recapBlock(courses){
  const thr = UI.thr;
  const rows = [];
  courses.forEach(c => c.S.forEach(s => {
    if (UI.cls!=='all' && s.cls!==UI.cls) return;
    if (UI.q && !s.name.toLowerCase().includes(UI.q.toLowerCase())) return;
    const items = s.tasks.filter(t => t.st==='miss' || (typeof t.v==='number' && t.v < thr));
    if (items.length) rows.push({c,s,items});
  }));
  rows.sort((a,b)=> a.s.cls.localeCompare(b.s.cls) || b.items.length-a.items.length || a.s.name.localeCompare(b.s.name));
  const classes = [...new Set(courses.flatMap(c=>c.S.map(s=>s.cls)))].sort();
  const totItems = rows.reduce((p,r)=>p+r.items.length,0);
  const byA = {}; rows.forEach(r=>r.items.forEach(t=>{const k=(r.c.isPhy?r.c.subject.replace(' (Physics)','')+' · ':'')+t.a.short; byA[k]=(byA[k]||0)+1;}));
  const topA = Object.entries(byA).sort((a,b)=>b[1]-a[1]).slice(0,8);
  return `<div class="grid g2"><div class="card">
    <div class="tbar">
      ${[80,75].map(v=>`<button class="pill ${thr===v?'on':''}" data-thr="${v}">${v===80?'Kosong + di bawah 80':'Kosong + di bawah KKM 75'}</button>`).join('')}
      <select class="search" data-cls>${['all',...classes].map(k=>`<option value="${esc(k)}" ${UI.cls===k?'selected':''}>${k==='all'?'Semua kelas':esc(k)}</option>`).join('')}</select>
      <input class="search" placeholder="Cari nama siswa" value="${esc(UI.q)}" data-q>
      <button class="btn noprint" data-copyall>Salin semua</button>
    </div>
    <div class="muted" style="margin-bottom:10px"><b>${rows.length}</b> siswa · <b>${totItems}</b> tugas perlu dikerjakan atau diperbaiki.</div>
    <div class="grid" style="gap:10px">${rows.map(r=>`<div class="rc"><div class="h"><div><a href="javascript:void 0" data-open="${r.c.id}:${r.s.k}" class="nm" style="text-decoration:none">${esc(r.s.name)}</a> <span class="sub">${esc(r.s.cls)}${courses.length>1||r.c.isPhy?' · '+esc(r.c.isPhy?r.c.subject:'STEAM'):''}</span></div><div style="display:flex;gap:6px;align-items:center"><span class="b ${r.items.some(t=>t.st==='miss'||t.st==='below')?'t-red':'t-amber'}">${r.items.length}</span><button class="btn noprint" style="padding:4px 10px" data-copy="${r.c.id}:${r.s.k}">Salin</button></div></div>
      <ul>${r.items.map(t=>`<li>${taskLine(t)}</li>`).join('')}</ul></div>`).join('') || '<div class="muted">Tidak ada tugas yang perlu ditindaklanjuti dengan filter ini.</div>'}</div>
  </div>
  <div class="grid" style="gap:16px;align-content:start">
    <div class="card"><h3><span class="ic">▤</span>Tugas yang paling sering belum tuntas</h3>${topA.map(([k,n])=>`<div class="todo"><div>${esc(k)}</div><span class="b t-red">${n}</span></div>`).join('')||'<div class="muted">—</div>'}</div>
    <div class="card"><h3><span class="ic">?</span>Cara membaca</h3><div class="muted" style="font-size:13px;line-height:1.55">"Kosong" berarti belum ada nilai di gradebook: siswa belum mengumpulkan, atau sudah mengumpulkan tetapi belum dinilai. Tugas susulan yang hanya untuk sebagian siswa tidak dihitung kosong bagi siswa lain. Tombol <b>Salin</b> membuat pesan singkat berbahasa Inggris yang siap ditempel di chat EduNav.</div></div>
  </div></div>`;
}
function chatText(c,s){
  const items = s.tasks.filter(t => t.st==='miss' || (typeof t.v==='number' && t.v < UI.thr));
  const first = s.name.split(' ')[0];
  return `Hi ${first}, here are the ${c.isPhy? c.subject : 'STEAM'} assignments that still need your attention:\n` + items.map(t=>`- ${t.a.short}${t.st==='miss'?' (no score yet)':' ('+Math.round(t.v)+')'}`).join('\n') + `\n\nPlease complete or improve them in early January. Thank you!`;
}
function viewRecap(){
  return `<div class="hero"><div class="badge">Rekap</div><div class="t"><div class="k">Semua kelas 11 dan 12</div><h1>Rekap tugas belum dikerjakan / belum tuntas</h1><div class="chips"><span class="chip">Data EduNav ${esc(snapText())}</span></div></div><div class="noprint"><button class="btn" onclick="window.print()">Cetak</button></div></div><div style="height:14px"></div>` + recapBlock(DB.courses);
}

/* ---------- student drawer ---------- */
function openStudent(cid, k){
  const c = courseById(cid), s = c.S[k];
  const others = DB.courses.filter(x=>x.id!==c.id).map(x=>({x, o:x.S.find(y=>y.raw.toLowerCase().replace(/\W/g,'')===s.raw.toLowerCase().replace(/\W/g,''))})).filter(z=>z.o);
  const done = s.tasks.filter(t=>t.st!=='na' && t.st!=='miss');
  const best = [...done].filter(t=>typeof t.v==='number').sort((a,b)=>b.v-a.v).slice(0,3);
  const byCat = {}; s.tasks.forEach(t=>{ if(typeof t.v==='number'){ (byCat[t.a.cat]=byCat[t.a.cat]||[]).push(t.v); }});
  const classAvgCat = {}; c.S.forEach(o=>o.tasks.forEach(t=>{ if(typeof t.v==='number'){(classAvgCat[t.a.cat]=classAvgCat[t.a.cat]||[]).push(t.v);} }));
  const ins = [];
  if (s.report!=null) ins.push(`Nilai rapor <b>${fmt(s.report)}</b>${s.report<c.kkm?` — <span class="dn">di bawah KKM ${c.kkm}</span>`:s.report<c.kkm+5?' — sedikit di atas KKM':''}; rata-rata kelas ${fmt(avg(c.S.map(x=>x.report)))}.`);
  if (s.rec.v!=null && s.report!=null) { const d=s.report-s.rec.v; ins.push(`Dibanding rekor semester sebelumnya (${fmt(s.rec.v)}), rapor sekarang ${Math.abs(d)<1?'stabil':d>0?`<span class="up">naik ${fmt(d)}</span>`:`<span class="dn">turun ${fmt(-d)}</span>`}.`); }
  if (s.mark.t) ins.push(`Tiga nilai terakhir ${s.mark.t>0?`<span class="up">naik ${s.mark.t} poin</span>`:`<span class="dn">turun ${-s.mark.t} poin</span>`} dibanding nilai-nilai sebelumnya.`);
  if (s.abs.pct!=null) ins.push(`Absen di course ini <b>${s.abs.pct}%</b> (${s.abs.n} dari ${s.abs.of} pertemuan)${s.abs.pct>=10?' — termasuk kronis':''}.`);
  if (s.edu.late) ins.push(`${s.edu.late} tugas online dikumpulkan terlambat.`);
  if (best.length) ins.push(`Terkuat: ${best.map(t=>esc(t.a.short)+' ('+Math.round(t.v)+')').join(', ')}.`);
  const weakCat = Object.entries(byCat).map(([k,v])=>[k,avg(v),avg(classAvgCat[k])]).filter(x=>x[1]<x[2]-5).sort((a,b)=>(a[1]-a[2])-(b[1]-b[2]))[0];
  if (weakCat) ins.push(`Kategori yang paling tertinggal dari kelas: <b>${esc(weakCat[0])}</b> (${fmt(weakCat[1])} vs kelas ${fmt(weakCat[2])}).`);
  if (!s.todo.length) ins.push('Semua tugas sudah terisi dan bernilai 80 ke atas.');
  const catRows = Object.entries(byCat).map(([k,v])=>`<tr><td>${esc(k)}</td><td class="num">${v.length}</td><td class="num">${markBadge(avg(v),c.kkm)}</td><td class="num sub">${fmt(avg(classAvgCat[k]))}</td></tr>`).join('');
  const html = `<div class="dim" data-close></div><div class="drawer">
    <div class="hd"><div class="av">${esc(s.name.split(' ').slice(0,2).map(w=>w[0]).join(''))}</div><div><div class="nm" style="font-size:16px">${esc(s.name)}</div><div class="sub">${esc(s.cls)} · NIS ${esc(s.nis)} · ${esc(c.isPhy?c.subject:'STEAM')}</div></div><button class="x" data-close>×</button></div>
    <div class="bd">
      <div class="grid g4">
        <div class="tile"><div class="l">Rapor</div><div class="v" style="font-size:22px">${fmt(s.report)}</div><div class="s">KKM ${c.kkm}</div></div>
        <div class="tile"><div class="l">Absen</div><div class="v" style="font-size:22px">${s.abs.pct??'—'}%</div><div class="s">${s.abs.n}/${s.abs.of} pertemuan</div></div>
        <div class="tile ${s.miss.length?'red':''}"><div class="l">Kosong</div><div class="v" style="font-size:22px">${s.miss.length}</div><div class="s">tugas</div></div>
        <div class="tile ${s.below.length+s.low.length?'amber':'green'}"><div class="l">&lt; 80</div><div class="v" style="font-size:22px">${s.below.length+s.low.length}</div><div class="s">tugas</div></div>
      </div>
      <div class="card"><h3><span class="ic">✦</span>Insight</h3><ul class="ins">${ins.map(i=>`<li>${i}</li>`).join('')}</ul>
        <div class="tags" style="margin-top:10px">${statusPill(s.status)} ${s.notes.map(n=>`<span class="tag">${esc(noteId(n))}</span>`).join('')}</div></div>
      <div class="card"><h3><span class="ic">☐</span>Tugas yang perlu dikerjakan / diperbaiki</h3>
        ${s.todo.length? s.todo.map(t=>`<div class="todo"><div><div class="nm">${esc(t.a.short)}</div><div class="sub">${esc(t.a.cat)} · ${esc(t.a.date)}</div></div><span class="b ${t.st==='miss'?'c-miss':t.st==='below'?'t-red':'t-amber'}">${t.st==='miss'?'Kosong':Math.round(t.v)}</span></div>`).join('') : '<div class="muted">Tidak ada. Semua nilai 80 ke atas.</div>'}
        ${s.todo.length? `<div style="margin-top:10px"><button class="btn p" data-copy="${c.id}:${s.k}">Salin pesan untuk siswa</button></div>`:''}</div>
      <div class="card"><h3><span class="ic">▦</span>Per kategori</h3><div class="tw"><table><thead><tr><th>Kategori</th><th class="num">Jumlah</th><th class="num">Rata-rata</th><th class="num">Kelas</th></tr></thead><tbody>${catRows}</tbody></table></div></div>
      <div class="card"><h3><span class="ic">≡</span>Semua nilai</h3><div class="tw"><table><tbody>${s.tasks.map(t=>`<tr><td>${esc(t.a.short)}<div class="sub">${esc(t.a.cat)} · ${esc(t.a.date)}</div></td><td class="num" style="width:70px">${cellHtml(t)}</td></tr>`).join('')}</tbody></table></div></div>
      ${others.length? `<div class="card"><h3><span class="ic">↗</span>Di course lain yang Ms ajar</h3>${others.map(({x,o})=>`<div class="todo"><a href="javascript:void 0" data-open="${x.id}:${o.k}">${esc(courseTitle(x))}</a><span>${markBadge(o.report,x.kkm)} <span class="sub">${o.todo.length} tugas</span></span></div>`).join('')}</div>`:''}
    </div></div>`;
  $('#drawerRoot').innerHTML = html;
  document.body.style.overflow='hidden';
}
function closeDrawer(){ $('#drawerRoot').innerHTML=''; document.body.style.overflow=''; }

/* ---------- router ---------- */
function route(){
  const h = location.hash || '#/';
  renderNav(h);
  const m = h.match(/^#\/course\/(\d+)(?:\/(\w+))?/);
  let html;
  if (m) { const c = courseById(m[1]); html = c ? viewCourse(c, m[2]) : '<div class="card">Course tidak ditemukan.</div>'; }
  else if (h.startsWith('#/rekap')) html = viewRecap();
  else html = viewHome();
  $('#view').innerHTML = html;
}
let lastRoute = '';
window.addEventListener('hashchange', () => { const base = (location.hash.match(/^#\/(course\/\d+|rekap)?/)||[''])[0]; if (base!==lastRoute){ UI.filter='all'; UI.q=''; UI.cls='all'; UI.sort=null; lastRoute=base; } closeDrawer(); route(); window.scrollTo(0,0); });

document.addEventListener('click', e => {
  const t = e.target.closest('[data-open],[data-filter],[data-sort],[data-close],[data-copy],[data-copyall],[data-thr]');
  if (!t) return;
  if (t.dataset.close!==undefined) return closeDrawer();
  if (t.dataset.open) { const [cid,k] = t.dataset.open.split(':'); return openStudent(cid, +k); }
  if (t.dataset.filter) { UI.filter = t.dataset.filter; return route(); }
  if (t.dataset.thr) { UI.thr = +t.dataset.thr; return route(); }
  if (t.dataset.sort) { const k=t.dataset.sort; UI.sort = UI.sort&&UI.sort[0]===k ? [k,-UI.sort[1]] : [k, k==='name'?1:-1]; return route(); }
  if (t.dataset.copy) { const [cid,k]=t.dataset.copy.split(':'); const c=courseById(cid); copy(chatText(c,c.S[+k])); return; }
  if (t.dataset.copyall!==undefined) {
    const txt = [...document.querySelectorAll('.rc')].map(el=>{ const [cid,k]=el.querySelector('[data-copy]').dataset.copy.split(':'); const c=courseById(cid), s=c.S[+k]; return `${s.name} (${s.cls})\n`+chatText(c,s); }).join('\n\n---\n\n');
    copy(txt);
  }
});
document.addEventListener('input', e => {
  if (e.target.matches('[data-q]')) { UI.q = e.target.value; const pos=e.target.selectionStart; route(); const el=$('[data-q]'); if(el){ el.focus(); el.setSelectionRange(pos,pos);} }
});
document.addEventListener('change', e => { if (e.target.matches('[data-cls]')) { UI.cls = e.target.value; route(); } });
document.addEventListener('keydown', e => { if (e.key==='Escape') closeDrawer(); });
function copy(t){ (navigator.clipboard? navigator.clipboard.writeText(t) : Promise.reject()).then(()=>toast('Tersalin'),()=>{ const a=document.createElement('textarea'); a.value=t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); toast('Tersalin'); }); }

/* ---------- boot ---------- */
async function boot(){
  const r = await fetch('/api/data', {credentials:'same-origin', cache:'no-store'});
  if (r.status === 401) { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#pw').focus(); return; }
  if (!r.ok) { const j = await r.json().catch(()=>({})); document.body.innerHTML = `<div class="login"><div class="box"><h1>Data tidak bisa dimuat</h1><p>${esc(j.error||r.status)}</p></div></div>`; return; }
  DB = build(await r.json());
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#snap').textContent = 'Data EduNav ' + snapText();
  lastRoute = (location.hash.match(/^#\/(course\/\d+|rekap)?/)||[''])[0];
  route();
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('#err').textContent='';
  const btn = e.target.querySelector('button'); btn.disabled=true; btn.textContent='Memeriksa…';
  const r = await fetch('/api/login', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({password: $('#pw').value})});
  btn.disabled=false; btn.textContent='Masuk';
  if (r.ok) { $('#pw').value=''; boot(); } else { const j=await r.json().catch(()=>({})); $('#err').textContent = j.error || 'Gagal masuk.'; }
});
boot();
