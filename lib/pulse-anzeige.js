// @ts-check
// Anbieter-Schalter (24.12.2026, Entscheidung E-1): hier eingetragene Anbieter werden weder gesammelt noch live abgerufen und erscheinen damit
// in keinem neuen Datenstand. Ältere Verlaufswerte bleiben. Lime bleibt bis zu Felix' Entscheidung sichtbar (Liste leer).
// Umschalten: AUSGEBLENDET = Object.freeze(['Lime']), dann `node scripts/build-web.mjs`, prüfen, pushen.

export const AUSGEBLENDET = Object.freeze(/** @type {string[]} */ ([]));

/** Liste aus der Umgebungsvariablen AUSBLENDEN („Lime, Voi“); ohne sie die Voreinstellung @param {string|undefined} env @returns {readonly string[]} */
export const liste = (env) => (env === undefined ? AUSGEBLENDET : env.split(',').map(x => x.trim()).filter(Boolean));

/** @param {any[]} sources @param {readonly string[]} [hide] @returns {any[]} */
export function sichtbareQuellen(sources, hide = AUSGEBLENDET) {
  const h = new Set(hide.map(x => x.toLowerCase()));
  return h.size ? sources.filter(s => !h.has(String(s.operator || '').toLowerCase())) : sources;
}
