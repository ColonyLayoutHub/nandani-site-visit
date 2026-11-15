// Page 1 : SITE VISIT FORMAT  (same grid as the paper format)
import { W, H, L, FW, INK } from './pdfkit.js';

export function drawForm(c, d) {
  const { doc, POS } = c;
  doc.setLineWidth(0.8);

  function cell(x, top, w, h, label, size = 8, key) {
    c.setBlack(); doc.setLineWidth(0.8);
    c.rect(x, top, w, h);
    label.split('\n').forEach((ln, i) => c.text(ln, x + 3, top - size - 2 - i * (size + 1.5), 'helvetica', 'normal', size));
    POS[key || label.split('\n')[0]] = [x, top, w, h];
  }
  function row(top, h, items, size = 8) {
    let x = L; const total = items.reduce((a, b) => a + b[1], 0);
    for (const [label, f] of items) { const w = FW * f / total; cell(x, top, w, h, label, size); x += w; }
    return top - h;
  }
  function fill(key, text, size = 11, below = 1, labelSize = 8, pad = 3) {
    if (!text) return;
    const [x, top, w, h] = POS[key];
    const lines = c.wrap(text, w - 2 * pad - 2, size);
    const y0 = top - (labelSize + 2) - below * (labelSize + 1.5) - size * 0.55;
    const avail = h - (labelSize + 2) - below * (labelSize + 1.5) + 4;
    let step = size * 0.95;
    if (lines.length * step > avail) step = avail / lines.length;
    lines.forEach((ln, i) => c.hand(x + pad + 2, y0 - i * step + 2, ln, size));
  }
  function fillAuto(key, text, size = 12, below = 1) {   // shrink font until it fits on 1-3 lines
    if (!text) return;
    const [, , w] = POS[key];
    let s = size;
    while (s > 8 && c.wrap(text, w - 8, s).length > 2) s -= 0.5;
    fill(key, text, s, below);
  }
  function circleWord(key, line, word, idx, labelSize = 8) {
    const [x, top] = POS[key];
    const k = line.indexOf(word); if (k < 0) return;
    const pre = line.slice(0, k);
    const x1 = x + 3 + c.textW(pre, 'helvetica', labelSize);
    const ww = c.textW(word, 'helvetica', labelSize);
    const cx = x1 + ww / 2, cy = top - labelSize - 2 - idx * (labelSize + 1.5) + labelSize * 0.35;
    const rx = ww / 2 + 4, ry = labelSize * 0.9 + 1, n = 40, pts = [];
    for (let i = 0; i <= n; i++) {
      const a = -0.6 + (2 * Math.PI + 1.0) * i / n;
      const kk = 1 + 0.05 * Math.sin(3 * a) + (c.rnd() - 0.5) * 0.04 + 0.02 * (i / n);
      pts.push([cx + rx * kk * Math.cos(a), cy + ry * kk * Math.sin(a)]);
    }
    c.poly(pts, 1.0);
  }

  // ---------- grid ----------
  let y = H - 30;
  c.text('SITE VISIT FORMAT', W / 2, y - 12, 'helvetica', 'bold', 15, { align: 'center' });
  y -= 26;
  y = row(y, 28, [['Applicant Name', 3], ['Contact no.', 2]]);
  y = row(y, 28, [['Person Met at site', 3], ['Contact no. & relation', 2]]);
  y = row(y, 34, [['Address at site:  HN', 1], ['WN', 1], ['Gali / Mohalla', 1.6], ['Teh / Post', 1.4], ['Dist', 1.2]]);
  y = row(y, 36, [['Type of Property', 1.2], ['Type of structure:\nRCC / LOAD BEARING / STEEL', 1.7],
    ['Use: Res / Com / Mix / Ind', 1.3], ['Locality: Res / Comm\nMid / Low / High', 1.3]]);
  y = row(y, 36, [['Occupancy', 1], ['Occupied by', 1], ['Landmark', 1], ['Well Connected to', 1], ['Tenure', 1], ['Age of Property', 1]]);
  y = row(y, 36, [['No of Floors', 1], ['Located on Floor', 1], ['Slab type:\nRCC / Girder / Tin / Kawelu', 1.5], ['Toilet and kitchen avail.', 1.2]]);
  y = row(y, 30, [['Proposed Work if any', 3], ['Work stage', 2]]);
  y = row(y, 24, [['Exteriors of property', 1]]);
  y = row(y, 66, [['Four Boundaries as per site:\nEast', 1.3], ['West', 1], ['North', 1], ['South', 1]]);

  y -= 6;
  y = row(y, 28, [['Plot size (L x W in ft)', 1.2], ['Plot area (sq.ft / sq.mtr)', 1]]);
  y -= 6;
  const cols = ['Built-up details', 'Basement', 'GF', 'FF', 'SF', 'TF'];
  const rows_ = ['Built-up area', 'Type of Struct.', 'Interior', 'Composition', 'Stage of Const.'];
  const fw = [1.4, 1, 1, 1, 1, 1], tot = fw.reduce((a, b) => a + b, 0);
  let x = L; const COLX = [];
  cols.forEach((name, i) => {
    const w = FW * fw[i] / tot;
    doc.setFillColor(230); c.rect(x, y, w, 20, 'FD'); doc.setFillColor(255);
    c.text(name, x + 4, y - 13, 'helvetica', 'bold', 8.5);
    COLX.push([x, w]); x += w;
  });
  y -= 20;
  const ROWY = [];
  rows_.forEach((r) => {
    let xx = L;
    fw.forEach((f, i) => {
      const w = FW * f / tot; c.rect(xx, y, w, 22);
      if (i === 0) c.text(r, xx + 4, y - 14, 'helvetica', 'normal', 8);
      xx += w;
    });
    ROWY.push(y); y -= 22;
  });

  y -= 8;
  const top = y, lw = 185, mw = 170, rw = FW - lw - mw;
  ['Railway Station', 'Hospital', 'Bus stand', 'Type of Road', 'Water conn.', 'Electricity']
    .forEach((t, i) => cell(L, top - i * 21, lw, 21, t, 8));
  cell(L + lw, top, mw, 126, 'Remarks of visitor', 8);
  let yy = top;
  [['Nala', 23.1], ['HT line', 23.1], ['Grave yard', 23.1], ['River bank', 23.1], ['As per master Plan\nnegative area', 126 - 4 * 23.1]]
    .forEach(([t, hh]) => { cell(L + lw + mw, yy, rw, hh, t, 8); yy -= hh; });
  y = top - 126;

  y -= 8;
  y = row(y, 30, [['Visit Done By', 1.3], ['Bank name for Visited', 1.3], ['Date', 1], ['Visit type', 1]]);
  y -= 10;
  c.text('Land Rates in locality in sqf :-', L, y - 8, 'helvetica', 'bold', 8.5);
  c.line(L + 140, y - 10, L + FW, y - 10);
  const rateY = y - 7;
  y -= 26;
  c.text('House/Unit value in locality :-', L, y - 8, 'helvetica', 'bold', 8.5);
  c.line(L + 140, y - 10, L + FW, y - 10);
  const valY = y - 7;
  y -= 22;
  c.text('1 kitchen, rooms, Hall, Toilets, Cowshed/godown area, which ever in property.', L, y - 6, 'helvetica', 'italic', 8);
  y -= 18;
  c.text('Photos :-', L, y - 8, 'helvetica', 'bold', 8.5);
  const boxBottom = 28, boxTop = y - 8 - 6;
  c.rect(L, boxTop, FW, boxTop - boxBottom);

  // ---------- entries ----------
  const has = (arr, v) => Array.isArray(arr) && arr.includes(v);
  fillAuto('Applicant Name', d.applicant, 14);
  fill('Contact no.', d.contact, 13);
  fillAuto('Person Met at site', d.personMet, 13);
  fill('Contact no. & relation', d.personContact, 13);
  fill('Address at site:  HN', d.hn, 11);
  fill('WN', d.wn, 11);
  fillAuto('Gali / Mohalla', d.gali, 12);
  fillAuto('Teh / Post', d.teh, 12);
  fillAuto('Dist', d.dist, 12);
  fillAuto('Type of Property', d.propType, 12);
  for (const w of ['RCC', 'LOAD BEARING', 'STEEL']) if (has(d.structure, w)) circleWord('Type of structure:', 'RCC / LOAD BEARING / STEEL', w, 1);
  for (const w of ['Res', 'Com', 'Mix', 'Ind']) if (has(d.use, w)) circleWord('Use: Res / Com / Mix / Ind', 'Use: Res / Com / Mix / Ind', w, 0);
  for (const w of ['Res', 'Comm']) if (has(d.locality, w)) circleWord('Locality: Res / Comm', 'Locality: Res / Comm', w, 0);
  for (const w of ['Mid', 'Low', 'High']) if (has(d.grade, w)) circleWord('Locality: Res / Comm', 'Mid / Low / High', w, 1);
  fillAuto('Occupancy', [d.occupancy, d.occupancyYear ? 'Since ' + d.occupancyYear : ''].filter(Boolean).join(', '), 11.5);
  fillAuto('Occupied by', d.occupiedBy, 11.5);
  fillAuto('Landmark', d.landmark, 11);
  fillAuto('Well Connected to', d.connectedTo, 11);
  fillAuto('Tenure', d.tenure, 11);
  fillAuto('Age of Property', d.age, 11);
  fillAuto('No of Floors', d.floors, 13);
  fillAuto('Located on Floor', d.locatedOn, 13);
  for (const w of ['RCC', 'Girder', 'Tin', 'Kawelu']) if (has(d.slab, w)) circleWord('Slab type:', 'RCC / Girder / Tin / Kawelu', w, 1);
  fillAuto('Toilet and kitchen avail.', d.toiletKitchen, 12);
  fillAuto('Proposed Work if any', d.proposedWork, 13);
  fillAuto('Work stage', d.workStage, 12);
  if (d.exteriors) { const [ex, et, ew] = POS['Exteriors of property']; c.hand(ex + 112, et - 15, d.exteriors, c.fit(d.exteriors, ew - 118, 12)); }

  { const pa = d.plotArea || ((d.floorsTbl || {}).gf || {}).plot;
    const put = (key, v) => { if (!v) return; const [px, pt, pw] = POS[key]; c.hand(px + 6, pt - 21, v, c.fit(v, pw - 12, 13)); };
    put('Plot size (L x W in ft)', d.plotSize); put('Plot area (sq.ft / sq.mtr)', pa); }
  const B = d.boundaries || {};
  const [bx, btop, bw] = POS['Four Boundaries as per site:'];
  if (B.E) c.wrap(B.E, bw - 12, 10.5).slice(0, 3).forEach((ln, i) => c.hand(bx + 6, btop - 31 - i * 10.5, ln, 10.5));
  fillAuto('West', B.W, 11.5); fillAuto('North', B.N, 11.5); fillAuto('South', B.S, 11.5);
  // boundaries cells are tall - allow 4 lines
  const T = d.floorsTbl || {};
  const colIdx = { basement: 1, gf: 2, ff: 3, sf: 4, tf: 5 }, rowKey = ['built', 'struct', 'interior', 'comp', 'stage'];
  for (const [fk, ci] of Object.entries(colIdx)) {
    const col = T[fk]; if (!col) continue;
    rowKey.forEach((rk, ri) => {
      const txt = col[rk]; if (!txt) return;
      const [x0, w0] = COLX[ci], yt = ROWY[ri];
      let s = 11, lines = c.wrap(txt, w0 - 8, s);
      while (lines.length > 2 && s > 7) { s -= 0.5; lines = c.wrap(txt, w0 - 8, s); }
      lines = lines.slice(0, 2);
      if (lines.length === 1) c.hand(x0 + 4, yt - 15, lines[0], s);
      else { const s2 = Math.min(s, 9.5); lines = c.wrap(txt, w0 - 8, s2).slice(0, 2); c.hand(x0 + 4, yt - 9, lines[0], s2); c.hand(x0 + 4, yt - 18.5, lines[1] || '', s2); }
    });
  }
  const side = (key, v, size = 12) => { if (!v) return; const [x, t_, w] = POS[key]; c.hand(x + 72, t_ - 15, v, c.fit(v, w - 76, size)); };
  side('Railway Station', d.railway); side('Hospital', d.hospital); side('Bus stand', d.busStand);
  side('Type of Road', [d.roadType, d.roadWidth ? d.roadWidth + ' wide' : ''].filter(Boolean).join(', '), 11.5); side('Water conn.', d.water, 11.5); side('Electricity', d.electricity, 11.5);
  const small = (key, v) => { if (!v) return; const [x, t_, w] = POS[key]; c.hand(x + 6, t_ - 19, v, c.fit(v, w - 12, 11.5)); };
  small('Nala', d.nala); small('HT line', d.htLine); small('Grave yard', d.graveYard); small('River bank', d.riverBank);
  small('As per master Plan', d.masterPlan);

  if (d.remarks) {
    const [x, t_, w, h] = POS['Remarks of visitor'];
    let s = 10.5, step = 12.5, lines = c.wrap(d.remarks, w - 14, s);
    while (lines.length * step > h - 30 && s > 7) { s -= 0.5; step = s * 1.2; lines = c.wrap(d.remarks, w - 14, s); }
    lines.forEach((ln, i) => c.hand(x + 6, t_ - 26 - i * step, ln, s));
  }
  const bottomFill = (key, v, size = 13) => { if (!v) return; const [x, t_, w, h] = POS[key]; c.hand(x + 6, t_ - h + 7, v, c.fit(v, w - 12, size)); };
  bottomFill('Visit Done By', d.visitBy); bottomFill('Bank name for Visited', d.bank);
  bottomFill('Date', d.dateStr); bottomFill('Visit type', d.visitType);
  if (d.landRate) c.hand(L + 150, rateY, d.landRate, c.fit(d.landRate, FW - 156, 13));
  if (d.houseValue) c.hand(L + 150, valY, d.houseValue, c.fit(d.houseValue, FW - 156, 13));

  // photos in the Photos box
  const ph = (d.photos || []).slice(0, 4);
  if (ph.length) {
    const gap = 6, bh = boxTop - boxBottom - 8, bw2 = (FW - gap * (ph.length + 1)) / ph.length;
    ph.forEach((p, i) => {
      const sc = Math.min(bw2 / p.w, bh / p.h), iw = p.w * sc, ih = p.h * sc;
      const ix = L + gap + i * (bw2 + gap) + (bw2 - iw) / 2, iy = boxTop - 4 - (bh - ih) / 2;
      doc.addImage(p.data, 'JPEG', ix, H - iy, iw, ih);
    });
  }
  return { POS };
}
