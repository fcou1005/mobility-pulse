// @ts-check
// Mobility Pulse – Portal-Störung (21.12.2026): welche Quellen fehlen, weil ein Verzeichnis-Portal gestört ist, nicht der Sammler.
// Klein und ohne Abhängigkeiten, damit die Startseite es mitnehmen kann (Antwort „… Quellen fehlen, weil das Portal … gestört ist“);
// der Ausfall-Wächter (healthCheck in lib/pulse-status.js) nutzt dieselbe Regel.

/** @param {unknown} u */
const hostOf = (u) => { try { return new URL(String(u)).host; } catch { return null; } };
/** Fahrzeuge, die eine Quelle im vorigen Lauf beitrug (nach Dubletten und Spiegeln: keptVehicles, latest 1.6; vorher counts.vehicles),
 * für einen Ausfall in diesem Lauf (lastVehicles). Nur aktuelle oder verzögerte Quellen ohne Dublette; ein schon ausgefallener Stand trägt
 * seinen Wert weiter. @param {any} p voriger Eintrag der Quelle */
export function lastVehiclesOf(p) {
  if (!p) return 0;
  if ((p.status === 'live' || p.status === 'delayed') && !p.duplicateOf) return p.keptVehicles ?? p.counts?.vehicles ?? 0;
  return p.lastVehicles || 0;
}
/** Portal gestört: Hosts von Quellen, deren Verzeichnis-Manifest in diesem Lauf ausfiel. Quellen desselben Hosts mit Fehler oder veraltetem
 * Stand gehen dann aufs Portal (18.–20.12.2026: MOBIDROM NRW halb weg – 59 Quellen ohne Verzeichnis, dazu rund 35 mit Zeitüberschreitung,
 * HTTP 503 oder 36 Stunden altem Stand vom selben Server; sechs rote Läufe). @param {any[]} sources */
export function portalOutage(sources) {
  const hosts = new Set();
  for (const r of sources || []) if (r?.status === 'error' && r.errors?.[0] === 'Manifest ausgefallen') { const x = hostOf(r.url); if (x) hosts.add(x); }
  const isPortal = (r) => !!r && (r.status === 'error' && r.errors?.[0] === 'Manifest ausgefallen'
    || ((r.status === 'error' || r.status === 'stale') && hosts.size > 0 && hosts.has(/** @type {string} */ (hostOf(r.url)))));
  return { hosts, isPortal };
}
/** Name der Region aus dem Quellennamen („Bolt Köln-Bonn · source-…“ → „Köln-Bonn“); Sammeleinträge nennen keine, dann aus der Kennung.
 * @param {any} r @param {string} key */
function regionOf(r, key) {
  const op = String(r.operator || '').toLowerCase(), strip = (/** @type {string} */ x) => (x.toLowerCase().startsWith(op) ? x.slice(op.length) : x).replace(/^[\s-]+/, '');
  const name = String(r.name || '').split(' · ')[0];
  if (name && !name.startsWith('Gebündelte')) return strip(name) || name;
  return strip(key.replace(/^source-/, '')).split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
/**
 * Was bei einer Portal-Störung wirklich fehlt (30.12.2026: „84 Quellen fehlen“, 55 davon liefen über einen gleichnamigen Feed). Kein Ausfall:
 * Doppeleinträge eines laufenden Feeds, Sammeleinträge ohne eigene Gemeinde und derselbe fehlende Feed ein zweites Mal (covered – sie zählen
 * auch nicht in den Nenner). Der Rest je Anbieter mit Regionen und „seit“ (Datenstand minus Alter; partly: nicht alle seit demselben Tag).
 * @param {any[]} sources alle Quellen des Laufs @param {number} at Datenstand (ms) @param {(r: any) => boolean} [inArea] gewähltes Gebiet
 */
export function portalGaps(sources, at, inArea = () => true) {
  const { isPortal } = portalOutage(sources);
  const keyOf = (/** @type {any} */ r) => { const id = String(r.id), i = id.indexOf(':'); return i < 0 ? `source-${id.replace(/^mobidrom_/, '')}` : id.slice(i + 1); };
  const served = new Set((sources || []).filter((r) => !isPortal(r) && ['live', 'delayed', 'duplicate'].includes(r.status)).map(keyOf));
  const covered = new Set(), open = new Map();
  for (const r of sources || []) {
    if (!isPortal(r)) continue;
    const key = keyOf(r);
    if (served.has(key) || !r.municipalities?.length) { covered.add(r.id); continue; }
    const had = open.get(key), bundle = (/** @type {any} */ x) => String(x.name || '').startsWith('Gebündelte');
    if (!had) open.set(key, r);
    else if (bundle(had) && !bundle(r)) { covered.add(had.id); open.set(key, r); } else covered.add(r.id);
  }
  const missing = [...open].filter(([, r]) => inArea(r)), byOp = new Map();
  for (const [key, r] of missing) {
    const o = byOp.get(r.operator) || byOp.set(r.operator, { operator: r.operator, regions: [], times: [], weight: 0 }).get(r.operator);
    o.regions.push(regionOf(r, key));
    o.weight += (r.lastVehicles ?? r.counts?.vehicles ?? 0) + (r.counts?.stations ?? 0);
    const age = r.vehicleFeedAgeMs ?? r.stationFeedAgeMs ?? r.feedAgeMs, since = age != null ? at - age : r.manifestMissingSince;
    if (since != null) o.times.push(since);
  }
  const operators = [...byOp.values()].sort((a, b) => b.weight - a.weight || b.regions.length - a.regions.length || String(a.operator).localeCompare(String(b.operator)))
    .map((o) => ({ operator: o.operator, regions: o.regions.sort((a, b) => a.localeCompare(b, 'de')), since: o.times.length ? Math.min(...o.times) : null, partly: o.times.length > 1 && Math.max(...o.times) - Math.min(...o.times) > 43200e3 }));
  return { covered, missing: missing.map(([, r]) => r), operators };
}
