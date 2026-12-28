// Tests für web/i18n.js: Wörterbuch vollständig (de/en, gleiche Platzhalter und Tags), alle verwendeten Schlüssel vorhanden,
// t()/tx()/tMap, Zahlen- und Datumsformat je Sprache, Sprachwechsel mit Abonnenten
import { readFileSync, readdirSync } from 'node:fs';
import * as I from '../web/i18n.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };
const { DICT } = I;
const ph = (s) => [...String(s).matchAll(/\{([\w$]+)(?:\|[^{}]*)?\}/g)].map(m => m[1]).sort().join(','); // AH-1: auch {n|# Tour|# Touren}
const tags = (s) => [...String(s).matchAll(/<[^>]+>/g)].map(m => m[0].replace(/\b(title|aria-label|placeholder|alt)="[^"]*"/g, '$1=""').replace(/\s+/g, ' ')).sort().join('|');

// ---------- Wörterbuch ----------
const de = Object.keys(DICT.de), en = Object.keys(DICT.en);
assert(de.length > 2000 && de.length === en.length && de.every(k => k in DICT.en), `Wörterbuch: ${de.length} Schlüssel, jeder in de und en`);
const badPh = de.filter(k => ph(DICT.de[k]) !== ph(DICT.en[k])), badTags = de.filter(k => tags(DICT.de[k]) !== tags(DICT.en[k]));
assert(!badPh.length, `gleiche Platzhalter in de und en${badPh.length ? ': ' + badPh.slice(0, 5).join(', ') : ''}`);
assert(!badTags.length, `gleiche HTML-Tags in de und en${badTags.length ? ': ' + badTags.slice(0, 5).join(', ') : ''}`);
assert(de.every(k => /^[a-z]+(\.[\p{L}\w-]+)+$/iu.test(k) && String(DICT.en[k]).trim() !== ''), 'Schlüssel „bereich.name“, kein leerer englischer Text');
// jeder Schlüssel in genau einem Teil (web/i18n-dict.js fügt die Teile mit Spread zusammen: ein späterer Teil überschreibt still einen früheren –
// 16.11.2026: „fv.gWorse“ aus Teil 10 ersetzte „schlechter“ aus Teil 4, das Urteil zeigte einen Satz mit offenen Platzhaltern)
for (const L of ['de', 'en']) {
  const seen = new Map(), dup = [];
  for (const f of readdirSync(new URL('../web/', import.meta.url)).filter(f => new RegExp(`^i18n-${L}-\\d+\\.js$`).test(f)).sort()) for (const k of Object.keys((await import(`../web/${f}`)).default)) { if (seen.has(k)) dup.push(`${k} (${seen.get(k)}, ${f})`); else seen.set(k, f); }
  assert(!dup.length, `Wörterbuch ${L}: jeder Schlüssel in genau einem Teil${dup.length ? ' – doppelt: ' + dup.slice(0, 5).join(', ') : ''}`);
}
// verwendete Schlüssel (alle Module in web/ und statisches HTML) existieren – neue Panels/Module werden automatisch mitgeprüft
const used = new Set();
for (const f of readdirSync(new URL('../web/', import.meta.url)).filter(f => f.endsWith('.js'))) for (const m of readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8').matchAll(/\bt(?:In)?\((?:'(?:de|en)', |l, |sug, )?'([\w.$-]+)'/g)) used.add(m[1]);
for (const m of readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) used.add(m[1]);
const missing = [...used].filter(k => !(k in DICT.de));
assert(used.size > 1900 && !missing.length, `${used.size} verwendete Schlüssel vorhanden${missing.length ? ' – fehlen: ' + missing.slice(0, 5).join(', ') : ''}`);
// S3.5: Wörterbuch nach Bereichen – jedes Ansichtsmodul benutzt nur Schlüssel aus „core“ oder seinem eigenen Bereich (sonst fehlt der Text,
// wenn die Ansicht allein geladen ist); „core“ = alles außerhalb von AREAS plus wörtlich in Startmodulen benutzte Schlüssel (wie im Build)
{
  const { AREAS, areaOfKey } = await import('../web/i18n-areas.js');
  const keysOf = (f) => [...readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8').matchAll(/\bt(?:In)?\(\s*(?:[a-z]+\s*,\s*)?['"`]([a-zA-Z][\w$-]*(?:\.[\p{L}\w$-]+)+)['"`]/gu)].map(m => m[1]);
  const core = new Set([...readdirSync(new URL('../web/', import.meta.url)).filter(f => /^app(-[a-z]+)?\.js$/.test(f)), 'ui-shared.js', 'i18n.js', 'mapkeys.js', 'weather.js'].flatMap(keysOf)); // S3.9: app.js in app-*.js geschnitten
  for (const m of readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) core.add(m[1]);
  const MOD = { 'lizenz.js': 'lizenz', 'ops.js': 'ops', 'report.js': 'report', 'forecast.js': 'forecast', 'spots.js': 'spots', 'flows.js': 'flows', 'compare.js': 'compare', 'coverage.js': 'coverage', 'status.js': 'status', 'stadt.js': 'stadt', 'zonen.js': 'zonen', 'markt.js': 'markt', 'umfeld.js': 'umfeld', 'oepnv.js': 'oepnv', 'oepnv-mehr.js': 'oepnv', 'oepnv-karte.js': 'oepnv', 'laden.js': 'laden', 'laden-plan.js': 'laden', 'tanken.js': 'laden', 'tokio.js': 'welt', 'welt.js': 'welt', 'news-view.js': 'news', 'palette.js': 'pal', 'ops-method.js': 'opsm' };
  const wrong = []; for (const [f, area] of Object.entries(MOD)) for (const k of keysOf(f)) { const a = core.has(k) ? 'core' : areaOfKey(k); if (a !== 'core' && a !== area) wrong.push(`${f}: ${k} (${a})`); }
  assert(!wrong.length && Object.keys(AREAS).length === 20, `Bereiche: Ansichtsmodule nutzen nur core und den eigenen Bereich${wrong.length ? ' – ' + wrong.slice(0, 5).join(', ') : ''}`);
}
// Glossar: Fachbegriffe der englischen Oberfläche durchgängig
const enAll = Object.values(DICT.en).join(' \n ');
assert(I.GLOSSARY.length >= 50 && /trips per vehicle per day/i.test(enAll) && !/\bRVD\b/.test(enAll.replace(/RVD-/g, '')) && /\bTVD\b/.test(enAll) && /no-parking zone/i.test(enAll) && /fleet cap/i.test(enAll) && /ID rotation/.test(enAll) && /net outflow/i.test(enAll) && /shortfall/i.test(enAll),
  'Glossar: TVD statt RVD, no-parking zone, fleet cap, ID rotation, net outflow, shortfall');
assert(!/\b(Umsetzung|Akkutausch|Sperrquote|Obergrenze|Gemeinde|Sammler|Kennungswechsel|Fehlmenge|Datenvertrauen|Marktbild|Disposition)\b/.test(enAll), 'keine deutschen Fachbegriffe in den englischen Texten');

// ---------- t(), Platzhalter, Rückfall ----------
assert(I.lang() === 'de' && I.fmtLocale() === 'de-DE' && I.t('app.copyLink') === 'Link kopieren', 'ohne Wahl: Deutsch (Node ohne localStorage/location)');
// AH-1: Zahl mit passendem Wort (null, eins, mehr; # = Wert, auch mit HTML)
{ const z = (r, n) => I.t('ans.ops', { op: 'Voi', muni: 'X', need: n, spots: n, runs: r, kinds: '' });
  assert(z(0, '1') === 'Ausbringen sollte Voi in X 1 Fahrzeug an 1 Spot; geplant ist keine Tour.' && z('<strong>1</strong>', '2') === 'Ausbringen sollte Voi in X 2 Fahrzeuge an 2 Spots; geplant ist <strong>1</strong> Tour.' && z('1.234', '0,5') === 'Ausbringen sollte Voi in X 0,5 Fahrzeuge an 0,5 Spots; geplant sind 1.234 Touren.', `Zahlformen: ${z(0, '1')} | ${z('<strong>1</strong>', '2')}`); }
assert(I.t('app.sourcesMunicipalities', { v0: '1.234', v1: 5 }) === '1.234 Quellen, 5 Gemeinden' && I.t('gibt.es.nicht') === 'gibt.es.nicht', 'Platzhalter ersetzt; unbekannter Schlüssel liefert den Schlüssel');
const calls = []; const off = I.onLang((l) => calls.push(l));
assert(I.setLang('en') === true && I.lang() === 'en' && I.fmtLocale() === 'en-GB' && calls.join() === 'en' && I.t('app.copyLink') === 'Copy link', 'setLang: Sprache, Gebietsschema, Abonnent');
assert(I.t('app.sourcesMunicipalities', { v0: '1,234', v1: 5 }) === '1,234 sources, 5 municipalities' && I.tIn('de', 'app.copyLink') === 'Link kopieren' && I.lang() === 'en', 'Englisch mit Platzhaltern; tIn liest die andere Sprache ohne Wechsel');
assert(I.numFmt(1).format(1234.5) === '1,234.5' && I.numFmt(0, 'de').format(1234.5) === '1.235' && I.decimalSep() === '.' && I.decimalSep('de') === ',', 'Zahlen je Sprache: 1,234.5 (en-GB) gegen 1.235 (de-DE)');
const d = new Date('2026-11-01T15:05:00Z');
assert(I.dateFmt({ dateStyle: 'medium', timeZone: 'Europe/Berlin' }).format(d) === '1 Nov 2026' && I.dateFmt({ dateStyle: 'medium', timeZone: 'Europe/Berlin' }, 'de').format(d) === '01.11.2026' && I.dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' }).format(d) === '16:05',
  'Datum und Uhrzeit je Sprache (Formatierer gecacht)');
// ---------- Texte aus lib/* und dem Datenstand ----------
assert(I.tx('Standardkurve') === 'standard curve' && I.tx('gemessen (4 volle Tage)') === 'measured (4 full days)' && I.tx('Kalibrierung ausgesetzt – Messung unplausibel (Überzählung wahrscheinlich)').startsWith('Calibration suspended'), 'tx: feste Texte und Muster aus lib/pulse-report.js');
assert(I.tx('free_bike_status: ungültige Koordinaten (3)') === 'free_bike_status: invalid coordinates (3)' && I.tx('gbfs: system_information fehlt') === 'gbfs: system_information missing' && I.tx('citybikes: HTTP 0 Netz/CORS') === 'citybikes: HTTP 0 network/CORS', 'tx: Befunde der Feed-Prüfung und Abruffehler des Sammlers');
assert(I.tx('Stadtwerke Musterstadt') === 'Stadtwerke Musterstadt' && I.tx(null) === null, 'tx: unbekannte Texte (Eigennamen, Quellen) bleiben');
const TY = I.tMap('type', { scooter: 1, bike: 1 });
assert(TY.scooter === 'E-scooters' && Object.keys(TY).join() === 'scooter,bike' && ('bike' in TY) && TY.car === undefined, 'tMap: Code → Text der Sprache, Object.keys/in wie die Vorlage');
// ---------- zurück auf Deutsch ----------
assert(I.setLang('de') === true && I.tx('Standardkurve') === 'Standardkurve' && I.t('app.copyLink') === 'Link kopieren' && calls.join() === 'en,de', 'zurück auf Deutsch: tx gibt den Originaltext zurück');
off(); I.setLang('en'); I.setLang('de');
assert(calls.length === 2 && I.setLang('xx') === false && I.lang() === 'de', 'abgemeldeter Abonnent wird nicht mehr gerufen; unbekannte Sprache abgelehnt');
// ---------- Zellmaß und Datenschutz-Schwelle aus je einer Stelle (FIXED.CELL / CELL500, R.MIN_COUNT) ----------
const allTxt = [...Object.values(DICT.de), ...Object.values(DICT.en)];
assert(I.t('cmp.cellsTip').includes(I.FIXED.CELL) && I.t('flows.originDestinationFlowsEst', { v0: 'a', v1: 'b' }).includes(I.FIXED.CELL500) && !/\{CELL/.test(I.t('html.gridOfAbout250250M'))
  && !allTxt.some(s => /≈ ?250[ -]m|250 × 250|500-m-Zell|weniger als \{MIN_COUNT\}|fewer than \{MIN_COUNT\}/.test(s)), 'Zellmaß aus FIXED ({CELL} ersetzt), keine abweichenden Angaben „≈ 250 m“, „weniger als {MIN_COUNT}“');

// Länder mit Artikel (17.12.2026): „in den Niederlanden“ statt „in Niederlande“, auch fett und am Satzanfang; andere Länder und Englisch unverändert
{
  const I = await import('../web/i18n.js');
  const keep = I.lang(); I.setLang('de');
  I.DICT.de['test.landIn'] = 'Verfügbar in {place}. In Deutschland zählt der Sammler.'; I.DICT.en['test.landIn'] = 'Available in {place}.';
  const run = (cc, place) => { I.setLandText(cc); return I.t('test.landIn', { place }); };
  assert(run('NL', '<b>Niederlande</b>') === 'Verfügbar in den <b>Niederlanden</b>. In den Niederlanden zählt der Sammler.', `Niederlande mit Artikel (${run('NL', '<b>Niederlande</b>')})`);
  assert(run('CH', 'Schweiz') === 'Verfügbar in der Schweiz. In der Schweiz zählt der Sammler.', 'Schweiz mit Artikel');
  assert(run('GB', '<strong>Vereinigtes Königreich</strong>').startsWith('Verfügbar im <strong>Vereinigten Königreich</strong>.'), 'Vereinigtes Königreich gebeugt');
  assert(run('FR', 'Frankreich') === 'Verfügbar in Frankreich. In Frankreich zählt der Sammler.', 'Frankreich unverändert');
  assert(run('CH', 'Schweizerhalle').startsWith('Verfügbar in Schweizerhalle.'), 'Ortsnamen, die mit dem Ländernamen beginnen, bleiben');
  I.setLang('en'); assert(run('NL', 'Netherlands') === 'Available in Netherlands.', 'Englisch unverändert');
  I.setLandText('DE'); I.setLang(keep); delete I.DICT.de['test.landIn']; delete I.DICT.en['test.landIn'];
  console.log('ok: Länder mit Artikel („in den Niederlanden“, „in der Schweiz“, „im Vereinigten Königreich“)');
}
