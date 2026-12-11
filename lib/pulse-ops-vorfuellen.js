// @ts-check
// Mobility Pulse — Spots vorfüllen (11.12.2026, S-1 der Arbeitsliste): Hat ein Fahrer Leerlauf, bringt er Fahrzeuge zu Spots, die in 2–4 Stunden
// knapp werden. Maßstab ist das Nachfragemodell des Tageszeit-Bands in aheadH Stunden (dieselbe Rechnung wie der Plan, nur mit dem späteren Band):
// braucht ein Spot dann mehr Fahrzeuge, als jetzt dort stehen plus die Umsetzungen des Plans, ist die Differenz (höchstens perSpot) vorzufüllen.
// Quellen: Fahrzeuge in Zellen, die im späteren Band weniger brauchen, als dort stehen – Ladenhüter zuerst (staleFirst), nicht schon in einer
// Umsetzung des Plans und nicht am Spot selbst. Die Vorschläge gehen als Umsetzungen in den Leerlauf (pulse-ops-shift.js idleFill), nie in die Touren.
import { BANDS, cellOf, hourOf } from './pulse-track-rules.js';
import { DEFAULTS, dist, isAvailable, needOf } from './pulse-ops-model.js';
import { staleFirst } from './pulse-ops-standzeit.js';

export const PREFILL = Object.freeze({ aheadH: 3, perSpot: 4, max: 20, takenM: 20 });

/** Band in aheadH Stunden, wenn es ein anderes ist als jetzt (sonst null: nichts vorzufüllen) @param {number} now @param {number} [aheadH] */
export function nextBand(now, aheadH = PREFILL.aheadH) {
  const b = (/** @type {number} */ ms) => BANDS.find(x => hourOf(ms) >= x.from && hourOf(ms) < x.to)?.id ?? null, a = b(now), n = b(now + aheadH * 3600e3);
  return n != null && n !== a ? n : null;
}

/**
 * Vorfüll-Umsetzungen: [{ lat, lon, need, to: { lat, lon, rank, prefill: true, targetNext } }] (Form wie planRebalance spare).
 * needs = planRebalance needs (rank, cell, target, have, need, left, lat, lon); modelNext = buildDemandModel(…, nextBand); taken = Orte, an denen
 * der Plan schon abholt (Abholstopps, spare). opts: DEFAULTS (horizonH, baseH, maxPickupM, spotRadiusM, minBatteryForMove …).
 * @param {{ needs: any[], modelNext: any, vehicles: any[], share?: number, taken?: Array<{ lat: number, lon: number }>, opts?: Record<string, any> }} a
 */
export function prefillMoves({ needs, modelNext, vehicles, share = 1, taken = [], opts = {} }) {
  const o = /** @type {any} */ ({ ...DEFAULTS, ...PREFILL, ...opts }); if (!modelNext?.cells?.size || !needs?.length) return [];
  const defs = [];
  for (const n of needs) { const nd = needOf(modelNext.cells.get(n.cell), share, o), after = (n.have ?? 0) + (n.need ?? 0) - (n.left ?? 0), extra = Math.min(o.perSpot, nd.target - Math.max(n.target ?? 0, after)); if (extra > 0) defs.push({ n, extra, next: nd.target }); }
  if (!defs.length) return [];
  const byCell = new Map();
  for (const v of vehicles || []) {
    if (!isAvailable(v) || !(v.battery == null || v.battery >= o.minBatteryForMove) || taken.some(p => dist(p, v) < o.takenM) || needs.some(n => dist(n, v) <= o.spotRadiusM)) continue;
    const c = cellOf(v.lat, v.lon); let l = byCell.get(c); if (!l) byCell.set(c, l = []); l.push(v);
  }
  const pool = []; for (const [cell, l] of byCell) { const keep = Math.ceil(needOf(modelNext.cells.get(cell), share, o).raw - 1e-9); pool.push(...l.sort(staleFirst).slice(0, Math.max(0, l.length - keep))); }
  const used = new Set(), out = [];
  for (const { n, extra, next } of defs.sort((a, b) => b.extra - a.extra || a.n.rank - b.n.rank)) {
    const cands = pool.filter(v => !used.has(v)).map(v => ({ v, d: dist(v, n) })).filter(x => x.d <= o.maxPickupM).sort((a, b) => a.d - b.d).slice(0, extra);
    for (const { v } of cands) { used.add(v); out.push({ lat: v.lat, lon: v.lon, need: extra, to: { lat: n.lat, lon: n.lon, rank: n.rank, prefill: true, targetNext: next } }); if (out.length >= o.max) return out; }
  }
  return out;
}
