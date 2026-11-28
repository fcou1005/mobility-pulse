// Länder-Datenstände (lib/pulse-land.js, lib/pulse-zone.js): Schlüssel, Regionen, Namen, Ebene, Kalender, Aufräumen, Zeitzone
import * as L from '../lib/pulse-land.js';
import { offsetsAround, offsetMs } from '../lib/pulse-zone.js';
import { localHours } from '../lib/pulse-train.js';
import { dayType } from '../lib/pulse-econ.js';
import { spawnSync } from 'node:child_process';

let ok = 0, bad = 0;
const assert = (c, m) => { if (c) { ok++; console.log('ok:', m); } else { bad++; console.error('FEHLER:', m); } };

// Schlüssel: neun Ziffern-Präfix, stabil über Läufe, neue Gemeinden ändern alte Schlüssel nicht, gleicher Name weit weg = eigene Gemeinde
{
  const reg = {}, a = L.cityKeys(reg, [{ name: 'Saint-Martin', c: [2.0, 47.0] }, { name: 'Lyon', c: [4.83, 45.76] }]);
  const b = L.cityKeys(reg, [{ name: 'Aachen-Neu', c: [6.0, 50.7] }, { name: 'Lyon', c: [4.835, 45.762] }, { name: 'Saint-Martin', c: [5.5, 44.0] }, { name: 'Saint-Martin', c: [2.001, 47.001] }]);
  assert(a.every(k => /^9\d{7}$/.test(k)) && b[1] === a[1] && b[3] === a[0] && b[2] !== a[0] && new Set(b).size === 4, 'Schlüssel 9…: stabil, gleicher Name 3 km = gleiche Gemeinde, weit weg = neue');
}
{
  const reg = {}, c1 = L.regionCodes(reg, ['Wien', 'Steiermark']), c2 = L.regionCodes(reg, ['Tirol', 'Wien']);
  assert(c1.Steiermark === 'QA' && c1.Wien === 'QB' && c2.Wien === 'QB' && c2.Tirol === 'QC' && !Object.keys(reg.regions).some(k => ['BW', 'BY', 'BE', 'XX', 'ZZ'].includes(k)), 'Regionen: Kürzel Q…, bleiben stabil, keine Bundesland-Kürzel');
}
assert(L.cleanName('GÃ¶teborg') === 'Göteborg' && L.cleanName('TARGU MURES') === 'Targu Mures' && L.cleanName('Grad Split') === 'Split' && L.cleanName('Paris 7e Arrondissement') === 'Paris' && L.cleanName("'s-Gravenhage") === "'s-Gravenhage",
  'Namen: doppelt kodiertes UTF-8, Großbuchstaben, Vorsätze, Arrondissements');
{
  const list = [{ boundaryType: 'ADM1', admUnitCount: '21', simplifiedGeometryGeoJSON: 'a' }, { boundaryType: 'ADM2', admUnitCount: '290', simplifiedGeometryGeoJSON: 'b' }, { boundaryType: 'ADM3', admUnitCount: '2652', simplifiedGeometryGeoJSON: 'c' }, { boundaryType: 'ADM4', admUnitCount: '90000', simplifiedGeometryGeoJSON: 'd' }];
  assert(L.pickLevel(list)?.boundaryType === 'ADM3' && L.pickLevel(list, { cc: 'SE' })?.boundaryType === 'ADM2' && L.pickLevel([{ boundaryType: 'ADM0', admUnitCount: '1', simplifiedGeometryGeoJSON: 'x' }]) === null,
    'Ebene: tiefste bis 40.000 Einheiten, Schweden fest ADM2, ohne Gemeindeebene keine');
}
{
  const box = (n, x0, y0, d = 0.01) => ({ type: 'Feature', properties: { shapeName: n }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]]] } });
  const reg = {}, doc = L.boundariesFrom({ features: [box('Paris 1er Arrondissement', 2.33, 48.86), box('Paris 2e Arrondissement', 2.34, 48.86), box('Lyon', 4.83, 45.76)] }, { features: [box('Île-de-France', 1.5, 48.1, 2), box('Auvergne-Rhône-Alpes', 3, 44.5, 3)] }, reg, { attribution: 'Test' });
  const paris = doc.features.find(f => f.properties.name === 'Paris'), hit = L.inside(doc, 48.865, 2.345);
  assert(doc.features.length === 2 && paris?.geometry.type === 'MultiPolygon' && /^9\d{7}$/.test(paris.properties.ags) && reg.regions[paris.properties.state] === 'Île-de-France' && hit?.name === 'Paris' && doc.attribution === 'Test',
    'Grenzen: Arrondissements zu einer Stadt, Region per Mittelpunkt, Punkt-in-Fläche');
}
{ // Tokio: 23 Bezirke in der Region Tokio → eine Stadt; Kita außerhalb der Region (Hokkaidō) und Hachiōji (Tama) bleiben eigene Gemeinden
  const box = (n, x0, y0, d = 0.02) => ({ type: 'Feature', properties: { shapeName: n }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x0 + d, y0], [x0 + d, y0 + d], [x0, y0 + d], [x0, y0]]] } });
  const reg = {}, doc = L.boundariesFrom({ features: [box('Chiyoda', 139.74, 35.68), box('Shinjuku', 139.69, 35.69), box('Kita', 139.72, 35.75), box('Hachioji', 139.3, 35.65), box('Kita', 141.3, 43.06)] },
    { features: [box('Tokyo', 139.0, 35.4, 1), box('Hokkaido', 140.5, 42.5, 2)] }, reg, { cc: 'JP' });
  const names = doc.features.map(f => f.properties.name).sort(), tokyo = doc.features.find(f => f.properties.name === 'Tokyo');
  assert(names.join() === 'Hachioji,Kita,Tokyo' && tokyo?.geometry.coordinates.length === 3 && L.inside(doc, 35.69, 139.75)?.name === 'Tokyo', 'Tokio: 23 Bezirke als eine Stadt, Namensgleiche außerhalb und Tama-Städte bleiben');
}
{
  const cal = L.calendarDoc(['2026-12-25', '2027-01-01', '2030-01-01'], { from: '2026-01-01', to: '2027-12-31', at: 0, source: 't' });
  assert(Object.keys(cal.states).length === 16 && cal.states.BW['2026-12-25'] === 'H' && !cal.states.BW['2030-01-01'] && dayType('2026-12-25', null, cal) === 'H' && dayType('2026-12-23', null, cal) === 'W',
    'Kalender: Feiertage des Landes unter allen 16 Kürzeln, dayType ohne Bundesland erkennt sie');
}
assert(L.staleDayNames(['2026-11-01.json', '2026-11-20', 'index.json', '2026-11-27.json'], '2026-11-28', 10).join() === '2026-11-01.json', 'Aufräumen: nur Tagesdateien älter als 10 Tage');
assert(L.unassignedShare({ sources: [{ counts: { assigned: 90, unassigned: 5, outside: 5 } }] }) === 0.1, 'Anteil ohne Gemeinde aus latest.json');
assert(L.citySlugs('AT', ['Wien', 'St. Pölten', 'Graz']).includes('st-polten') && L.citySlugs('AT', []).includes('vienna'), 'Direktfeeds: Städte des Landes und Orte aus dem Verzeichnis');
assert(L.OEPNV_LAND.NO?.headers?.['ET-Client-Name'] && L.OEPNV_LAND.NL?.rt && !(/** @type {any} */ (L.OEPNV_LAND)).SE, 'ÖPNV nur ohne Schlüssel (Norwegen, Niederlande)');

// Zeitzone: Tokio +9 h ohne Umstellung, Berlin +1/+2 h; Ortstag Tokio hat 24 Stunden ab 15:00 UTC des Vortags
{
  const g = Date.UTC(2026, 2, 29, 2);
  assert(offsetsAround(g, 'Asia/Tokyo').join() === '32400000' && offsetsAround(g, 'Europe/Berlin').join() === '3600000,7200000' && offsetMs(Date.UTC(2026, 6, 1), 'Europe/Berlin') === 7200e3,
    'Abstände: Tokio 9 h, Berlin am Umstellungstag 1 h und 2 h');
  const h = localHours('2026-11-28', 'Asia/Tokyo');
  assert(h.length === 24 && h[0] === Date.UTC(2026, 10, 27, 15) && localHours('2026-03-29', 'Europe/Berlin').length === 23, 'Ortsstunden: Tokio 24 ab 15:00 UTC, Berlin am 29.3. 23');
}
// Sammler-Module im Länder-Modus: Zone und Koordinatenbereich aus MP_LAND (eigener Prozess, Werte stehen beim Laden fest)
{
  const r = spawnSync(process.execPath, ['-e', "Promise.all([import('./lib/pulse-zone.js'), import('./lib/pulse-core-base.js'), import('./lib/pulse-track-rules.js')]).then(([z, c, t]) => console.log(JSON.stringify([z.LAND, z.ZONE, z.landRoot(), c.inGermanyBbox(35.68, 139.76), c.inGermanyBbox(48.1, 11.6), t.dayOf(Date.UTC(2026, 10, 28, 16))])))"],
    { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, MP_LAND: 'JP' }, encoding: 'utf8' });
  assert(r.stdout.trim() === JSON.stringify(['JP', 'Asia/Tokyo', 'laender/JP/', true, false, '2026-11-29']), `MP_LAND=JP: Zone, Datenwurzel, Bereich Japan, Ortstag Tokio (${r.stdout.trim() || r.stderr.slice(0, 200)})`);
}
console.log(`${bad ? '✗' : '✓'} land: ${ok} ok, ${bad} fehlgeschlagen`);
if (bad) process.exitCode = 1;
