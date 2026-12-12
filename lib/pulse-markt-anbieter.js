// Mobility Pulse – Weiße Flecken je Anbieter (13.12.2026, U-1): Städte, in denen Wettbewerber mit denselben Fahrzeugarten fahren und der Anbieter
// nicht – mit der Nachfrage, die die Wettbewerber dort bedienen, und der Nähe zum nächsten eigenen Standort (Cluster). Ergänzt den Expansions-Scout
// (S7.4, Städte ganz ohne Sharing). Grundlage: latest.groups (Bestand je Gemeinde, Anbieter, Art), events/daily-summary.json (Fahrtbeginne je Tag).

export const OPG = Object.freeze({ minFleet: 20, minCities: 3, minOthers: 50, clusterKm: 40, top: 20, days: 7, types: Object.freeze(['scooter', 'bike', 'ebike', 'moped', 'cargo']) });
export const OPG_FIELDS = Object.freeze(['ags', 'name', 'pop', 'fleetOthers', 'tripsDayOthers', 'tvdOthers', 'nearestKm', 'nearest', 'cluster', 'competitors']);

const RAD = Math.PI / 180;
/** Abstand in km zwischen [lat, lon] @param {number[]} a @param {number[]} b */
const km = (a, b) => { const s = Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(s)); };
const r1 = (x) => Math.round(x * 10) / 10;

/**
 * @param {Record<string, any>} munis latest.municipalities (name, pop, c = [lat, lon])
 * @param {Record<string, any>} groups latest.groups ('AGS|Anbieter|Art' → { total })
 * @param {any} daily events/daily-summary.json (days, groups 'AGS|Anbieter|Art' → [[Fahrtbeginne, …] je Tag])
 * @param {{ today: string }} o
 * @returns {{ days: string[], clusterKm: number, fields: readonly string[], ops: Record<string, any> }}
 */
export function opGaps(munis, groups, daily, { today }) {
  // Fahrtbeginne je Tag über die letzten vollen Tage vor heute
  const dd = (daily?.days || []).map((/** @type {string} */ d, /** @type {number} */ i) => [d, i]).filter(([d]) => d < today).slice(-OPG.days), nd = dd.length || 1;
  const tripsOf = (/** @type {string} */ k) => { const rows = daily?.groups?.[k]; if (!rows) return 0; let s = 0; for (const [, i] of dd) s += rows[/** @type {number} */ (i)]?.[0] || 0; return s / nd; };
  /** @type {Map<string, Map<string, Map<string, { fleet: number, trips: number }>>>} */ const byOp = new Map(); // Anbieter → Gemeinde → Art → Werte
  for (const [k, g] of Object.entries(groups || {})) {
    const [ags, op, ty] = k.split('|'); if (!OPG.types.includes(ty) || !munis?.[ags]?.c) continue;
    const m = byOp.get(op) || new Map(), a = m.get(ags) || new Map(); a.set(ty, { fleet: g?.total || 0, trips: tripsOf(k) }); m.set(ags, a); byOp.set(op, m);
  }
  const sum = (/** @type {Map<string, any>|undefined} */ a, /** @type {Set<string>} */ T, /** @type {'fleet'|'trips'} */ f) => { let s = 0; for (const [ty, v] of a || []) if (T.has(ty)) s += v[f]; return s; };
  /** @type {Record<string, any>} */ const ops = {};
  for (const [op, m] of byOp) {
    // Arten des Anbieters: mit mindestens minFleet Fahrzeugen in einer Gemeinde
    const T = new Set(); for (const a of m.values()) for (const [ty, v] of a) if (v.fleet >= OPG.minFleet) T.add(ty);
    const own = [...m].filter(([, a]) => sum(a, T, 'fleet') >= OPG.minFleet).map(([ags, a]) => ({ ags, fleet: sum(a, T, 'fleet'), trips: sum(a, T, 'trips'), c: munis[ags].c, name: munis[ags].name || ags }));
    if (own.length < OPG.minCities) continue;
    // Cluster: eigene Städte, die über Ketten von höchstens clusterKm verbunden sind; benannt nach der Stadt mit dem größten Bestand
    const cl = own.map((_, i) => i), find = (/** @type {number} */ i) => { while (cl[i] !== i) i = cl[i] = cl[cl[i]]; return i; };
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) if (km(own[i].c, own[j].c) <= OPG.clusterKm) cl[find(i)] = find(j);
    /** @type {Map<number, typeof own>} */ const groupsOf = new Map(); own.forEach((x, i) => { const r = find(i); groupsOf.set(r, [...(groupsOf.get(r) || []), x]); });
    const clusters = [...groupsOf.values()].map(xs => { xs.sort((a, b) => b.fleet - a.fleet); return { name: xs[0].name, cities: xs.length, fleet: Math.round(xs.reduce((s, x) => s + x.fleet, 0)), tripsDay: Math.round(xs.reduce((s, x) => s + x.trips, 0)), members: new Set(xs.map(x => x.ags)) }; })
      .sort((a, b) => b.fleet - a.fleet);
    const ownSet = new Set(own.map(x => x.ags)), rows = [];
    // Kandidaten: Gemeinden ohne den Anbieter, in denen andere Anbieter derselben Arten zusammen mindestens minOthers Fahrzeuge haben
    /** @type {Map<string, Array<[string, number, number]>>} */ const others = new Map();
    for (const [op2, m2] of byOp) if (op2 !== op) for (const [ags, a] of m2) { if (ownSet.has(ags)) continue; const f = sum(a, T, 'fleet'); if (f > 0) others.set(ags, [...(others.get(ags) || []), [op2, f, sum(a, T, 'trips')]]); }
    for (const [ags, list] of others) {
      const fleet = list.reduce((s, x) => s + x[1], 0); if (fleet < OPG.minOthers) continue;
      const trips = list.reduce((s, x) => s + x[2], 0); let best = null;
      for (const x of own) { const d = km(munis[ags].c, x.c); if (!best || d < best.d) best = { d, x }; }
      const cluster = best && best.d <= OPG.clusterKm ? clusters.find(c => c.members.has(best.x.ags))?.name || null : null;
      rows.push([ags, munis[ags].name || ags, munis[ags].pop ?? null, Math.round(fleet), Math.round(trips), fleet ? Math.round((trips / fleet) * 100) / 100 : null, best ? r1(best.d) : null, best?.x.name || null, cluster,
        list.sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => `${x[0]} ${Math.round(x[1])}`).join(', ')]);
    }
    rows.sort((a, b) => /** @type {number} */ (b[4]) - /** @type {number} */ (a[4]) || /** @type {number} */ (b[3]) - /** @type {number} */ (a[3]));
    ops[op] = { types: [...T].sort(), cities: own.length, fleet: Math.round(own.reduce((s, x) => s + x.fleet, 0)), tripsDay: Math.round(own.reduce((s, x) => s + x.trips, 0)),
      clusters: clusters.map(c => [c.name, c.cities, c.fleet, c.tripsDay]), candidates: rows.length, rows: rows.slice(0, OPG.top) };
  }
  return { days: dd.length ? [/** @type {string} */ (dd[0][0]), /** @type {string} */ (dd.at(-1)?.[0])] : [], clusterKm: OPG.clusterKm, fields: OPG_FIELDS, ops };
}
