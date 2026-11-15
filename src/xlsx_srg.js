// Fills the SRG / Sitaara report template (Docx_Style_Form sheet) with field-visit data.
// Works at XML level so logos, header/footer, formats, dropdowns and formulas stay exactly as in the template.
import JSZip from 'jszip';
import tpl from './templates/srg.xlsx';   // base64 (esbuild loader)

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const serial = (d) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000);
const num = (v) => { const m = String(v ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
const kmOf = (v) => { const m = String(v ?? '').match(/(\d+(?:\.\d+)?)\s*km/i); return m ? +m[1] : (v === '<1' ? 0.5 : null); };
const area = (t) => {   // "28.4x56.3 = 1599 sq.ft" -> 1599 ; "20 x 30" -> 600 ; "1599" -> 1599
  const s = String(t || '').replace(/,/g, ''); if (!s.trim()) return null;
  const eq = s.match(/=\s*(\d+(?:\.\d+)?)/); if (eq) return +eq[1];
  const x = s.match(/(\d+(?:\.\d+)?)\s*[x*×]\s*(\d+(?:\.\d+)?)/i); if (x) return Math.round(x[1] * x[2] * 10) / 10;
  return num(s);
};

function patcher(xml) {
  const set = (ref, kind, val) => {
    const re = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    const m = xml.match(re); if (!m) { console.warn('cell not found', ref); return; }
    const s = (m[1].match(/\ss="(\d+)"/) || [])[1], sa = s ? ' s="' + s + '"' : '';
    let out;
    if (kind === 'clear' || val === null || val === undefined || val === '') out = `<c r="${ref}"${sa}/>`;
    else if (kind === 'n') out = `<c r="${ref}"${sa} t="n"><v>${val}</v></c>`;
    else if (kind === 'f') out = `<c r="${ref}"${sa}><f>${esc(val)}</f></c>`;
    else out = `<c r="${ref}"${sa} t="inlineStr"><is><t xml:space="preserve">${esc(val)}</t></is></c>`;
    xml = xml.replace(re, () => out);
  };
  return { set, get: () => xml };
}

const OCC = (t) => { t = String(t || '').toLowerCase(); if (/rent|kiray/.test(t)) return 'RENTED'; if (/vacant|khali|khaali/.test(t)) return 'VACANT'; if (/seller/.test(t)) return 'SELLER OCCUPIED'; if (/self|owner|family/.test(t)) return 'SELF OCCUPIED'; return null; };
const NATURE = (arr) => { const a = [].concat(arr || []); const r = a.includes('RCC'), l = a.includes('LOAD BEARING'), t = a.includes('STEEL'); return r && l ? 'RCC AND LOAD BEARING' : r ? 'RCC' : l ? 'LOAD BEARING' : t ? 'TIN SHED' : null; };
const USE = (p) => (/commercial/i.test(p) ? 'COMMERCIAL' : /mix/i.test(p) ? 'MIXED USE' : 'RESIDENTIAL');
const titled = (n) => (/^(mr|mrs|ms|smt|shri|sri|miss)\b\.?/i.test(String(n).trim()) ? String(n).trim() : 'Mr. ' + String(n).trim());

export async function buildSrgExcel(S) {
  const zip = await JSZip.loadAsync(tpl, { base64: true });
  const path = 'xl/worksheets/sheet1.xml';
  const P = patcher(await zip.file(path).async('string'));
  const set = P.set, today = new Date(), B = S.boundaries || {}, G = (S.floorsTbl || {});
  // ---- case-specific cells that come from documents / valuation: cleared so no old case data is left behind
  ['D4', 'D9', 'D11', 'F13', 'F14', 'F15', 'F16', 'F17', 'F18', 'F20', 'F21', 'D49', 'B53', 'I53', 'L53', 'B114', 'B115', 'B116', 'B117', 'B118', 'A124', 'B142', 'C112', 'D112', 'D136', 'C37', 'E37', 'G37', 'H37', 'C41', 'D41', 'G41', 'I41'].forEach((r) => set(r, 'clear'));
  // ---- header
  set('D5', 'n', serial(S.date ? new Date(S.date + 'T00:00:00') : today)); set('D6', 'n', serial(today));
  if (S.applicant) set('D7', 's', titled(S.applicant)); const ct = num(S.contact); if (ct) set('H7', 'n', String(S.contact).replace(/\D/g, ''));
  if (S.applNo) set('D4', 's', S.applNo);
  // ---- actual address / coordinates
  const addr = [S.hn && 'HN ' + S.hn, S.wn && 'WN ' + S.wn, S.gali, S.teh, S.dist].filter(Boolean).join(', ');
  set('D22', 's', (S.propType ? 'Property is ' + S.propType + ' situated at ' : 'Property situated at ') + addr);
  const ll = String(S.geoText || '').match(/-?\d{1,3}\.\d+/g); if (ll && ll.length >= 2) { set('F23', 'n', ll[0]); set('I23', 'n', ll[1]); }
  if (num(S.sewaKm) !== null) set('D24', 'n', num(S.sewaKm)); if (S.tier) set('H24', 'n', S.tier);
  const occ = OCC(S.occupancy + ' ' + (S.occupiedBy || '')); if (occ) set('D25', 's', occ);
  const pm = [S.personMet, (S.personContact || '').replace(/\(.*?\)/g, '').trim()].filter(Boolean).join(', ');
  if (pm) set('D27', 's', pm);
  const rel = (String(S.personContact || '').match(/\(([^)]+)\)/) || [])[1] || (String(S.personContact || '').replace(/[\d\s,+-]/g, '') || ''); if (rel) set('I27', 's', rel);
  set('D28', 's', S.electricity ? 'Electricity: ' + S.electricity : '');
  if (S.landmark) set('D29', 's', S.landmark);
  if (num(S.habit) !== null) set('H30', 'n', num(S.habit) / 100);
  [['H31', S.railway], ['H32', S.busStand], ['H33', S.hospital]].forEach(([r, v]) => { const k = kmOf(v); if (k !== null) set(r, 'n', k); });
  if (num(S.airportKm) !== null) set('H34', 'n', num(S.airportKm));
  // ---- dimensions (actual) + boundaries (actual)
  [['C38', S.dimE], ['E38', S.dimW], ['G38', S.dimN], ['H38', S.dimS]].forEach(([r, v]) => { if (num(v) !== null) set(r, 'n', num(v)); });
  [['C42', B.E], ['D42', B.W], ['G42', B.N], ['I42', B.S]].forEach(([r, v]) => { if (v) set(r, 's', v); });
  // ---- property description
  set('A45', 's', S.propType ? 'Property is ' + S.propType + (occ ? ' (' + occ.toLowerCase() + ')' : '') : '');
  set('A47', 's', USE(S.propType));
  const nat = NATURE(S.structure) || 'NA'; set('B47', 's', nat); set('C102', 's', nat); set('D105', 's', nat);
  const built = [['gf', 'GF'], ['ff', 'FF'], ['sf', 'SF'], ['tf', 'TF']].map(([k, l]) => [l, area((G[k] || {}).built)]).filter((x) => x[1]);
  set('H47', 's', built.length ? 'PAKKA' : 'KACCHA');
  const st = num(S.stage); set('C48', 'n', st === null ? 0 : Math.max(0, Math.min(100, st)) / 100);
  const dw = [num(S.dimE), num(S.dimW)].filter((x) => x !== null), dd = [num(S.dimN), num(S.dimS)].filter((x) => x !== null);
  if (dw.length && dd.length) { const a = dw.reduce((x, y) => x + y) / dw.length, b = dd.reduce((x, y) => x + y) / dd.length; set('C53', 'f', `${a}*${b}`); }
  else { const pa = area(S.plotArea); if (pa) set('C53', 'n', pa); }
  const fl = num(S.floors); set('B55', 'n', fl && fl >= 1 ? Math.min(fl, 9) : 1);
  const rowsB = [56, 57, 58, 59]; let tot = 0;
  built.slice(0, 4).forEach(([l, a], i) => { set('A' + rowsB[i], 's', 'BUA (SQ FT) ' + l); set('C' + rowsB[i], 'n', a); set('H' + rowsB[i], 'n', a); tot += a; });
  if (built.length) { set('C60', 'n', tot); set('H60', 'n', tot); }
  const rw = num(S.roadWidth); if (rw !== null) set('D80', 'n', rw);
  if (S.roadType || S.roadWidth) set('J73', 's', 'YES');
  const age = num(S.age); if (age !== null) set('D102', 'n', age);
  if (built.length > 1) set('C103', 's', nat);
  const plot = /plot/i.test(S.propType || '') || !built.length;
  set('I107', 's', plot ? 'PLOT OR LAND' : (st !== null && st < 100 ? 'UNDER CONSTRUCTION' : 'COMPLETED'));
  if (S.visitBy) set('A90', 's', '1) THE PROPERTY WAS INSPECTED BY OUR ENGINEER (' + titled(S.visitBy) + ')');
  zip.file(path, P.get());
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}
