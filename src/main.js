import * as P from './platform.js';
import { buildPdf } from './buildpdf.js';
import { manualSketch } from './sketchpdf.js';
import { findNearby, reverseGeocode } from './nearby.js';
import { ping } from './api.js';
import * as store from './store.js';

const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k.nodeType ? k : document.createTextNode(k));
  return el;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const toB64 = P.toB64;

// ---------------- state ----------------
const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const blank = () => ({ caseId: newId(), date: today(), structure: [], use: [], locality: [], grade: [], slab: [], boundaries: {}, floorsTbl: {}, photos: [], visitType: 'Fresh', bank: '' });
let S = blank();
const hashCfg = (() => { try { const h = (location.hash || '').match(/cfg=([^&]+)/); if (!h) return null; const j = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(h[1]))))); history.replaceState(null, '', location.pathname + location.search); return j; } catch (e) { return null; } })();
let cfg = {}; try { cfg = JSON.parse(localStorage.getItem('cfg') || '{}'); } catch (e) { cfg = {}; }
if (hashCfg && hashCfg.url) { try { localStorage.setItem('cfg', JSON.stringify({ ...JSON.parse(localStorage.getItem('cfg') || '{}'), url: hashCfg.url, secret: hashCfg.secret })); } catch (e) { /* ignore */ } cfg = { ...cfg, url: hashCfg.url, secret: hashCfg.secret }; }
const saveCfg = () => { try { localStorage.setItem('cfg', JSON.stringify(cfg)); } catch (e) { /* storage blocked */ } };
let saveTimer;
const saveDraft = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.kvSet('draft', S).catch(() => {}), 700); };
function setPath(path, v) { const p = path.split('.'); let o = S; for (let i = 0; i < p.length - 1; i++) o = o[p[i]] = o[p[i]] || {}; o[p[p.length - 1]] = v; saveDraft(); }
const getPath = (path) => path.split('.').reduce((o, k) => (o ? o[k] : undefined), S);

let fontB64 = null;
async function getFont() { return ''; }

function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }
function busy(msg) { const b = $('#busy'); if (msg) { $('#busyMsg').textContent = msg; b.classList.add('show'); } else b.classList.remove('show'); }

// ---------------- form building ----------------
const bound = [];   // [path, inputEl] so that we can refresh after load / location fill
function field(path, label, opts = {}) {
  const id = 'f_' + path.replace(/\W/g, '_');
  if (opts.select) {
    const sel = h('select', { id }, h('option', { value: '' }, '-- chuno --'), opts.select.map((o) => h('option', { value: o }, o)));
    sel.addEventListener('change', () => setPath(path, sel.value));
    bound.push([path, sel]);
    return h('div', { class: 'fld' + (opts.wide ? ' wide' : '') }, h('label', { for: id }, label), sel);
  }
  const inp = opts.area ? h('textarea', { id, rows: opts.rows || 3 }) : h('input', { id, type: opts.type || 'text', inputmode: opts.inputmode, list: opts.list, autocomplete: 'off' });
  if (opts.ph) inp.placeholder = opts.ph;
  inp.addEventListener('input', () => setPath(path, inp.value));
  bound.push([path, inp]);
  return h('div', { class: 'fld' + (opts.wide ? ' wide' : '') }, h('label', { for: id }, label), inp, opts.extra || null);
}
function chips(path, label, options, multi = true) {
  const box = h('div', { class: 'chips' });
  const render = () => { const cur = getPath(path) || []; [...box.children].forEach((b) => b.classList.toggle('on', cur.includes(b.dataset.v))); };
  options.forEach((o) => box.append(h('button', { type: 'button', 'data-v': o, onclick: () => {
    let cur = getPath(path) || []; cur = cur.includes(o) ? cur.filter((x) => x !== o) : (multi ? [...cur, o] : [o]); setPath(path, cur); render();
  } }, o)));
  bound.push([path, { set value(_v) { render(); }, chips: true }]);
  return h('div', { class: 'fld wide' }, h('label', {}, label), box);
}
function section(title, ...kids) { return h('details', { class: 'card', open: true }, h('summary', {}, title), h('div', { class: 'grid' }, kids)); }

const isSrg = () => /sitara|sitaara|srg|sewa/i.test(S.bank || '');
const BANKS = ['InCred', 'Sewa Sitara', 'Ambit', 'Namdev Finance', 'SRG Housing Finance'];

function buildForm() {
  const f = $('#form'); f.innerHTML = '';
  f.append(h('datalist', { id: 'banks' }, BANKS.map((b) => h('option', { value: b }))));
  f.append(section('1. Visit',
    field('visitBy', 'Visit done by', { ph: 'Visitor ka naam' }), field('bank', 'Bank / Finance company', { select: BANKS }),
    field('date', 'Date', { type: 'date' }),
    chips('visitType', 'Visit type', ['Fresh', 'Tranche', 'Re-visit'], false)));
  f.append(section('2. Applicant',
    field('applicant', 'Applicant name', { wide: true }), field('contact', 'Contact no.', { inputmode: 'tel' }),
    field('personMet', 'Person met at site', {}), field('personContact', 'Contact no. & relation', {})));
  if (P.showGeo) f.append(locationCard());
  f.append(section('4. Property address',
    field('hn', 'HN'), field('wn', 'WN'), field('gali', 'Gali / Mohalla / Village'), field('teh', 'Teh / Post'),
    field('dist', 'District'), field('landmark', 'Landmark')));
  f.append(section('5. Property details',
    field('propType', 'Type of property', { select: ['Residential', 'Commercial', 'Mix', 'Industrial', 'Warehouse', 'Plot'] }),
    chips('structure', 'Type of structure', ['RCC', 'LOAD BEARING', 'STEEL']),
    chips('use', 'Use', ['Res', 'Com', 'Mix', 'Ind']), chips('locality', 'Locality', ['Res', 'Comm']), chips('grade', 'Locality grade', ['Mid', 'Low', 'High'], false),
    field('occupancy', 'Occupancy'), field('occupancyYear', 'Occupancy year', { ph: 'jaise 2018 ya 5 saal se' }), field('occupiedBy', 'Occupied by'), field('connectedTo', 'Well connected to'),
    field('tenure', 'Tenure'), field('age', 'Age of property'), field('floors', 'No of floors'), field('locatedOn', 'Located on floor'),
    chips('slab', 'Slab type', ['RCC', 'Girder', 'Tin', 'Kawelu']),
    field('toiletKitchen', 'Toilet and kitchen available'), field('proposedWork', 'Proposed work if any'), field('workStage', 'Work stage'),
    field('exteriors', 'Exteriors of property', { wide: true })));
  f.append(section('6. Four boundaries (as per site)',
    field('boundaries.E', 'East'), field('boundaries.W', 'West'), field('boundaries.N', 'North'), field('boundaries.S', 'South')));
  f.append(section('6b. Plot size & area',
    field('plotSize', 'Plot size (L x W in ft)', { ph: '76.3 x 28.4 ft' }), field('plotArea', 'Plot area', { ph: '2167 sq.ft' })));
  if (P.canExcel) f.append(srgCard());
  f.append(floorsCard());
  f.append(section('8. Facilities',
    field('railway', 'Railway station'), field('hospital', 'Hospital'), field('busStand', 'Bus stand'), field('roadType', 'Type of road', { ph: 'RCC / CC / Tar / Kachha' }), field('roadWidth', 'Road width', { ph: 'jaise 12 ft' }),
    field('water', 'Water conn.'), field('electricity', 'Electricity'), field('nala', 'Nala'), field('htLine', 'HT line'),
    field('graveYard', 'Grave yard'), field('riverBank', 'River bank'), field('masterPlan', 'As per master plan / negative area')));
  f.append(section('9. Remarks & rates',
    field('remarks', 'Remarks of visitor', { area: true, rows: 4, wide: true }), field('landRate', 'Land rate in locality (sq.ft)', { ph: 'Rs. 200 - 250 per sq.ft' }),
    field('houseValue', 'House/Unit value in locality')));
  f.append(sketchCard());
  refresh();
}
function refresh() { bound.forEach(([p, el]) => { if (el.chips) el.value = null; else el.value = getPath(p) ?? ''; }); renderSketchThumb(); renderPhotos(); renderLoc(); }

function srgCard() {
  const card = section('6c. SRG Excel ke liye extra data',
    field('applNo', 'Application number', { ph: 'SGRL00108189' }), field('geoText', 'Coordinates (lat,long)', { ph: '23.310389,75.052868' }),
    field('dimE', 'Plot East side (ft)', { inputmode: 'decimal' }), field('dimW', 'Plot West side (ft)', { inputmode: 'decimal' }),
    field('dimN', 'Plot North side (ft)', { inputmode: 'decimal' }), field('dimS', 'Plot South side (ft)', { inputmode: 'decimal' }),
    field('sewaKm', 'Nearest Sewa/Sitaara branch (km)', { inputmode: 'decimal' }), field('tier', 'City tier', { select: ['1', '2', '3'] }),
    field('airportKm', 'Nearest airport (km)', { inputmode: 'decimal' }), field('habit', 'Habitation % (0-100)', { inputmode: 'decimal' }),
    field('stage', 'Stage of construction % (0-100)', { inputmode: 'decimal' }));
  const upd = () => { card.hidden = !isSrg(); };
  card.id = 'srgCard'; setTimeout(upd, 0); document.addEventListener('input', upd); document.addEventListener('change', upd);
  return card;
}
function floorsCard() {
  const rows = [['built', 'Built-up size'], ['struct', 'Type of structure'], ['interior', 'Interior'], ['comp', 'Composition'], ['stage', 'Stage of const.']];
  const mk = (fk, name) => h('details', { class: 'sub', open: fk === 'gf' }, h('summary', {}, name), h('div', { class: 'grid' }, rows.map(([rk, rl]) => field(`floorsTbl.${fk}.${rk}`, rl, {}))));
  return h('details', { class: 'card', open: true }, h('summary', {}, '7. Built-up details (GF / FF ...)'),
    mk('gf', 'GF'), mk('ff', 'FF'), mk('basement', 'Basement'), mk('sf', 'SF'), mk('tf', 'TF'));
}

// ---------------- location ----------------
function locationCard() {
  if (!P.canGPS) {
    return h('details', { class: 'card', open: true }, h('summary', {}, '3. Location / geo tag'),
      h('div', { class: 'locbox' },
        field('geoText', 'Geo tag (lat,long)', { ph: '24.133757,75.059543', wide: true }),
        h('button', { class: 'btn primary', id: 'btnGeo', type: 'button', onclick: submitGeo }, '✅ Geo tag submit - facilities bharo'),
        h('div', { id: 'locInfo', class: 'hint' }, 'Google Maps mein pin dabakar lat,long copy-paste karo, phir button dabao. Gaon / tehsil / nazdiki railway, bus stand, hospital (km ke saath) AI se bhar jayenge - ye andaaza hai, isliye check karke haath se badal sakte ho.'),
        h('div', { id: 'locSug' })));
  }
  const c = h('details', { class: 'card', open: true }, h('summary', {}, '3. Location (GPS)'),
    h('div', { class: 'locbox' },
      h('button', { class: 'btn primary', id: 'btnLoc', type: 'button', onclick: getLocation }, '📍 Location lo (GPS)'),
      h('div', { id: 'locInfo', class: 'hint' }, 'Button dabao - gaon, tehsil, district aur nazdiki railway station / bus stand / hospital apne aap bhar jayenge.'),
      h('div', { id: 'locSug' })));
  return c;
}
function renderLoc() {
  const info = $('#locInfo'); if (!info) return;
  if (S.lat) {
    info.innerHTML = '';
    info.append(`GPS: ${S.lat.toFixed(6)}, ${S.lon.toFixed(6)}  `, h('a', { href: `https://www.google.com/maps?q=${S.lat},${S.lon}`, target: '_blank' }, 'Map kholo'));
  }
  const sug = $('#locSug'); sug.innerHTML = '';
  const names = { railway: 'Railway station', bus: 'Bus stand', hospital: 'Hospital' }, fieldOf = { railway: 'railway', bus: 'busStand', hospital: 'hospital' };
  for (const k of ['railway', 'bus', 'hospital']) {
    const list = (S.nearby || {})[k]; if (list === undefined) continue;
    const row = h('div', { class: 'sugrow' }, h('b', {}, names[k] + ': '));
    if (!list.length) row.append(h('span', { class: 'hint' }, ((S.nearby || {})[k + 'Err'] ? 'Net/server problem - ' : 'Pass mein nahi mila - ') + 'haath se likho'));
    list.forEach((o) => row.append(h('button', { type: 'button', class: 'sug', onclick: () => { const v = `${o.name} (${o.km < 1 ? '<1' : o.km.toFixed(1)} km)`; setPath(fieldOf[k], v); refresh(); } }, o.label)));
    sug.append(row);
  }
}
function parseGeo(t) {
  const n = String(t || '').match(/-?\d{1,3}\.\d+/g) || [];
  if (n.length < 2) return null;
  const la = +n[0], lo = +n[1];
  return (Math.abs(la) <= 90 && Math.abs(lo) <= 180) ? [la, lo] : null;
}
async function submitGeo() {
  const g = parseGeo(S.geoText);
  if (!g) return toast('Geo tag sahi likho, jaise 24.133757,75.059543');
  S.lat = g[0]; S.lon = g[1]; S.nearby = undefined; saveDraft(); renderLoc();
  const btn = $('#btnGeo'); btn.disabled = true; busy('AI nazdiki jagah dhoondh raha hai (20-40 sec)...');
  try {
    const r = await P.nearby(S.lat, S.lon);
    const L = (a) => (a || []).filter((o) => o && o.name).slice(0, 3).map((o) => ({ name: o.name, km: +o.km || 0, label: `${o.name} - ${(+o.km || 0) < 1 ? '<1' : (+o.km).toFixed(1)} km` }));
    S.nearby = { railway: L(r.railway), bus: L(r.bus), hospital: L(r.hospital) };
    const fmt = (o) => `${o.name} (${o.km < 1 ? '<1' : o.km.toFixed(1)} km)`;
    if (S.nearby.railway[0]) S.railway = fmt(S.nearby.railway[0]);
    if (S.nearby.bus[0]) S.busStand = fmt(S.nearby.bus[0]);
    if (S.nearby.hospital[0]) S.hospital = fmt(S.nearby.hospital[0]);
    if (!S.gali && r.village) S.gali = r.village; if (!S.teh && r.tehsil) S.teh = r.tehsil;
    if (!S.dist && r.district) S.dist = r.district + (/madhya/i.test(r.state || '') ? ' (M.P.)' : '');
    toast('Facilities bhar gayi (AI ka andaaza) - ek baar check kar lo, badal sakte ho', 6000);
  } catch (e) { toast('AI se nahi mila: ' + (e.message || e.code || e) + ' - haath se bharo', 7000); }
  busy(false); btn.disabled = false; saveDraft(); refresh();
}
async function getLocation() {
  const btn = $('#btnLoc'); btn.disabled = true; busy('GPS location le raha hoon...');
  try {
    const pos = await P.getPosition();
    S.lat = pos.coords.latitude; S.lon = pos.coords.longitude; S.acc = pos.coords.accuracy; saveDraft(); renderLoc();
  } catch (e) { busy(false); btn.disabled = false; toast('GPS nahi mila: ' + (e.message || e) + ' - location ON karke dobara try karo'); return; }
  busy('Gaon / tehsil dhoondh raha hoon...');
  try {
    const g = await reverseGeocode(S.lat, S.lon);
    if (!S.gali && g.village) S.gali = g.village; if (!S.teh && g.tehsil) S.teh = g.tehsil;
    if (!S.dist && g.district) S.dist = g.district + (g.state === 'Madhya Pradesh' ? ' (M.P.)' : '');
    S.pincode = g.pincode || S.pincode;
    if (g.pincode && !(S.remarks || '').includes(g.pincode)) S.remarks = ((S.remarks || '') + ' Pin ' + g.pincode + '.').trim();
  } catch (e) { toast('Address nahi mila (net check karo)'); }
  busy('Nazdiki railway / bus stand / hospital dhoondh raha hoon...');
  try {
    S.nearby = await findNearby(S.lat, S.lon);
    const first = (k) => (S.nearby[k] || [])[0], fmt = (o) => `${o.name} (${o.km < 1 ? '<1' : o.km.toFixed(1)} km)`;
    if (!S.railway && first('railway')) S.railway = fmt(first('railway'));
    if (!S.busStand && first('bus')) S.busStand = fmt(first('bus'));
    if (!S.hospital && first('hospital')) S.hospital = fmt(first('hospital'));
  } catch (e) { toast('Nazdiki jagah nahi mili - haath se bharo'); }
  busy(false); btn.disabled = false; saveDraft(); refresh(); toast('Location se data bhar gaya - ek baar check kar lo');
}

// ---------------- images ----------------
function loadImage(file, maxSide, q) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const sc = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.round(img.width * sc), hh = Math.round(img.height * sc);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; cv.getContext('2d').drawImage(img, 0, 0, w, hh);
      URL.revokeObjectURL(url); const data = cv.toDataURL('image/jpeg', q); res({ data, w, h: hh });
    };
    img.onerror = () => rej(new Error('Photo khul nahi payi')); img.src = url;
  });
}
function pick(capture) { return new Promise((res) => { const i = h('input', { type: 'file', accept: 'image/*' }); if (capture) i.setAttribute('capture', 'environment'); i.onchange = () => res(i.files[0]); i.click(); }); }

// a real <label><input type=file> is the most reliable way to open camera / gallery on phones (also inside the Claude app)
function fileBtn(text, capture, cb) {
  const inp = h('input', { type: 'file', accept: 'image/*', style: 'position:absolute;width:1px;height:1px;opacity:0;overflow:hidden' });
  if (capture) inp.setAttribute('capture', 'environment');
  inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.value = ''; if (f) cb(f); });
  return h('label', { class: 'btn', style: 'position:relative;cursor:pointer' }, text, inp);
}
// live camera inside the page (getUserMedia); falls back to the file chooser if the app blocks it
async function liveCamera(cb, fallback) {
  let stream;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('camera support nahi');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
  } catch (e) { toast('Camera allow nahi hua (' + (e.name || e.message) + ') - neeche wale "file chuno" se photo lo', 6000); return; }
  const video = h('video', { autoplay: true, playsinline: true, muted: true, style: 'width:100%;max-height:70vh;background:#000;border-radius:10px' });
  video.srcObject = stream;
  const close = () => { stream.getTracks().forEach((t) => t.stop()); ov.remove(); };
  const ov = h('div', { style: 'position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.9);display:flex;flex-direction:column;justify-content:center;gap:12px;padding:12px' }, video,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary big', onclick: () => {
      const w = video.videoWidth, hh = video.videoHeight; if (!w) return toast('Camera abhi taiyaar nahi');
      const cv = document.createElement('canvas'); cv.width = w; cv.height = hh; cv.getContext('2d').drawImage(video, 0, 0, w, hh);
      cv.toBlob((b) => { close(); if (b) cb(new File([b], 'sketch.jpg', { type: 'image/jpeg' })); }, 'image/jpeg', 0.9);
    } }, '📸 Photo kheencho'), h('button', { type: 'button', class: 'btn', onclick: close }, 'Band')));
  document.body.append(ov); video.play().catch(() => {});
}
function sketchCard() {
  return h('details', { class: 'card', open: true }, h('summary', {}, '10. Sketch (naksha)'),
    h('div', { class: 'grid' },
      h('div', { class: 'fld wide' }, h('label', {}, 'Haath se bana sketch ki photo'),
        h('div', { class: 'row' }, ...(P.canAI(cfg) ? [h('button', { type: 'button', class: 'btn', onclick: () => liveCamera((f) => setSketch(f)) }, '📷 Camera')] : []),
          fileBtn('🖼️ Gallery', false, (f) => setSketch(f)),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => { S.sketchPhoto = null; S.aiSketch = null; saveDraft(); renderSketchThumb(); } }, 'Hatao')),
        P.canAI(cfg) ? h('div', { class: 'hint', style: 'margin-top:8px' }, 'Agar upar ke button na khulen to yahan se chuno:') : null,
        h('input', { id: 'plainFile', type: 'file', accept: 'image/*', style: 'width:100%', onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setSketch(f); } }),
        h('div', { id: 'sketchThumb' })),
      h('p', { class: 'hint wide' }, P.canAI(cfg) ? 'Sketch ki photo lo ya gallery se chuno - AI usse north-up naksha bana kar PDF mein laga dega.' : 'Sketch ki photo gallery se chuno - wo PDF ke page 2 par lag jayegi.')));
}
async function setSketch(file) {
  try { busy('Photo tayyar ho rahi hai...'); S.sketchPhoto = await loadImage(file, 1600, 0.85); S.aiSketch = null; saveDraft(); renderSketchThumb(); } catch (e) { toast(e.message); } busy(false);
}
function renderSketchThumb() {
  const t = $('#sketchThumb'); if (!t) return; t.innerHTML = '';
  if (S.sketchPhoto) t.append(h('img', { src: S.sketchPhoto.data, class: 'thumb' }));
}
function photosCard() {
  return h('details', { class: 'card', open: true }, h('summary', {}, '11. Site photos (max 4)'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: addPhoto.bind(null, true) }, '📷 Photo kheencho'), h('button', { type: 'button', class: 'btn', onclick: addPhoto.bind(null, false) }, '🖼️ Gallery')),
    h('div', { id: 'photoList', class: 'photos' }));
}
async function addPhoto(cap) {
  if ((S.photos || []).length >= 4) return toast('Maximum 4 photos');
  const f = await pick(cap); if (!f) return;
  try { busy('Photo tayyar...'); (S.photos = S.photos || []).push(await loadImage(f, 900, 0.7)); saveDraft(); renderPhotos(); } catch (e) { toast(e.message); } busy(false);
}
function renderPhotos() {
  const l = $('#photoList'); if (!l) return; l.innerHTML = '';
  (S.photos || []).forEach((p, i) => l.append(h('div', { class: 'ph' }, h('img', { src: p.data }), h('button', { type: 'button', onclick: () => { S.photos.splice(i, 1); saveDraft(); renderPhotos(); } }, '×'))));
}

// ---------------- PDF / submit ----------------
function mergeSketch(ai) {
  const man = manualSketch(S), B = S.boundaries || {};
  const nb = { ...(ai.neighbours || {}) };
  for (const k of ['N', 'E', 'S', 'W']) if (B[k]) nb[k] = B[k];
  const road = (ai.road && ai.road.length) ? ai.road : man.road;
  return { ...ai, source: 'ai', neighbours: nb, road, plot: (ai.plot && (ai.plot.width_ft || ai.plot.polygon)) ? ai.plot : man.plot };
}
function summaryLines() {
  const g = (S.floorsTbl || {}).gf || {}, out = [];
  if (S.plotArea || g.plot) out.push('Plot area = ' + (S.plotArea || g.plot)); if (g.built) out.push('Built-up = ' + g.built);
  if (S.lat) out.push(`Geo tag: ${S.lat.toFixed(6)}, ${S.lon.toFixed(6)}`); else if (S.geoText) out.push('Geo tag: ' + S.geoText);
  return out;
}
async function makePdf() {
  let sk = null; S._aiErr = '';
  const wantAI = S.sketchPhoto && P.canAI(cfg);
  if (wantAI) {
    if (S.aiSketch) sk = mergeSketch(S.aiSketch);
    else if (!navigator.onLine) toast('Net nahi hai - sketch sizes se banega');
    else {
      busy('AI sketch padh raha hai (20-40 sec)...');
      try {
        const r = await P.sketch(cfg, { image: S.sketchPhoto.data.split(',')[1], context: { boundaries: S.boundaries, plotW: S.sketchW, plotD: S.sketchD, road: S.sketchRoad, roadText: S.sketchRoadText || [S.roadType, S.roadWidth].filter(Boolean).join(' '), plotArea: S.plotArea || (S.floorsTbl.gf || {}).plot, built: (S.floorsTbl.gf || {}).built, remarks: S.remarks } });
        if (r.ok && r.sketch) { S.aiSketch = r.sketch; saveDraft(); sk = mergeSketch(r.sketch); } else throw new Error(r.error || 'AI jawab nahi de paya');
      } catch (e) { S._aiErr = 'AI sketch nahi bana: ' + (e.code ? e.code + ' - ' : '') + (e.message || e) + ' (sizes se sketch bana di)'; toast(S._aiErr, 9000); }
    }
  }
  if (!sk && S.sketchW && S.sketchD) sk = mergeSketch({});
  busy('PDF ban rahi hai...');
  await new Promise((r) => setTimeout(r, 30));
  const data = { ...S, sketchSummary: summaryLines(), sketchPhoto: S.sketchPhoto };
  const buf = buildPdf(data, sk, await getFont());
  busy(false);
  return buf;
}
const fname = () => `Visit_${(S.applicant || 'visit').replace(/[^\w]+/g, '_')}_${S.date || ''}.pdf`;

const stripData = (o) => { const r = {}; for (const k of Object.keys(o || {})) { if (k[0] === '_' || ['sketchPhoto', 'photos', 'aiSketch'].includes(k)) continue; const x = o[k]; if (typeof x === 'string' && x.length > 3000) continue; r[k] = x; } return r; };
const metaOf = (v) => ({ applicant: v.applicant, village: v.village, bank: v.bank, date: v.date, visitBy: v.visitBy || S.visitBy || cfg.visitBy, lat: v.lat, lon: v.lon, applNo: v.applNo });
async function submit() {   // sirf preview banata hai - server par bhejna "Final Submit" se hota hai
  if (!S.applicant) return toast('Applicant ka naam bharo');
  if (!S.visitBy) return toast('"Visit done by" bharo');
  let buf;
  try { buf = await makePdf(); } catch (e) { busy(false); console.error(e); return toast('PDF banane mein dikkat: ' + e.message, 6000); }
  const old = await store.visitGet(S.caseId).catch(() => null);
  const v = { id: S.caseId, createdAt: (old && old.createdAt) || Date.now(), name: fname(), applicant: S.applicant, village: S.gali || '', bank: S.bank || '', date: S.date, visitBy: S.visitBy, lat: S.lat, lon: S.lon, applNo: S.applNo, pdf: buf, sent: !!(old && old.sent), dirty: !!(old && old.sent && old.syncedJson !== JSON.stringify(stripData(S))), data: JSON.parse(JSON.stringify(S)), syncedJson: old ? old.syncedJson : null };
  if (P.canExcel && isSrg()) {
    try { busy('Excel report ban rahi hai...'); v.xlsx = await P.buildSrgExcel(S); v.xlsxName = 'SRG_' + (S.applicant || 'visit').replace(/[^\w]+/g, '_') + '_' + (S.date || '') + '.xlsx'; }
    catch (e) { console.error(e); toast('Excel nahi ban payi: ' + e.message, 6000); } busy(false);
  } else if (P.canExcel && S.bank) toast('Is company ka Excel template abhi nahi hai - sirf PDF bani', 6000);
  await store.visitPut(v);
  showPreview(v);
  toast(v.sent ? 'Preview dekho - badlav theek ho to "Update submit karo" dabao' : 'Preview dekho - sab theek ho to "Final Submit" dabao', 6000);
}
async function sendVisit(v) {
  if (!P.canSend(cfg)) return toast('Pehle Settings mein backoffice link daalo');
  if (v._busy) return;
  if (v.sent && !v.dirty) return toast('Ye case pehle hi submit ho chuka hai');
  if (!navigator.onLine) { v.queued = true; await store.visitPut(v); toast('Net nahi hai - net aate hi apne aap submit ho jayega', 6000); return; }
  const upd = v.sent;
  if (!confirm(upd ? 'Badlav server par update karke backoffice ko mail bhej dein?' : 'Final submit karein? Iske baad badlav sirf "Edit" se hoga.')) return;
  v._busy = true; busy(upd ? 'Update bhej raha hoon...' : 'Final submit ho raha hai...');
  try {
    const p = { filename: v.name, pdf: v.pdf, xlsx: v.xlsx, xlsxName: v.xlsxName, caseId: v.id, data: stripData(v.data), meta: metaOf(v) };
    const r = await (upd ? P.update : P.submit)(cfg, p);
    if (!r.ok) { if (r.code === 'EXISTS') { v.sent = true; v.dirty = false; v.syncedJson = JSON.stringify(stripData(v.data)); await store.visitPut(v); updatePreviewStatus(v); } throw new Error(r.error || 'server error'); }
    v.sent = true; v.dirty = false; v.queued = false; v.syncedJson = JSON.stringify(stripData(v.data)); v.fileUrl = r.url; await store.visitPut(v);
    toast(upd ? '✅ Update ho gaya - backoffice ko mail gayi' : '✅ Submit ho gaya'); updatePreviewStatus(v); showPreviewButtons(v);
  } catch (e) { toast('Nahi gaya: ' + (e.message || e), 7000); }
  v._busy = false; busy(false);
}
async function retryPending() {
  if (!P.canSend(cfg) || !navigator.onLine) return;
  for (const v of await store.visitAll()) if (v.queued) { const full = await store.visitGet(v.id); await sendVisit(full); }
}

// ---------------- preview ----------------
let cur = null;
async function showPreview(v) {
  cur = v; show('preview'); updatePreviewStatus(v); showPreviewButtons(v);
  const box = $('#pages'); box.innerHTML = '<div class="hint">PDF khul rahi hai...</div>';
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = window.__PDFW || 'lib/pdf.worker.min.js';
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(v.pdf.slice(0)), isEvalSupported: false }).promise;
    box.innerHTML = '';
    const wpx = Math.min(box.clientWidth || 380, 900), dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), vp0 = pg.getViewport({ scale: 1 }), sc = (wpx * dpr) / vp0.width, vp = pg.getViewport({ scale: sc });
      const cv = h('canvas', { class: 'pg' }); cv.width = vp.width; cv.height = vp.height; cv.style.width = '100%';
      box.append(h('div', { class: 'pgtitle' }, i === 1 ? 'Page 1 - Visit format' : i === 2 && doc.numPages > 2 ? 'Page 2 - Field sketch (original)' : `Page ${i} - Sketch (redrawn)`), cv);
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    }
  } catch (e) { box.innerHTML = ''; box.append(h('div', { class: 'hint' }, 'PDF preview nahi khuli (' + e.message + '). Share dabakar dekh sakte ho.')); }
}
function showPreviewButtons(v) {
  const rb = $('#btnResend'), eb = $('#btnEdit'), xb = $('#btnXlsx');
  if (rb) { rb.hidden = !P.canSend(cfg) || (v.sent && !v.dirty); rb.textContent = v.sent ? '🔄 Update submit karo' : '✅ Final Submit'; }
  if (eb) eb.hidden = !(v.sent && v.data && !v.dirty);
  if (xb) xb.hidden = !v.xlsx;
}
function editVisit(v) {
  if (!v || !v.data) return toast('Is visit ka data phone par nahi hai - edit nahi ho sakta');
  const cs = S.caseId !== v.id && (S.applicant || S.plotSize || S.remarks);
  if (cs && !confirm('Abhi ka bhara hua draft hat jayega. Is visit ko edit karein?')) return;
  S = { ...blank(), ...JSON.parse(JSON.stringify(v.data)), caseId: v.id }; saveDraft(); buildForm(); show('form');
  toast('Badlav karke neeche "PDF banao" dabao, phir preview dekhkar "Update submit karo"', 7000);
}
function updatePreviewStatus(v) { const s = $('#pvStatus'); if (s) { s.textContent = (v.sent && v.dirty ? '✏️ Edit hua - abhi server par update nahi gaya' : v.sent ? '✅ Submit ho chuka hai' : P.canSend(cfg) ? '👀 Preview - abhi submit nahi hua' : '✅ PDF taiyaar - Share / Save dabao') + (S._aiErr ? '  |  ' + S._aiErr : ''); s.className = 'status ' + (v.sent && !v.dirty ? 'ok' : 'pend'); } }
const sharePdf = (v) => P.share(v, toast);

// ---------------- history / settings ----------------
async function showHistory() {
  show('history'); const l = $('#histList'); l.innerHTML = '';
  const all = await store.visitAll();
  if (!all.length) l.append(h('div', { class: 'hint' }, 'Abhi koi visit nahi.'));
  all.forEach((v) => l.append(h('div', { class: 'hrow' },
    h('div', { class: 'hmain', onclick: async () => showPreview(await store.visitGet(v.id)) }, h('b', {}, v.applicant || '(naam nahi)'), h('div', { class: 'hint' }, `${v.village || ''} ${v.bank ? '· ' + v.bank : ''} · ${v.date || ''}`)),
    h('span', { class: 'status ' + (v.sent && !v.dirty ? 'ok' : 'pend') }, v.sent && v.dirty ? '🔄 Update baaki' : v.sent ? '✅ Submit' : '⏳ Baaki'),
    h('button', { class: 'x', onclick: async () => { if (confirm('Delete karein?')) { await store.visitDel(v.id); showHistory(); } } }, '🗑'))));
}
function showSettings() {
  show('settings');
  $('#cfgUrl').value = cfg.url || ''; $('#cfgSecret').value = cfg.secret || ''; $('#cfgName').value = cfg.visitBy || '';
}
async function saveSettings(test) {
  cfg.url = $('#cfgUrl').value.trim(); cfg.secret = $('#cfgSecret').value.trim(); cfg.visitBy = $('#cfgName').value.trim(); saveCfg();
  if (cfg.visitBy && !S.visitBy) { S.visitBy = cfg.visitBy; saveDraft(); refresh(); }
  if (!test) return toast('Settings save ho gayi');
  busy('Test kar raha hoon...');
  try { const r = await ping(cfg); toast(r.ok ? '✅ Connection theek hai' : '❌ ' + (r.error || 'galat secret?'), 5000); } catch (e) { toast('❌ Connect nahi hua: ' + e.message, 5000); }
  busy(false);
}

// ---------------- backoffice inbox (Claude-hosted version) ----------------
let officeUnsub = null;
function showOffice() {
  show('office'); const l = $('#officeList'); l.innerHTML = '<div class="hint">Visits load ho rahi hain...</div>';
  if (officeUnsub) return;
  const t = setTimeout(() => { if (!l.querySelector('.hrow')) l.innerHTML = '<div class="hint">Abhi koi visit nahi dikh rahi. (Ye list sirf Editor/backoffice ko dikhti hai.)</div>'; }, 10000);
  P.backoffice.subscribe((rows) => {
    clearTimeout(t); l.innerHTML = '';
    if (!rows.length) l.append(h('div', { class: 'hint' }, 'Abhi koi visit nahi aayi. (Ye list sirf Editor/backoffice ko dikhti hai.)'));
    rows.forEach((r) => l.append(h('div', { class: 'hrow' },
      h('div', { class: 'hmain', onclick: async () => { try { busy('PDF la raha hoon...'); const pdf = await P.backoffice.fetchPdf(r.id, r.parts); busy(false); showPreview({ id: r.id, name: r.filename || 'visit.pdf', applicant: r.applicant, village: r.village, bank: r.bank, date: r.date, pdf, sent: true }); } catch (e) { busy(false); toast('PDF nahi khuli: ' + (e.message || e.code)); } } },
        h('b', {}, r.applicant || '(naam nahi)'), h('div', { class: 'hint' }, `${r.village || ''} ${r.bank ? '· ' + r.bank : ''} · ${r.date || ''} · by ${r.visitBy || '-'}`)),
      h('span', { class: 'status ok' }, new Date(r.createdAt || 0).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })))));
  }, () => { clearTimeout(t); l.innerHTML = '<div class="hint">Visits nahi padh paaya (access nahi).</div>'; }).then((u) => { officeUnsub = u || true; });
}

// ---------------- nav ----------------
function show(name) {
  for (const s of ['form', 'preview', 'history', 'settings', 'office']) { const el = $('#screen_' + s); if (el) el.hidden = s !== name; }
  $('#bar_form').hidden = name !== 'form'; $('#bar_preview').hidden = name !== 'preview';
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.t === name || (name === 'preview' && t.dataset.t === 'form')));
  window.scrollTo(0, 0);
}

async function init() {
  document.querySelectorAll('.tab').forEach((t) => t.onclick = () => ({ form: () => show('form'), history: showHistory, settings: showSettings, office: showOffice })[t.dataset.t]());
  if (!P.needsSettings) { document.querySelectorAll('.cfgweb').forEach((e) => e.remove()); }
  $('#btnSubmit').onclick = submit;
  $('#btnNew').onclick = async () => { if (!confirm('Naya visit shuru karein? Purana draft hat jayega (PDF history mein rahegi).')) return; const keep = { visitBy: S.visitBy, bank: S.bank }; S = { ...blank(), ...keep }; await store.kvDel('draft'); buildForm(); show('form'); };
  $('#btnBack').onclick = () => show('form');
  $('#btnShare').onclick = () => cur && sharePdf(cur);
  if ($('#btnXlsx')) $('#btnXlsx').onclick = () => cur && cur.xlsx && P.shareFile(cur.xlsxName, cur.xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', toast);
  $('#btnResend').onclick = () => cur && sendVisit(cur);
  if ($('#btnEdit')) $('#btnEdit').onclick = () => editVisit(cur);
  if ($('#btnMagic')) $('#btnMagic').onclick = async () => {
    if (!cfg.url || !cfg.secret) return toast('Pehle link aur secret Save karo');
    const link = location.href.split('#')[0] + '#cfg=' + encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify({ url: cfg.url, secret: cfg.secret })))));
    try { await navigator.clipboard.writeText(link); toast('Visitor link copy ho gaya - ye link visitors ko bhejo', 6000); } catch (e) { prompt('Ye link visitors ko bhejo:', link); }
  };
  $('#btnSaveCfg').onclick = () => saveSettings(false); $('#btnTest').onclick = () => saveSettings(true);
  const d = await store.kvGet('draft').catch(() => null);
  if (d) S = { ...blank(), ...d };
  if (!S.caseId) S.caseId = newId();
  if (!S.visitBy && cfg.visitBy) S.visitBy = cfg.visitBy;
  buildForm(); show('form');
  window.addEventListener('online', retryPending); setTimeout(retryPending, 2500);
  window.__app = { get S() { return S; }, set S(v) { S = v; }, buildForm, refresh, makePdf, submit, cfg, showPreview };
}
init();
