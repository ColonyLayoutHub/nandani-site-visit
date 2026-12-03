// Shared code for login, admin and field apps
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, updatePassword, EmailAuthProvider, reauthenticateWithCredential } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc, collection, query, where, orderBy, limit, onSnapshot, getDocs, writeBatch, arrayUnion } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js";
import { CONFIG } from "./config.js";

export { CONFIG };
export const configured = !String(CONFIG.firebase.apiKey).startsWith("PASTE");
export const app = configured ? initializeApp(CONFIG.firebase) : null;
export const auth = app ? getAuth(app) : null;
let _db = null;
if (app) { try { _db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); } catch (e) { _db = initializeFirestore(app, {}); } }
export const db = _db;
export const storage = app ? getStorage(app) : null;
export const fb = { initializeApp, deleteApp, getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, updatePassword, EmailAuthProvider, reauthenticateWithCredential,
  doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc, collection, query, where, orderBy, limit, onSnapshot, getDocs, writeBatch, arrayUnion, ref, uploadBytes, getDownloadURL };

/* ---------------- small helpers ---------------- */
export const $ = (s, r) => (r || document).querySelector(s);
export const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
export const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const num = v => { const x = parseFloat(v); return isFinite(x) ? x : 0; };
export const inr = v => Math.round(num(v)).toLocaleString("en-IN");
export const km1 = v => (Math.round(num(v) * 10) / 10).toFixed(1);
export const todayKey = (d) => (d ? new Date(d) : new Date()).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const fmtDT = t => t ? new Date(t).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
export const fmtT = t => t ? new Date(t).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "";
export const fmtD = t => t ? new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
export const idToEmail = id => String(id || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") + "@" + CONFIG.loginDomain;
export const ROLES = { admin: "Admin / Director", office: "Office (Maker)", checker: "Checker", field: "Field Engineer" };
export const STATUS = { assigned: ["Visit pending", "#e8772e"], visited: ["Visit done", "#1976d2"], returned: ["Re-visit", "#c62828"], approved: ["Approved", "#2e7d32"] };
export function toast(m, ms) { let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); } t.textContent = m; t.style.display = "block"; clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = "none", ms || 2800); }
export function mapsLink(p) { return p && p.lat ? "https://www.google.com/maps?q=" + num(p.lat) + "," + num(p.lng) : ""; }
export function parseLatLng(s) { const m = String(s || "").match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/); return m ? { lat: +m[1], lng: +m[2] } : null; }
export function haversine(a, b) { const R = 6371, t = x => x * Math.PI / 180; const dl = t(b.lat - a.lat), dn = t(b.lng - a.lng); const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
export function loadScript(src) { return new Promise((res, rej) => { if (document.querySelector('script[src="' + src + '"]')) return res(); const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load " + src)); document.head.appendChild(s); }); }
export async function xlsx() { await loadScript("https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"); return window.XLSX; }

/* ---------------- auth guard ---------------- */
export function requireUser(allowed) {
  return new Promise(resolve => {
    if (!configured) { location.href = "index.html"; return; }
    onAuthStateChanged(auth, async u => {
      if (!u) { location.href = "index.html"; return; }
      const s = await getDoc(doc(db, "users", u.uid)).catch(() => null);
      const p = s && s.exists() ? s.data() : null;
      if (!p || p.active === false) { await signOut(auth); location.href = "index.html?blocked=1"; return; }
      if (allowed && !allowed.includes(p.role)) { location.href = p.role === "field" ? "field.html" : "admin.html"; return; }
      resolve({ user: u, uid: u.uid, profile: p });
    });
  });
}
export async function logout() { await signOut(auth); location.href = "index.html"; }
export async function changePassword() {
  const oldp = prompt("Current password"); if (!oldp) return;
  const np = prompt("New password (min 6 characters)"); if (!np || np.length < 6) { toast("Password must be at least 6 characters"); return; }
  try { const u = auth.currentUser; await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, oldp)); await updatePassword(u, np); toast("Password changed"); }
  catch (e) { toast("Could not change: " + (e.code || e.message)); }
}

/* ---------------- GPS ---------------- */
export function getPos(timeout) {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error("GPS not available on this device"));
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy), t: Date.now() }),
      e => rej(new Error(e.code === 1 ? "Location permission denied — allow location for this site in phone settings" : "Could not get GPS — go to open sky and try again")),
      { enableHighAccuracy: true, timeout: timeout || 25000, maximumAge: 20000 });
  });
}

/* ---------------- road km: Google Routes → OSRM → straight-line ---------------- */
let _maps = null;
function loadMaps() {
  if (_maps) return _maps;
  if (String(CONFIG.mapsKey).startsWith("PASTE")) return (_maps = Promise.reject(new Error("no maps key")));
  _maps = new Promise((res, rej) => {
    window.__nmMaps = () => res();
    const s = document.createElement("script");
    s.src = "https://maps.googleapis.com/maps/api/js?key=" + encodeURIComponent(CONFIG.mapsKey) + "&v=weekly&loading=async&callback=__nmMaps";
    s.async = true; s.onerror = () => rej(new Error("maps load failed")); document.head.appendChild(s);
    setTimeout(() => rej(new Error("maps timeout")), 15000);
  });
  _maps.catch(() => { _maps = null; });
  return _maps;
}
export async function routeKm(a, b) {
  a = { lat: num(a.lat), lng: num(a.lng) }; b = { lat: num(b.lat), lng: num(b.lng) };
  const straight = haversine(a, b);
  if (straight < 0.05) return { km: 0, mins: 0, method: "same place" };
  try {
    await loadMaps();
    const { Route } = await google.maps.importLibrary("routes");
    const { routes } = await Route.computeRoutes({ origin: a, destination: b, travelMode: "DRIVING", fields: ["distanceMeters", "durationMillis"] });
    if (routes && routes[0] && routes[0].distanceMeters != null) return { km: +(routes[0].distanceMeters / 1000).toFixed(2), mins: Math.round((routes[0].durationMillis || 0) / 60000), method: "google" };
  } catch (e) { console.warn("Google route failed", e); }
  try {
    const r = await fetch("https://router.project-osrm.org/route/v1/driving/" + a.lng + "," + a.lat + ";" + b.lng + "," + b.lat + "?overview=false");
    const j = await r.json();
    if (j.routes && j.routes[0]) return { km: +(j.routes[0].distance / 1000).toFixed(2), mins: Math.round(j.routes[0].duration / 60), method: "osrm" };
  } catch (e) { }
  return { km: +(straight * 1.3).toFixed(2), mins: 0, method: "approx" };
}

/* ---------------- photo: compress + GPS stamp ---------------- */
export async function stampPhoto(file, lines) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const M = 1600, sc = Math.min(1, M / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * sc), h = Math.round(img.naturalHeight * sc);
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const g = cv.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    const fs = Math.max(14, Math.round(w / 45)), pad = Math.round(fs * 0.5), bh = lines.length * (fs + 4) + pad * 2;
    g.fillStyle = "rgba(0,0,0,.55)"; g.fillRect(0, h - bh, w, bh);
    g.fillStyle = "#fff"; g.font = "600 " + fs + "px system-ui,sans-serif"; g.textBaseline = "top";
    lines.forEach((l, i) => g.fillText(String(l).slice(0, 90), pad, h - bh + pad + i * (fs + 4)));
    return await new Promise(res => cv.toBlob(b => res(b || file), "image/jpeg", 0.78));
  } finally { URL.revokeObjectURL(url); }
}

/* ---------------- visit form schema (from Nandani paper visit format) ---------------- */
export const OPT = {
  relation: ["Self", "Wife", "Husband", "Father", "Mother", "Son", "Brother", "Tenant", "Neighbour", "Other"],
  visitType: ["Fresh", "Tranche", "Re-visit"],
  propType: ["Residential House", "Open / Vacant Plot", "Commercial", "Flat", "Mixed Use", "Industrial"],
  structure: ["RCC", "Load Bearing", "Steel", "NA (open plot)"],
  use: ["Residential", "Commercial", "Mixed", "Industrial"],
  locClass: ["Middle", "Low", "High"],
  locType: ["Residential", "Commercial", "Mixed"],
  occupied: ["Self", "Tenant", "Vacant / Locked", "Under construction"],
  floorsNo: ["Open plot", "G", "G+1", "G+2", "G+3"],
  slab: ["RCC", "Girder", "Tin", "Kawelu", "NA"],
  yesno: ["Yes", "No"],
  road: ["CC Road", "Bitumen / Tar", "WBM / Murram", "Kachha", "No approach"]
};
export const FORM = [
  { t: "Person met", f: [["personMet", "Person met at site"], ["contactNo", "Contact no.", "tel"], ["relation", "Relation", OPT.relation], ["visitType", "Visit type", OPT.visitType]] },
  { t: "Address at site", f: [["hn", "HN / Plot no."], ["wn", "Ward no."], ["gali", "Gali / Mohalla / Colony"], ["village", "Village"], ["teh", "Teh / Post"], ["dist", "District"], ["landmark", "Landmark"], ["wellConnected", "Well connected to"]] },
  { t: "Property", f: [["propType", "Type of property", OPT.propType], ["structure", "Structure type", OPT.structure], ["use", "Use", OPT.use], ["locClass", "Locality class", OPT.locClass], ["locType", "Locality", OPT.locType], ["occupied", "Occupied by", OPT.occupied], ["tenure", "Tenure (since)"], ["age", "Age of property (yrs)", "num"], ["floorsNo", "No. of floors", OPT.floorsNo], ["onFloor", "Located on floor"], ["slab", "Slab type", OPT.slab], ["toiletKitchen", "Toilet & kitchen available", OPT.yesno], ["proposedWork", "Proposed work (if any)"], ["workStage", "Work stage %", "num"], ["exteriors", "Exteriors of property"]] },
  { t: "Four boundaries as per site", f: [["bE", "East"], ["bW", "West"], ["bN", "North"], ["bS", "South"]] },
  { t: "Plot", f: [["plotDims", "Plot size at site (e.g. 10x40 or E30 W30 N50 S50)"], ["plotSqft", "Plot area sqft (auto)", "num"]] },
  { t: "Locality & services (km)", f: [["railway", "Railway station km", "num"], ["hospital", "Hospital km", "num"], ["busStand", "Bus stand km", "num"], ["roadType", "Type of road", OPT.road], ["roadWidth", "Road width (ft)", "num"], ["water", "Water connection", OPT.yesno], ["electricity", "Electricity", OPT.yesno], ["meterNo", "Meter no."], ["billName", "Bill in name of"]] },
  { t: "Risks", chk: [["nala", "Nala"], ["htLine", "HT line"], ["graveYard", "Grave yard"], ["riverBank", "River bank"], ["masterPlan", "As per master plan issue"], ["negativeArea", "Negative area"]], f: [["riskNote", "Risk distance / note"]] },
  { t: "Remarks & rates", f: [["remarks", "Remarks of visitor (Hindi ok)", "area"], ["landRate", "Land rate in locality (₹/sqft)", "num"], ["unitValue", "House / unit value in locality (₹)", "num"]] }
];
export const FLOOR_COLS = ["Basement", "GF", "FF", "SF", "TF"];
export const FLOOR_ROWS = [["bua", "Built-up size (LxB)"], ["struct", "Type of struct."], ["interior", "Interior"], ["composition", "Composition"], ["stage", "Stage of const. %"]];
export const PHOTO_CATS = ["External", "Approach road", "Selfie at site", "Kitchen", "Rooms", "Hall", "Toilet", "Cowshed / Godown", "Hand sketch", "Electricity meter / bill", "Document", "Other"];
export function plotArea(s) {
  s = String(s || "").toLowerCase();
  const m = s.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/); if (m) return +(+m[1] * +m[2]).toFixed(2);
  const g = k => { const r = s.match(new RegExp(k + "\\s*[:=-]?\\s*(\\d+(?:\\.\\d+)?)")); return r ? +r[1] : 0; };
  const e = g("e"), w = g("w"), n = g("n"), so = g("s");
  const a = e && w ? (e + w) / 2 : (e || w), b = n && so ? (n + so) / 2 : (n || so);
  return a && b ? +(a * b).toFixed(2) : 0;
}
export function buaArea(s) { const m = String(s || "").match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/); return m ? +(+m[1] * +m[2]).toFixed(2) : num(s); }
