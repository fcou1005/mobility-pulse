// Mobility Pulse — Heimspiele für Länder außerhalb Deutschlands (30.11.2026, Felix: weitere offene Schnittstellen für die Einflüsse der Prognose).
// Spielpläne: openfootball/football.json (gemeinfrei, CC0, https://github.com/openfootball/football.json), je Liga eine Datei je Saison, Anstoß in
// Ortszeit des Landes; Spiele ohne Anstoßzeit entfallen (ohne Uhrzeit lässt sich das Zeitfenster nicht legen). Spielorte: Wikidata (CC0) – Vereine mit
// Liga (P118) und Heimstadion (P115) mit Koordinate (P625), Gemeinde über die Grenzen des Landes. Daraus Einträge wie die deutschen Heimspiele
// (lib/pulse-context.js sportEntries, Merkmal sport).
import { offsetMs } from './pulse-zone.js';

export const FOOTBALL = Object.freeze({
  base: 'https://raw.githubusercontent.com/openfootball/football.json/master',
  // Land → Ligadateien (Deutschland hat OpenLigaDB mit allen Anstoßzeiten)
  // 7.12.2026: dazu zweite Ligen, Schottland, Österreich, Belgien, Griechenland, Türkei – in 2025-26 vorhanden, für 2026-27 noch nicht alle
  // veröffentlicht; fehlende Dateien (HTTP 404) gelten als „noch nicht da“ und greifen von selbst, sobald openfootball sie hochlädt
  leagues: Object.freeze({ GB: ['en.1', 'en.2', 'en.3', 'en.4', 'sco.1'], ES: ['es.1', 'es.2'], FR: ['fr.1', 'fr.2'], IT: ['it.1', 'it.2'], NL: ['nl.1'], PT: ['pt.1'], AT: ['at.1', 'at.2'], BE: ['be.1'], GR: ['gr.1'], TR: ['tr.1'] }),
  // Land → Wikidata-Ligen, deren Vereine als Spielorte gelten: je eine Stufe darunter, weil Aufsteiger in Wikidata (P118) oft noch die alte Liga tragen;
  // ohne Eintrag (AT, BE, GR, TR, schottische Vereine) findet die Vereinssuche die Stadien (je Lauf höchstens 8 Mannschaften, wöchentlich neu)
  clubLeagues: Object.freeze({ GB: ['Q9448', 'Q19510', 'Q19565'], ES: ['Q324867', 'Q35615'], FR: ['Q13394', 'Q217374'], IT: ['Q15804', 'Q194052'], NL: ['Q167541', 'Q610823'], PT: ['Q182994', 'Q754488'] }),
  refreshH: 12, clubRefreshDays: 7, langs: ['en', 'es', 'fr', 'it', 'nl', 'pt', 'de', 'el', 'tr'],
});

/** Saisonordner „2026-27“: ab Juli die laufende Saison */
export const footballSeason = (/** @type {number} */ now) => { const d = new Date(now), y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; };

/** Ortszeit (Tag „JJJJ-MM-TT“, „HH:MM“) in der Zone des Landes → UTC-Millisekunden */
export function zonedMs(/** @type {string} */ day, /** @type {string} */ hm, tz = undefined) {
  const t0 = Date.parse(`${day}T${hm}:00Z`); if (!Number.isFinite(t0)) return null;
  const guess = t0 - offsetMs(t0, tz); return t0 - offsetMs(guess, tz);
}

/**
 * openfootball-Datei → kompakte Zeilen [id, Liga, Anstoß UTC (ms), Heim, Gast] wie OpenLigaDB; Spiele ohne Uhrzeit (bei openfootball die meisten
 * gespielten Spieltage) in dateOnly [id, Liga, Tag, Heim, Gast] – nur zum Messen der Wirkung am Stadion (dateOnlyEvents), nicht für die Prognose.
 */
export function footballRows(/** @type {any} */ doc, /** @type {string} */ lg, tz = undefined) {
  const out = [], dateOnly = []; let noTime = 0;
  for (const m of doc?.matches || []) {
    const hm = /^(\d{1,2}):(\d{2})/.exec(String(m?.time || '')), day = String(m?.date || '');
    if (!m?.team1 || !m?.team2 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    if (!hm) { noTime++; dateOnly.push([`${lg}:${day}:${m.team1}`, lg, day, String(m.team1), String(m.team2)]); continue; }
    const t = zonedMs(day, `${hm[1].padStart(2, '0')}:${hm[2]}`, tz); if (t == null) continue;
    out.push([`${lg}:${day}:${m.team1}`, lg, t, String(m.team1), String(m.team2)]);
  }
  return { rows: out, noTime, dateOnly };
}
/** Fenster für Spiele ohne Uhrzeit (Ortszeit): fast alle Anstöße liegen zwischen 12 und 21 Uhr, das Spiel endet vor 23 Uhr */
export const DATE_ONLY = Object.freeze({ fromH: 12, toH: 23, keepPastDays: 16, keepAheadDays: 31 });
/**
 * Spiele ohne Uhrzeit (sport.json ohneZeit) als Termine zum Messen der Wirkung am Stadion (8.12.2026): Fenster 12–23 Uhr Ortszeit, dateOnly = true
 * (keine Abreisekurve, kein Alarm, nicht in der Prognose). Form wie CX.eventList, damit placeEvents den Verein zuordnet.
 * @param {any} sport @param {{ now: number, pastDays?: number, aheadDays?: number, tz?: string }} o
 */
export function dateOnlyEvents(sport, { now, pastDays = 14, aheadDays = 0, tz = undefined }) {
  const out = [], lo = now - pastDays * 86400e3, hi = now + aheadDays * 86400e3, hh = (/** @type {number} */ h) => String(h).padStart(2, '0');
  for (const [id, lg, day, home, guest] of sport?.ohneZeit || []) {
    const t0 = zonedMs(day, `${hh(DATE_ONLY.fromH)}:00`, tz), t1 = zonedMs(day, `${hh(DATE_ONLY.toH)}:00`, tz); if (t0 == null || t1 == null || t0 < lo || t0 > hi) continue;
    out.push({ id: `openfootball:${id}`, src: 'sport', art: 'sport', ags: [], laender: [], all: false, von: `${day}T${hh(DATE_ONLY.fromH)}:00`, bis: `${day}T${hh(DATE_ONLY.toH)}:00`, beginn: t0, endMs: t1,
      titel: `${home} – ${guest}`, ort: '', cap: null, kind: 'sport', liga: lg, quelle: `https://github.com/openfootball/football.json (${lg})`, noTime: 0, dateOnly: true });
  }
  return out;
}

/** SPARQL: Vereine der Ligen mit Heimstadion-Koordinate, Namen und Beinamen in den Sprachen der Länder */
export const clubQuery = (/** @type {string[]} */ qids) => `SELECT ?club ?name ?coord WHERE { VALUES ?lg { ${qids.map(q => `wd:${q}`).join(' ')} } ?club wdt:P118 ?lg; wdt:P115 ?v. ?v wdt:P625 ?coord. { ?club rdfs:label ?name } UNION { ?club skos:altLabel ?name } FILTER(LANG(?name) IN (${FOOTBALL.langs.map(l => `"${l}"`).join(', ')})) }`;

/** SPARQL-Suche eines Vereins über die Wikidata-Volltextsuche (Mannschaften, die in der Liga fehlen: Aufsteiger ohne P118, „PSV“) – nur Fußballvereine mit Stadion */
export const clubSearchQuery = (/** @type {string} */ team, lang = 'en') => `SELECT ?club ?coord WHERE { SERVICE wikibase:mwapi { bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "EntitySearch"; mwapi:search ${JSON.stringify(String(team).slice(0, 80))}; mwapi:language "${lang}". ?club wikibase:apiOutputItem mwapi:item. ?ord wikibase:apiOrdinal true. } ?club wdt:P31/wdt:P279* wd:Q476028; wdt:P115 ?v. ?v wdt:P625 ?coord. } ORDER BY ?ord LIMIT 1`;

// Kürzel, die Vereinsnamen zwischen Quellen unterscheiden („Tottenham Hotspur FC“ = „Tottenham Hotspur F.C.“, „Real Madrid CF“, „SL Benfica“)
const STOP = new Set(['fc', 'f', 'c', 'cf', 'ac', 'afc', 'sc', 'ssc', 'ss', 'us', 'as', 'sl', 'cd', 'ud', 'sd', 'rc', 'rcd', 'club', 'de', 'del', 'la', 'le', 'du', 'futbol', 'football', 'calcio', 'clube', 'sad', 'bv', 'sv', 'vv', 'and', 'the', '1909', '1963']);
/** Wörter eines Vereinsnamens ohne Akzente, Satzzeichen und Kürzel */
export const teamTokens = (/** @type {string} */ s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !STOP.has(w));

/** Wikidata-Antwort → [{ qid, keys: Set(Namensschlüssel), toks: string[][], lat, lon }] */
export function clubIndex(/** @type {any} */ json) {
  const by = new Map();
  for (const b of json?.results?.bindings || []) {
    const qid = String(b?.club?.value || '').split('/').pop(), m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b?.coord?.value || ''); if (!qid || !m) continue;
    const c = by.get(qid) || by.set(qid, { qid, keys: new Set(), toks: [], lat: +m[2], lon: +m[1] }).get(qid), tk = teamTokens(b?.name?.value);
    if (tk.length && !c.keys.has(tk.join(' '))) { c.keys.add(tk.join(' ')); c.toks.push(tk); }
  }
  return [...by.values()];
}

/** Verein zu einem Mannschaftsnamen: gleicher Schlüssel, sonst größte Wortüberdeckung (Jaccard ≥ 0,5, eindeutig vor dem Zweitbesten) */
export function matchClub(/** @type {string} */ team, /** @type {any[]} */ clubs) {
  const tk = teamTokens(team), key = tk.join(' '); if (!tk.length) return null;
  const exact = clubs.filter(c => c.keys.has(key)); if (exact.length === 1) return exact[0];
  let best = null, s1 = 0, s2 = 0;
  for (const c of clubs) { let s = 0; for (const t2 of c.toks) { const a = new Set(tk), b = new Set(t2), inter = [...a].filter(x => b.has(x)).length; s = Math.max(s, inter / (a.size + b.size - inter)); } if (s > s1) { s2 = s1; s1 = s; best = c; } else if (s > s2) s2 = s; }
  return best && s1 >= 0.5 && s1 > s2 ? best : null;
}

/**
 * Spielorte für sportEntries: { vereine: { Mannschaft: { ort, land, ags } } } aus den Heimmannschaften der Zeilen, Gemeinde über agsAt(lat, lon).
 * Rückgabe { venues, unknown: [Mannschaft ohne Verein], noAgs: [Mannschaft mit Stadion außerhalb der Grenzen] }
 */
export function footballVenues(/** @type {any[]} */ rows, /** @type {any[]} */ clubs, /** @type {(lat: number, lon: number) => string|null} */ agsAt, land = '') {
  const vereine = /** @type {Record<string, any>} */ ({}), unknown = new Set(), noAgs = new Set();
  for (const home of new Set(rows.map(r => r[3]))) {
    const c = matchClub(home, clubs); if (!c) { unknown.add(home); continue; }
    const ags = agsAt(c.lat, c.lon); if (!ags) { noAgs.add(home); continue; }
    vereine[home] = { ort: home, land, ags, wikidata: c.qid };
  }
  return { venues: { ligen: {}, vereine }, unknown: [...unknown].sort(), noAgs: [...noAgs].sort() };
}
