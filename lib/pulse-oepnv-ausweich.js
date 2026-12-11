// @ts-check
// Mobility Pulse — Ausweich-Empfehlung (11.12.2026, ÖPNV-7 der Arbeitsliste): Fällt eine Fahrt an einer Station aus oder fährt sie mindestens
// 10 Minuten zu spät, nennt die Tafel die verfügbaren Sharing-Fahrzeuge im Umkreis und die Fahrzeit damit zu den nächsten Halten der Linie (bis 25 Min.) –
// neben der Zeit, zu der die verspätete Fahrt dort wäre. Fahrzeit = Luftlinie × Umwegfaktor ÷ Tempo der Art + Entsperren (Annahmen in AUS).
import { distM } from './pulse-geo-proj.js';

export const AUS = Object.freeze({ lateSec: 600, aheadMin: 60, radiusM: 300, detour: 1.35, unlockMin: 2, hops: 3, maxRideMin: 25, matchM: 80, max: 5, speed: /** @type {Record<string, number>} */ ({ scooter: 15, ebike: 18, bike: 13, cargo: 12, moped: 25, other: 13, unknown: 13 }) });

/** Fahrzeuge im Umkreis je Art (ohne Autos) @param {{ lat: number, lon: number }} p @param {any[]} fleet */
export function nearFleet(p, fleet, radiusM = AUS.radiusM) {
  /** @type {Record<string, number>} */ const by = {}; let n = 0;
  for (const v of fleet || []) { if (v.type === 'car' || !AUS.speed[v.type ?? 'unknown'] || Math.abs(v.lat - p.lat) > 0.01 || distM(p.lat, p.lon, v.lat, v.lon) > radiusM) continue; const k = v.type ?? 'unknown'; by[k] = (by[k] || 0) + 1; n++; }
  const best = Object.keys(by).sort((a, b) => AUS.speed[b] - AUS.speed[a])[0] ?? null;
  return { n, by, best };
}
/** Fahrzeit in Minuten mit der Art (Luftlinie × Umweg ÷ Tempo + Entsperren) @param {number} m @param {string} type */
export const rideMin = (m, type) => Math.round((m * AUS.detour) / 1000 / (AUS.speed[type] || AUS.speed.bike) * 60 + AUS.unlockMin);

/**
 * Ausweich-Liste einer Station: { near, items: [{ linie, art, ziel, at (geplant bzw. gemeldet, ms), delayMin | null, cancelled, hops: [{ name, min, busAt | null }] }] }.
 * Verspätete Fahrten (Echtzeit, ≥ lateSec) mit Abfahrt in aheadMin und ganz ausgefallene Fahrten (live.ausfall, Station über die Lage erkannt).
 * @param {any} live @param {{ name: string, lat: number, lon: number }} st @param {any[]} fleet @param {number} now
 */
export function alternatives(live, st, fleet, now) {
  const near = nearFleet(st, fleet), names = live?.names || [], at0 = live?.at || 0, items = [];
  if (!near.best) return { near, items };
  const hopsOf = (/** @type {number[]} */ w, /** @type {number} */ i, /** @type {(j: number) => string|null} */ nameOf, cancelled = false) => {
    const out = []; for (let j = i + 1; j < w.length / 3 && out.length < AUS.hops; j++) { const m = distM(st.lat, st.lon, w[3 * j], w[3 * j + 1]); if (m < AUS.matchM) continue; if (rideMin(m, /** @type {string} */ (near.best)) > AUS.maxRideMin) break; out.push({ name: nameOf(j), min: rideMin(m, /** @type {string} */ (near.best)), busAt: cancelled ? null : at0 + w[3 * j + 2] * 1000 }); }
    return out;
  };
  for (const r of live?.trips || []) {
    const w = r[3] || [], hix = r[6] || [], d = r[2]; if (r[7] === 'fahrplan' || d == null || d < AUS.lateSec) continue;
    for (let i = 0; i < hix.length && i < w.length / 3; i++) {
      if (names[hix[i]] !== st.name) continue; const t = at0 + w[3 * i + 2] * 1000; if (t < now - 60e3 || t > now + AUS.aheadMin * 60e3 || i === w.length / 3 - 1) break;
      items.push({ linie: r[0] || null, art: r[1], ziel: r[5] || null, at: t, delayMin: Math.round(d / 60), cancelled: false, hops: hopsOf(w, i, (j) => names[hix[j]] ?? null) }); break;
    }
  }
  // ganz ausgefallene Fahrten: Station über die Lage; Namen der weiteren Halte über die bekannten Stationen der Live-Datei
  const known = []; for (const r of live?.trips || []) { const w = r[3] || [], hix = r[6] || []; for (let i = 0; i < hix.length && i < w.length / 3; i++) known.push([w[3 * i], w[3 * i + 1], names[hix[i]]]); }
  const nameAt = (/** @type {number} */ lat, /** @type {number} */ lon) => known.find(k => Math.abs(k[0] - lat) < 0.001 && distM(lat, lon, k[0], k[1]) < AUS.matchM)?.[2] ?? null;
  for (const r of live?.ausfall?.rows || []) {
    const w = r[2] || []; for (let i = 0; i < w.length / 3 - 1; i++) {
      if (distM(st.lat, st.lon, w[3 * i], w[3 * i + 1]) > AUS.matchM) continue; const t = at0 + w[3 * i + 2] * 1000; if (t < now - 60e3 || t > now + AUS.aheadMin * 60e3) break;
      items.push({ linie: r[0] || null, art: r[1], ziel: r[3] || null, at: t, delayMin: null, cancelled: true, hops: hopsOf(w, i, (j) => nameAt(w[3 * j], w[3 * j + 1]), true) }); break;
    }
  }
  return { near, items: items.sort((a, b) => a.at - b.at).slice(0, AUS.max) };
}
