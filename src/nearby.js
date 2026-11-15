// Reverse geocode (Nominatim) + nearest railway station / bus stand / hospital (Overpass) - both free OpenStreetMap services.
const hav = (la1, lo1, la2, lo2) => {
  const R = 6371, rad = (x) => x * Math.PI / 180, dl = rad(la2 - la1), dn = rad(lo2 - lo1);
  const a = Math.sin(dl / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function overpass(q) {
  let last;
  for (const ep of ENDPOINTS) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return (await r.json()).elements || [];
    } catch (e) { last = e; }
  }
  throw last;
}

function rank(els, lat, lon, fallbackName) {
  const out = [];
  for (const e of els) {
    const t = e.tags || {};
    const name = t['name:en'] || t.name || t['name:hi'] || '';
    const la = e.lat ?? e.center?.lat, lo = e.lon ?? e.center?.lon;
    if (la == null || lo == null) continue;
    const km = hav(lat, lon, la, lo);
    const n = name || fallbackName;
    if (!n) continue;
    out.push({ name: n, km, named: !!name });
  }
  out.sort((a, b) => (b.named - a.named) * 0 + a.km - b.km);
  const seen = new Set(), res = [];
  for (const o of out) { const k = o.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); res.push(o); if (res.length >= 4) break; }
  return res.map((o) => ({ name: o.name, km: o.km, label: `${o.name} - ${o.km < 1 ? '<1' : o.km.toFixed(1)} km` }));
}

export async function findNearby(lat, lon) {
  const A = (r) => `(around:${r},${lat},${lon})`;
  const q = (body) => `[out:json][timeout:25];(${body});out center tags 60;`;
  const jobs = {
    railway: q(`nwr["railway"="station"]${A(45000)};nwr["railway"="halt"]${A(25000)};`),
    bus: q(`nwr["amenity"="bus_station"]${A(30000)};nwr["highway"="bus_stop"]${A(6000)};`),
    hospital: q(`nwr["amenity"="hospital"]${A(30000)};nwr["healthcare"="hospital"]${A(30000)};nwr["amenity"="clinic"]${A(8000)};`),
  };
  const names = { railway: '', bus: 'Bus stop', hospital: '' };
  const res = {};
  await Promise.all(Object.entries(jobs).map(async ([k, v]) => {
    try { res[k] = rank(await overpass(v), lat, lon, names[k]); } catch (e) { res[k] = []; res[k + 'Err'] = String(e.message || e); }
  }));
  return res;
}

export async function reverseGeocode(lat, lon) {
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1&accept-language=en`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), a = j.address || {};
  const clean = (s) => (s || '').replace(/\s+(Tehsil|Tahsil|District|Taluka|Block)$/i, '').trim();
  return {
    village: a.village || a.hamlet || a.suburb || a.neighbourhood || a.town || a.city_district || a.city || '',
    tehsil: clean(a.county || a.subdistrict || a.municipality || a.town || ''),
    district: clean(a.state_district || a.city || ''),
    pincode: a.postcode || '', state: a.state || '', display: j.display_name || '',
  };
}
