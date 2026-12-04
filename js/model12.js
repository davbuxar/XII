/* Class 12 model. Every student has his/her own subjects (picked from the Subjects catalogue),
   so full marks are looked up per student. Uses SU.parseMark / SU.validateMark from ../js/model.js */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});
  const yes = (v) => /^(y|yes|true|1)$/i.test(String(v == null ? '' : v).trim());
  const norm = (s) => String(s == null ? '' : s).trim();

  SU.STREAMS = [
    { id: 'SCIENCE', label: 'Science' },
    { id: 'ARTS', label: 'Arts' },
    { id: 'COMMERCE', label: 'Commerce' },
  ];

  // slot: id, kind, field in Students sheet
  SU.SLOTS = [
    { id: 'L1', kind: 'lang', field: 'Lang1', title: 'Subject -1' },
    { id: 'L2', kind: 'lang', field: 'Lang2', title: 'Subject -2' },
    { id: 'E1', kind: 'elec', field: 'Elective1', title: 'Subject -1' },
    { id: 'E2', kind: 'elec', field: 'Elective2', title: 'Subject -2' },
    { id: 'E3', kind: 'elec', field: 'Elective3', title: 'Subject -3' },
    { id: 'A1', kind: 'add', field: 'Additional1', title: 'Add. Sub.' },
    { id: 'A2', kind: 'add', field: 'Additional2', title: 'Add. Sub.' },
  ];
  SU.SLOT = {}; SU.SLOTS.forEach((s) => (SU.SLOT[s.id] = s));
  SU.KEYS = ['L1', 'L2', 'E1_T', 'E1_P', 'E2_T', 'E2_P', 'E3_T', 'E3_P', 'A1_T', 'A1_P', 'A2_T', 'A2_P'];

  SU.normaliseMasters12 = function (raw) {
    const cfg = Object.assign({
      SchoolName: '', SchoolCode: '', ClassName: '12th', TitleLine: '', FooterRight: '',
      PassPercent: 30, PassEachComponent: 'TRUE', AggregateSlots: 'L1,L2,E1,E2,E3', ResultSlots: 'L1,L2,E1,E2,E3',
      NameBlockOrder: 'NAME,MOTHER,FATHER', EntryLocked: 'FALSE',
    }, raw.config || {});
    cfg.PassPercent = Number(cfg.PassPercent) || 30;
    cfg.PassEachComponent = yes(cfg.PassEachComponent);
    cfg.EntryLocked = yes(cfg.EntryLocked);
    const list = (v) => String(v).split(',').map((x) => x.trim().toUpperCase()).filter(Boolean);
    cfg.aggSlots = list(cfg.AggregateSlots);
    cfg.resSlots = list(cfg.ResultSlots);
    let order = list(cfg.NameBlockOrder).filter((x) => /^(NAME|MOTHER|FATHER)$/.test(x));
    if (order.length !== 3) order = ['NAME', 'MOTHER', 'FATHER'];
    cfg.nameOrder = order;

    const subj = {};
    (raw.subjects || []).forEach((r) => {
      const name = norm(r.SubjectName);
      if (!name) return;
      subj[name.toLowerCase()] = {
        name, print: norm(r.PrintName) || name, group: norm(r.Group).toUpperCase(),
        theory: Number(r.TheoryFull) || 0, practical: Number(r.PracticalFull) || 0,
      };
    });

    const students = (raw.students || []).filter((s) => norm(s.RegNo)).map((s, i) => {
      const o = {
        sl: s.SlNo === '' || s.SlNo == null ? i + 1 : s.SlNo,
        reg: norm(s.RegNo), name: norm(s.StudentName), mother: norm(s.MotherName), father: norm(s.FatherName),
        gender: norm(s.Gender).toUpperCase().charAt(0), stream: norm(s.Stream).toUpperCase(), subj: {},
      };
      SU.SLOTS.forEach((sl) => {
        const nm = norm(s[sl.field]);
        o.subj[sl.id] = nm ? subj[nm.toLowerCase()] || { name: nm, print: nm, theory: 0, practical: 0, missing: true } : null;
      });
      return o;
    });
    return { cfg, subj, students };
  };

  /* full marks for a key of a student; 0 = not applicable */
  SU.fullOf = function (st, key) {
    const slot = key.slice(0, 2), part = key.slice(3);
    const sb = st.subj[slot];
    if (!sb) return 0;
    if (SU.SLOT[slot].kind === 'lang') return sb.theory + sb.practical;
    return part === 'P' ? sb.practical : sb.theory;
  };
  SU.keysOf = (st) => SU.KEYS.filter((k) => SU.fullOf(st, k) > 0);
  // keys needed before a student counts as complete (additional subjects are optional)
  SU.requiredKeys = (st) => SU.keysOf(st).filter((k) => k[0] !== 'A');

  /* aggregate / result */
  SU.compute12 = function (M, st, m) {
    m = m || {};
    const cfg = M.cfg;
    const part = (key) => {
      const full = SU.fullOf(st, key);
      return full > 0 ? SU.parseMark(m[key], full) : { kind: 'na' };
    };
    const slots = {};
    SU.SLOTS.forEach((sl) => {
      const sb = st.subj[sl.id];
      if (!sb) { slots[sl.id] = null; return; }
      const tk = sl.kind === 'lang' ? sl.id : sl.id + '_T';
      const pk = sl.id + '_P';
      const t = part(tk), p = sl.kind === 'lang' ? { kind: 'na' } : part(pk);
      const num = (x) => (x.kind === 'num' ? x.n : 0);
      const any = [t, p].some((x) => x.kind === 'num' || x.kind === 'ab');
      slots[sl.id] = { sb, t, p, total: any ? num(t) + num(p) : '' };
    });

    let agg = 0, aggAny = false;
    cfg.aggSlots.forEach((id) => { const s = slots[id]; if (s && s.total !== '') { agg += s.total; aggAny = true; } });

    let pending = false, absent = false, fail = false, counted = 0;
    cfg.resSlots.forEach((id) => {
      const s = slots[id]; if (!s) return;
      counted++;
      const tFull = SU.SLOT[id].kind === 'lang' ? s.sb.theory + s.sb.practical : s.sb.theory;
      const pFull = SU.SLOT[id].kind === 'lang' ? 0 : s.sb.practical;
      const comps = [[s.t, tFull], [s.p, pFull]].filter((c) => c[1] > 0);
      let got = 0, full = 0;
      comps.forEach(([x, f]) => {
        full += f;
        if (x.kind === 'blank' || x.kind === 'bad') pending = true;
        else if (x.kind === 'ab') absent = true;
        else {
          got += x.n;
          if (cfg.PassEachComponent && x.n * 100 < cfg.PassPercent * f) fail = true;
        }
      });
      if (!cfg.PassEachComponent && got * 100 < cfg.PassPercent * full) fail = true;
    });
    let result = '';
    if (counted && !pending) result = absent ? 'Absent' : fail ? 'Fail' : 'Pass';

    const keys = SU.keysOf(st);
    const filled = keys.filter((k) => SU.parseMark(m[k]).kind !== 'blank').length;
    const req = SU.requiredKeys(st);
    const reqFilled = req.filter((k) => SU.parseMark(m[k]).kind !== 'blank').length;
    const text = result ? String(agg).padStart(3, '0') + ' /' + (result === 'Pass' ? 'PASS' : result === 'Fail' ? 'FAIL' : 'ABSENT') : '';
    return { slots, agg: aggAny ? agg : '', result, text, filled, total: keys.length, reqFilled, reqTotal: req.length };
  };

  /* report layout for one stream */
  SU.buildLayout12 = function (M, marks, stream) {
    const label = (SU.STREAMS.find((s) => s.id === stream) || { label: stream }).label;
    const sts = M.students.filter((s) => s.stream === stream);
    const rows = sts.map((st) => ({ st, vals: marks[st.reg] || {}, c: SU.compute12(M, st, marks[st.reg]) }));
    const title = String(M.cfg.TitleLine || '').replace(/\{STREAM\}/g, label);
    return { cfg: M.cfg, stream, label, title, rows };
  };

  SU.nameLines = (cfg, st) => cfg.nameOrder.map((t) => (t === 'NAME' ? st.name : t === 'MOTHER' ? st.mother : st.father));
  SU.nameHeads = (cfg) => cfg.nameOrder.map((t) => (t === 'NAME' ? "Student's Name" : t === 'MOTHER' ? "Mother's Name" : "Father's Name"));
  SU.fileBase12 = (L) =>
    ((L.cfg.SchoolCode || '') + '-' + L.label.toUpperCase()).replace(/[^\w\-]+/g, '_');
})(window);
