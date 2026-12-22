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
