/* PDF export – draws the register (A4 landscape) with jsPDF, repeating the header block on every page.
   Latin text is real vector text. Anything the built-in PDF fonts cannot draw (e.g. the Hindi title and
   footer) is rendered by the browser to an image first, so Devanagari shapes correctly. */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});

  const PT = 0.3528;                 // 1 pt in mm
  const PAGE_W = 297, PAGE_H = 210;
  const ML = 4, MR = 4, MT = 4, FOOT = 24; // margins (mm); FOOT = space kept free at bottom
  const FONT_STACK = '"Noto Sans Devanagari","Nirmala UI",Mangal,"Kohinoor Devanagari","Lohit Devanagari",FreeSans,Arial,sans-serif';

  /* ---- render text with the browser (for Devanagari etc.) -> PNG data URL ---- */
  const rasterCache = {};
  function raster(text, wMm, hMm, pt, bold, align) {
    const ck = [text, wMm, hMm, pt, bold, align].join('|');
    if (rasterCache[ck]) return rasterCache[ck];
    const K = 8; // px per mm (~200 dpi)
    const cv = document.createElement('canvas');
    cv.width = Math.round(wMm * K); cv.height = Math.round(hMm * K);
    const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.textBaseline = 'top';
    const paras = String(text).split(/\r?\n/);
    let size = pt, lines, lh;
    for (;;) {
      g.font = (bold ? 'bold ' : '') + size * PT * K + 'px ' + FONT_STACK;
      lines = [];
      paras.forEach((p) => {
        let cur = '';
        p.split(/\s+/).forEach((w) => {
          const t = cur ? cur + ' ' + w : w;
          if (g.measureText(t).width <= cv.width - 4 || !cur) cur = t; else { lines.push(cur); cur = w; }
        });
        lines.push(cur);
      });
      lh = size * PT * K * 1.3;
      if (lines.length * lh <= cv.height || size <= 5) break;
      size -= 0.5;
    }
    const top = Math.max(0, (cv.height - lines.length * lh) / 2);
    lines.forEach((ln, i) => {
      const w = g.measureText(ln).width;
      const x = align === 'right' ? cv.width - w - 2 : align === 'left' ? 2 : (cv.width - w) / 2;
      g.fillText(ln, x, top + i * lh);
    });
    return (rasterCache[ck] = cv.toDataURL('image/png'));
  }

  SU.exportPdf = async function (L) {
    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    doc.setLineWidth(0.2);
    doc.setDrawColor(0);
    doc.setTextColor(0);

    const cfg = L.cfg;
    const nF = L.fixed.length, nM = L.markCols.length;

    /* ---- column x positions ---- */
    const widths = L.fixed.map((f) => f.w).concat(L.markCols.map((m) => m.w), [6.3, 5.9]);
    const sum = widths.reduce((a, b) => a + b, 0);
    const k = (PAGE_W - ML - MR) / sum;
    const xs = [ML];
    widths.forEach((w) => xs.push(xs[xs.length - 1] + w * k));
    const X = (i) => xs[i];
    const W = (i, j) => xs[j + 1] - xs[i]; // width of columns i..j
    const cAgg = nF + nM, cRes = cAgg + 1, lastCol = cRes;

    /* ---- text helpers ---- */
    function setFont(pt, bold) { doc.setFont('times', bold ? 'bold' : 'normal'); doc.setFontSize(pt); }

    function wrap(text, maxW) { return doc.splitTextToSize(String(text), maxW); }

    // horizontal text in a box
    function textBox(x, y, w, h, text, o) {
      o = o || {};
      if (text === null || text === undefined || text === '') return;
      text = String(text);
      const size = o.size || 7;
      if (!SU.isLatin(text)) {
        doc.addImage(raster(text, w, h, size, o.bold, o.align || 'center'), 'PNG', x, y, w, h);
        return;
      }
      setFont(size, o.bold);
      const lines = wrap(text, w - 1.2);
      const lh = size * PT * 1.15;
      const total = lines.length * lh;
      let ty = y + (h - total) / 2 + lh * 0.78;
      lines.forEach((ln, i) => {
        const al = o.align || 'center';
        const tx = al === 'left' ? x + 0.8 : al === 'right' ? x + w - 0.8 : x + w / 2;
        doc.text(ln, tx, ty + i * lh, { align: al });
      });
    }

    // vertical (rotated 90°) text in a box
    function textVert(x, y, w, h, text, o) {
      o = o || {};
      text = String(text || '');
      if (!text) return;
      let size = o.size || 8;
      setFont(size, false);
      const maxLen = h - 2;
      let lines;
      for (;;) {
        setFont(size, false);
        lines = [];
        let cur = '';
        text.split(/\s+/).forEach((wd) => {
          const t = cur ? cur + ' ' + wd : wd;
          if (doc.getTextWidth(t) <= maxLen || !cur) cur = t; else { lines.push(cur); cur = wd; }
        });
        lines.push(cur);
        const fitsLen = lines.every((l) => doc.getTextWidth(l) <= maxLen);
        const fitsWid = lines.length * size * PT * 1.15 <= w;
        if ((fitsLen && fitsWid) || size <= 4.5) break;
        size -= 0.5;
      }
      const lh = size * PT * 1.15;
      const totalW = lines.length * lh;
      lines.forEach((ln, i) => {
        const tw = doc.getTextWidth(ln);
        const tx = x + (w - totalW) / 2 + lh * (i + 0.78);
        doc.text(ln, tx, y + h / 2 + tw / 2, { angle: 90 });
      });
    }

    const box = (x, y, w, h) => doc.rect(x, y, w, h, 'S');
    function cell(x, y, w, h, text, o) {
      box(x, y, w, h);
      if (o && o.vert) textVert(x, y, w, h, text, o); else textBox(x, y, w, h, text, o);
    }

    /* ---- header block (rows 3–7), repeated on every page ---- */
    const H3 = 10, H4 = 5.5, H5 = 5.5, H6 = 21, H7 = 5;
    function drawHeader(y) {
      const y3 = y, y4 = y3 + H3, y5 = y4 + H4, y6 = y5 + H5, y7 = y6 + H6, yEnd = y7 + H7;

      // row 3
      cell(X(0), y3, W(0, nF - 1), H3, 'TOTAL NO. OF STUDENT REGISTERED  : ' + L.rows.length, { size: 12, bold: true });
      if (L.theoryCount) cell(X(nF), y3, W(nF, nF + L.theoryCount - 1), H3, 'MARKS OBTAINED ( THEORY )', { size: 7.5, bold: true });
      if (L.pracCount) cell(X(nF + L.theoryCount), y3, W(nF + L.theoryCount, cAgg), H3, 'MARKS OBTAINED ( PRACTICAL & INTERNAL ASSESMENT)', { size: 6.5, bold: true });
      else box(X(cAgg), y3, W(cAgg, cAgg), H3);
      box(X(cRes), y3, W(cRes, cRes), H3);

      // rows 4-5 head-count
      const c = L.counts;
      const hc = [
        [0, 1, "BOY'S", c.boys], [2, 3, "GIRL'S", c.girls], [4, 4, 'TOTAL', c.boys + c.girls],
        [5, 5, 'REGULAR', c.regular], [6, 6, 'PRIVATE', c.private], [7, 8, 'TOTAL', c.regular + c.private],
      ];
      hc.forEach(([a, b, lab, val]) => {
        cell(X(a), y4, W(a, b), H4, lab, { size: 8 });
        cell(X(a), y5, W(a, b), H5, val, { size: 8.5 });
      });

      // marks headers
      let ci = nF;
      L.groups.forEach((g) => {
        const span = g.cols.length;
        if (g.sub) {
          cell(X(ci), y4, W(ci, ci + span - 1), H4 + H5, g.header, { size: 8 });
          g.cols.forEach((m, i) => cell(X(ci + i), y6, W(ci + i, ci + i), H6, m.sub, { vert: true, size: 7 }));
        } else {
          cell(X(ci), y4, W(ci, ci), H4 + H5 + H6, g.header, { vert: true, size: 8 });
        }
        ci += span;
      });
      cell(X(cAgg), y4, W(cAgg, cAgg), H4 + H5 + H6, 'AGGREGATE MARKS', { vert: true, size: 8 });
      cell(X(cRes), y4, W(cRes, cRes), H4 + H5 + H6, 'Result', { vert: true, size: 8 });

      // identity labels + column numbers
      L.fixed.forEach((f, i) => cell(X(i), y6, W(i, i), H6, f.label, { vert: f.vert, size: 6.5 }));
      L.fixed.forEach((f, i) => cell(X(i), y7, W(i, i), H7, f.no, { size: 7, bold: true }));
      L.markCols.forEach((m, i) => cell(X(nF + i), y7, W(nF + i, nF + i), H7, m.no, { size: 7, bold: true }));
      cell(X(cAgg), y7, W(cAgg, cAgg), H7, L.aggNo, { size: 7, bold: true });
      cell(X(cRes), y7, W(cRes, cRes), H7, L.resNo, { size: 7, bold: true });
      return yEnd;
    }

    /* ---- footer (page no. + signature block) ---- */
    function drawFooter(page) {
      setFont(9, false);
      doc.text(String(page), PAGE_W / 2, PAGE_H - 6, { align: 'center' });
      if (cfg.FooterRight) {
        const w = 70, h = 17;
        doc.addImage(raster(cfg.FooterRight, w, h, 9, false, 'right'), 'PNG', PAGE_W - MR - w, PAGE_H - h - 3, w, h, 'footerSig', 'FAST');
      }
    }

    /* ---- page 1 title block ---- */
    let y = MT;
    const TH = 13, SH = 13;
    box(X(0), y, W(0, lastCol), TH);
    if (cfg.TitleLine) doc.addImage(raster(cfg.TitleLine, W(0, lastCol) - 2, TH - 1, 12, true, 'center'), 'PNG', X(0) + 1, y + 0.5, W(0, lastCol) - 2, TH - 1);
    y += TH;
    const udiseStart = lastCol - 6;
    cell(X(0), y, W(0, 4), SH, cfg.ExamName, { size: 12, bold: true });
    cell(X(5), y, W(5, udiseStart - 1), SH, 'SCHOOL NAME :-   ' + (cfg.SchoolName || ''), { size: 12, bold: true });
    cell(X(udiseStart), y, W(udiseStart, lastCol), SH, 'UDISE CODE-' + (cfg.UdiseCode || ''), { size: 12, bold: true });
    y += SH;

    /* ---- body ---- */
    let page = 1;
    y = drawHeader(y);
    const bottom = PAGE_H - FOOT;
    const SZ = 7, LH = SZ * PT * 1.18;

    L.rows.forEach((row) => {
      const s = row.s;
      const ident = [s.sl, s.schoolCode, s.schoolName, s.reg, s.name, s.mother, s.father, s.dob, s.gender];
      // row height = tallest wrapped cell
      setFont(SZ, false);
      let lines = 1;
      ident.forEach((v, i) => {
        if (v === '' || v == null) return;
        const t = String(v);
        if (SU.isLatin(t)) lines = Math.max(lines, wrap(t, W(i, i) - 1.2).length);
      });
      const rh = Math.max(7.2, lines * LH + 2);

      if (y + rh > bottom) {
        drawFooter(page);
        doc.addPage();
        page++;
        y = drawHeader(MT);
      }

      ident.forEach((v, i) => cell(X(i), y, W(i, i), rh, v, { size: SZ, align: L.fixed[i].left ? 'left' : 'center' }));
      L.markCols.forEach((m, i) => {
        const p = SU.parseMark(row.vals[m.key], m.full);
        const v = p.kind === 'num' ? p.n : p.kind === 'ab' ? 'AB' : '';
        cell(X(nF + i), y, W(nF + i, nF + i), rh, v, { size: 8 });
      });
      cell(X(cAgg), y, W(cAgg, cAgg), rh, row.agg, { size: 8 });
      cell(X(cRes), y, W(cRes, cRes), rh, row.result, { size: 7 });
      y += rh;
    });
    drawFooter(page);

    const blob = doc.output('blob');
    SU.download(blob, SU.fileBase(L) + '.pdf');
    return { pages: page, blob };
  };
})(window);
