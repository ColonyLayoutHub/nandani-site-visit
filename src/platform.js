// Default platform: browser website + Android (Capacitor) -> talks to the Apps Script back office
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { submitVisit, updateVisit, aiSketch } from './api.js';

export const toB64 = (buf) => { let s = ''; const u = new Uint8Array(buf), n = 0x8000; for (let i = 0; i < u.length; i += n) s += String.fromCharCode.apply(null, u.subarray(i, i + n)); return btoa(s); };
export const canGPS = true;
export const needsSettings = true;
export const backoffice = null;
export const canSend = (cfg) => !!cfg.url;
export const canAI = (cfg) => !!cfg.url;
export async function getPosition() {
  if (Capacitor.isNativePlatform()) { const p = await Geolocation.checkPermissions(); if (p.location !== 'granted') await Geolocation.requestPermissions(); }
  return Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 30000, maximumAge: 10000 });
}
const pay = (p) => ({ filename: p.filename, pdf: toB64(p.pdf), meta: p.meta, caseId: p.caseId, data: p.data, ...(p.xlsx ? { xlsx: toB64(p.xlsx), xlsxName: p.xlsxName } : {}) });
export const submit = (cfg, p) => submitVisit(cfg, pay(p));
export const update = (cfg, p) => updateVisit(cfg, pay(p));
export const sketch = (cfg, p) => aiSketch(cfg, p);
const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
export async function share(v, toast) {
  try {
    if (Capacitor.isNativePlatform()) {
      const r = await Filesystem.writeFile({ path: v.name, data: toB64(v.pdf), directory: Directory.Cache });
      await Share.share({ title: v.name, text: 'Site visit format - ' + (v.applicant || ''), url: r.uri, dialogTitle: 'PDF bhejo / save karo' });
    } else {
      const blob = new Blob([v.pdf], { type: 'application/pdf' }), file = new File([blob], v.name, { type: 'application/pdf' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: v.name }); else dl(blob, v.name); }
      catch (e) { if (e && e.name === 'AbortError') return; dl(blob, v.name); toast('Share allow nahi hua - file download ho gayi (Downloads mein dekho)', 6000); }
    }
  } catch (e) { if (!/cancel|abort/i.test(e.message || '')) toast('Share nahi hua: ' + e.message); }
}

export const nearby = async () => { throw new Error('not used'); };
export const showGeo = false;   // standalone html: no geo tag section
export const canExcel = true;
export { buildSrgExcel } from './xlsx_srg.js';
export async function shareFile(name, buf, mime, toast) {
  const blob = new Blob([buf], { type: mime }), file = new File([blob], name, { type: mime });
  try {
    if (Capacitor.isNativePlatform()) {
      const r = await Filesystem.writeFile({ path: name, data: toB64(buf), directory: Directory.Cache });
      await Share.share({ title: name, url: r.uri, dialogTitle: 'File bhejo / save karo' });
    } else if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name });
    else dl(blob, name);
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    try { dl(blob, name); toast('Share allow nahi hua - file download ho gayi (Downloads mein dekho)', 6000); } catch (e2) { toast('File save nahi hui: ' + e2.message); }
  }
}
