// Page 2 = photo of the field (paper) sketch, Page 3 = redrawn clean sketch (AI or from entered sizes)
import { W, H, L, INK } from './pdfkit.js';

function header(c, title, sub) {
  c.text(title, W / 2, H - 42, 'helvetica', 'bold', 14, { align: 'center' });
  c.text(sub, W / 2, H - 56, 'helvetica', 'normal', 9, { align: 'center' });
  c.setBlack(); c.doc.setLineWidth(0.8); c.line(L, H - 64, W - L, H - 64);
}

export function drawFieldSketch(c, d) {
  const p = d.sketchPhoto; if (!p) return false;
  c.doc.addPage();
  header(c, 'FIELD SKETCH (as drawn at site)', `Applicant: ${d.applicant || ''}   -   photo of the sketch made by the visitor`);
  const aw = W - 2 * L, ah = H - 64 - 40 - 28;
  const sc = Math.min(aw / p.w, ah / p.h), iw = p.w * sc, ih = p.h * sc;
  c.doc.addImage(p.data, 'JPEG', (W - iw) / 2, 64 + 10, iw, ih);
  return true;
}

function compass(c, cx, cy, r = 21) {
  c.wline(cx - r, cy, cx + r, cy, 1.4); c.wline(cx, cy - r, cx, cy + r, 1.4);
  c.arrowhead(cx, cy + r, Math.PI / 2, 7);
  c.hand(cx - 5, cy + r + 5, 'N', 18); c.hand(cx - 4, cy - r - 16, 'S', 15);
  c.hand(cx + r + 5, cy - 5, 'E', 15); c.hand(cx - r - 16, cy - 5, 'W', 15);
}

const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
const fmt = (n) => (Math.round(n * 100) / 100).toString();

// sk = { plot:{width_ft, depth_ft, polygon?:[[x,y]..], edge_labels?:[..]}, road:[{side,text}], neighbours:{N,E,S,W},
//        blocks:[{label,x,y,w,h,note}], notes:[..], source:'ai'|'manual' }   (x east, y south, origin = NW corner)
export function drawRedrawn(c, d, sk) {
  c.doc.addPage();
  header(c, 'SITE SKETCH',
    `Applicant: ${d.applicant || ''}   (Not to scale, all dimensions in feet)   -   ${sk.source === 'ai' ? 'redrawn from field sketch' : 'drawn from entered sizes'}`);
  const plot = sk.plot || {};
  let poly = plot.polygon;
  if (!poly || poly.length < 3) {
    const w = num(plot.width_ft) || 30, h = num(plot.depth_ft) || 40;
    poly = [[0, 0], [w, 0], [w, h], [0, h]];
  }
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  const bw = maxx - minx || 1, bh = maxy - miny || 1;
  const areaW = 270, areaH = 290;
  const s = Math.min(areaW / bw, areaH / bh);
  const ox = (W - bw * s) / 2, oy = 640;
  const P = (x, y) => [ox + (x - minx) * s, oy - (y - miny) * s];
  const pp = poly.map((p) => P(p[0], p[1]));
  const left = ox, right = ox + bw * s, topY = oy, botY = oy - bh * s;

  // blocks first
  (sk.blocks || []).forEach((b) => {
    const [x0, y0] = P(num(b.x) ?? 0, num(b.y) ?? 0), x1 = x0 + (num(b.w) || 0) * s, y1 = y0 - (num(b.h) || 0) * s;
    c.wline(x0, y0, x1, y0, 1.4); c.wline(x1, y0, x1, y1, 1.4); c.wline(x1, y1, x0, y1, 1.4); c.wline(x0, y1, x0, y0, 1.4);
    const bwid = x1 - x0, bhei = y0 - y1;
    if (b.label) {
      let fs = Math.min(20, Math.max(9, bhei / 3));
      while (fs > 8 && c.textW(b.label, 'Hand', fs) > bwid - 6) fs -= 1;
      c.hand(x0 + (bwid - c.textW(b.label, 'Hand', fs)) / 2, y0 - bhei / 2 + (b.note ? 2 : -fs * 0.3), b.label, fs);
    }
    if (b.note) {
      const fs = c.fit(b.note, bwid - 6, 12, 8);
      c.hand(x0 + (bwid - c.textW(b.note, 'Hand', fs)) / 2, y0 - bhei / 2 - 13, b.note, fs);
    }
  });
  // plot outline
  for (let i = 0; i < pp.length; i++) { const a = pp[i], b = pp[(i + 1) % pp.length]; c.wline(a[0], a[1], b[0], b[1], 1.9); }
  // edge dims
  const el = plot.edge_labels;
  const rect4 = poly.length === 4 && xs.every((v) => v === minx || v === maxx) && ys.every((v) => v === miny || v === maxy);
  const sides = plot.side_labels || {};      // optional {N,E,S,W}
  for (let i = 0; i < pp.length; i++) {
    const a = pp[i], b = pp[(i + 1) % pp.length];
    const len = Math.hypot(poly[(i + 1) % poly.length][0] - poly[i][0], poly[(i + 1) % poly.length][1] - poly[i][1]);
    let lab = el && el[i] ? String(el[i]) : null;
    if (!lab && rect4) {
      const horiz = Math.abs(a[1] - b[1]) < 1e-6;
      const isTop = horiz && a[1] > (topY + botY) / 2, isLeft = !horiz && a[0] < (left + right) / 2;
      lab = sides[horiz ? (isTop ? 'N' : 'S') : (isLeft ? 'W' : 'E')] || fmt(len);
    }
    if (!lab) lab = fmt(len);
    const dx = b[0] - a[0], dy = b[1] - a[1], L_ = Math.hypot(dx, dy) || 1;
    // outward normal: polygon is clockwise on screen (y down) -> use centroid test
    const cxm = (left + right) / 2, cym = (topY + botY) / 2;
    let nx = dy / L_, ny = -dx / L_; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if ((mx + nx - cxm) ** 2 + (my + ny - cym) ** 2 < (mx - cxm) ** 2 + (my - cym) ** 2) { nx = -nx; ny = -ny; }
    const off = 16, aa = [a[0] + nx * off, a[1] + ny * off], bb = [b[0] + nx * off, b[1] + ny * off];
    c.wline(aa[0], aa[1], bb[0], bb[1], 0.9);
    const ang = Math.atan2(bb[1] - aa[1], bb[0] - aa[0]);
    c.arrowhead(bb[0], bb[1], ang, 4); c.arrowhead(aa[0], aa[1], ang + Math.PI, 4);
    let deg = ang * 180 / Math.PI; if (deg > 90) deg -= 180; if (deg < -90) deg += 180;
    const fs = 13, tw = c.textW(lab, 'Hand', fs);
    const tx = (aa[0] + bb[0]) / 2 + nx * 11, ty = (aa[1] + bb[1]) / 2 + ny * 11, r = deg * Math.PI / 180;
    c.handR(tx - Math.cos(r) * tw / 2, ty - Math.sin(r) * tw / 2 - 4, lab, fs, deg);
  }

  // roads
  const roadSides = {};
  (sk.road || []).forEach((r) => { if (r && r.side) roadSides[r.side.toUpperCase()] = r.text || 'Road'; });
  const ext = 55;
  for (const [sd, txt] of Object.entries(roadSides)) {
    if (sd === 'N' || sd === 'S') {
      const sgn = sd === 'N' ? 1 : -1, base = sd === 'N' ? topY : botY;
      for (const o of [42, 80]) c.wline(left - ext, base + sgn * o, right + ext, base + sgn * o, 1.3);
      const fs = c.fit(txt, right - left + 2 * ext - 20, 16, 10);
      c.hand((left + right) / 2 - c.textW(txt, 'Hand', fs) / 2, base + sgn * 61 - 5, txt, fs);
    } else {
      const sgn = sd === 'E' ? 1 : -1, base = sd === 'E' ? right : left;
      for (const o of [38, 72]) c.wline(base + sgn * o, topY + ext, base + sgn * o, botY - ext, 1.3);
      const fs = c.fit(txt, topY - botY + 2 * ext - 20, 15, 10);
      const yc = (topY + botY) / 2 - c.textW(txt, 'Hand', fs) / 2;
      c.hand(base + sgn * 55 + 5, yc, txt, fs, 0.3, { angle: 90 });
    }
  }
  // neighbours
  const nb = sk.neighbours || {};
  const sideOff = (sd) => (roadSides[sd] ? (sd === 'N' || sd === 'S' ? 98 : 88) : 48);
  const place = (sd, txt) => {
    if (!txt || roadSides[sd]) return;
    const off = sideOff(sd);
    if (sd === 'N' || sd === 'S') {
      const fs = c.fit(txt, W - 2 * L - 30, 16, 10);
      const y = sd === 'N' ? topY + off : botY - off - 12;
      c.hand((W - c.textW(txt + '  (' + sd + ')', 'Hand', fs)) / 2, y, txt + '  (' + sd + ')', fs);
    } else {
      const avail = (sd === 'E' ? (W - L) - (right + off) : (left - off) - L);
      const fs = 14; const lines = c.wrap(txt + ' (' + (sd === 'E' ? 'East' : 'West') + ')', Math.max(60, avail), fs);
      const yc = (topY + botY) / 2 + (lines.length * 15) / 2 - 12;
      lines.forEach((ln, i) => {
        const x = sd === 'E' ? right + off : left - off - c.textW(ln, 'Hand', fs);
        c.hand(Math.max(L, x), yc - i * 15, ln, fs);
      });
    }
  };
  ['N', 'S', 'E', 'W'].forEach((sd) => place(sd, nb[sd]));

  compass(c, 535, 738);
  // summary
  const lines = [...(d.sketchSummary || []), ...(sk.notes || [])].filter(Boolean);
  let yy = Math.min(botY - 120, 250);
  lines.slice(0, 8).forEach((ln) => { const fs = c.fit(ln, W - 100, 15, 9); c.hand(50, yy, ln, fs); yy -= 19; });
}

// build a sketch purely from the manual fields (works offline, no AI)
export function manualSketch(d) {
  const w = num(d.sketchW), h = num(d.sketchD);
  const B = d.boundaries || {};
  const road = d.sketchRoad ? [{ side: d.sketchRoad, text: d.sketchRoadText || [d.roadType, d.roadWidth].filter(Boolean).join(' ') || 'Road' }] : [];
  return { source: 'manual', plot: { width_ft: w || 30, depth_ft: h || 40 }, road,
    neighbours: { N: B.N, E: B.E, S: B.S, W: B.W }, blocks: [], notes: [] };
}
