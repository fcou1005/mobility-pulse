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
  const reg = {}, doc = L.boundariesFrom({ features: [box('Chiyoda', 139.74, 35.68), box('Shinjuku', 139.69, 35.69), box('Kita', 139.72, 35.75), box('Hachioji', 139.3, 35.65), box('Kita', 141.3, 43.06), box('Toshima', 139.27, 34.51)] },
    { features: [box('Tokyo', 139.0, 34.4, 2), box('Hokkaido', 140.5, 42.5, 2)] }, reg, { cc: 'JP' });
  const names = doc.features.map(f => f.properties.name).sort(), tokyo = doc.features.find(f => f.properties.name === 'Tokyo');
  assert(names.join() === 'Hachioji,Kita,Tokyo,Toshima' && tokyo?.geometry.coordinates.length === 3 && L.inside(doc, 35.69, 139.75)?.name === 'Tokyo' && tokyo.bbox[1] > 35,
    'Tokio: 23 Bezirke als eine Stadt, Namensgleiche außerhalb (Kita in Hokkaidō, Inselgemeinde Toshima) und Tama-Städte bleiben');
  { // Stadtteile zu Städten (29.11.2026 abends): Budapest über NUTS 3, Bratislava über ADM2-Bezirke, Cork über das Namensmuster, Konya über die Liste (türkische Namen)
    const r0 = {}, hu = L.boundariesFrom({ features: [box('LipBtvvros', 19.05, 47.51), box('Angyalföld', 19.07, 47.54), box('Budaörs', 18.85, 47.42), box('Gy', 17.6, 47.66)] }, null, r0,
      { cc: 'HU', containers: { NUTS3: { features: [{ properties: { NUTS_NAME: 'Budapest', CNTR_CODE: 'HU' }, geometry: { type: 'Polygon', coordinates: [[[18.92, 47.35], [19.33, 47.35], [19.33, 47.61], [18.92, 47.61], [18.92, 47.35]]] } }] } } });
    const sk = L.boundariesFrom({ features: [box('Nivy', 17.14, 48.15), box('Dvory', 17.11, 48.12), box('Rovinka', 17.22, 48.09), box('Haje', 21.25, 48.7)] }, null, {},
      { cc: 'SK', containers: { ADM2: { features: [{ properties: { shapeName: 'okres Bratislava II' }, geometry: { type: 'Polygon', coordinates: [[[17.12, 48.13], [17.2, 48.13], [17.2, 48.2], [17.12, 48.2], [17.12, 48.13]]] } }, { properties: { shapeName: 'Bratislava V' }, geometry: { type: 'Polygon', coordinates: [[[17.05, 48.08], [17.13, 48.08], [17.13, 48.13], [17.05, 48.13], [17.05, 48.08]]] } }] } } });
    const ie = L.boundariesFrom({ features: [box('Cork City North East', -8.45, 51.91), box('Cork City South West', -8.5, 51.88), box('Pembroke', -6.23, 53.33), box('Clontarf', -6.2, 53.36), box('Blackrock', -6.18, 53.3)] }, { features: [box('Dublin', -6.6, 53.2, 0.5), box('Cork', -9, 51.6, 0.8)] }, {}, { cc: 'IE' });
    const tr = L.boundariesFrom({ features: [box('Karatay', 32.5, 37.87), box('Selçuklu', 32.47, 37.95), box('Meram', 32.4, 37.83), box('Ereğli', 34.05, 37.51)] }, { features: [box('Konya', 31.5, 36.8, 3)] }, {}, { cc: 'TR' });
    const nm = (/** @type {any} */ d) => d.features.map((/** @type {any} */ f) => f.properties.name).sort().join();
    assert(nm(hu) === 'Budapest,Budaörs,Gy' && nm(sk) === 'Bratislava,Haje,Rovinka' && nm(ie) === 'Blackrock,Cork,Dublin' && nm(tr) === 'Ereğli,Konya' && hu.merged[0].parts === 2,
      `Stadtteile → Stadt: Budapest (NUTS 3), Bratislava (Bezirke ADM2, Vorort Rovinka bleibt), Cork/Dublin (Muster, Liste), Konya (türkische Namen): ${[hu, sk, ie, tr].map(nm).join(' | ')}`);
    const miss = L.boundariesFrom({ features: [box('Nivy', 17.14, 48.15), box('Dvory', 17.11, 48.12)] }, null, {}, { cc: 'SK' });
    assert(miss.features.length === 2 && miss.merged.some((/** @type {any} */ x) => x.why), 'ohne Bezirksflächen bleibt die Stadt geteilt (im Protokoll vermerkt)');
  }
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
{ // Schulferien (OpenHolidays) und Kalender des Landes (29.11.2026)
  const W = await import('../lib/pulse-welt.js');
  const sch = W.schoolDaysOpen([{ startDate: '2026-12-19', endDate: '2027-01-03', nationwide: true }, { startDate: '2027-02-06', endDate: '2027-02-08', nationwide: false, subdivisions: [{ code: 'FR-A' }] },
    { startDate: '2027-02-13', endDate: '2027-02-14', nationwide: false, subdivisions: [{ code: 'FR-B' }, { code: 'FR-C' }] }]);
  assert(sch.includes('2026-12-24') && sch.includes('2027-01-03') && !sch.includes('2027-02-07') && sch.includes('2027-02-13'), `Schulferien: landesweit und ab der Hälfte der Gebiete (${sch.length} Tage)`);
  const cal = L.calendarDoc(['2026-12-25'], { from: '2026-12-01', to: '2027-03-01', school: sch });
  assert(cal.national && dayType('2026-12-25', null, cal) === 'H' && dayType('2026-12-23', null, cal) === 'F' && dayType('2027-02-10', null, cal) === 'W', 'Kalender des Landes: Feiertag H, Ferientag F auch ohne Bundesland, sonst Werktag');
  const ng = W.holidaysNager([{ date: '2026-12-25', global: true, counties: null }, { date: '2026-08-31', global: false, counties: ['GB-ENG', 'GB-WLS', 'GB-NIR'] }, { date: '2026-08-03', global: false, counties: ['GB-SCT'] }, { date: 'x' }], 'GB');
  assert(ng.join() === '2026-08-31,2026-12-25', `Nager.Date: landesweit, in Großbritannien dazu England (${ng.join()})`);
  const old = L.calendarDoc(['2026-12-25'], { from: '2026-12-01', to: '2027-03-01' }); delete old.national;
  assert(dayType('2026-12-23', null, old) === 'W' && dayType('2026-12-25', null, old) === 'H', 'ohne national: wie bisher (nur Feiertage über alle Länder)');
}
{ // Wetterwarnungen über MeteoAlarm (29.11.2026)
  const WL = await import('../lib/pulse-warn-land.js'), now = Date.parse('2026-11-29T10:00:00Z');
  const json = { warnings: [
    { alert: { status: 'Actual', msgType: 'Alert', info: [{ language: 'en-GB', severity: 'Moderate', onset: '2026-11-29T12:00:00+00:00', expires: '2026-11-29T18:00:00+00:00', parameter: [{ valueName: 'awareness_type', value: '1; Wind' }], area: [{ areaDesc: 'Box', polygon: ['52.0,4.0 52.0,5.0 53.0,5.0 53.0,4.0 52.0,4.0'] }] }] } },
    { alert: { status: 'Actual', msgType: 'Alert', info: [{ language: 'fr-FR', severity: 'Severe', onset: '2026-11-29T06:00:00+00:00', expires: '2026-11-30T06:00:00+00:00', area: [{ areaDesc: 'Paris', geocode: [{ valueName: 'NUTS3', value: 'FR101' }] }] }] } },
    { alert: { status: 'Actual', msgType: 'Cancel', info: [{ severity: 'Severe', area: [] }] } },
    { alert: { status: 'Actual', msgType: 'Alert', info: [{ severity: 'Minor', expires: '2026-11-28T00:00:00+00:00', area: [] }] } },
    { alert: { status: 'Actual', msgType: 'Alert', info: [{ severity: 'Moderate', area: [{ areaDesc: 'X', geocode: [{ valueName: 'EMMA_ID', value: 'NO001' }] }] }] } }] };
  const items = WL.parseMeteoalarm(json, now);
  const pts = WL.parseMeteoalarm({ warnings: [{ alert: { status: 'Actual', msgType: 'Alert', info: [{ severity: 'Moderate', area: [{ polygon: ['41.9,8.6', '41.9,9.4', '42.6,9.4', '42.6,8.6'] }] }] } }] }, now);
  assert(pts[0]?.rings[0]?.length === 4, 'MeteoAlarm: Polygon als Liste einzelner Punkte wird ein Ring');
  assert(items.length === 3 && items[0].kind === 'Wind' && items[0].severity === 'moderate' && items[0].rings[0].length === 5, `MeteoAlarm: aufgehobene und abgelaufene fallen weg (${items.length} Meldungen)`);
  const fc = { features: [{ properties: { NUTS_ID: 'FR101', CNTR_CODE: 'FR' }, geometry: { type: 'Polygon', coordinates: [[[2.2, 48.8], [2.5, 48.8], [2.5, 48.95], [2.2, 48.95], [2.2, 48.8]]] } }] };
  const centers = /** @type {Record<string, [number, number]>} */ ({ 91000001: [52.37, 4.9], 93072336: [48.86, 2.35], 90000009: [43.3, 5.4] }), nuts = WL.nutsOf(centers, fc, 'FR');
  assert(nuts[93072336] === 'FR101' && !nuts[90000009], 'NUTS 3: Gemeinde-Schwerpunkt in der Fläche');
  const { alerts, stats } = WL.alertsByAgs(items, centers, nuts);
  assert(alerts[91000001]?.[0]?.severity === 'moderate' && alerts[93072336]?.[0]?.severity === 'severe' && !alerts[90000009] && stats.byPolygon === 1 && stats.byNuts === 1 && stats.unmapped === 1, `Gemeinden: Polygon und NUTS 3, EMMA_ID ohne Fläche (${JSON.stringify(stats)})`);
  const it2 = WL.parseMeteoalarm({ warnings: [{ alert: { status: 'Actual', msgType: 'Alert', info: [{ severity: 'Moderate', area: [{ areaDesc: 'Liguria', geocode: [{ valueName: 'EMMA_ID', value: 'IT007' }] }] }] } }] }, now);
  const nfc = { features: [{ properties: { NUTS_ID: 'ITC3', CNTR_CODE: 'IT', LEVL_CODE: 2, NAME_LATN: 'Liguria' } }, { properties: { NUTS_ID: 'ITC20', CNTR_CODE: 'IT', LEVL_CODE: 3, NAME_LATN: "Valle d'Aosta/Vallée d'Aoste" } }] };
  const nm = WL.nutsNames(nfc, 'IT'), r2 = WL.alertsByAgs(it2, { 95000001: [44.4, 8.9], 95000002: [45.1, 7.7] }, { 95000001: 'ITC33', 95000002: 'ITC11' }, nm);
  assert(nm.liguria === 'ITC3' && nm['valle d aosta'] === 'ITC20' && r2.alerts[95000001] && !r2.alerts[95000002], 'EMMA_ID ohne Fläche: Gebietsname wie NUTS 2 → Gemeinden darin (Italien)');
  { // zweiter Schritt (29.11.2026): Stufe aus awareness_level, NUTS 2, Polen über TERYT, Namen in allen Sprachen, „All areas“, Seegebiete
    const A = (/** @type {any} */ info) => ({ alert: { status: 'Actual', msgType: 'Alert', info: Array.isArray(info) ? info : [info] } });
    const lv = (/** @type {number} */ n) => [{ valueName: 'awareness_level', value: `${n}; x; y` }];
    const it3 = WL.parseMeteoalarm({ warnings: [
      A({ severity: 'Moderate', parameter: lv(1), area: [{ areaDesc: 'Antwerp', geocode: [{ valueName: 'NUTS2', value: 'BE21' }] }] }), // grün mit „Moderate“: weg
      A({ severity: 'Moderate', parameter: lv(3), area: [{ areaDesc: 'Antwerp', geocode: [{ valueName: 'NUTS2', value: 'BE21' }] }] }),
      A({ severity: 'Moderate', parameter: lv(2), area: [{ areaDesc: 'województwo małopolskie powiat bocheński', geocode: [{ valueName: 'EMMA_ID', value: 'PL1201' }] }] }),
      A([{ language: 'nl-BE', severity: 'Moderate', parameter: lv(2), area: [{ areaDesc: 'Brabant', geocode: [{ valueName: 'EMMA_ID', value: 'BE004' }] }] }, { language: 'en-GB', severity: 'Moderate', parameter: lv(2), area: [{ areaDesc: 'Brabant', geocode: [{ valueName: 'EMMA_ID', value: 'BE004' }] }] }]),
      A({ severity: 'Moderate', parameter: lv(2), area: [{ areaDesc: 'Kemi', geocode: [{ valueName: 'EMMA_ID', value: 'FI016' }] }] }),
      A({ severity: 'Moderate', parameter: lv(2), area: [{ areaDesc: 'Kust', geocode: [{ valueName: 'EMMA_ID', value: 'BE801' }] }] }),
      A({ severity: 'Moderate', parameter: lv(2), area: [{ areaDesc: 'All areas', geocode: [{ valueName: 'EMMA_ID', value: 'DK001' }] }] })] }, now);
    assert(it3.length === 6 && it3[0].severity === 'severe', `Stufe aus awareness_level, grün fällt weg (${it3.length})`);
    const c3 = /** @type {Record<string, [number, number]>} */ ({ 1: [51.2, 4.4], 2: [49.97, 20.43], 3: [50.88, 4.7], 4: [65.74, 24.56], 5: [50.85, 4.35] });
    const n3 = WL.nutsNames({ features: [{ properties: { NUTS_ID: 'BE24', CNTR_CODE: 'BE', NAME_LATN: 'Prov. Vlaams-Brabant' } }, { properties: { NUTS_ID: 'BE10', CNTR_CODE: 'BE', NAME_LATN: 'Région de Bruxelles-Capitale/Brussels Hoofdstedelijk Gewest' } }] }, 'BE');
    const r3 = WL.alertsByAgs(it3.slice(0, 5), c3, { 1: 'BE211', 3: 'BE241', 5: 'BE100' }, n3, { 2: { name: 'Bochnia', kreis: '1201' }, 4: { name: 'Kemi', kreis: null } });
    assert(r3.alerts[1]?.[0]?.severity === 'severe' && r3.alerts[2] && r3.alerts[3] && !r3.alerts[5] && r3.alerts[4] && r3.stats.byNuts === 2 && r3.stats.byName === 2 && r3.stats.sea === 1 && r3.stats.unmapped === 0,
      `NUTS 2 über den Anfang, Polen über TERYT, Name als Teil eines NUTS-Namens, Gemeindename, Seegebiet (${JSON.stringify(r3.stats)})`);
    const r4 = WL.alertsByAgs(it3.slice(5), c3, {}, {}, {});
    assert(Object.keys(r4.alerts).length === 5, '„All areas“ = alle Gemeinden mit Flotte');
  }
  assert(WL.WARN_LAND.slug.FR === 'france' && WL.WARN_LAND.nutsCc.GB === 'UK' && !(/** @type {any} */ (WL.WARN_LAND.slug)).JP, 'Länder mit MeteoAlarm (ohne Japan)');
}
{ // Einwohner je Gemeinde (29.11.2026): LAU 2021 über Namen und Fläche, Wikidata über die Lage
  const P = await import('../lib/pulse-land-pop.js');
  const sq = (lon, lat, d) => ({ type: 'Polygon', coordinates: [[[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]] });
  const fc = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { ags: '1', name: 'Paris' }, geometry: sq(2.25, 48.82, 0.1) },
    { type: 'Feature', properties: { ags: '2', name: 'Saint-Martin' }, geometry: sq(5.0, 45.0, 0.05) },
    { type: 'Feature', properties: { ags: '3', name: 'Ville-sans-LAU' }, geometry: sq(6.0, 45.0, 0.05) },
    { type: 'Feature', properties: { ags: '4', name: 'gmina Paris' }, geometry: sq(2.25, 49.82, 0.1) }] };
  const csv = 'GISCO_ID,CNTR_CODE,LAU_ID,LAU_NAME,POP_2021,POP_DENS_2021,AREA_KM2,YEAR\nFR_75056,FR,"75056",Paris,2133111,20000,81.4,2021\nFR_1,FR,"1",Saint-Martin,800,10,80,2021\nFR_2,FR,"2",Saint-Martin,1200,50,22,2021\nAT_1,AT,"1","Wien, Stadt",1900000,4000,414,2021';
  const rows = P.lauRows(csv, 'FR'), r = P.popByName(fc, rows, 'FR');
  { const fs2 = structuredClone(fc); fs2.features[2].properties.pop = 999; fs2.features[2].properties.lau = 'alt'; P.popByName(fs2, rows, 'FR');
    assert(fs2.features[2].properties.pop === null && !('lau' in fs2.features[2].properties), 'zweiter Lauf: Gemeinde ohne Treffer verliert die alte Zahl (sonst übersprang Wikidata sie)'); }
  { const fk = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ags: 'a' }, geometry: sq(20.0, 49.9, 0.2) }, { type: 'Feature', properties: { ags: 'b', kreis: 'alt' }, geometry: sq(21.0, 49.9, 0.2) }] };
    const pt = (t, lon, lat) => ({ t: { value: t }, c: { value: `Point(${lon} ${lat})` } });
    const rk = P.kreisByPoints(fk, { results: { bindings: [pt('1201011', 20.05, 49.95), pt('1201022', 20.1, 49.95), pt('1263011', 20.15, 50.05), pt('5020119032', 20.06, 49.96), pt('0938686', 20.07, 49.97), pt('0938687', 20.08, 49.98), pt('x', 21.1, 50)] } });
    assert(fk.features[0].properties.kreis === '1201' && !('kreis' in fk.features[1].properties) && rk.set === 1, `Kreisschlüssel Polen: Mehrheit der TERC-Punkte in der Fläche, ohne Punkt kein alter Wert (${JSON.stringify(rk)})`); }
  { const lr = P.lauRows('GISCO_ID,CNTR_CODE,LAU_ID,LAU_NAME,POP_2021,POP_DENS_2021,AREA_KM2,YEAR\nCZ_1,CZ,"1",Hradec Králové,92000,0,105.7,2021\nCZ_2,CZ,"2",Mladá Boleslav,44000,0,28.9,2021\nCZ_3,CZ,"3",Hradec Kralove,10,0,105.7,2021', 'CZ');
    const fz = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ags: 'z1', name: 'Hradec Kr8lovr' }, geometry: sq(15.8, 50.2, 0.13) }, { type: 'Feature', properties: { ags: 'z2', name: 'Mlad0 Boleslav' }, geometry: sq(14.9, 50.4, 0.07) }] };
    const rz = P.popByName(fz, lr, 'CZ');
    assert(fz.features[0].properties.name === 'Hradec Králové' && fz.features[0].properties.pop === 92000 && fz.features[1].properties.name === 'Mladá Boleslav' && rz.renamed === 2,
      `kaputte OSM-Namen über die LAU berichtigt (gleiche Länge, ASCII gleich, Akzent = Platzhalter): ${fz.features.map(f => f.properties.name).join(', ')}`); }
  { const lr = P.lauRows('GISCO_ID,CNTR_CODE,LAU_ID,LAU_NAME,POP_2021,POP_DENS_2021,AREA_KM2,YEAR\nCY_1,CY,"3101",Παραλίμνι,14963,0,76.8,2021\nCY_2,CY,"3100",Αγία Νάπα,3212,0,47.5,2021\nCY_3,CY,"6206",Χλώρακας,5900,0,20.6,2021\nCY_4,CY,"1305",Λαγουδερά,84,0,20.4,2021', 'CY');
    const fy = { type: 'FeatureCollection', features: [['y1', 'Paralimni', 33.95, 35.03, 0.09], ['y2', 'Agia Napa', 33.98, 34.98, 0.07], ['y3', 'Chlorakas', 32.4, 34.8, 0.05], ['y4', 'Tsakistra', 32.6, 34.9, 0.045]].map(([ags, name, lon, lat, d]) => ({ type: 'Feature', properties: { ags, name }, geometry: sq(+lon, +lat, +d) })) };
    const ry = P.popByName(fy, lr, 'CY'), py = fy.features.map(f => f.properties);
    assert(py[0].name === 'Paralimni' && py[0].pop === 14963 && py[1].pop === 3212 && py[2].pop === 5900 && py[3].name === 'Tsakistra' && py[3].pop === null && ry.renamed === 0,
      `Zypern: griechische LAU über Umschrift, Name bleibt lateinisch, gleich lange fremde Namen nicht ersetzt (${py.map(p => `${p.name}=${p.pop}`).join(', ')})`);
    assert(P.wildcardMatch('Pyrgos', new Map([[6, [{ name: 'Κόρνος', pop: 1, area: null }]]]), null) === null, 'Platzhalter: höchstens die Hälfte der Zeichen'); }
  { const lr = P.lauRows('GISCO_ID,CNTR_CODE,LAU_ID,LAU_NAME,POP_2021,POP_DENS_2021,AREA_KM2,YEAR\nSK_1,SK,"1",Žilina,80000,0,80,2021', 'SK');
    const fs3 = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ags: 's1', name: 'Zilina' }, geometry: sq(18.74, 49.2, 0.09) }] };
    const rs = P.popByName(fs3, lr, 'SK');
    assert(fs3.features[0].properties.name === 'Žilina' && fs3.features[0].properties.pop === 80000 && rs.renamed === 1, `ohne Akzente geschriebener Name bekommt die LAU-Schreibung (${fs3.features[0].properties.name})`); }
  assert(L.pickLevel([{ boundaryType: 'ADM3', admUnitCount: '2941', gjDownloadURL: 'x' }, { boundaryType: 'ADM4', admUnitCount: '3695', gjDownloadURL: 'y' }], { cc: 'SK' })?.boundaryType === 'ADM3', 'Slowakei: Gemeinden (ADM3), nicht Katastergebiete (ADM4)');
  assert(fc.features[0].properties.lau === "75056", `LAU-Schlüssel je Gemeinde (${fc.features[0].properties.lau})`);
  assert(rows.length === 3 && fc.features[0].properties.pop === 2133111 && fc.features[1].properties.pop === 1200 && fc.features[2].properties.pop === null && fc.features[3].properties.pop === 2133111 && r.matched === 3,
    `LAU: Name, bei gleichem Namen die passende Fläche (Saint-Martin ${fc.features[1].properties.pop}), ohne Treffer null`);
  const fj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ags: '9', name: 'Tokyo' }, geometry: sq(139.6, 35.5, 0.3) }] };
  const wd = { results: { bindings: [{ pop: { value: '900000' }, coord: { value: 'Point(139.7 35.6)' } }, { pop: { value: '100000' }, coord: { value: 'Point(139.75 35.7)' } }, { pop: { value: '5000' }, coord: { value: 'Point(140.5 36.0)' } }] } };
  const rw = P.popByPoints(fj, wd);
  const fm = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ags: 'a', name: 'A', pop: 500 }, geometry: sq(10, 50, 0.1) }, { type: 'Feature', properties: { ags: 'b', name: 'B', pop: null }, geometry: sq(11, 50, 0.1) }] };
  const wm = P.popByPoints(fm, { results: { bindings: [{ pop: { value: '700' }, coord: { value: 'Point(10.05 50.05)' } }, { pop: { value: '300' }, coord: { value: 'Point(11.05 50.05)' } }] } }, { onlyMissing: true });
  assert(fm.features[0].properties.pop === 500 && fm.features[1].properties.pop === 300 && wm.matched === 1, 'Wikidata nur für Gemeinden ohne LAU-Treffer (keine Doppelzählung)');
  assert(fj.features[0].properties.pop === 1000000 && rw.points === 3 && rw.inside === 2 && /wd:Q5327704/.test(P.wdQuery(P.POP.wdClasses.JP)) && /P576/.test(P.wdQuery(P.POP.wdClasses.GB)) && P.POP.wdClasses.GB.includes('Q1187580'), 'Wikidata: Gemeinden über die Lage summiert (Tokio = Summe der Bezirke)');
}
{ // Heimspiele für Länder (30.11.2026): openfootball-Spielpläne, Vereine aus Wikidata, Gemeinde über das Stadion
  const SL = await import('../lib/pulse-sport-land.js');
  const doc = { matches: [{ date: '2026-12-02', time: '20:00', team1: 'Tottenham Hotspur FC', team2: 'Fulham FC' }, { date: '2026-07-05', time: '15:00', team1: 'Manchester United FC', team2: 'Chelsea FC' }, { date: '2026-12-05', team1: 'Arsenal FC', team2: 'Everton FC' }] };
  const r = SL.footballRows(doc, 'en.1', 'Europe/London');
  const wd = (q, name, lon, lat) => ({ club: { value: `http://www.wikidata.org/entity/${q}` }, name: { value: name }, coord: { value: `Point(${lon} ${lat})` } });
  const clubs = SL.clubIndex({ results: { bindings: [wd('Q18741', 'Tottenham Hotspur F.C.', -0.066, 51.604), wd('Q18656', 'Manchester United F.C.', -2.291, 53.463), wd('Q50602', 'Manchester City F.C.', -2.2, 53.483), wd('Q8701', 'Atlético Madrid', -3.599, 40.436), wd('Q8701', 'Club Atlético de Madrid', -3.599, 40.436)] } });
  const fv = SL.footballVenues([...r.rows, ['x', 'en.1', 0, 'Brentford FC', 'A']], clubs, (lat) => (lat > 52 ? '91111111' : lat > 51 ? '92222222' : null), 'GB');
  assert(SL.footballSeason(Date.UTC(2026, 10, 30)) === '2026-27' && SL.footballSeason(Date.UTC(2027, 2, 1)) === '2026-27' && r.rows.length === 2 && r.noTime === 1 && r.rows[0][2] === Date.UTC(2026, 11, 2, 20) && r.rows[1][2] === Date.UTC(2026, 6, 5, 14)
    && SL.matchClub('Manchester United FC', clubs)?.qid === 'Q18656' && SL.matchClub('Club Atlético de Madrid', clubs)?.qid === 'Q8701' && SL.matchClub('Manchester FC', clubs) === null
    && fv.venues.vereine['Tottenham Hotspur FC'].ags === '92222222' && fv.venues.vereine['Manchester United FC'].ags === '91111111' && fv.unknown.join() === 'Brentford FC',
    `openfootball: Anstoß in Ortszeit (Winter/Sommer), ohne Uhrzeit ausgelassen, Vereine über Namen und Beinamen (nicht United ↔ City), Stadion → Gemeinde (${JSON.stringify(fv.unknown)})`);
  // Spiele ohne Uhrzeit (8.12.2026): nur zum Messen am Stadion, Fenster 12–23 Uhr Ortszeit
  const D = SL.dateOnlyEvents({ ohneZeit: r.dateOnly }, { now: Date.UTC(2026, 11, 8), pastDays: 14, tz: 'Europe/London' }), D0 = SL.dateOnlyEvents({ ohneZeit: r.dateOnly }, { now: Date.UTC(2026, 11, 30), pastDays: 14, tz: 'Europe/London' });
  assert(r.dateOnly.length === 1 && r.dateOnly[0][2] === '2026-12-05' && D.length === 1 && D[0].dateOnly && D[0].von === '2026-12-05T12:00' && D[0].bis === '2026-12-05T23:00' && D[0].beginn === Date.UTC(2026, 11, 5, 12) && D[0].titel === 'Arsenal FC – Everton FC' && !D0.length,
    `Spiel ohne Uhrzeit als Termin 12–23 Uhr zum Messen, nur im Zeitraum (${JSON.stringify(D[0])})`);
  assert(['AT', 'BE', 'GR', 'TR'].every(c => SL.FOOTBALL.leagues[c]?.length && !SL.FOOTBALL.clubLeagues[c]) && SL.FOOTBALL.leagues.GB.includes('sco.1') && SL.FOOTBALL.leagues.ES.includes('es.2'),
    'Fußball (7.12.2026): Österreich, Belgien, Griechenland, Türkei, Schottland und zweite Ligen; Vereine dort über die Vereinssuche');
  assert(/mwapi:search "PSV"/.test(SL.clubSearchQuery('PSV')) && /Q476028/.test(SL.clubSearchQuery('PSV')) && /\\"/.test(SL.clubSearchQuery('A "B"')), 'Vereinssuche: Name als SPARQL-Zeichenkette, nur Fußballvereine');
}
// Sperrungen in Städten, Niederlande (NDW DATEX II 3, 30.11.2026)
{ const WL = await import('../lib/pulse-works-land.js'), now = Date.parse('2026-11-30T19:00:00Z');
  const rec = (ty, start, end, src, loc, op = 'implemented') => `<sit:situationRecord xsi:type="sit:RoadOrCarriagewayOrLaneManagement" id="x" version="1"><sit:situationRecordCreationReference>R</sit:situationRecordCreationReference><sit:source><com:sourceName><com:values><com:value lang="nl">${src}</com:value></com:values></com:sourceName></sit:source><sit:validity><com:validityStatus>definedByValidityTimeSpec</com:validityStatus><com:validityTimeSpecification><com:overallStartTime>${start}</com:overallStartTime>${end ? `<com:overallEndTime>${end}</com:overallEndTime>` : ''}</com:validityTimeSpecification></sit:validity><sit:locationReference>${loc}</sit:locationReference><sit:operatorActionStatus>${op}</sit:operatorActionStatus><sit:roadOrCarriagewayOrLaneManagementType>${ty}</sit:roadOrCarriagewayOrLaneManagementType></sit:situationRecord>`;
  const line = '<loc:posList>52.0 5.0 52.1 5.1 52.2 5.2</loc:posList>', pt = '<loc:pointCoordinates><loc:latitude>52.37</loc:latitude><loc:longitude>4.89</loc:longitude></loc:pointCoordinates>';
  const xml = `<mc:messageContainer><sit:situation id="a">${[
    rec('carriagewayClosures', '2026-11-28T08:00:00Z', '2026-12-04T15:00:00Z', 'Gemeente Utrecht', line),
    rec('roadClosed', '2026-11-30T06:00:00Z', null, 'Gemeente Amsterdam', pt),
    rec('laneClosures', '2026-11-30T06:00:00Z', null, 'Gemeente Amsterdam', pt),
    rec('carriagewayClosures', '2026-11-10T06:00:00Z', null, 'Gemeente Leiden', pt),
    rec('carriagewayClosures', '2026-12-01T06:00:00Z', null, 'Gemeente Leiden', pt),
    rec('carriagewayClosures', '2026-11-29T20:00:00Z', '2026-11-30T05:00:00Z', 'Gemeente Leiden', pt),
    rec('roadClosed', '2026-11-30T18:00:00Z', null, 'ON-N [RWS Oost-Nederland District Noord]', pt),
    rec('roadClosed', '2026-11-30T18:00:00Z', null, 'Gemeente Delft', pt, 'beingTerminated'),
    rec('roadClosed', '2026-11-30T18:00:00Z', null, 'Gemeente Delft', '<loc:alertCPoint/>')].join('')}</sit:situation></mc:messageContainer>`;
  const w = WL.datexClosures(xml, now, { skipSource: WL.WORKS_LAND.NL.skipSource });
  assert(w.items.length === 2 && w.items[0].lat === 52.1 && w.items[0].lon === 5.1 && w.items[1].lat === 52.37 && w.stat.features === 9 && w.stat.closed === 8 && w.stat.skipped === 1 && w.stat.noPos === 1,
    `NDW-Sperrungen: nur frische, laufende Voll- und Fahrbahnsperrungen, Mitte der Linie, ohne Rijkswaterstaat, ohne beendete (${JSON.stringify(w.stat)})`); }
// Runde AI: offsetMs, hourOf und dayOf je Viertelstunde zwischengespeichert – gleich der frischen Rechnung, auch an Zeitumstellungen und bei
// Zonen mit halben und Dreiviertelstunden (Kolkata +5:30, Kathmandu +5:45, Lord Howe mit 30 Min. Sommerzeit)
{ const { hourOf, dayOf } = await import('../lib/pulse-track-rules.js');
  const fresh = (ms, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value])); return { off: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 60e3) * 60e3, h: +p.hour % 24, d: `${p.year}-${p.month}-${p.day}` }; };
  let miss = 0, n = 0, seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const around = [Date.parse('2026-03-29T01:00:00Z'), Date.parse('2026-10-25T01:00:00Z'), Date.parse('2026-04-04T15:00:00Z'), Date.parse('2026-10-03T16:00:00Z'), Date.parse('2026-12-15T00:00:00Z')];
  for (const tz of ['Europe/Berlin', 'Asia/Tokyo', 'Europe/London', 'Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Lord_Howe']) for (const c of around) for (let k = 0; k < 400; k++) {
    const ms = Math.round(c + (rnd() - 0.5) * 6 * 3600e3), f = fresh(ms, tz); n++;
    if (offsetMs(ms, tz) !== f.off || hourOf(ms, tz) !== f.h || dayOf(ms, tz) !== f.d) miss++;
  }
  assert(miss === 0 && n === 12000, `Zeitzone je Viertelstunde gemerkt: ${n} Zeitpunkte gleich der frischen Rechnung`);
  // AK-4: Datumstext und Date werden nicht unter NaN gemerkt – zwei verschiedene Texte ergeben ihre eigenen Stunden und Tage
  const a = /** @type {any} */ ('2026-12-15T08:10:00Z'), b = /** @type {any} */ ('2026-12-16T21:40:00Z'), db = /** @type {any} */ (new Date(b));
  assert(hourOf(a, 'Europe/Berlin') === 9 && hourOf(b, 'Europe/Berlin') === 22 && dayOf(a, 'Europe/Berlin') === '2026-12-15' && dayOf(b, 'Europe/Berlin') === '2026-12-16'
    && hourOf(db, 'Asia/Tokyo') === 6 && dayOf(db, 'Asia/Tokyo') === '2026-12-17', 'Zeitzone: Text und Date nicht unter NaN gemerkt');
}
// 17.12.2026: bekannte Datenlücken (data/sources-manual.json) beschreiben Deutschland und gehören nicht in die Länder-Datenstände
{
  const src = (await import('node:fs')).readFileSync(new URL('../scripts/collect/06-betriebsgebiete.mjs', import.meta.url), 'utf8');
  assert(/LAND === 'DE' \? catalog\.known_gaps/.test(src), 'Datenlücken-Liste nur im deutschen Lauf (sonst „13 Datenlücken“ in jedem Land)');
}
console.log(`${bad ? '✗' : '✓'} land: ${ok} ok, ${bad} fehlgeschlagen`);
if (bad) process.exitCode = 1;
