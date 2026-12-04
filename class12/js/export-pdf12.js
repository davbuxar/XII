/* Class 12 PDF export (A4 landscape, header block repeated on every page).
   Latin text = vector text; Hindi/other text is rendered by the browser to an image so it shapes correctly. */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});
  const PT = 0.3528, PAGE_W = 297, PAGE_H = 210, ML = 4, MR = 4, MT = 4, FOOT = 22;
  const FONT_STACK = '"Noto Sans Devanagari","Nirmala UI",Mangal,"Kohinoor Devanagari","Lohit Devanagari",FreeSans,Arial,sans-serif';
  const W = [4.1, 7.5, 17.9, 2.9].concat(new Array(16).fill(4.1), [7.7], new Array(8).fill(4.1), [4.1]);

  const cache = {};
  function raster(text, wMm, hMm, pt, bold, align) {
    const ck = [text, wMm, hMm, pt, bold, align].join('|');
    if (cache[ck]) return cache[ck];
    const K = 8, cv = document.createElement('canvas');
    cv.width = Math.round(wMm * K); cv.height = Math.round(hMm * K);
    const g = cv.getContext('2d'); g.fillStyle = '#000'; g.textBaseline = 'top';
    let size = pt, lines, lh;
    for (;;) {
      g.font = (bold ? 'bold ' : '') + size * PT * K + 'px ' + FONT_STACK;
      lines = [];
      String(text).split(/\r?\n/).forEach((p) => {
        let cur = '';
        p.split(/\s+/).forEach((w) => { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= cv.width - 4 || !cur) cur = t; else { lines.push(cur); cur = w; } });
        lines.push(cur);
      });
      lh = size * PT * K * 1.3;
      if (lines.length * lh <= cv.height || size <= 5) break;
      size -= 0.5;
    }
    const top = Math.max(0, (cv.height - lines.length * lh) / 2);
    lines.forEach((ln, i) => {
      const w = g.measureText(ln).width;
      g.fillText(ln, align === 'right' ? cv.width - w - 2 : align === 'left' ? 2 : (cv.width - w) / 2, top + i * lh);
    });
    return (cache[ck] = cv.toDataURL('image/png'));
  }

  SU.exportPdf12 = async function (L) {
    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    doc.setLineWidth(0.2); doc.setDrawColor(0); doc.setTextColor(0);
    const cfg = L.cfg;

    const k = (PAGE_W - ML - MR) / W.reduce((a, b) => a + b, 0);
    const xs = [ML]; W.forEach((w) => xs.push(xs[xs.length - 1] + w * k));
    const X = (c) => xs[c - 1];                 // 1-based column
    const CW = (a, b) => xs[b] - xs[a - 1];     // width of columns a..b

    const font = (pt, bold) => { doc.setFont('times', bold ? 'bold' : 'normal'); doc.setFontSize(pt); };
    // wrap on spaces, and break over-long words by character
    function wrap(text, maxW) {
      const out = [];
      doc.splitTextToSize(String(text), maxW).forEach((ln) => {
        if (doc.getTextWidth(ln) <= maxW) { out.push(ln); return; }
        let cur = '';
        for (const ch of ln) { if (doc.getTextWidth(cur + ch) > maxW && cur) { out.push(cur); cur = ch; } else cur += ch; }
        out.push(cur);
      });
      return out;
    }
    function textBox(x, y, w, h, text, o) {
      o = o || {};
      if (text === null || text === undefined || text === '') return;
      text = String(text);
      const size = o.size || 7;
      if (!SU.isLatin(text)) { doc.addImage(raster(text, w, h, size, o.bold, o.align || 'center'), 'PNG', x, y, w, h); return; }
      let sz = size, lines, lh;
      for (;;) {
        font(sz, o.bold); lines = wrap(text, w - 1.2); lh = sz * PT * 1.15;
        if (lines.length * lh <= h - 0.6 || sz <= 4.5) break;
        sz -= 0.5;
      }
      const ty = y + (h - lines.length * lh) / 2 + lh * 0.78, al = o.align || 'center';
      lines.forEach((ln, i) => doc.text(ln, al === 'left' ? x + 0.8 : x + w / 2, ty + i * lh, { align: al === 'left' ? 'left' : 'center' }));
    }
    function textVert(x, y, w, h, text, o) {
      o = o || {};
      text = String(text || ''); if (!text) return;
      let size = o.size || 8, lines;
      for (;;) {
        font(size, o.bold); lines = []; let cur = '';
        text.split(/\s+/).forEach((wd) => { const t = cur ? cur + ' ' + wd : wd; if (doc.getTextWidth(t) <= h - 2 || !cur) cur = t; else { lines.push(cur); cur = wd; } });
        lines.push(cur);
        if ((lines.every((l) => doc.getTextWidth(l) <= h - 2) && lines.length * size * PT * 1.15 <= w) || size <= 4.5) break;
        size -= 0.5;
      }
      const lh = size * PT * 1.15, tw = lines.length * lh;
      lines.forEach((ln, i) => doc.text(ln, x + (w - tw) / 2 + lh * (i + 0.78), y + h / 2 + doc.getTextWidth(ln) / 2, { angle: 90 }));
    }
    function cell(c1, c2, y, h, text, o) {
      const x = X(c1), w = CW(c1, c2);
      doc.rect(x, y, w, h, 'S');
      if (o && o.vert) textVert(x, y, w, h, text, o); else textBox(x, y, w, h, text, o);
    }

    /* ---- header block (rows 5-8) ---- */
    const H5 = 12, H6 = 5, H7 = 22, H8 = 4.5, HB = H5 + H6 + H7 + H8;
    function header(y) {
      const y6 = y + H5, y7 = y6 + H6, y8 = y7 + H7, HT = H5 + H6 + H7;
      cell(1, 1, y, HT, 'Sl No', { vert: true, size: 8 });
      cell(2, 2, y, HT, 'Registration. No', { vert: true, size: 8 });
      const hd = SU.nameHeads(cfg);
      cell(3, 3, y, H5, hd[0], { size: 8 }); cell(3, 3, y6, H6, hd[1], { size: 8 }); cell(3, 3, y7, H7, hd[2], { size: 8 });
      cell(4, 4, y, HT, 'M/F', { vert: true, size: 8 });
      cell(5, 8, y, H5, 'Compulsory Language Subjects', { size: 7.5 }); cell(5, 8, y6, H6, 'Marks Obtained', { size: 7 });
      ['Subject -1', 'Marks', 'Subject -2', 'Marks'].forEach((t, i) => cell(5 + i, 5 + i, y7, H7, t, { vert: true, size: 7.5 }));
      cell(9, 20, y, H5, 'Elective Subjects', { size: 8 }); cell(9, 20, y6, H6, 'Marks Obtained', { size: 7 });
      for (let g = 0; g < 3; g++) ['Subject -' + (g + 1), 'Theory', 'Practical', 'Total'].forEach((t, i) => cell(9 + g * 4 + i, 9 + g * 4 + i, y7, H7, t, { vert: true, size: 7.5, bold: i === 3 }));
      cell(21, 21, y, HT, 'Aggregate & Result', { vert: true, size: 8 });
      [22, 26].forEach((c0) => {
        cell(c0, c0 + 3, y, H5, 'Additional Subject', { size: 7.5 }); cell(c0, c0 + 3, y6, H6, 'Marks Obtained', { size: 6.5 });
        ['Add. Sub.', 'Theory', 'Practical', 'Total'].forEach((t, i) => cell(c0 + i, c0 + i, y7, H7, t, { vert: true, size: 7.5 }));
      });
      cell(30, 30, y, HT, 'Result', { vert: true, size: 8 });
      for (let c = 1; c <= 30; c++) cell(c, c, y8, H8, c, { size: 6.5 });
      return y + HB;
    }
    function footer(page) {
      font(9, false); doc.text(String(page), PAGE_W / 2, PAGE_H - 6, { align: 'center' });
      if (cfg.FooterRight) { const w = 90, h = 8; doc.addImage(raster(cfg.FooterRight, w, h, 9, false, 'right'), 'PNG', PAGE_W - MR - w, PAGE_H - h - 3, w, h, 'sig12', 'FAST'); }
    }

    /* ---- title block (page 1) ---- */
    let y = MT;
    doc.rect(X(1), y, CW(1, 30), 15, 'S');
    if (L.title) doc.addImage(raster(L.title, CW(1, 30) - 2, 14, 12, false, 'center'), 'PNG', X(1) + 1, y + 0.5, CW(1, 30) - 2, 14);
    y += 15;
    cell(1, 1, y, 5.5, '', {}); cell(2, 4, y, 5.5, '+2 School Code :-', { size: 9, align: 'left' }); cell(5, 30, y, 5.5, cfg.SchoolCode, { size: 9 }); y += 5.5;
    cell(1, 1, y, 5.5, '', {}); cell(2, 4, y, 5.5, '+2 School Name:-', { size: 9, align: 'left' }); cell(5, 30, y, 5.5, cfg.SchoolName, { size: 9 }); y += 5.5;

    /* ---- body ---- */
    let page = 1;
    y = header(y);
    const RH = 14, bottom = PAGE_H - FOOT;
    const LANG = { L1: [5, 6], L2: [7, 8] }, BLK = { E1: 9, E2: 13, E3: 17, A1: 22, A2: 26 };
    const val = (p) => (p.kind === 'num' ? p.n : p.kind === 'ab' ? 'AB' : '');

    L.rows.forEach((row, idx) => {
      if (y + RH > bottom) { footer(page); doc.addPage(); page++; y = header(MT); }
      const st = row.st, sl = row.c.slots;
      cell(1, 1, y, RH, idx + 1, { size: 8 });
      cell(2, 2, y, RH, st.reg.replace(/-(?=[^-]*$)/, '-\n'), { size: 6.2 });
      cell(3, 3, y, RH, SU.nameLines(cfg, st).join('\n'), { size: 6.8, align: 'left' });
      cell(4, 4, y, RH, st.gender, { size: 8 });
      ['L1', 'L2'].forEach((id) => {
        const [cn, cm] = LANG[id], s = sl[id];
        cell(cn, cn, y, RH, s ? s.sb.print : '', { vert: true, size: 7.5 });
        cell(cm, cm, y, RH, s ? val(s.t) : '', { size: 8 });
      });
      ['E1', 'E2', 'E3', 'A1', 'A2'].forEach((id) => {
        const c0 = BLK[id], s = sl[id];
        cell(c0, c0, y, RH, s ? s.sb.print : '', { vert: true, size: 7.5 });
        cell(c0 + 1, c0 + 1, y, RH, s && s.sb.theory ? val(s.t) : '', { size: 8 });
        cell(c0 + 2, c0 + 2, y, RH, s && s.sb.practical ? val(s.p) : '', { size: 8 });
        cell(c0 + 3, c0 + 3, y, RH, s ? s.total : '', { size: 8 });
      });
      cell(21, 21, y, RH, row.c.text, { size: 7.5 });
      cell(30, 30, y, RH, '', {});
      y += RH;
    });
    footer(page);

    const blob = doc.output('blob');
    SU.download(blob, SU.fileBase12(L) + '.pdf');
    return { pages: page, blob };
  };
})(window);
