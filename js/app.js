/* Sent-Up Marks Register – UI logic */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CFG = window.SU_CONFIG || {};

  const S = {
    M: null,            // normalised masters {cfg, cols, students}
    marks: {},          // reg -> {KEY: value}
    dirty: {},          // reg -> {KEY: true}   (unsaved)
    saving: false,
    timer: null,
    loaded: false,
  };
  const draftKey = () => 'su_draft_' + (S.M ? S.M.cfg.SchoolCode + '_' + S.M.cfg.ClassName : 'x') + (SU.api.demo ? '_demo' : '');

  /* ================= small UI helpers ================= */
  let toastTimer;
  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms || 3200);
  }
  function banner(msg, bad) {
    const b = $('banner');
    if (!msg) { b.hidden = true; return; }
    b.textContent = msg; b.className = 'banner' + (bad ? ' bad' : ''); b.hidden = false;
  }
  function chip(text, kind) { const c = $('saveChip'); c.textContent = text; c.className = 'chip ' + (kind || ''); }
  const dirtyCount = () => Object.values(S.dirty).reduce((n, o) => n + Object.keys(o).length, 0);

  function refreshChip() {
    if (S.saving) return chip('Saving…', 'warn');
    const n = dirtyCount();
    if (S.M && S.M.cfg.EntryLocked) return chip('🔒 Entry locked', 'bad');
    if (n) return chip(n + ' unsaved', 'warn');
    chip(SU.api.demo ? 'Demo ✓' : 'Saved ✓', 'ok');
  }

  /* ================= login ================= */
  function showLogin(msg) {
    $('loginErr').textContent = msg || '';
    $('user').value = SU.api.user || '';
    $('pin').value = '';
    $('login').hidden = false;
    setTimeout(() => $('pin').focus(), 50);
  }
  $('loginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    SU.api.setAuth($('pin').value.trim(), $('user').value.trim());
    $('login').hidden = true;
    loadAll();
  });
  $('btnLogout').addEventListener('click', () => { SU.api.logout(); location.reload(); });

  /* ================= load masters + marks ================= */
  async function loadAll() {
    $('gridWrap').innerHTML = '<div class="empty">Loading from Google Sheet…</div>';
    chip('Loading…', 'warn');
    try {
      const raw = await SU.api.masters();
      S.M = SU.normaliseMasters(raw);
      S.marks = {};
      S.M.students.forEach((s) => {
        const src = (raw.marks && raw.marks[s.reg]) || {};
        const m = {};
        S.M.cols.forEach((c) => { const v = src[c.key]; m[c.key] = v === undefined || v === null ? '' : String(v); });
        S.marks[s.reg] = m;
      });
      S.byReg = {}; S.M.students.forEach((x) => (S.byReg[x.reg] = x));
      S.dirty = {};
      restoreDraft();
      S.loaded = true;
      banner(
        SU.api.demo
          ? 'DEMO MODE – sample data only. Set API_URL in config.js to connect your Google Sheet (see README).'
          : S.M.cfg.EntryLocked ? 'Entry is locked by the administrator (EntryLocked = TRUE in the Config sheet). Reports can still be downloaded.' : ''
      );
      $('btnLogout').hidden = SU.api.demo;
      buildHeader(); buildGrid(); buildList();
      setMode(S.mode || localStorage.getItem('su_mode') || (window.innerWidth < 800 ? 'cards' : 'grid'));
      refreshChip(); updateProgress();
      if (!$('view-report').hidden) renderReport();
    } catch (err) {
      S.loaded = false;
      if (err.code === 'AUTH') { SU.api.logout(); showLogin('Wrong PIN – please try again.'); return; }
      $('gridWrap').innerHTML = '<div class="empty">⚠ ' + esc(err.message) + '<br><br><button class="btn primary" id="retry">Try again</button></div>';
      $('retry').onclick = loadAll;
      chip('Offline', 'bad');
    }
  }

  function buildHeader() {
    const c = S.M.cfg;
    $('hdrSchool').textContent = c.SchoolName || 'Sent-Up Marks Register';
    $('hdrMeta').textContent = [c.ExamName, 'Class ' + c.ClassName, S.M.students.length + ' students'].filter(Boolean).join('  •  ');
    document.title = (c.SchoolName || 'Marks') + ' – Marks Register';
  }

  /* ================= drafts (unsaved work survives a refresh / lost network) ================= */
  function persistDraft() {
    const d = {};
    Object.keys(S.dirty).forEach((reg) => {
      Object.keys(S.dirty[reg]).forEach((k) => { (d[reg] = d[reg] || {})[k] = S.marks[reg][k]; });
    });
    try { Object.keys(d).length ? localStorage.setItem(draftKey(), JSON.stringify(d)) : localStorage.removeItem(draftKey()); } catch (e) { /* storage full/blocked */ }
  }
  function restoreDraft() {
    let n = 0;
    try {
      const d = JSON.parse(localStorage.getItem(draftKey()) || '{}');
      Object.keys(d).forEach((reg) => {
        if (!S.marks[reg]) return;
        Object.keys(d[reg]).forEach((k) => {
          if (!(k in S.marks[reg])) return;
          if (S.marks[reg][k] !== d[reg][k]) { S.marks[reg][k] = d[reg][k]; (S.dirty[reg] = S.dirty[reg] || {})[k] = true; n++; }
        });
      });
    } catch (e) { /* ignore */ }
    if (n) setTimeout(() => toast('Restored ' + n + ' unsaved entries from this device – press Save'), 300);
  }

  /* ================= entry grid ================= */
  function buildGrid() {
    const { cols, students, cfg } = S.M;
    const nT = cols.filter((c) => c.component === 'THEORY').length;
    const nP = cols.length - nT;
    let h = '<table class="grid' + (cfg.EntryLocked ? ' locked' : '') + '"><thead><tr>';
    h += '<th class="sticky s0" rowspan="2">Sl</th><th class="sticky s1" rowspan="2">Reg. No.</th><th class="sticky s2" rowspan="2">Student</th>';
    if (nT) h += '<th class="grp" colspan="' + nT + '">THEORY</th>';
    if (nP) h += '<th class="grp" colspan="' + nP + '">PRACTICAL / INTERNAL</th>';
    h += '<th rowspan="2">Aggregate</th><th rowspan="2">Result</th></tr><tr>';
    cols.forEach((c) => {
      h += '<th title="' + esc(c.subject + ' – ' + c.component.toLowerCase()) + '">' + esc(c.header) + '<small>' + (c.sub ? esc(c.sub) + ' · ' : 'max ') + c.full + '</small>' + '</th>';
    });
    h += '</tr></thead><tbody>';
    students.forEach((s) => {
      const m = S.marks[s.reg];
      h += '<tr data-reg="' + esc(s.reg) + '"><td class="id sticky s0">' + esc(s.sl) + '</td><td class="id sticky s1">' + esc(s.reg) + '</td><td class="id name sticky s2">' + esc(s.name) + '</td>';
      cols.forEach((c) => {
        const d = S.dirty[s.reg] && S.dirty[s.reg][c.key];
        h += '<td class="c"><input class="mk' + (d ? ' dirty' : '') + '" data-k="' + esc(c.key) + '" data-full="' + c.full + '" inputmode="text" autocomplete="off" maxlength="6" value="' + esc(m[c.key]) + '"' + (cfg.EntryLocked ? ' readonly' : '') + '></td>';
      });
      h += '<td class="agg"></td><td class="res"></td></tr>';
    });
    h += '</tbody></table>';
    $('gridWrap').innerHTML = students.length ? h : '<div class="empty">No students found in the “Students” sheet.</div>';
    students.forEach((s) => { const tr = rowEl(s.reg); updateRow(tr); validateRow(tr); });
    applyFilter();
  }

  const rowEl = (reg) => $('gridWrap').querySelector('tr[data-reg="' + CSS.escape(reg) + '"]');

  function validateRow(tr) {
    let bad = 0;
    tr.querySelectorAll('input.mk').forEach((inp) => {
      const msg = SU.validateMark(inp.value, Number(inp.dataset.full));
      inp.classList.toggle('err', !!msg); inp.title = msg;
      if (msg) bad++;
    });
    tr.dataset.err = bad ? '1' : '';
    return bad;
  }

  function updateRow(tr) {
    const reg = tr.dataset.reg;
    const r = SU.compute(S.marks[reg], S.M.cols, S.M.cfg);
    tr.querySelector('.agg').textContent = r.agg;
    tr.querySelector('.res').innerHTML = r.result ? '<span class="pill ' + r.result + '">' + r.result + '</span>' : '';
  }

  // "complete" = all columns that count towards the result have a value
  function isComplete(reg) {
    return SU.compute(S.marks[reg], S.M.cols, S.M.cfg).result !== '' ||
      S.M.cols.every((c) => SU.parseMark(S.marks[reg][c.key]).kind !== 'blank');
  }

  /* one place that stores a mark and refreshes every view (grid row, card, sheet, totals) */
  function cleanMark(raw) {
    let v = String(raw).trim().toUpperCase();
    if (/^A/.test(v)) v = 'AB';
    return v.replace(/[^0-9.AB]/g, '');
  }
  function setMark(reg, k, raw) {
    const v = cleanMark(raw);
    S.marks[reg][k] = v;
    (S.dirty[reg] = S.dirty[reg] || {})[k] = true;
    const col = S.M.cols.find((c) => c.key === k);
    const msg = SU.validateMark(v, col.full);
    const tr = rowEl(reg);
    if (tr) {
      const gi = tr.querySelector('input[data-k="' + CSS.escape(k) + '"]');
      if (gi) { if (gi.value !== v) gi.value = v; gi.classList.add('dirty'); gi.classList.toggle('err', !!msg); gi.title = msg; }
      tr.dataset.err = tr.querySelector('input.err') ? '1' : '';
      updateRow(tr);
    }
    updateListItem(reg);
    persistDraft(); refreshChip(); updateProgress(); scheduleSave();
    return { v, msg };
  }

  $('gridWrap').addEventListener('input', (e) => {
    const inp = e.target;
    if (!inp.classList.contains('mk')) return;
    const r = setMark(inp.closest('tr').dataset.reg, inp.dataset.k, inp.value);
    if (r.v !== inp.value) inp.value = r.v;
  });

  $('gridWrap').addEventListener('focusin', (e) => { if (e.target.classList.contains('mk')) e.target.select(); });

  function visibleRows() { return Array.from($('gridWrap').querySelectorAll('tbody tr:not(.hidden)')); }
  function focusCell(tr, idx) { const i = tr && tr.querySelectorAll('input.mk')[idx]; if (i) { i.focus(); i.select(); } }

  $('gridWrap').addEventListener('keydown', (e) => {
    const inp = e.target;
    if (!inp.classList.contains('mk')) return;
    const tr = inp.closest('tr');
    const inputs = Array.from(tr.querySelectorAll('input.mk'));
    const idx = inputs.indexOf(inp);
    const rows = visibleRows(); const ri = rows.indexOf(tr);
    let target = null;
    const down = () => (target = [rows[ri + 1], idx]);
    if (e.key === 'Enter') {
      e.preventDefault();
      if ($('enterDir').value === 'right') target = idx + 1 < inputs.length ? [tr, idx + 1] : [rows[ri + 1], 0]; else down();
    } else if (e.key === 'ArrowDown') { e.preventDefault(); down(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); target = [rows[ri - 1], idx]; }
    else if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length) { e.preventDefault(); target = [tr, idx + 1]; }
    else if (e.key === 'ArrowLeft' && inp.selectionEnd === 0) { e.preventDefault(); target = [tr, idx - 1]; }
    if (target && target[0]) focusCell(target[0], target[1]);
  });

  /* ---- search / filter (applies to both the card list and the grid) ---- */
  const hasErr = (reg) => S.M.cols.some((c) => SU.validateMark(S.marks[reg][c.key], c.full));
  function applyFilter() {
    if (!S.M) return;
    const q = $('search').value.trim().toLowerCase();
    const f = S.filter || 'all';
    S.M.students.forEach((s) => {
      let show = !q || (s.name + ' ' + s.reg + ' ' + s.sl).toLowerCase().includes(q);
      if (show && f === 'incomplete') show = !isComplete(s.reg);
      if (show && f === 'complete') show = isComplete(s.reg);
      if (show && f === 'errors') show = hasErr(s.reg);
      const tr = rowEl(s.reg), el = listEl(s.reg);
      if (tr) tr.classList.toggle('hidden', !show);
      if (el) el.classList.toggle('hidden', !show);
    });
  }
  $('search').addEventListener('input', applyFilter);
  $('filterChips').addEventListener('click', (e) => {
    const b = e.target.closest('.fc'); if (!b) return;
    S.filter = b.dataset.f;
    document.querySelectorAll('.fc').forEach((x) => x.classList.toggle('on', x === b));
    applyFilter();
  });

  function updateProgress() {
    if (!S.M) return;
    const total = S.M.students.length;
    let done = 0, pass = 0, fail = 0;
    S.M.students.forEach((s) => {
      if (isComplete(s.reg)) done++;
      const r = SU.compute(S.marks[s.reg], S.M.cols, S.M.cfg).result;
      if (r === 'Pass') pass++; else if (r === 'Fail' || r === 'Absent') fail++;
    });
    $('progress').textContent = done + ' of ' + total + ' students complete  •  Pass ' + pass + '  •  Fail/Absent ' + fail;
    $('pfill').style.width = (total ? Math.round((done / total) * 100) : 0) + '%';
  }

  /* ================= student cards (phone friendly) ================= */
  const hue = (t) => { let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
  const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const listEl = (reg) => $('listWrap').querySelector('.stu[data-reg="' + CSS.escape(reg) + '"]');

  function listItemHTML(s) {
    const r = SU.compute(S.marks[s.reg], S.M.cols, S.M.cfg);
    const pct = Math.round((r.filled / r.total) * 100);
    return '<div class="av" style="background:hsl(' + hue(s.reg) + ',55%,48%)">' + esc(initials(s.name)) + '</div>' +
      '<div class="sinfo"><div class="sname">' + esc(s.sl) + '. ' + esc(s.name) + '</div>' +
      '<div class="ssub">' + esc(s.reg) + (s.father ? ' · ' + esc(s.father) : '') + '</div>' +
      '<div class="mini"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="sright"><b>' + (r.agg === '' ? '–' : r.agg) + '</b>' +
      (r.result ? '<span class="pill ' + r.result + '">' + r.result + '</span>' : '<span class="pill todo">' + r.filled + '/' + r.total + '</span>') + '</div>';
  }
  function buildList() {
    $('listWrap').innerHTML = S.M.students.length
      ? S.M.students.map((s) => '<button class="stu" data-reg="' + esc(s.reg) + '">' + listItemHTML(s) + '</button>').join('')
      : '<div class="empty">No students found in the “Students” sheet.</div>';
    S.M.students.forEach((s) => { const el = listEl(s.reg); if (el) el.classList.toggle('err', hasErr(s.reg)); });
    applyFilter();
  }
  function updateListItem(reg) {
    const el = listEl(reg); if (!el) return;
    el.innerHTML = listItemHTML(S.byReg[reg]);
    el.classList.toggle('err', hasErr(reg));
  }
  $('listWrap').addEventListener('click', (e) => { const b = e.target.closest('.stu'); if (b) openSheet(b.dataset.reg); });

  function setMode(m) {
    S.mode = m; try { localStorage.setItem('su_mode', m); } catch (e) { /* ignore */ }
    $('listWrap').hidden = m !== 'cards';
    $('gridBox').hidden = m !== 'grid';
    document.querySelectorAll('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  }
  $('viewSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });

  /* ---- full-screen entry sheet for one student ---- */
  const SH = { reg: null, pushed: false };
  const shownRegs = () => S.M.students.filter((s) => { const el = listEl(s.reg); return el && !el.classList.contains('hidden'); }).map((s) => s.reg);

  function openSheet(reg) {
    SH.reg = reg; renderSheet(true);
    $('sheet').hidden = false; document.body.classList.add('noscroll');
    if (!SH.pushed) { history.pushState({ sheet: 1 }, ''); SH.pushed = true; }
  }
  function hideSheet() {
    const reg = SH.reg;
    $('sheet').hidden = true; document.body.classList.remove('noscroll'); SH.reg = null;
    const el = reg && listEl(reg); if (el) el.scrollIntoView({ block: 'center' });
  }
  function closeSheet() { if (SH.pushed) history.back(); else hideSheet(); }
  window.addEventListener('popstate', () => { SH.pushed = false; if (!$('sheet').hidden) hideSheet(); });

  function renderSheet(focus) {
    const s = S.byReg[SH.reg]; const regs = shownRegs(); const i = regs.indexOf(s.reg);
    const ro = S.M.cfg.EntryLocked;
    $('shName').textContent = s.name;
    $('shReg').textContent = 'Sl ' + s.sl + ' · ' + s.reg;
    $('shPos').textContent = i >= 0 ? (i + 1) + ' / ' + regs.length : '';
    let h = '<div class="sinfo-box"><div><small>Father</small>' + esc(s.father || '–') + '</div><div><small>Mother</small>' + esc(s.mother || '–') +
      '</div><div><small>Date of birth</small>' + esc(s.dob || '–') + '</div><div><small>Gender</small>' + esc(s.gender || '–') + '</div></div>';
    [['THEORY', 'THEORY MARKS'], ['PRACTICAL', 'PRACTICAL / INTERNAL']].forEach(([comp, title]) => {
      const cs = S.M.cols.filter((c) => c.component === comp);
      if (!cs.length) return;
      h += '<div class="sec">' + title + '</div><div class="tiles">';
      cs.forEach((c) => {
        const v = S.marks[s.reg][c.key]; const msg = SU.validateMark(v, c.full);
        h += '<div class="tile' + (msg ? ' err' : '') + '" data-k="' + esc(c.key) + '"><button type="button" class="ab' + (v === 'AB' ? ' on' : '') + '" tabindex="-1">AB</button>' +
          '<span class="tl">' + esc(c.header) + (c.sub ? ' · ' + esc(c.sub) : '') + '</span><span class="tm">Max ' + c.full + '</span>' +
          '<input inputmode="decimal" enterkeyhint="next" autocomplete="off" maxlength="6" value="' + esc(v) + '"' + (ro ? ' readonly' : '') + '>' +
          '<span class="em">' + esc(msg) + '</span></div>';
      });
      h += '</div>';
    });
    $('shBody').innerHTML = h; $('shBody').scrollTop = 0;
    $('shPrev').disabled = i <= 0; $('shNext').disabled = i < 0 || i >= regs.length - 1;
    sheetSummary();
    if (focus && !ro) { const f = Array.from($('shBody').querySelectorAll('.tile input')).find((x) => !x.value) ; if (f) setTimeout(() => f.focus(), 120); }
  }
  function sheetSummary() {
    const r = SU.compute(S.marks[SH.reg], S.M.cols, S.M.cfg);
    $('shAgg').textContent = r.agg === '' ? '–' : r.agg;
    $('shRes').innerHTML = r.result ? '<span class="pill ' + r.result + '">' + r.result + '</span>' : '<span class="pill todo">' + r.filled + '/' + r.total + '</span>';
  }
  function tileSet(tile, raw) {
    const inp = tile.querySelector('input');
    const r = setMark(SH.reg, tile.dataset.k, raw);
    inp.value = r.v;
    tile.classList.toggle('err', !!r.msg); tile.querySelector('.em').textContent = r.msg;
    tile.querySelector('.ab').classList.toggle('on', r.v === 'AB');
    sheetSummary();
  }
  function stepStudent(d) {
    const regs = shownRegs(); const i = regs.indexOf(SH.reg); const n = regs[i + d];
    if (n) { SH.reg = n; renderSheet(true); }
  }
  $('shBody').addEventListener('input', (e) => { const t = e.target.closest('.tile'); if (t && e.target.tagName === 'INPUT') tileSet(t, e.target.value); });
  $('shBody').addEventListener('click', (e) => {
    const b = e.target.closest('.ab'); if (!b || S.M.cfg.EntryLocked) return;
    const t = b.closest('.tile'); tileSet(t, b.classList.contains('on') ? '' : 'AB');
  });
  $('shBody').addEventListener('focusin', (e) => { if (e.target.tagName === 'INPUT') e.target.select(); });
  $('shBody').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    const ins = Array.from($('shBody').querySelectorAll('.tile input')); const i = ins.indexOf(e.target);
    if (i < ins.length - 1) ins[i + 1].focus(); else { e.target.blur(); if (!$('shNext').disabled) stepStudent(1); }
  });
  $('shPrev').addEventListener('click', () => stepStudent(-1));
  $('shNext').addEventListener('click', () => stepStudent(1));
  $('shClose').addEventListener('click', closeSheet);

  /* ================= saving ================= */
  function scheduleSave() {
    clearTimeout(S.timer);
    const sec = Number(CFG.AUTOSAVE_SECONDS) || 0;
    if (sec > 0 && !S.M.cfg.EntryLocked) S.timer = setTimeout(save, sec * 1000);
  }

  function hasValidDirty() {
    return Object.keys(S.dirty).some((reg) => Object.keys(S.dirty[reg]).some((k) => {
      const col = S.M.cols.find((c) => c.key === k);
      return !SU.validateMark(S.marks[reg][k], col.full);
    }));
  }

  async function save(manual) {
    clearTimeout(S.timer);
    if (S.saving || !S.M) return;
    if (S.M.cfg.EntryLocked) { toast('Entry is locked'); return; }
    // snapshot of what we are about to send
    const snap = {}; let invalid = 0; const rows = [];
    Object.keys(S.dirty).forEach((reg) => {
      const values = {};
      Object.keys(S.dirty[reg]).forEach((k) => {
        const col = S.M.cols.find((c) => c.key === k);
        const v = S.marks[reg][k];
        if (SU.validateMark(v, col.full)) { invalid++; return; }
        values[k] = v;
      });
      if (Object.keys(values).length) { rows.push({ reg, values }); snap[reg] = values; }
    });
    if (!rows.length) { if (manual === true) toast(invalid ? invalid + ' cell(s) have errors – fix the red cells first' : 'Nothing to save'); refreshChip(); return; }

    S.saving = true; refreshChip();
    let ok = false, failed = false;
    try {
      await SU.api.save(rows);
      Object.keys(snap).forEach((reg) => Object.keys(snap[reg]).forEach((k) => {
        if (S.marks[reg][k] === snap[reg][k]) {
          delete S.dirty[reg][k];
          const inp = rowEl(reg) && rowEl(reg).querySelector('input[data-k="' + CSS.escape(k) + '"]');
          if (inp) inp.classList.remove('dirty');
        }
        if (!Object.keys(S.dirty[reg]).length) delete S.dirty[reg];
      }));
      persistDraft();
      if (manual === true) toast('Saved ✓' + (invalid ? ' (' + invalid + ' cell(s) with errors skipped)' : ''));
      banner(SU.api.demo ? $('banner').textContent : '');
      ok = true;
    } catch (err) {
      if (err.code === 'AUTH') { SU.api.logout(); showLogin('Session expired – enter the PIN again. Your entries are kept on this device.'); }
      else if (err.code === 'LOCKED') { S.M.cfg.EntryLocked = true; banner('Entry has been locked by the administrator.', true); }
      else { chip('Save failed – will retry', 'bad'); toast('Save failed: ' + err.message, 5000); S.timer = setTimeout(save, 15000); failed = true; }
    } finally {
      S.saving = false;
      if (!failed) refreshChip();
      // entries typed while the request was in flight
      if (ok && hasValidDirty()) scheduleSave();
    }
  }
  $('btnSave').addEventListener('click', () => save(true));
  $('btnReload').addEventListener('click', async () => {
    if (dirtyCount() && !confirm('You have unsaved entries. They stay on this device and will be re-applied after reload. Continue?')) return;
    persistDraft(); loadAll();
  });
  window.addEventListener('beforeunload', (e) => { if (dirtyCount()) { e.preventDefault(); e.returnValue = ''; } });

  /* ================= report preview ================= */
  function renderReport() {
    if (!S.M) return;
    const L = SU.buildLayout(S.M, S.marks);
    const nF = L.fixed.length, nM = L.markCols.length, last = nF + nM + 2;
    const cw = (w) => '<col style="width:' + Math.round(w * 7.4) + 'px">';
    let h = '<table class="reg"><colgroup>' + L.fixed.map((f) => cw(f.w)).join('') + L.markCols.map((m) => cw(m.w)).join('') + cw(6.3) + cw(5.9) + '</colgroup><tbody>';
    h += '<tr><td class="t1" colspan="' + last + '" style="height:42px">' + esc(L.cfg.TitleLine) + '</td></tr>';
    h += '<tr style="height:50px"><td class="t2" colspan="5">' + esc(L.cfg.ExamName) + '</td><td class="t2" colspan="' + (last - 5 - 7) + '">SCHOOL NAME :- ' + esc(L.cfg.SchoolName) + '</td><td class="t2" colspan="7">UDISE CODE-' + esc(L.cfg.UdiseCode) + '</td></tr>';
    h += '<tr style="height:38px"><td class="t3" colspan="' + nF + '">TOTAL NO. OF STUDENT REGISTERED  : ' + L.rows.length + '</td>';
    if (L.theoryCount) h += '<td class="b" colspan="' + L.theoryCount + '">MARKS OBTAINED ( THEORY )</td>';
    if (L.pracCount) h += '<td class="b" style="font-size:9px" colspan="' + (L.pracCount + 1) + '">MARKS OBTAINED ( PRACTICAL &amp; INTERNAL ASSESMENT)</td>'; else h += '<td></td>';
    h += '<td></td></tr>';
    const c = L.counts;
    const hc = [[2, "BOY'S", c.boys], [2, "GIRL'S", c.girls], [1, 'TOTAL', c.boys + c.girls], [1, 'REGULAR', c.regular], [1, 'PRIVATE', c.private], [2, 'TOTAL', c.regular + c.private]];
    h += '<tr>' + hc.map((x) => '<td colspan="' + x[0] + '">' + x[1] + '</td>').join('');
    L.groups.forEach((g) => { h += g.sub ? '<td colspan="' + g.cols.length + '" rowspan="2">' + esc(g.header) + '</td>' : '<th class="vh" rowspan="3"><span class="v">' + esc(g.header) + '</span></th>'; });
    h += '<th class="vh" rowspan="3"><span class="v">AGGREGATE MARKS</span></th><th class="vh" rowspan="3"><span class="v">Result</span></th></tr>';
    h += '<tr>' + hc.map((x) => '<td colspan="' + x[0] + '">' + x[2] + '</td>').join('') + '</tr>';
    h += '<tr style="height:62px">' + L.fixed.map((f) => '<td style="font-size:9px">' + (f.vert ? '<span class="v">' + esc(f.label) + '</span>' : esc(f.label)) + '</td>').join('');
    L.markCols.forEach((m) => { if (m.sub) h += '<td><span class="v" style="font-size:9px">' + esc(m.sub) + '</span></td>'; });
    h += '</tr>';
    h += '<tr class="nums">' + L.fixed.map((f) => '<td>' + f.no + '</td>').join('') + L.markCols.map((m) => '<td>' + esc(m.no) + '</td>').join('') + '<td>' + L.aggNo + '</td><td>' + L.resNo + '</td></tr>';
    L.rows.forEach((row) => {
      const s = row.s;
      h += '<tr style="height:30px"><td>' + esc(s.sl) + '</td><td>' + esc(s.schoolCode) + '</td><td>' + esc(s.schoolName) + '</td><td>' + esc(s.reg) + '</td>' +
        '<td class="l">' + esc(s.name) + '</td><td class="l">' + esc(s.mother) + '</td><td class="l">' + esc(s.father) + '</td><td>' + esc(s.dob) + '</td><td>' + esc(s.gender) + '</td>';
      L.markCols.forEach((m) => { const p = SU.parseMark(row.vals[m.key], m.full); h += '<td>' + (p.kind === 'num' ? p.n : p.kind === 'ab' ? 'AB' : '') + '</td>'; });
      h += '<td>' + row.agg + '</td><td>' + esc(row.result) + '</td></tr>';
    });
    h += '</tbody></table>';
    $('paper').innerHTML = h;
    const aggs = L.rows.map((r) => r.agg).filter((a) => a !== '');
    const cnt = (x) => L.rows.filter((r) => r.result === x).length;
    const card = (cls, num, lab) => '<div class="stat ' + cls + '"><b>' + num + '</b><span>' + lab + '</span></div>';
    $('stats').innerHTML = card('', L.rows.length, 'Students') + card('p', L.counts.boys + ' / ' + L.counts.girls, 'Boys / Girls') +
      card('g', cnt('Pass'), 'Pass') + card('r', cnt('Fail') + cnt('Absent'), 'Fail / Absent') +
      card('o', aggs.length ? Math.round(aggs.reduce((a, b) => a + b, 0) / aggs.length) : '–', 'Average aggregate') +
      card('', aggs.length ? Math.max.apply(null, aggs) : '–', 'Highest aggregate');
    applyZoom();
    const n = dirtyCount();
    $('reportNote').textContent = n ? '⚠ ' + n + ' unsaved entries are included in this report' : L.rows.length + ' students';
  }

  S.zoom = window.innerWidth < 800 ? 0.45 : 1;
  function applyZoom() { $('paper').style.zoom = S.zoom; $('zVal').textContent = Math.round(S.zoom * 100) + '%'; }
  $('zIn').addEventListener('click', () => { S.zoom = Math.min(1.5, +(S.zoom + 0.1).toFixed(2)); applyZoom(); });
  $('zOut').addEventListener('click', () => { S.zoom = Math.max(0.25, +(S.zoom - 0.1).toFixed(2)); applyZoom(); });

  async function runExport(btn, fn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      if (dirtyCount()) await save();
      await fn(SU.buildLayout(S.M, S.marks));
    } catch (err) { console.error(err); toast('Export failed: ' + err.message, 6000); }
    finally { btn.disabled = false; btn.textContent = old; }
  }
  $('btnPdf').addEventListener('click', (e) => runExport(e.currentTarget, (L) => SU.exportPdf(L)));
  $('btnXlsx').addEventListener('click', (e) => runExport(e.currentTarget, (L) => SU.exportXlsx(L)));
  $('btnPrint').addEventListener('click', () => { renderReport(); window.print(); });

  /* ================= tabs ================= */
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $('view-entry').hidden = t.dataset.view !== 'entry';
    $('view-report').hidden = t.dataset.view !== 'report';
    if (t.dataset.view === 'report') renderReport(); else applyFilter();
  }));

  /* ================= start ================= */
  if (!SU.api.demo && !SU.api.pin) showLogin(); else loadAll();
})();
