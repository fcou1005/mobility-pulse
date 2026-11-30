// Baustellen und Sperrungen in Städten für Länder (Merkmal „works“, 30.11.2026), Gegenstück zu WORKS_SOURCES in lib/pulse-context.js:
// gezählt werden frische, laufende Vollsperrungen (begonnen vor höchstens WORKS.freshDays Tagen) je Gemeinde und Ortsstunde.
// Niederlande: NDW „Tijdelijke verkeersmaatregelen – Afsluitingen“ (DATEX II 3, gzip, minütlich, ohne Konto; NDW stellt seine Daten als
// Open Data frei zur Nachnutzung bereit, https://english.ndw.nu/our-data). Sperrungen von Rijkswaterstaat (Autobahnen, Nachtsperrungen)
// zählen nicht: in Deutschland stehen Autobahn-Sperrungen getrennt in roadC.
import { WORKS } from './pulse-context.js';

export const WORKS_LAND = Object.freeze({
  NL: { id: 'ndw', name: 'NDW – Tijdelijke verkeersmaatregelen: Afsluitingen (DATEX II 3)', url: 'https://opendata.ndw.nu/tijdelijke_verkeersmaatregelen_afsluitingen.xml.gz', license: 'NDW Open Data, frei nachnutzbar (https://english.ndw.nu/our-data)', skipSource: /\bRWS\b/, maxBytes: 60e6 },
});
const CLOSED = /^(?:roadClosed|carriagewayClosures)$/; // ganze Straße bzw. Fahrbahn gesperrt; Fahrstreifen (laneClosures) zählen nicht
const ENDED = /^(?:terminated|beingTerminated|rejected)$/;

/** Text eines Elements (beliebiges Namensraum-Präfix) @param {string} s @param {string} tag */
const val = (s, tag) => s.match(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([^<]*)<`))?.[1]?.trim() ?? null;

/** Bezugspunkt eines Eintrags: mittlerer Punkt der Linie (posList „lat lon lat lon …“) oder erster Punkt (latitude/longitude) @param {string} r */
function point(r) {
  const pl = val(r, 'posList');
  if (pl) { const n = pl.split(/\s+/).map(Number); const k = Math.floor(n.length / 4) * 2; if (n.length >= 2 && Number.isFinite(n[k]) && Number.isFinite(n[k + 1])) return { lat: n[k], lon: n[k + 1] }; }
  const lat = Number(val(r, 'latitude')), lon = Number(val(r, 'longitude'));
  return Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? { lat, lon } : null;
}

/**
 * DATEX II (SituationPublication) → frische, laufende Vollsperrungen [{ lat, lon }] und Zählung
 * @param {string} xml @param {number} now @param {{ freshDays?: number, skipSource?: RegExp|null }} [o]
 */
export function datexClosures(xml, now, { freshDays = WORKS.freshDays, skipSource = null } = {}) {
  const out = [], stat = { features: 0, closed: 0, active: 0, fresh: 0, skipped: 0, noPos: 0 };
  for (const r of String(xml || '').split(/<(?:\w+:)?situationRecord\s/).slice(1)) {
    stat.features++;
    if (!CLOSED.test(val(r, 'roadOrCarriagewayOrLaneManagementType') || '')) continue; stat.closed++;
    if (ENDED.test(val(r, 'operatorActionStatus') || '') || val(r, 'validityStatus') === 'suspended') continue;
    const s = Date.parse(val(r, 'overallStartTime') || ''), e = Date.parse(val(r, 'overallEndTime') || '');
    if (!Number.isFinite(s) || s > now || (Number.isFinite(e) && e < now)) continue; stat.active++;
    if (now - s > freshDays * 86400e3) continue;
    const src = r.match(/<(?:\w+:)?sourceName>[\s\S]*?<(?:\w+:)?value(?:\s[^>]*)?>([^<]*)</)?.[1] || '';
    if (skipSource && skipSource.test(src)) { stat.skipped++; continue; }
    const p = point(r); if (!p) { stat.noPos++; continue; }
    stat.fresh++; out.push(p);
  }
  return { items: out, stat };
}
