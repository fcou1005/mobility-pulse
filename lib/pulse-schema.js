// Datenverträge (S3.7): Formatversion „MAJOR.MINOR“ je Dateifamilie des Datenzweigs. Der Sammler stempelt schemaVersion in jede
// Datei dieser Familien (ohne Abhängigkeit), die Seite prüft beim Laden nur die MAJOR-Version und zeigt bei Abweichung einen Hinweis,
// und test/schema.mjs prüft Fixture und Datenstand mit ajv gegen schemas/<Familie>.schema.json. MAJOR steigt, wenn ein Feld
// wegfällt oder seine Bedeutung ändert (alte Seiten würden falsch rechnen), MINOR bei neuen Feldern.
// Ältere Dateien ohne schemaVersion gelten als verträglich (Übergang); bestehende Felder version/v bleiben unverändert.

export const SCHEMA = Object.freeze({
  status: '2.0', latest: '1.6', sources: '1.1', history: '1.1', events: '1.2',
  cells: '1.1', ops: '1.8', boundaries: '1.2', calib: '1.0', forecast: '1.31', auflagen: '1.15', markt: '1.3', akku: '1.5', geo: '1.4', oepnv: '1.25', tokio: '1.0', welt: '1.5', land: '1.4', laden: '1.4', tanken: '1.0', angebot: '1.0',
});

// Dateipfad (relativ zum Datenzweig) → [Familie, Teilschema in $defs; Zahl = Nummer der Gruppe im Muster, null = ganzes Schema]
/** @type {Array<[RegExp, string, string|number|null]>} */
const RULES = [
  [/^status\.json$/, 'status', null],
  [/^latest\.json$/, 'latest', null],
  [/^angebot\.json$/, 'angebot', null], // Anbieter neu/abgezogen je Gemeinde (1.01.2027)
  [/^latest-core\.json$/, 'latest', null], // 1.1: Kern für den Start der Disposition (S3.8 Rest)
  [/^sources\.json$/, 'sources', null],
  [/^history\/index\.json$/, 'history', 'index'],
  [/^history\/week\.json$/, 'history', 'week'], // 1.1: Wochenblick je Gemeinde (24.12.2026)
  [/^history\/\d{4}-\d{2}-\d{2}\.json$/, 'history', 'day'],
  [/^events\/index\.json$/, 'events', 'index'],
  [/^events\/\d{4}-\d{2}-\d{2}(?:\/[A-Z]{2})?\.json$/, 'events', 'day'], // 1.1: auch je Land (S3.8)
  [/^events\/hour-totals\.json$/, 'events', 'hourTotals'],
  [/^events\/daily-summary\.json$/, 'events', 'summary'],
  [/^cells\/\d{4}-\d{2}-\d{2}\/[A-Z]{2}\.json$/, 'cells', null],
  [/^ops\/[A-Z]{2}\.json$/, 'ops', 'state'],
  [/^ops-input\/\d{8}\.json$/, 'ops', 'input'], // 1.1: Nachfrage-Eingabe der Disposition je Gemeinde (S3.8)
  [/^ops-input\/index\.json$/, 'ops', 'inputIndex'],
  [/^ops-input\/wettbewerb\/\d{8}\.json$/, 'ops', 'competition'], // 1.7: Wettbewerb je Zelle (S-9, 11.12.2026)
  [/^ops-input\/fleet\/\d{8}\.json$/, 'ops', 'state'], // 1.2: Bestand je Gemeinde (S3.8)
  [/^ops-input\/fleet\/index\.json$/, 'ops', 'fleetIndex'],
  [/^ops-input\/cells\/\d{8}\.json$/, 'ops', 'inputCompact'], // 1.3: S3.8 Rest
  [/^ops-input\/area\/\d{8}\.json$/, 'ops', 'area'],
  [/^ops-input\/area\/calib\.json$/, 'ops', 'areaCalib'],
  [/^ops-input\/zones\/\d{8}\/\d+\.json$/, 'ops', 'zoneSlice'],
  [/^boundaries\/index\.json$/, 'boundaries', 'index'],
  [/^boundaries\/[A-Z]{2}\.json$/, 'boundaries', 'state'],
  [/^calib\.json$/, 'calib', null],
  [/^forecast\/(?:(?:moped|car)\/)?(latest|log|series)\.json$/, 'forecast', 1],
  [/^forecast\/(dispo)\.json$/, 'forecast', 1], // Disposition: Prognose gegen gemessenes Mittel (16.11.2026)
  [/^forecast\/(fehlbestand)\.json$/, 'forecast', 1], // Wo Fahrzeuge fehlen (26.11.2026)
  [/^auflagen\/verfuegbarkeit-\d{4}\.json$/, 'auflagen', 'ledger'], // S5.1 Datenauflagen-Check
  [/^auflagen\/alarme\.json$/, 'auflagen', 'alarms'], // S5.2 Alarme
  [/^index\/(?:\d{4}-\d{2}|laufend)\.json$/, 'markt', 'index'], // S7.1 Deutschland-Index
  [/^index\/index\.json$/, 'markt', 'indexList'],
  [/^markt\/wirkung\.json$/, 'markt', 'wirkung'], // S7.2/S7.3
  [/^markt\/scout\.json$/, 'markt', 'scout'], // S7.4
  [/^markt\/anbieter\.json$/, 'markt', 'anbieter'], // U-1 Weiße Flecken je Anbieter
  [/^markt\/regen\.json$/, 'markt', 'regen'], // F34 Regen-Elastizität
  [/^grafik\/index\.json$/, 'markt', 'grafik'], // S7.5
  [/^offen\/index\.json$/, 'markt', 'offen'],
  [/^akku\/\d{8}\.json$/, 'akku', 'ags'], // S6.5 Akku-Prognose je Gemeinde
  [/^oepnv\/\d{8}\.json$/, 'oepnv', 'ags'], // Reiter ÖPNV (16.11.2026)
  [/^oepnv\/live\/\d{8}\.json$/, 'oepnv', 'live'],
  [/^oepnv\/wirkung\.json$/, 'oepnv', 'wirkung'],
  [/^oepnv\/index\.json$/, 'oepnv', 'index'],
  [/^akku\/bewertung\.json$/, 'akku', 'bewertung'],
  [/^versorgung\/\d{8}\.json$/, 'geo', 'versorgung'], // S8.2
  [/^versorgung\/index\.json$/, 'geo', 'versorgungIndex'],
  [/^namen\/\d{8}\.json$/, 'geo', 'namen'], // Ortsnamen, 29.12.2026
  [/^zubringer\/index\.json$/, 'geo', 'zubringer'], // S8.5
  [/^abstell\/\d{8}\.json$/, 'geo', 'abstell'], // S8.4
  [/^unfall\/\d{8}\.json$/, 'geo', 'unfall'], // S8.3
  [/^unfall\/index\.json$/, 'geo', 'unfallIndex'],
  [/^umweg\/\d{8}\.json$/, 'geo', 'umweg'], // S8.6
  [/^umweg\/index\.json$/, 'geo', 'umwegIndex'],
  [/^wege\/\d{8}\.json$/, 'geo', 'wege'], // Streckenverläufe (17.11.2026)
  [/^wege\/index\.json$/, 'geo', 'wegeIndex'],
  [/^pop\/index\.json$/, 'geo', 'popIndex'], // S8.1
  [/^tokio\/index\.json$/, 'tokio', 'index'], // Tokio im Reiter Vergleich (28.11.2026)
  [/^tokio\/stationen\.json$/, 'tokio', 'stationen'],
  [/^tokio\/stand\.json$/, 'tokio', 'stand'],
  [/^tokio\/\d{4}-\d{2}-\d{2}\.json$/, 'tokio', 'day'],
  [/^welt\/index\.json$/, 'welt', 'index'], // Reiter Länder, Stufe 1 (28.11.2026)
  [/^welt\/[A-Z]{2}\/latest\.json$/, 'welt', 'land'],
  [/^welt\/[A-Z]{2}\/punkte\.json$/, 'welt', 'punkte'],
  [/^welt\/[A-Z]{2}\/\d{4}-\d{2}-\d{2}\.json$/, 'welt', 'day'],
  [/^laden\/orte\/[0-9A-Z]{2,3}\.json$/, 'laden', 'orte'], [/^laden\/(gemeinden|schnell|strecken|ausbau|verlauf)\.json$/, 'laden', 1], [/^tanken\/(lage)\.json$/, 'tanken', 1], [/^tanken\/orte\/[0-9A-Z]{2,3}\.json$/, 'tanken', 'orte'], // Ladestandorte je Bundesland (28.12.2026)
  [/^laden\/lage\.json$/, 'laden', 'lage'], // Ladepunkte (22.12.2026, scripts/collect/32-laden.mjs)
  [/^land\.json$/, 'land', 'meta'], // Länder-Datenstand laender/<CC>/ (28.11.2026; familyOf liest dort dieselben Familien wie in der Wurzel)
  [/^schluessel\.json$/, 'land', 'schluessel'],
];

/** @param {string} file Pfad relativ zum Datenzweig (ohne ?Parameter) @returns {{ family: string, def: string|null } | null} */
export function familyOf(file) {
  const f = String(file || '').replace(/[?#].*$/, '').replace(/^\.?\//, '').replace(/^laender\/[A-Z]{2}\//, ''); // Länder-Datenstände: gleiche Dateien wie die Wurzel
  for (const [re, family, def] of RULES) { const m = re.exec(f); if (m) return { family, def: typeof def === 'number' ? m[def] : def }; }
  return null;
}

/** Dokument mit Formatversion der Familie (schemaVersion steht vorn, damit sie beim Lesen der Datei auffällt) */
export const withSchema = (family, doc) => { const { schemaVersion: _old, ...rest } = doc || {}; return { schemaVersion: SCHEMA[family], ...rest }; };

export const majorOf = (v) => { const m = /^(\d+)\.\d+$/.exec(String(v ?? '')); return m ? +m[1] : null; };

/**
 * MAJOR-Version prüfen. null = passt oder nicht prüfbar (fremde Datei, kein Objekt, ohne schemaVersion);
 * sonst { family, expected, got } für den Hinweis der Seite.
 * @param {string} file @param {any} doc
 */
export function checkMajor(file, doc) {
  const fam = familyOf(file);
  if (!fam || !doc || typeof doc !== 'object' || Array.isArray(doc) || doc.schemaVersion == null) return null;
  const want = SCHEMA[fam.family], got = String(doc.schemaVersion);
  return majorOf(got) === majorOf(want) ? null : { family: fam.family, expected: want, got };
}
