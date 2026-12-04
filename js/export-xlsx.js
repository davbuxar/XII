/* Excel export – rebuilds the school's "SENT-UP" register format with ExcelJS
   (merged headers, rotated labels, borders, widths, print setup, aggregate formulas). */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});

  const THIN = { style: 'thin', color: { argb: 'FF000000' } };
  const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

  SU.buildWorkbook = function (L) {
    const cfg = L.cfg;
    const wb = new ExcelJS.Workbook();
    wb.creator = cfg.SchoolName || 'Sent-up register';
    wb.created = new Date();

    const ws = wb.addWorksheet('Sheet 1', {
      views: [{ state: 'frozen', ySplit: 7 }],
      pageSetup: {
        paperSize: 9, // A4
        orientation: 'landscape',
        fitToPage: true, fitToWidth: 1, fitToHeight: 0,
        printTitlesRow: '3:7',
        margins: { left: 0.118, right: 0.118, top: 0.157, bottom: 1.26, header: 0.118, footer: 0.118 },
      },
    });
    ws.headerFooter.oddFooter = '&C&P&R' + String(cfg.FooterRight || '').replace(/&/g, '&&');

    const nF = L.fixed.length;                 // 9
    const nM = L.markCols.length;
    const cAgg = nF + nM + 1;
    const cRes = cAgg + 1;
    const last = cRes;
    const firstRow = 8;
    const lastRow = firstRow + Math.max(L.rows.length, 1) - 1;

    /* ---- widths ---- */
    L.fixed.forEach((c, i) => (ws.getColumn(i + 1).width = c.w));
    L.markCols.forEach((c, i) => (ws.getColumn(nF + 1 + i).width = c.w));
    ws.getColumn(cAgg).width = 6.3;
    ws.getColumn(cRes).width = 5.9;

    /* ---- helper: write a (possibly merged) boxed cell ---- */
    function put(r1, c1, r2, c2, value, o) {
      o = o || {};
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const cell = ws.getCell(r, c);
          cell.border = BORDER;
          cell.font = { name: o.font || 'Cambria', size: o.size || 10, bold: !!o.bold };
          cell.alignment = {
            horizontal: o.h || 'center',
            vertical: o.v || 'middle',
            wrapText: o.wrap !== false,
            textRotation: o.rot || 0,
          };
        }
      }
      const cell = ws.getCell(r1, c1);
      if (value !== undefined && value !== null) cell.value = value;
      if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
      return cell;
    }
    const col = (n) => ws.getColumn(n).letter;

    /* ---- row 1 : Hindi title ---- */
    ws.getRow(1).height = 41.25;
    put(1, 1, 1, last, cfg.TitleLine, { font: 'Arial', size: 16, bold: true });

    /* ---- row 2 : exam | school | UDISE ---- */
    ws.getRow(2).height = 50.25;
    put(2, 1, 2, 5, cfg.ExamName, { font: 'Times New Roman', size: 16, bold: true });
    put(2, 6, 2, last - 7, ' SCHOOL NAME :-       ' + (cfg.SchoolName || ''), { font: 'Times New Roman', size: 16, bold: true });
    put(2, last - 6, 2, last, 'UDISE CODE-' + (cfg.UdiseCode || ''), { font: 'Times New Roman', size: 16, bold: true });

    /* ---- row 3 : total registered + group captions ---- */
    ws.getRow(3).height = 37.5;
    const total = L.rows.length;
    const totalCell = put(3, 1, 3, nF, null, { font: 'Times New Roman', size: 16, bold: true });
    totalCell.value = {
      formula: `"TOTAL NO. OF STUDENT REGISTERED  : "&COUNT(A${firstRow}:A${lastRow})`,
      result: 'TOTAL NO. OF STUDENT REGISTERED  : ' + total,
    };
    if (L.theoryCount) put(3, nF + 1, 3, nF + L.theoryCount, 'MARKS OBTAINED ( THEORY )', { font: 'Times New Roman', size: 11, bold: true });
    if (L.pracCount) put(3, nF + L.theoryCount + 1, 3, cAgg, 'MARKS OBTAINED ( PRACTICAL & INTERNAL ASSESMENT)', { font: 'Times New Roman', size: 9, bold: true });
    else put(3, cAgg, 3, cAgg, null, {});
    put(3, cRes, 3, cRes, null, {});

    /* ---- rows 4-5 : headcount block ---- */
    ws.getRow(4).height = 15.75;
    ws.getRow(5).height = 15.75;
    const genderCol = col(9);
    const rng = `${genderCol}${firstRow}:${genderCol}${lastRow}`;
    const c = L.counts;
    put(4, 1, 4, 2, "BOY'S", { size: 12 });
    put(4, 3, 4, 4, "GIRL'S", { size: 12 });
    put(4, 5, 4, 5, 'TOTAL', { size: 12 });
    put(4, 6, 4, 6, 'REGULAR', { size: 12 });
    put(4, 7, 4, 7, 'PRIVATE', { size: 12 });
    put(4, 8, 4, 9, 'TOTAL', { size: 12 });
    put(5, 1, 5, 2, null, { size: 12 }).value = { formula: `COUNTIF(${rng},"MALE")`, result: c.boys };
    put(5, 3, 5, 4, null, { size: 12 }).value = { formula: `COUNTIF(${rng},"FEMALE")`, result: c.girls };
    put(5, 5, 5, 5, null, { size: 12 }).value = { formula: 'A5+C5', result: c.boys + c.girls };
    put(5, 6, 5, 6, c.regular, { size: 12 });
    put(5, 7, 5, 7, c.private, { size: 12 });
    put(5, 8, 5, 9, null, { size: 12 }).value = { formula: 'F5+G5', result: c.regular + c.private };

    /* ---- rows 4-6 : marks headers ---- */
    ws.getRow(6).height = 51;
    let cc = nF + 1;
    L.groups.forEach((g) => {
      const span = g.cols.length;
      if (g.sub) {
        put(4, cc, 5, cc + span - 1, g.header, { size: 12 });
        g.cols.forEach((m, i) => put(6, cc + i, 6, cc + i, m.sub, { size: 10, rot: 90 }));
      } else {
        put(4, cc, 6, cc, g.header, { size: 12, rot: 90 });
      }
      cc += span;
    });
    put(4, cAgg, 6, cAgg, 'AGGREGATE MARKS', { size: 12, rot: 90 });
    put(4, cRes, 6, cRes, 'Result', { size: 12, rot: 90 });

    /* ---- row 6 : identity labels, row 7 : column numbers ---- */
    L.fixed.forEach((f, i) => put(6, i + 1, 6, i + 1, f.label, { size: 10, rot: f.vert ? 90 : 0 }));
    ws.getRow(7).height = 15.75;
    L.fixed.forEach((f, i) => put(7, i + 1, 7, i + 1, f.no, { size: 10, bold: true }));
    L.markCols.forEach((m, i) => put(7, nF + 1 + i, 7, nF + 1 + i, m.no === '' ? null : Number(m.no) || m.no, { size: 10, bold: true }));
    put(7, cAgg, 7, cAgg, Number(L.aggNo), { size: 10, bold: true });
    put(7, cRes, 7, cRes, Number(L.resNo), { size: 10, bold: true });

    /* ---- student rows ---- */
    const aggCols = L.markCols.map((m, i) => (m.inAgg ? col(nF + 1 + i) : null)).filter(Boolean);
    L.rows.forEach((row, idx) => {
      const r = firstRow + idx;
      const s = row.s;
      const longest = Math.max(s.name.length / 13, s.mother.length / 11, s.father.length / 11, String(s.schoolName || '').length / 9);
      ws.getRow(r).height = longest > 2 ? 38.25 : 25.5;

      const ident = [
        Number(s.sl) || s.sl, Number(s.schoolCode) || s.schoolCode, s.schoolName, s.reg, s.name, s.mother, s.father, s.dob, s.gender,
      ];
      ident.forEach((v, i) => {
        const left = L.fixed[i].left;
        put(r, i + 1, r, i + 1, v === '' ? null : v, { size: 10, h: left ? 'left' : 'center' });
      });
      L.markCols.forEach((m, i) => {
        const raw = row.vals[m.key];
        const p = SU.parseMark(raw, m.full);
        const v = p.kind === 'num' ? p.n : p.kind === 'ab' ? 'AB' : null;
        put(r, nF + 1 + i, r, nF + 1 + i, v, { size: 10 });
      });
      const aggCell = put(r, cAgg, r, cAgg, null, { size: 10 });
      const refs = aggCols.map((x) => x + r).join(',');
      const anyRef = L.markCols.map((m, i) => col(nF + 1 + i) + r).join(',');
      aggCell.value = aggCols.length
        ? { formula: `IF(COUNTA(${anyRef})=0,"",SUM(${refs}))`, result: row.agg }
        : null;
      put(r, cRes, r, cRes, row.result || null, { size: 10 });
    });

    return wb;
  };

  SU.exportXlsx = async function (L) {
    const wb = SU.buildWorkbook(L);
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    SU.download(blob, SU.fileBase(L) + '.xlsx');
  };

  SU.fileBase = (L) =>
    ('SENTUP-REGISTER-' + (L.cfg.ClassName || '') + '-' + (L.cfg.SchoolCode || L.cfg.UdiseCode || ''))
      .replace(/[^\w\-]+/g, '_').replace(/_+$/, '');

  SU.download = function (blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };
})(window);
