/* Class 12 Sent-Up Marks Register – UI logic (stream dropdown: Science / Arts / Commerce) */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CFG = window.SU_CONFIG || {};

  const S = { M: null, marks: {}, dirty: {}, byReg: {}, saving: false, timer: null, stream: '', filter: 'all', mode: '', zoom: window.innerWidth < 800 ? 0.4 : 0.9 };
  const draftKey = () => 'su_draft_c12_' + (S.M ? S.M.cfg.SchoolCode : 'x') + (SU.api.demo ? '_demo' : '');

  /* ---------- helpers ---------- */
  let toastTimer;
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms || 3200); }
  function banner(msg, bad) { const b = $('banner'); if (!msg) { b.hidden = true; return; } b.textContent = msg; b.className = 'banner' + (bad ? ' bad' : ''); b.hidden = false; }
  function chip(text, kind) { const c = $('saveChip'); c.textContent = text; c.className = 'chip ' + (kind || ''); }
  const dirtyCount = () => Object.values(S.dirty).reduce((n, o) => n + Object.keys(o).length, 0);
  function refreshChip() {
    if (S.saving) return chip('Saving…', 'warn');
    if (S.M && S.M.cfg.EntryLocked) return chip('🔒 Locked', 'bad');
    const n = dirtyCount();
    if (n) return chip(n + ' unsaved', 'warn');
    chip(SU.api.demo ? 'Demo ✓' : 'Saved ✓', 'ok');
  }
  const stu = (reg) => S.byReg[reg];
  const inStream = (st) => st.stream === S.stream;
  const calc = (reg) => SU.compute12(S.M, stu(reg), S.marks[reg]);
  const hasErr = (reg) => SU.keysOf(stu(reg)).some((k) => SU.validateMark(S.marks[reg][k], SU.fullOf(stu(reg), k)));
  const isComplete = (reg) => { const c = calc(reg); return c.reqTotal > 0 && c.reqFilled === c.reqTotal; };
  const shortSubjects = (st) => ['L1', 'L2', 'E1', 'E2', 'E3', 'A1', 'A2'].map((id) => st.subj[id] && st.subj[id].print).filter(Boolean).join(' · ');

  /* ---------- login ---------- */
  function showLogin(msg) { $('loginErr').textContent = msg || ''; $('user').value = SU.api.user || ''; $('pin').value = ''; $('login').hidden = false; setTimeout(() => $('pin').focus(), 50); }
  $('loginForm').addEventListener('submit', (e) => { e.preventDefault(); SU.api.setAuth($('pin').value.trim(), $('user').value.trim()); $('login').hidden = true; loadAll(); });
  $('btnLogout').addEventListener('click', () => { SU.api.logout(); location.reload(); });

  /* ---------- load ---------- */
  async function loadAll() {
    $('gridWrap').innerHTML = '<div class="empty">Loading from Google Sheet…</div>';
    chip('Loading…', 'warn');
    try {
      const raw = await SU.api.masters();
      S.M = SU.normaliseMasters12(raw);
      S.byReg = {}; S.marks = {}; S.dirty = {};
      S.M.students.forEach((st) => {
        S.byReg[st.reg] = st;
        const src = (raw.marks && raw.marks[st.reg]) || {}, m = {};
        SU.KEYS.forEach((k) => { const v = src[k]; m[k] = v === undefined || v === null ? '' : String(v); });
        S.marks[st.reg] = m;
      });
      restoreDraft();
      banner(SU.api.demo ? 'DEMO MODE – sample data only. Set API_URL in class12/config.js to connect your Google Sheet (see README).'
        : S.M.cfg.EntryLocked ? 'Entry is locked by the administrator. Reports can still be downloaded.' : '');
      $('btnLogout').hidden = SU.api.demo;
      $('hdrSchool').textContent = S.M.cfg.SchoolName || 'Class 12 Sent-Up Register';
      $('hdrMeta').textContent = ['+2 School ' + S.M.cfg.SchoolCode, 'Class 12', S.M.students.length + ' students'].join('  •  ');
      buildStreamSelect();
      buildGrid(); buildList();
      setMode(S.mode || localStorage.getItem('su_mode') || (window.innerWidth < 800 ? 'cards' : 'grid'));
      applyFilter(); refreshChip(); updateProgress();
      if (!$('view-report').hidden) renderReport();
    } catch (err) {
      if (err.code === 'AUTH') { SU.api.logout(); showLogin('Wrong PIN – please try again.'); return; }
      $('gridWrap').innerHTML = '<div class="empty">⚠ ' + esc(err.message) + '<br><br><button class="btn primary" id="retry">Try again</button></div>';
      $('retry').onclick = loadAll; chip('Offline', 'bad');
    }
  }

  function buildStreamSelect() {
    const counts = {}; S.M.students.forEach((s) => (counts[s.stream] = (counts[s.stream] || 0) + 1));
    $('streamSel').innerHTML = SU.STREAMS.map((s) => '<option value="' + s.id + '">' + s.label + ' (' + (counts[s.id] || 0) + ')</option>').join('');
    const saved = localStorage.getItem('su12_stream');
    const pick = [S.stream, saved].find((x) => x && SU.STREAMS.some((s) => s.id === x)) || (SU.STREAMS.find((s) => counts[s.id]) || SU.STREAMS[0]).id;
    S.stream = pick; $('streamSel').value = pick;
  }
  $('streamSel').addEventListener('change', () => {
    S.stream = $('streamSel').value; localStorage.setItem('su12_stream', S.stream);
    applyFilter(); updateProgress(); if (!$('view-report').hidden) renderReport();
  });

  /* ---------- drafts ---------- */
  function persistDraft() {
    const d = {};
    Object.keys(S.dirty).forEach((reg) => Object.keys(S.dirty[reg]).forEach((k) => { (d[reg] = d[reg] || {})[k] = S.marks[reg][k]; }));
    try { Object.keys(d).length ? localStorage.setItem(draftKey(), JSON.stringify(d)) : localStorage.removeItem(draftKey()); } catch (e) { /* ignore */ }
  }
  function restoreDraft() {
    let n = 0;
    try {
      const d = JSON.parse(localStorage.getItem(draftKey()) || '{}');
      Object.keys(d).forEach((reg) => { if (!S.marks[reg]) return; Object.keys(d[reg]).forEach((k) => { if (k in S.marks[reg] && S.marks[reg][k] !== d[reg][k]) { S.marks[reg][k] = d[reg][k]; (S.dirty[reg] = S.dirty[reg] || {})[k] = true; n++; } }); });
    } catch (e) { /* ignore */ }
    if (n) setTimeout(() => toast('Restored ' + n + ' unsaved entries from this device – press Save'), 300);
  }

  /* ---------- one place that stores a mark ---------- */
  const cleanMark = (raw) => { let v = String(raw).trim().toUpperCase(); if (/^A/.test(v)) v = 'AB'; return v.replace(/[^0-9.AB]/g, ''); };
  function setMark(reg, key, raw) {
    const v = cleanMark(raw), st = stu(reg);
    S.marks[reg][key] = v; (S.dirty[reg] = S.dirty[reg] || {})[key] = true;
    const msg = SU.validateMark(v, SU.fullOf(st, key));
    const tr = rowEl(reg);
    if (tr) {
      const gi = tr.querySelector('input[data-k="' + key + '"]');
      if (gi) { if (gi.value !== v) gi.value = v; gi.classList.add('dirty'); gi.classList.toggle('err', !!msg); gi.title = (st.subj[key.slice(0, 2)].name) + (msg ? ' – ' + msg : ''); }
      updateRow(tr);
    }
    updateListItem(reg);
    persistDraft(); refreshChip(); updateProgress(); scheduleSave();
    return { v, msg };
  }

  /* ---------- desktop grid ---------- */
  const rowEl = (reg) => $('gridWrap').querySelector('tr[data-reg="' + CSS.escape(reg) + '"]');
  const GRID_GROUPS = [['L1', 'Language 1'], ['L2', 'Language 2'], ['E1', 'Elective 1'], ['E2', 'Elective 2'], ['E3', 'Elective 3'], ['A1', 'Additional 1'], ['A2', 'Additional 2']];

  function buildGrid() {
    let h = '<table class="grid' + (S.M.cfg.EntryLocked ? ' locked' : '') + '"><thead><tr>' +
      '<th class="sticky s0" rowspan="2">Sl</th><th class="sticky s1" rowspan="2">Reg. No.</th><th class="sticky s2" rowspan="2">Student</th><th rowspan="2">Subjects</th>';
    GRID_GROUPS.forEach(([id, t]) => { h += '<th class="grp" colspan="' + (id[0] === 'L' ? 1 : 2) + '">' + t + '</th>'; });
    h += '<th rowspan="2">Aggregate</th><th rowspan="2">Result</th></tr><tr>';
    GRID_GROUPS.forEach(([id]) => { h += id[0] === 'L' ? '<th>Marks</th>' : '<th>Theory</th><th>Practical</th>'; });
    h += '</tr></thead><tbody>';
    S.M.students.forEach((st) => {
      h += '<tr data-reg="' + esc(st.reg) + '"><td class="id sticky s0">' + esc(st.sl) + '</td><td class="id sticky s1">' + esc(st.reg) + '</td><td class="id name sticky s2">' + esc(st.name) + '</td><td class="subs">' + esc(shortSubjects(st)) + '</td>';
      GRID_GROUPS.forEach(([id]) => {
        (id[0] === 'L' ? [id] : [id + '_T', id + '_P']).forEach((k) => {
          const full = SU.fullOf(st, k);
          if (!full) { h += '<td class="c na"></td>'; return; }
          h += '<td class="c"><input class="mk' + (S.dirty[st.reg] && S.dirty[st.reg][k] ? ' dirty' : '') + '" data-k="' + k + '" data-full="' + full + '" maxlength="6" autocomplete="off" title="' + esc(st.subj[id].name + ' (max ' + full + ')') + '" value="' + esc(S.marks[st.reg][k]) + '"' + (S.M.cfg.EntryLocked ? ' readonly' : '') + '></td>';
        });
      });
      h += '<td class="agg"></td><td class="res"></td></tr>';
    });
    $('gridWrap').innerHTML = S.M.students.length ? h + '</tbody></table>' : '<div class="empty">No students found in the “Students” sheet.</div>';
    S.M.students.forEach((st) => { const tr = rowEl(st.reg); if (tr) { updateRow(tr); tr.querySelectorAll('input.mk').forEach((i) => { const m = SU.validateMark(i.value, +i.dataset.full); i.classList.toggle('err', !!m); }); } });
  }
  function updateRow(tr) {
    const c = calc(tr.dataset.reg);
    tr.querySelector('.agg').textContent = c.agg;
    tr.querySelector('.res').innerHTML = c.result ? '<span class="pill ' + c.result + '">' + c.result + '</span>' : '';
  }
  $('gridWrap').addEventListener('input', (e) => {
    const i = e.target; if (!i.classList.contains('mk')) return;
    const r = setMark(i.closest('tr').dataset.reg, i.dataset.k, i.value); if (r.v !== i.value) i.value = r.v;
  });
  $('gridWrap').addEventListener('focusin', (e) => { if (e.target.classList.contains('mk')) e.target.select(); });
  $('gridWrap').addEventListener('keydown', (e) => {
    const inp = e.target; if (!inp.classList.contains('mk')) return;
    const tr = inp.closest('tr'), key = inp.dataset.k;
    const rows = Array.from($('gridWrap').querySelectorAll('tbody tr:not(.hidden)')); const ri = rows.indexOf(tr);
    const goRow = (r) => { const t = r && r.querySelector('input[data-k="' + key + '"]') || (r && r.querySelector('input.mk')); if (t) { t.focus(); t.select(); } };
    const ins = Array.from(tr.querySelectorAll('input.mk')), ci = ins.indexOf(inp);
    if (e.key === 'Enter') { e.preventDefault(); if ($('enterDir').value === 'right') { const n = ins[ci + 1]; if (n) { n.focus(); n.select(); } else goRow(rows[ri + 1]); } else goRow(rows[ri + 1]); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); goRow(rows[ri + 1]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); goRow(rows[ri - 1]); }
    else if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length && ins[ci + 1]) { e.preventDefault(); ins[ci + 1].focus(); }
    else if (e.key === 'ArrowLeft' && inp.selectionEnd === 0 && ins[ci - 1]) { e.preventDefault(); ins[ci - 1].focus(); }
  });

  /* ---------- filter / progress ---------- */
  function applyFilter() {
    if (!S.M) return;
    const q = $('search').value.trim().toLowerCase(), f = S.filter;
    S.M.students.forEach((st) => {
      let show = inStream(st) && (!q || (st.name + ' ' + st.reg).toLowerCase().includes(q));
      if (show && f === 'incomplete') show = !isComplete(st.reg);
      if (show && f === 'complete') show = isComplete(st.reg);
      if (show && f === 'errors') show = hasErr(st.reg);
      const tr = rowEl(st.reg), el = listEl(st.reg);
      if (tr) tr.classList.toggle('hidden', !show);
      if (el) el.classList.toggle('hidden', !show);
    });
  }
  $('search').addEventListener('input', applyFilter);
  $('filterChips').addEventListener('click', (e) => {
    const b = e.target.closest('.fc'); if (!b) return;
    S.filter = b.dataset.f; document.querySelectorAll('.fc').forEach((x) => x.classList.toggle('on', x === b)); applyFilter();
  });
  function updateProgress() {
    if (!S.M) return;
    const list = S.M.students.filter(inStream);
    let done = 0, pass = 0, fail = 0;
    list.forEach((st) => { if (isComplete(st.reg)) done++; const r = calc(st.reg).result; if (r === 'Pass') pass++; else if (r) fail++; });
    $('progress').textContent = done + ' of ' + list.length + ' students complete  •  Pass ' + pass + '  •  Fail/Absent ' + fail;
    $('pfill').style.width = (list.length ? Math.round((done / list.length) * 100) : 0) + '%';
    $('streamInfo').textContent = list.length + ' students in this stream';
  }

  /* ---------- cards ---------- */
  const hue = (t) => { let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const listEl = (reg) => $('listWrap').querySelector('.stu[data-reg="' + CSS.escape(reg) + '"]');
  function listItemHTML(st) {
    const c = calc(st.reg), pct = c.reqTotal ? Math.round((c.reqFilled / c.reqTotal) * 100) : 0;
    return '<div class="av" style="background:hsl(' + hue(st.reg) + ',55%,48%)">' + esc(initials(st.name)) + '</div>' +
      '<div class="sinfo"><div class="sname">' + esc(st.sl) + '. ' + esc(st.name) + '</div><div class="ssub">' + esc(shortSubjects(st) || st.reg) + '</div>' +
      '<div class="mini"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="sright"><b>' + (c.agg === '' ? '–' : c.agg) + '</b>' + (c.result ? '<span class="pill ' + c.result + '">' + c.result + '</span>' : '<span class="pill todo">' + c.reqFilled + '/' + c.reqTotal + '</span>') + '</div>';
  }
  function buildList() {
    $('listWrap').innerHTML = S.M.students.length ? S.M.students.map((st) => '<button class="stu" data-reg="' + esc(st.reg) + '">' + listItemHTML(st) + '</button>').join('') : '<div class="empty">No students found in the “Students” sheet.</div>';
  }
  function updateListItem(reg) { const el = listEl(reg); if (el) { el.innerHTML = listItemHTML(stu(reg)); el.classList.toggle('err', hasErr(reg)); } }
  $('listWrap').addEventListener('click', (e) => { const b = e.target.closest('.stu'); if (b) openSheet(b.dataset.reg); });
  function setMode(m) {
    S.mode = m; try { localStorage.setItem('su_mode', m); } catch (e) { /* ignore */ }
    $('listWrap').hidden = m !== 'cards'; $('gridBox').hidden = m !== 'grid';
    document.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  }
  $('viewSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });

  /* ---------- entry sheet ---------- */
  const SH = { reg: null, pushed: false };
  const shownRegs = () => S.M.students.filter((s) => { const el = listEl(s.reg); return el && !el.classList.contains('hidden'); }).map((s) => s.reg);
  function openSheet(reg) { SH.reg = reg; renderSheet(true); $('sheet').hidden = false; document.body.classList.add('noscroll'); if (!SH.pushed) { history.pushState({ sheet: 1 }, ''); SH.pushed = true; } }
  function hideSheet() { const reg = SH.reg; $('sheet').hidden = true; document.body.classList.remove('noscroll'); SH.reg = null; const el = reg && listEl(reg); if (el) el.scrollIntoView({ block: 'center' }); }
  function closeSheet() { if (SH.pushed) history.back(); else hideSheet(); }
  window.addEventListener('popstate', () => { SH.pushed = false; if (!$('sheet').hidden) hideSheet(); });

  function tileHTML(st, key, label, ro) {
    const full = SU.fullOf(st, key), v = S.marks[st.reg][key], msg = SU.validateMark(v, full);
    return '<div class="tile' + (msg ? ' err' : '') + '" data-k="' + key + '"><button type="button" class="ab' + (v === 'AB' ? ' on' : '') + '" tabindex="-1">AB</button>' +
      '<span class="tl">' + esc(label) + '</span><span class="tm">Max ' + full + '</span>' +
      '<input inputmode="decimal" enterkeyhint="next" autocomplete="off" maxlength="6" value="' + esc(v) + '"' + (ro ? ' readonly' : '') + '><span class="em">' + esc(msg) + '</span></div>';
  }
  function renderSheet(focus) {
    const st = stu(SH.reg), regs = shownRegs(), i = regs.indexOf(st.reg), ro = S.M.cfg.EntryLocked;
    $('shName').textContent = st.name; $('shReg').textContent = (SU.STREAMS.find((s) => s.id === st.stream) || {}).label + ' · ' + st.reg;
    $('shPos').textContent = i >= 0 ? (i + 1) + ' / ' + regs.length : '';
    let h = '<div class="sinfo-box"><div><small>Father</small>' + esc(st.father || '–') + '</div><div><small>Mother</small>' + esc(st.mother || '–') + '</div><div><small>Gender</small>' + esc(st.gender || '–') + '</div><div><small>Stream</small>' + esc(st.stream) + '</div></div>';
    h += '<div class="sec">COMPULSORY LANGUAGES</div><div class="tiles">';
    ['L1', 'L2'].forEach((id) => { h += st.subj[id] ? tileHTML(st, id, st.subj[id].name, ro) : '<div class="note-na">' + id + ': subject not set in Students sheet</div>'; });
    h += '</div>';
    [[['E1', 'E2', 'E3'], 'ELECTIVE SUBJECTS'], [['A1', 'A2'], 'ADDITIONAL SUBJECTS']].forEach(([ids, title]) => {
      const any = ids.some((id) => st.subj[id]);
      if (!any && ids[0][0] === 'A') return;
      h += '<div class="sec">' + title + '</div>';
      ids.forEach((id) => {
        const sb = st.subj[id];
        if (!sb) { if (id[0] !== 'A') h += '<div class="note-na">' + id + ': subject not set in Students sheet</div>'; return; }
        h += '<div class="subj" data-slot="' + id + '"><div class="subj-h"><b>' + esc(sb.name) + '</b><span class="stot"></span></div><div class="tiles two">' +
          (sb.theory ? tileHTML(st, id + '_T', 'Theory', ro) : '') + (sb.practical ? tileHTML(st, id + '_P', 'Practical', ro) : '') + '</div></div>';
      });
    });
    $('shBody').innerHTML = h; $('shBody').scrollTop = 0;
    $('shPrev').disabled = i <= 0; $('shNext').disabled = i < 0 || i >= regs.length - 1;
    sheetSummary();
    if (focus && !ro) { const f = Array.from($('shBody').querySelectorAll('.tile input')).find((x) => !x.value); if (f) setTimeout(() => f.focus(), 120); }
  }
  function sheetSummary() {
    const c = calc(SH.reg);
    $('shAgg').textContent = c.agg === '' ? '–' : c.agg;
    $('shRes').innerHTML = c.result ? '<span class="pill ' + c.result + '">' + c.result + '</span>' : '<span class="pill todo">' + c.reqFilled + '/' + c.reqTotal + '</span>';
    $('shBody').querySelectorAll('.subj').forEach((el) => { const s = c.slots[el.dataset.slot]; el.querySelector('.stot').textContent = 'Total ' + (s && s.total !== '' ? s.total : '–'); });
  }
  function tileSet(tile, raw) {
    const r = setMark(SH.reg, tile.dataset.k, raw), inp = tile.querySelector('input');
    inp.value = r.v; tile.classList.toggle('err', !!r.msg); tile.querySelector('.em').textContent = r.msg; tile.querySelector('.ab').classList.toggle('on', r.v === 'AB');
    sheetSummary();
  }
  function stepStudent(d) { const regs = shownRegs(), n = regs[regs.indexOf(SH.reg) + d]; if (n) { SH.reg = n; renderSheet(true); } }
  $('shBody').addEventListener('input', (e) => { const t = e.target.closest('.tile'); if (t && e.target.tagName === 'INPUT') tileSet(t, e.target.value); });
  $('shBody').addEventListener('click', (e) => { const b = e.target.closest('.ab'); if (b && !S.M.cfg.EntryLocked) tileSet(b.closest('.tile'), b.classList.contains('on') ? '' : 'AB'); });
  $('shBody').addEventListener('focusin', (e) => { if (e.target.tagName === 'INPUT') e.target.select(); });
  $('shBody').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return; e.preventDefault();
    const ins = Array.from($('shBody').querySelectorAll('.tile input')), i = ins.indexOf(e.target);
    if (i < ins.length - 1) ins[i + 1].focus(); else { e.target.blur(); if (!$('shNext').disabled) stepStudent(1); }
  });
  $('shPrev').addEventListener('click', () => stepStudent(-1));
  $('shNext').addEventListener('click', () => stepStudent(1));
  $('shClose').addEventListener('click', closeSheet);

  /* ---------- saving ---------- */
  function scheduleSave() { clearTimeout(S.timer); const sec = Number(CFG.AUTOSAVE_SECONDS) || 0; if (sec > 0 && !S.M.cfg.EntryLocked) S.timer = setTimeout(save, sec * 1000); }
  const validDirty = () => { const out = {}; Object.keys(S.dirty).forEach((reg) => Object.keys(S.dirty[reg]).forEach((k) => { if (!SU.validateMark(S.marks[reg][k], SU.fullOf(stu(reg), k))) (out[reg] = out[reg] || {})[k] = S.marks[reg][k]; })); return out; };
  async function save(manual) {
    clearTimeout(S.timer);
    if (S.saving || !S.M) return;
    if (S.M.cfg.EntryLocked) { toast('Entry is locked'); return; }
    const snap = validDirty(), regs = Object.keys(snap);
    if (!regs.length) { if (manual === true) toast(dirtyCount() ? 'Some cells have errors – fix the red cells first' : 'Nothing to save'); refreshChip(); return; }
    S.saving = true; refreshChip();
    let ok = false, failed = false;
    try {
      await SU.api.save(regs.map((reg) => ({ reg, values: snap[reg] })));
      regs.forEach((reg) => { Object.keys(snap[reg]).forEach((k) => { if (S.marks[reg][k] === snap[reg][k]) { delete S.dirty[reg][k]; const i = rowEl(reg) && rowEl(reg).querySelector('input[data-k="' + k + '"]'); if (i) i.classList.remove('dirty'); } }); if (!Object.keys(S.dirty[reg]).length) delete S.dirty[reg]; });
      persistDraft(); ok = true;
      if (manual === true) toast('Saved ✓');
    } catch (err) {
      if (err.code === 'AUTH') { SU.api.logout(); showLogin('Session expired – enter the PIN again. Your entries are kept on this device.'); }
      else if (err.code === 'LOCKED') { S.M.cfg.EntryLocked = true; banner('Entry has been locked by the administrator.', true); }
      else { chip('Save failed – will retry', 'bad'); toast('Save failed: ' + err.message, 5000); S.timer = setTimeout(save, 15000); failed = true; }
    } finally {
      S.saving = false; if (!failed) refreshChip();
      if (ok && Object.keys(validDirty()).length) scheduleSave();
    }
  }
  $('btnSave').addEventListener('click', () => save(true));
  $('btnReload').addEventListener('click', () => { if (dirtyCount() && !confirm('You have unsaved entries. They stay on this device and are re-applied after reload. Continue?')) return; persistDraft(); loadAll(); });
  window.addEventListener('beforeunload', (e) => { if (dirtyCount()) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------- report preview ---------- */
  function renderReport() {
    if (!S.M) return;
    const L = SU.buildLayout12(S.M, S.marks, S.stream), cfg = L.cfg;
    const W = [4.1, 7.5, 17.9, 2.9].concat(new Array(16).fill(4.1), [7.7], new Array(8).fill(4.1), [4.1]);
    const V = (t, st) => '<span class="v"' + (st ? ' style="' + st + '"' : '') + '>' + esc(t) + '</span>';
    const hd = SU.nameHeads(cfg);
    let h = '<table class="reg"><colgroup>' + W.map((w) => '<col style="width:' + Math.round(w * 7.6) + 'px">').join('') + '</colgroup><tbody>';
    h += '<tr><td class="t1" colspan="30" style="height:46px">' + esc(L.title) + '</td></tr>';
    h += '<tr><td></td><td class="l" colspan="3">+2 School Code :-</td><td colspan="26">' + esc(cfg.SchoolCode) + '</td></tr>';
    h += '<tr><td></td><td class="l" colspan="3">+2 School Name:-</td><td colspan="26">' + esc(cfg.SchoolName) + '</td></tr>';
    h += '<tr style="height:10px">' + '<td></td>'.repeat(30) + '</tr>';
    h += '<tr style="height:44px"><th rowspan="3" class="vh">' + V('Sl No') + '</th><th rowspan="3" class="vh">' + V('Registration. No') + '</th><td>' + hd[0] + '</td><th rowspan="3" class="vh">' + V('M/F') + '</th>' +
      '<td colspan="4" class="b">Compulsory Language Subjects</td><td colspan="12" class="b">Elective Subjects</td><th rowspan="3" class="vh">' + V('Aggregate & Result') + '</th>' +
      '<td colspan="4" class="b">Additional Subject</td><td colspan="4" class="b">Additional Subject</td><th rowspan="3" class="vh">' + V('Result') + '</th></tr>';
    h += '<tr><td>' + hd[1] + '</td><td colspan="4">Marks Obtained</td><td colspan="12">Marks Obtained</td><td colspan="4">Marks Obtained</td><td colspan="4">Marks Obtained</td></tr>';
    h += '<tr style="height:70px"><td>' + hd[2] + '</td>';
    ['Subject -1', 'Marks', 'Subject -2', 'Marks'].forEach((t) => (h += '<td>' + V(t, 'font-size:10px') + '</td>'));
    for (let g = 0; g < 3; g++) ['Subject -' + (g + 1), 'Theory', 'Practical', 'Total'].forEach((t) => (h += '<td>' + V(t, 'font-size:10px') + '</td>'));
    for (let g = 0; g < 2; g++) ['Add. Sub.', 'Theory', 'Practical', 'Total'].forEach((t) => (h += '<td>' + V(t, 'font-size:10px') + '</td>'));
    h += '</tr><tr class="nums">' + Array.from({ length: 30 }, (_, i) => '<td>' + (i + 1) + '</td>').join('') + '</tr>';

    const val = (p) => (p.kind === 'num' ? p.n : p.kind === 'ab' ? 'AB' : '');
    L.rows.forEach((row, idx) => {
      const st = row.st, sl = row.c.slots;
      h += '<tr style="height:62px"><td>' + (idx + 1) + '</td><td style="font-size:9px">' + esc(st.reg) + '</td><td class="l" style="font-size:10px">' + SU.nameLines(cfg, st).map(esc).join('<br>') + '</td><td>' + esc(st.gender) + '</td>';
      ['L1', 'L2'].forEach((id) => { const s = sl[id]; h += '<td>' + (s ? V(s.sb.print, 'font-size:10px') : '') + '</td><td>' + (s ? val(s.t) : '') + '</td>'; });
      ['E1', 'E2', 'E3'].forEach((id) => { const s = sl[id]; h += '<td>' + (s ? V(s.sb.print, 'font-size:10px') : '') + '</td><td>' + (s && s.sb.theory ? val(s.t) : '') + '</td><td>' + (s && s.sb.practical ? val(s.p) : '') + '</td><td>' + (s ? s.total : '') + '</td>'; });
      h += '<td>' + esc(row.c.text) + '</td>';
      ['A1', 'A2'].forEach((id) => { const s = sl[id]; h += '<td>' + (s ? V(s.sb.print, 'font-size:10px') : '') + '</td><td>' + (s && s.sb.theory ? val(s.t) : '') + '</td><td>' + (s && s.sb.practical ? val(s.p) : '') + '</td><td>' + (s ? s.total : '') + '</td>'; });
      h += '<td></td></tr>';
    });
    h += '<tr><td colspan="20" style="border:0"></td><td colspan="10" style="border:0;font-size:11px">' + esc(cfg.FooterRight) + '</td></tr></tbody></table>';
    $('paper').innerHTML = h;

    const aggs = L.rows.map((r) => r.c.agg).filter((a) => a !== '');
    const cnt = (x) => L.rows.filter((r) => r.c.result === x).length;
    const card = (cls, num, lab) => '<div class="stat ' + cls + '"><b>' + num + '</b><span>' + lab + '</span></div>';
    $('stats').innerHTML = card('', L.rows.length, L.label + ' students') + card('p', L.rows.filter((r) => r.st.gender === 'M').length + ' / ' + L.rows.filter((r) => r.st.gender === 'F').length, 'Boys / Girls') +
      card('g', cnt('Pass'), 'Pass') + card('r', cnt('Fail') + cnt('Absent'), 'Fail / Absent') +
      card('o', aggs.length ? Math.round(aggs.reduce((a, b) => a + b, 0) / aggs.length) : '–', 'Average aggregate') + card('', aggs.length ? Math.max.apply(null, aggs) : '–', 'Highest aggregate');
    const n = dirtyCount();
    $('reportNote').textContent = (n ? '⚠ ' + n + ' unsaved entries are included. ' : '') + 'Report for stream: ' + L.label + ' (' + L.rows.length + ' students). Change the stream from the dropdown above.';
    applyZoom();
  }
  function applyZoom() { $('paper').style.zoom = S.zoom; $('zVal').textContent = Math.round(S.zoom * 100) + '%'; }
  $('zIn').addEventListener('click', () => { S.zoom = Math.min(1.5, +(S.zoom + 0.1).toFixed(2)); applyZoom(); });
  $('zOut').addEventListener('click', () => { S.zoom = Math.max(0.2, +(S.zoom - 0.1).toFixed(2)); applyZoom(); });

  async function runExport(btn, fn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      if (dirtyCount()) await save();
      const L = SU.buildLayout12(S.M, S.marks, S.stream);
      if (!L.rows.length) { toast('No students in this stream'); return; }
      await fn(L);
    } catch (err) { console.error(err); toast('Export failed: ' + err.message, 6000); }
    finally { btn.disabled = false; btn.textContent = old; }
  }
  $('btnPdf').addEventListener('click', (e) => runExport(e.currentTarget, (L) => SU.exportPdf12(L)));
  $('btnXlsx').addEventListener('click', (e) => runExport(e.currentTarget, (L) => SU.exportXlsx12(L)));
  $('btnPrint').addEventListener('click', () => { renderReport(); window.print(); });

  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $('view-entry').hidden = t.dataset.view !== 'entry'; $('view-report').hidden = t.dataset.view !== 'report';
    if (t.dataset.view === 'report') renderReport(); else applyFilter();
  }));

  if (!SU.api.demo && !SU.api.pin) showLogin(); else loadAll();
})();
