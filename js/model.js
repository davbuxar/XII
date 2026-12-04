/* Core model: parsing marks, computing aggregate/result, building the report layout.
   Everything here is driven by the masters coming from the Google Sheet. */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});

  const yes = (v) => /^(y|yes|true|1)$/i.test(String(v == null ? '' : v).trim());

  /* ---------- mark value helpers ---------- */
  // returns {kind:'blank'|'ab'|'num'|'bad', n}
  // pass `full` to also treat values above the maximum as 'bad' (they are then ignored in totals/reports)
  SU.parseMark = function (v, full) {
    if (v === null || v === undefined) return { kind: 'blank' };
    const s = String(v).trim();
    if (s === '') return { kind: 'blank' };
    if (/^(ab|a|absent)$/i.test(s)) return { kind: 'ab' };
    if (/^\d+(\.\d+)?$/.test(s)) {
      const n = parseFloat(s);
      return full !== undefined && n > full ? { kind: 'bad' } : { kind: 'num', n };
    }
    return { kind: 'bad' };
  };

  // validate one cell against full marks -> error text or ''
  SU.validateMark = function (v, full) {
    const p = SU.parseMark(v);
    if (p.kind === 'bad') return 'Enter a number or AB';
    if (p.kind === 'num' && p.n > full) return 'Maximum is ' + full;
    return '';
  };

  /* ---------- masters normalisation ---------- */
  SU.normaliseMasters = function (raw) {
    const cfg = Object.assign(
      {
        SchoolName: '',
        UdiseCode: '',
        SchoolCode: '',
        ClassName: '10th',
        TitleLine: '',
        ExamName: '',
        PassPercent: 30,
        FooterRight: '',
        EntryLocked: 'FALSE',
        AggregateColNo: '',
        ResultColNo: '',
      },
      raw.config || {}
    );
    cfg.PassPercent = Number(cfg.PassPercent) || 30;
    cfg.EntryLocked = yes(cfg.EntryLocked);

    let cols = (raw.subjects || [])
      .filter((r) => r && String(r.Key || '').trim() !== '')
      .map((r, i) => ({
        order: Number(r.Order) || i + 1,
        key: String(r.Key).trim(),
        no: r.ColNo === '' || r.ColNo == null ? '' : r.ColNo,
        subject: String(r.Subject || r.Key).trim(),
        component: /^p/i.test(String(r.Component || '')) ? 'PRACTICAL' : 'THEORY',
        header: String(r.Header || '').trim(),
        sub: String(r.SubHeader || '').trim(),
        full: Number(r.FullMarks) || 0,
        inAgg: yes(r.InAggregate),
        inRes: yes(r.InResult),
      }));
    // theory block first, then practical block; keep sheet order inside each
    cols.sort((a, b) => (a.component === b.component ? a.order - b.order : a.component === 'THEORY' ? -1 : 1));

    const students = (raw.students || [])
      .filter((s) => s && String(s.RegNo || '').trim() !== '')
      .map((s, i) => ({
        sl: s.SlNo === '' || s.SlNo == null ? i + 1 : s.SlNo,
        schoolCode: s.SchoolCode,
        schoolName: s.SchoolName,
        reg: String(s.RegNo).trim(),
        name: String(s.StudentName || '').trim(),
        mother: String(s.MotherName || '').trim(),
        father: String(s.FatherName || '').trim(),
        dob: String(s.DOB || '').trim(),
        gender: String(s.Gender || '').trim().toUpperCase(),
        type: /^p/i.test(String(s.Type || '')) ? 'PRIVATE' : 'REGULAR',
      }));

    return { cfg, cols, students };
  };

  /* ---------- aggregate + result ---------- */
  // m: {key: value}. returns {agg, result, complete, filled, total}
  SU.compute = function (m, cols, cfg) {
    m = m || {};
    let agg = 0;
    let filled = 0;
    cols.forEach((c) => {
      const p = SU.parseMark(m[c.key], c.full);
      if (p.kind !== 'blank') filled++;
      if (c.inAgg && p.kind === 'num') agg += p.n;
    });

    // pass rule: for each subject flagged InResult, (theory + practical parts) >= PassPercent% of its full marks
    const subjects = {};
    cols.forEach((c) => {
      if (!c.inRes) return;
      (subjects[c.subject] = subjects[c.subject] || []).push(c);
    });
    let pending = false, absent = false, fail = false;
    Object.keys(subjects).forEach((s) => {
      let got = 0, full = 0;
      subjects[s].forEach((c) => {
        const p = SU.parseMark(m[c.key], c.full);
        full += c.full;
        if (p.kind === 'blank' || p.kind === 'bad') pending = true;
        else if (p.kind === 'ab') absent = true;
        else got += p.n;
      });
      if (got * 100 < cfg.PassPercent * full) fail = true;
    });
    let result = '';
    if (!Object.keys(subjects).length) result = '';
    else if (pending) result = '';
    else if (absent) result = 'Absent';
    else result = fail ? 'Fail' : 'Pass';

    return { agg: filled ? agg : '', result, filled, total: cols.length };
  };

  /* ---------- report layout (shared by HTML, Excel and PDF) ---------- */
  SU.buildLayout = function (M, marks) {
    const { cfg, cols, students } = M;
    const theory = cols.filter((c) => c.component === 'THEORY');
    const prac = cols.filter((c) => c.component === 'PRACTICAL');

    // fixed identity columns (same as the school's format)
    const fixed = [
      { id: 'sl', label: 'SL.NO.', no: 1, w: 4.3, vert: true },
      { id: 'sc', label: 'SCHOOL CODE', no: 2, w: 5.7, vert: true },
      { id: 'sn', label: 'SCHOOL / +2 SCHOOL NAME', no: 3, w: 10.3 },
      { id: 'reg', label: 'REGISTRATION NO.', no: 4, w: 10.9 },
      { id: 'name', label: 'NAME OF STUDENT', no: 5, w: 13.6, left: true },
      { id: 'mother', label: "MOTHER'S NAME", no: 6, w: 12, left: true },
      { id: 'father', label: "FATHER'S NAME", no: 7, w: 12.1, left: true },
      { id: 'dob', label: 'DATE OF BIRTH', no: 8, w: 10.6 },
      { id: 'gender', label: 'GENDER', no: 9, w: 7.6 },
    ];

    const MW = 4.4; // width of a marks column
    const markCols = theory.concat(prac).map((c) => Object.assign({ id: 'm:' + c.key, w: MW }, c));

    // header groups across the marks block (rows 4-6)
    const groups = [];
    markCols.forEach((c) => {
      const last = groups[groups.length - 1];
      if (c.sub && last && last.sub && last.header === c.header && last.component === c.component) {
        last.cols.push(c);
      } else {
        groups.push({ header: c.header, component: c.component, sub: !!c.sub, cols: [c] });
      }
    });

    const lastNo = markCols.reduce((mx, c) => Math.max(mx, Number(c.no) || 0), 9);
    const aggNo = cfg.AggregateColNo || lastNo + 1;
    const resNo = cfg.ResultColNo || Number(aggNo) + 1;

    const counts = { boys: 0, girls: 0, regular: 0, private: 0 };
    students.forEach((s) => {
      if (/^(m|male|boy)/i.test(s.gender)) counts.boys++;
      else if (/^(f|female|girl)/i.test(s.gender)) counts.girls++;
      if (s.type === 'PRIVATE') counts.private++;
      else counts.regular++;
    });
    counts.total = students.length;

    const rows = students.map((s, i) => {
      const r = SU.compute(marks[s.reg], cols, cfg);
      return { s, i, vals: marks[s.reg] || {}, agg: r.agg, result: r.result };
    });

    return { cfg, fixed, markCols, groups, theoryCount: theory.length, pracCount: prac.length, aggNo, resNo, counts, rows };
  };

  // is the string drawable with the built-in PDF fonts (Latin-1)?
  SU.isLatin = (t) => !/[^\u0000-\u00ff\u2018\u2019\u201c\u201d\u2013\u2014]/.test(String(t));

  SU.rowCells = function (L, row) {
    const s = row.s;
    return {
      sl: s.sl, sc: s.schoolCode, sn: s.schoolName, reg: s.reg, name: s.name,
      mother: s.mother, father: s.father, dob: s.dob, gender: s.gender,
    };
  };
})(window);
