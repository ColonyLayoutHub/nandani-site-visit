import { newDoc } from './pdfkit.js';
import { drawForm } from './formpdf.js';
import { drawFieldSketch, drawRedrawn, manualSketch } from './sketchpdf.js';

export function dateStr(iso) { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }

export function buildPdf(data, sketch, fontB64) {
  const d = { ...data, dateStr: dateStr(data.date) };
  if (Array.isArray(d.visitType)) d.visitType = d.visitType.join(', ');
  const c = newDoc(fontB64, `Visit Format - ${d.applicant || ''}`);
  drawForm(c, d);
  drawFieldSketch(c, d);
  if (sketch) drawRedrawn(c, d, sketch);
  return c.doc.output('arraybuffer');
}
