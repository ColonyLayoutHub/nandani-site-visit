// Drawing helpers that mimic the hand-written look (same geometry as the reportlab master form).
import { jsPDF } from 'jspdf/dist/jspdf.es.min.js';

export const W = 595.28, H = 841.89, L = 28, FW = W - 2 * L;
export const INK = [26, 36, 158];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function newDoc(fontB64, title, seed = 11) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  doc.setProperties({ title });
  return makeCtx(doc, mulberry32(seed));
}

export function makeCtx(doc, rnd) {
  const _t = doc.text.bind(doc), _w = doc.getTextWidth.bind(doc);   // never let a non-string reach jsPDF
  const S2 = (t) => (Array.isArray(t) ? t.join(', ') : String(t ?? ''));
  doc.text = (t, ...a) => _t(S2(t), ...a); doc.getTextWidth = (t) => _w(S2(t));
  const R = (a, b) => a + (b - a) * rnd();
  const c = { doc, POS: {}, rnd };

  c.setInk = () => { doc.setTextColor(...INK); doc.setDrawColor(...INK); };
  c.setBlack = () => { doc.setTextColor(0); doc.setDrawColor(0); };

  c.textW = (t, font, size) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(font === 'Hand' ? size * 0.82 : size);
    return doc.getTextWidth(t);
  };
  c.rect = (x, top, w, h, style) => doc.rect(x, H - top, w, h, style);
  c.line = (x1, y1, x2, y2) => doc.line(x1, H - y1, x2, H - y2);
  c.text = (t, x, y, font = 'helvetica', style = 'normal', size = 8, opt) => {
    doc.setFont(font, style); doc.setFontSize(size); doc.text(t, x, H - y, opt);
  };

  c.hand = (x, y, text, size = 11, rot = 1.2, extra = {}) => {
    if (text === undefined || text === null || text === '') return;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(size * 0.82); doc.setTextColor(...INK);
    doc.text(String(text), x, H - y, { angle: extra.angle || 0, ...(extra.opt || {}) });
    doc.setTextColor(0);
  };
  c.handR = (x, y, text, size, angle) => c.hand(x, y, text, size, 0.3, { angle });

  c.wrap = (text, width, size) => {
    const words = String(text).split(/\s+/).filter(Boolean), lines = []; let cur = '';
    for (const w of words) {
      const t = (cur + ' ' + w).trim();
      if (c.textW(t, 'Hand', size) <= width) cur = t; else { if (cur) lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines;
  };

  c.fit = (text, maxW, size, min = 7.5) => {
    let s = size;
    while (s > min && c.textW(text, 'Hand', s) > maxW) s -= 0.5;
    return s;
  };

  c.poly = (pts, lw = 1.3) => {
    doc.setDrawColor(...INK); doc.setLineWidth(lw); doc.setLineCap('round'); doc.setLineJoin('round');
    const segs = [];
    for (let i = 1; i < pts.length; i++) segs.push([pts[i][0] - pts[i - 1][0], -(pts[i][1] - pts[i - 1][1])]);
    doc.lines(segs, pts[0][0], H - pts[0][1], [1, 1], 'S', false);
    doc.setDrawColor(0);
  };
  const wob = (v) => v + R(-0.6, 0.6);
  c.wline = (x1, y1, x2, y2, lw = 1.3) => {
    const n = Math.max(2, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 22));
    const pts = [[wob(x1), wob(y1)]];
    for (let i = 1; i <= n; i++) { const t = i / n; pts.push([wob(x1 + (x2 - x1) * t), wob(y1 + (y2 - y1) * t)]); }
    c.poly(pts, lw);
  };
  c.arrowhead = (x, y, ang, s = 5) => {
    for (const da of [0.45, -0.45]) c.wline(x, y, x - s * Math.cos(ang + da), y - s * Math.sin(ang + da), 1.0);
  };
  c.dim = (p1, p2, dx, dy, label, ldx, ldy, size = 14) => {
    const a = [p1[0] + dx, p1[1] + dy], b = [p2[0] + dx, p2[1] + dy];
    c.wline(a[0], a[1], b[0], b[1], 1.0);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    c.arrowhead(b[0], b[1], ang); c.arrowhead(a[0], a[1], ang + Math.PI);
    if (label) {
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      c.hand(mx + (ldx || 0) - c.textW(label, 'Hand', size) / 2, my + (ldy || 0), label, size);
    }
  };
  return c;
}
