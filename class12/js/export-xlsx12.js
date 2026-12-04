/* Class 12 Excel export – rebuilds the "93121-SCIENCE" register format with ExcelJS. */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});
  const THIN = { style: 'thin', color: { argb: 'FF000000' } };
  const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

  // 30 columns: A Sl | B Reg | C Name | D M/F | E-H languages | I-T electives | U aggregate | V-AC additional | AD result
  const W = [4.1, 7.5, 17.9, 2.9].concat(new Array(16).fill(4.1), [7.7], new Array(8).fill(4.1), [4.1]);
  const LAST = 30;

  SU.buildWorkbook12 = function (L) {
    const cfg = L.cfg;
    const wb = new ExcelJS.Workbook();
    wb.creator = cfg.SchoolName || 'Sent-up register';
    wb.created = new Date();
    const ws = wb.addWorksheet(L.label.toUpperCase(), {
      views: [{ state: 'frozen', ySplit: 8 }],
      pageSetup: {
        paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        printTitlesRow: '5:8',
        margins: { left: 0.25, right: 0.25, top: 0.273, bottom: 0.4, header: 0.2, footer: 0.2 },
      },
    });
    W.forEach((w, i) => (ws.getColumn(i + 1).width = w));
    const col = (n) => ws.getColumn(n).letter;

    function put(r1, c1, r2, c2, value, o) {
      o = o || {};
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        if (o.border !== false) cell.border = BORDER;
        cell.font = { name: 'Cambria', size: o.size || 11, bold: !!o.bold };
        cell.alignment = { horizontal: o.h || 'center', vertical: o.v || 'middle', wrapText: o.wrap !== false && !o.shrink, shrinkToFit: !!o.shrink, textRotation: o.rot || 0 };
      }
      const cell = ws.getCell(r1, c1);
      if (value !== undefined && value !== null) cell.value = value;
      if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
      return cell;
    }

    /* ---- rows 1-4 ---- */
    ws.getRow(1).height = 52.9;
    put(1, 1, 1, LAST, L.title, { size: 17 });
    ws.getRow(2).height = 16.5; ws.getRow(3).height = 16.5;
    put(2, 1, 2, 1, null, {}); put(3, 1, 3, 1, null, {});
    put(2, 2, 2, 4, '+2 School Code :- ', { size: 13, h: 'left' });
    put(3, 2, 3, 4, '+2 School Name:-', { size: 13, h: 'left' });
    put(2, 5, 2, LAST, Number(cfg.SchoolCode) || cfg.SchoolCode, { size: 12 });
    put(3, 5, 3, LAST, cfg.SchoolName, { size: 12 });
    for (let c = 1; c <= LAST; c++) put(4, c, 4, c, null, {});

    /* ---- header rows 5-7 ---- */
    ws.getRow(5).height = 48; ws.getRow(6).height = 16.5; ws.getRow(7).height = 58.5;
    put(5, 1, 7, 1, 'Sl No', { size: 12, rot: 90 });
    put(5, 2, 7, 2, 'Registration. No', { size: 12, rot: 90 });
    const heads = SU.nameHeads(cfg);
    heads.forEach((t, i) => put(5 + i, 3, 5 + i, 3, t, { size: 12 }));
    put(5, 4, 7, 4, 'M/F', { size: 12, rot: 90 });
    put(5, 5, 5, 8, 'Compulsory Language Subjects ', { size: 12 });
    put(6, 5, 6, 8, 'Marks Obtained', { size: 12 });
    ['Subject -1', 'Marks', 'Subject -2', 'Marks'].forEach((t, i) => put(7, 5 + i, 7, 5 + i, t, { size: 12, rot: 90 }));
    put(5, 9, 5, 20, 'Elective Subjects', { size: 12 });
    put(6, 9, 6, 20, 'Marks Obtained', { size: 12 });
    for (let g = 0; g < 3; g++) ['Subject -' + (g + 1), 'Theory', 'Practical', 'Total'].forEach((t, i) => put(7, 9 + g * 4 + i, 7, 9 + g * 4 + i, t, { size: 12, rot: 90, bold: i === 3 }));
    put(5, 21, 7, 21, 'Aggregate & Result', { size: 12, rot: 90 });
    [22, 26].forEach((c0) => {
      put(5, c0, 5, c0 + 3, 'Additional Subject', { size: 12 });
      put(6, c0, 6, c0 + 3, 'Marks Obtained', { size: 12 });
      ['Add. Sub.', 'Theory', 'Practical', 'Total'].forEach((t, i) => put(7, c0 + i, 7, c0 + i, t, { size: 12, rot: 90 }));
    });
    put(5, 30, 7, 30, 'Result', { size: 12, rot: 90 });
    ws.getRow(8).height = 15;
    for (let c = 1; c <= LAST; c++) put(8, c, 8, c, c, { size: 11 });

    /* ---- students ---- */
    const first = 9;
    // column of each slot
    const LANG = { L1: [5, 6], L2: [7, 8] };
    const BLK = { E1: 9, E2: 13, E3: 17, A1: 22, A2: 26 };
    const val = (p) => (p.kind === 'num' ? p.n : p.kind === 'ab' ? 'AB' : null);

    L.rows.forEach((row, idx) => {
      const r = first + idx, st = row.st, sl = row.c.slots;
      ws.getRow(r).height = 57;
      put(r, 1, r, 1, idx + 1, { size: 11 });
      put(r, 2, r, 2, st.reg, { size: 9.5 });
      put(r, 3, r, 3, SU.nameLines(cfg, st).join('\n'), { size: 11, h: 'left' });
      put(r, 4, r, 4, st.gender, { size: 11 });

      ['L1', 'L2'].forEach((id) => {
        const [cn, cm] = LANG[id], s = sl[id];
        put(r, cn, r, cn, s ? s.sb.print : null, { size: 11, rot: 90, shrink: true });
        put(r, cm, r, cm, s ? val(s.t) : null, { size: 11 });
      });
      ['E1', 'E2', 'E3', 'A1', 'A2'].forEach((id) => {
        const c0 = BLK[id], s = sl[id];
        put(r, c0, r, c0, s ? s.sb.print : null, { size: 11, rot: 90, shrink: true });
        put(r, c0 + 1, r, c0 + 1, s && s.sb.theory ? val(s.t) : null, { size: 11 });
        put(r, c0 + 2, r, c0 + 2, s && s.sb.practical ? val(s.p) : null, { size: 11 });
        const tot = put(r, c0 + 3, r, c0 + 3, null, { size: 11 });
        if (s) {
          const a = col(c0 + 1) + r, b = col(c0 + 2) + r;
          tot.value = { formula: `IF(COUNT(${a}:${b})=0,"",SUM(${a}:${b}))`, result: s.total };
        }
      });

      // aggregate & result text, e.g. "339 /PASS"
      const refs = cfg.aggSlots.filter((id) => sl[id]).map((id) => col(LANG[id] ? LANG[id][1] : BLK[id] + 3) + r);
      const u = put(r, 21, r, 21, null, { size: 11 });
      if (row.c.text && refs.length) {
        const suffix = row.c.text.slice(row.c.text.indexOf(' /'));
        u.value = { formula: `TEXT(SUM(${refs.join(',')}),"000")&"${suffix}"`, result: row.c.text };
      }
      put(r, 30, r, 30, null, { size: 11 });
    });

    /* ---- signature line (as in the school's sheet) ---- */
    const fr = first + Math.max(L.rows.length, 1);
    ws.getRow(fr).height = 16;
    put(fr, 21, fr, LAST, cfg.FooterRight, { size: 10, border: false, v: 'top' });

    return wb;
  };

  SU.exportXlsx12 = async function (L) {
    const buf = await SU.buildWorkbook12(L).xlsx.writeBuffer();
    SU.download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), SU.fileBase12(L) + '.xlsx');
  };

  SU.download = SU.download || function (blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
})(window);
