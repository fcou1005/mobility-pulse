// @ts-check
// Mobility Pulse — Einwohner je Gemeinde für die Länder (29.11.2026, Felix: „die Daten, die du für Deutschland bekommst, auch für die anderen
// Länder“). Ohne Einwohner fehlen „je 10.000 Einwohner“, die Einwohnerzahl im Bericht und die Dichte in Städte.
// Europa: LAU 2021 von Eurostat GISCO (Gemeinden mit Einwohnerzahl 2021, eine CSV ohne Lage, © EuroGeographics für die Grenzen, Bevölkerungs-
// zahlen Eurostat), zugeordnet über den Namen; gleiche Namen im Land werden über die Fläche unterschieden (Fläche der Gemeinde laut geoBoundaries
// gegen AREA_KM2 der LAU). Zusammengelegte Städte (lib/pulse-land.js MERGE) bekommen die Summe ihrer Teile.
// Japan und Großbritannien (nicht in LAU): Wikidata (CC0) – Gemeinden mit Einwohnerzahl und Lage, je Gemeindefläche summiert; in den übrigen
// Ländern füllt Wikidata die Gemeinden ohne Namenstreffer (andere Verwaltungsebene wie in Portugal und Polen, Brüssel, zweisprachige Namen).
import { normName, MERGE } from './pulse-land.js';
import { geomAreaKm2, assignMunicipality, buildMunicipalityIndex } from './pulse-core.js';

export const POP = Object.freeze({
  v: 9, // 2: Wikidata für Gemeinden ohne Namenstreffer und für Großbritannien; 3: Polen „gmina …“; 4: englische Kreise mit Distrikten,
  // Nordirland, aufgelöste Einheiten (P576) nicht mehr mitgezählt; 5: LAU-Schlüssel je Gemeinde (properties.lau, Polen: Warnkreise);
  // 6: Gemeinden ohne Treffer verlieren die alte Zahl (vorher blieb sie stehen und Wikidata übersprang sie); 7: Kreisschlüssel Polen; 8: nur gültige TERC; 9: kaputte Namen über die LAU, Städte aus Teilen (lauRe) (29.11.2026)
  refreshDays: 30,
  lauCsv: 'https://gisco-services.ec.europa.eu/distribution/v2/lau/csv/LAU_RG_01M_2021_4326.csv',
  lauCc: Object.freeze({ GB: 'UK', GR: 'EL' }),
  lauSource: 'Eurostat GISCO, LAU 2021 (Einwohner 2021), © EuroGeographics für die Verwaltungsgrenzen',
  wikidata: 'https://query.wikidata.org/sparql',
  // Gemeindeklassen in Wikidata je Land (ohne Unterteilungen wie die Bezirke der Großstädte, sonst doppelt gezählt)
  // Japan und Großbritannien nur aus Wikidata (nicht in LAU), sonst für Gemeinden ohne Namenstreffer (andere Ebene, zweisprachige Namen, Brüssel)
  wdClasses: Object.freeze({
    JP: Object.freeze(['Q494721', 'Q1137833', 'Q1059478', 'Q4174776', 'Q5327704']),
    GB: Object.freeze(['Q349084', 'Q1136601', 'Q1002812', 'Q211690', 'Q15060255', 'Q15979307', 'Q17364572', 'Q1187580', 'Q1049540']), // + non-metropolitan district, NI district
    FR: Object.freeze(['Q484170']), NL: Object.freeze(['Q2039348']), AT: Object.freeze(['Q667509']), IT: Object.freeze(['Q747074']), ES: Object.freeze(['Q2074737']),
    BE: Object.freeze(['Q493522']), PL: Object.freeze(['Q15334', 'Q2616791', 'Q3491915', 'Q3504085']), CZ: Object.freeze(['Q5153359']), CH: Object.freeze(['Q70208']),
    SE: Object.freeze(['Q127448']), NO: Object.freeze(['Q755707']), FI: Object.freeze(['Q856076']), DK: Object.freeze(['Q2177636']), PT: Object.freeze(['Q13217644']),
  }),
  wdOnly: Object.freeze(['JP', 'GB']),
  wdSource: 'Wikidata (CC0), Einwohnerzahl (P1082) und Lage (P625) der Gemeinden',
  maxAreaRatio: 1.6, // Flächen weiter auseinander: kein Treffer (andere Ebene)
  // Kreisschlüssel für MeteoAlarm (EMMA PL1201 = TERYT-Kreis 1201): TERC der Gemeinden aus Wikidata (P1653), über die Lage zugeordnet (29.11.2026)
  kreis: Object.freeze({ PL: 'SELECT ?t ?c WHERE { ?i wdt:P1653 ?t; wdt:P625 ?c. FILTER(STRLEN(?t) = 7) }' }), // TERC WWPPGGR; P1653 enthält auch 10-stellige und SIMC-artige Werte
});

/** Eine CSV-Zeile (Anführungszeichen, Kommas darin) @param {string} line */
function cells(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur); return out;
}

/**
 * LAU-CSV (GISCO_ID,CNTR_CODE,LAU_ID,LAU_NAME,POP_2021,POP_DENS_2021,AREA_KM2,YEAR) → Gemeinden des Landes { name, key, pop, area }
 * @param {string} text @param {string} cc ISO-Land
 */
export function lauRows(text, cc) {
  const want = POP.lauCc[/** @type {keyof typeof POP.lauCc} */ (cc)] || cc, lines = String(text || '').split(/\r?\n/), head = cells(lines[0] || '');
  const ix = (/** @type {string} */ n) => head.findIndex(h => h.replace(/^﻿/, '') === n), iC = ix('CNTR_CODE'), iN = ix('LAU_NAME'), iI = ix('LAU_ID'), iP = head.findIndex(h => /^POP_\d{4}$/.test(h)), iA = ix('AREA_KM2');
  if (iC < 0 || iN < 0 || iP < 0) return [];
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i] || !lines[i].includes(`,${want},`)) continue;
    const c = cells(lines[i]); if (c[iC] !== want) continue;
    const pop = Math.round(+c[iP]); if (!(pop > 0)) continue; // 0 = fehlt (Island) oder unbewohnt: Wikidata darf füllen
    out.push({ name: c[iN], key: normName(c[iN]), pop, area: iA >= 0 ? +c[iA] || null : null, id: iI >= 0 ? c[iI] || null : null });
  }
  return out;
}

const GR1 = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o' };
/** Griechisch → lateinisch (ELOT-ähnlich), sonst unverändert @param {string} s */
export const translitGreek = (s) => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/ου/g, 'ou').replace(/αυ/g, 'av').replace(/ευ/g, 'ev').replace(/ηυ/g, 'iv').replace(/γγ/g, 'ng').replace(/γκ/g, 'gk')
  .replace(/[α-ως]/g, (c) => /** @type {any} */ (GR1)[c] || c);
/** grober Vergleichsschlüssel für Umschriften (Παραλίμνι = Paralimni, Χλώρακας = Hlorakas, Κελλάκι = Kelaki), ohne „Dimos/Koinotita“ @param {string} s */
export const looseKey = (s) => normName(translitGreek(s)).replace(/^(dimos|koinotita|kinotita|municipality of)\s+/, '').replace(/[^a-z]/g, '').replace(/h/g, '').replace(/y/g, 'i').replace(/(.)\1+/g, '$1');
const GREEK = /[α-ωΑ-Ω]/;

/** Namensvarianten einer Gemeinde: ganz, Teile vor „/“, „|“ und „-“ (zweisprachig), ohne Zusätze in Klammern @param {string} name */
const variants = (name) => { const base = String(name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim(), bare = base.replace(/^(gmina|gm\.|miasto|obec|commune de|municipality of|kommune|kommun)\s+/i, ''); return [...new Set([base, bare, ...base.split(/\s*[/|]\s*/)].map(normName).filter(Boolean))]; }; // Polen: „gmina Sawin“ = LAU „Sawin“

/**
 * Einwohner an die Gemeindeflächen hängen (properties.pop, an Ort und Stelle). Rückgabe { matched, merged, total, pop }.
 * @param {any} fc Gemeindeflächen (grenzen.json) @param {Array<{ name: string, key: string, pop: number, area: number|null, id?: string|null }>} rows @param {string} cc
 */
export function popByName(fc, rows, cc) {
  /** @type {Map<string, Array<{ name: string, key: string, pop: number, area: number|null, id?: string|null }>>} */ const by = new Map();
  for (const r of rows) { if (!by.has(r.key)) by.set(r.key, []); /** @type {any[]} */ (by.get(r.key)).push(r); }
  const rules = /** @type {any} */ (MERGE)[cc]?.rules || [];
  let matched = 0, merged = 0, sum = 0, renamed = 0;
  /** @type {Map<number, any[]>} */ const byLen = new Map(); for (const r of rows) { const n = [...String(r.name).normalize('NFC')].length; (byLen.get(n) || byLen.set(n, []).get(n)).push(r); }
  /** @type {Map<string, any[]>} */ const byLoose = new Map(); for (const r of rows) if (GREEK.test(r.name)) { const k = looseKey(r.name); if (k.length >= 3) (byLoose.get(k) || byLoose.set(k, []).get(k)).push(r); } // Zypern, Griechenland: LAU griechisch, Grenzen lateinisch
  for (const f of fc?.features || []) {
    const p = f.properties || (f.properties = {}), area = geomAreaKm2(f.geometry); delete p.lau;
    let best = null, ratio = Infinity;
    for (const k of variants(p.name)) for (const r of by.get(k) || []) { const q = r.area && area ? Math.max(r.area, area) / Math.max(1e-6, Math.min(r.area, area)) : 1; if (q < ratio) { ratio = q; best = r; } }
    if (best && ratio <= POP.maxAreaRatio) { p.pop = best.pop; if (best.id) p.lau = best.id; matched++; sum += best.pop;
      if (best.name && best.name !== p.name && !/[^\x00-\x7f]/.test(p.name) && /[^\x00-\x7f]/.test(best.name) && normName(best.name) === normName(p.name)) { p.name = best.name; renamed++; } continue; } // „Zilina“ → „Žilina“
    // zusammengelegte Stadt (Tokio, London, Budapest …): Summe der Teile laut MERGE (Namensliste oder LAU-Muster lauRe)
    const rule = rules.find((/** @type {any} */ x) => normName(x.name) === normName(p.name) && (Array.isArray(x.members) || x.lauRe));
    if (rule?.lauRe) { const parts = rows.filter(r => rule.lauRe.test(r.key)); if (parts.length >= 2) { p.pop = parts.reduce((a, x) => a + x.pop, 0); merged++; sum += p.pop; continue; } }
    else if (rule) { const parts = rule.members.map((/** @type {string} */ m) => (by.get(normName(m)) || [])[0]).filter(Boolean); if (parts.length >= rule.members.length * 0.8) { p.pop = parts.reduce((/** @type {number} */ a, /** @type {any} */ x) => a + x.pop, 0); merged++; sum += p.pop; continue; } }
    if (byLoose.size) { let lb = null, lq = Infinity; for (const r of byLoose.get(looseKey(p.name)) || []) { const q = r.area && area ? Math.max(r.area, area) / Math.max(1e-6, Math.min(r.area, area)) : 1; if (q < lq) { lq = q; lb = r; } }
      if (lb && lq <= POP.maxAreaRatio) { p.pop = lb.pop; if (lb.id) p.lau = lb.id; matched++; sum += lb.pop; continue; } } // Name bleibt lateinisch
    // kaputter Name aus den OSM-Grenzen (Tschechien, Slowakei, Slowenien, Ungarn: „Hradec Kr8lovr“ = Hradec Králové): gleiche Länge, gleiche
    // ASCII-Zeichen, Sonderzeichen der LAU als Platzhalter → Einwohner und richtiger Name
    const wc = wildcardMatch(p.name, byLen, area);
    if (wc) { p.pop = wc.pop; if (wc.id) p.lau = wc.id; if (wc.name !== p.name) { p.name = wc.name; renamed++; } matched++; sum += wc.pop; continue; }
    p.pop = null; // kein Treffer: alte Zahl nicht stehen lassen (sonst überspringt der Wikidata-Schritt die Gemeinde mit veraltetem Wert)
  }
  return { matched, merged, total: fc?.features?.length || 0, pop: sum, renamed };
}

/**
 * LAU-Zeile zu einem kaputt kodierten Namen: gleiche Länge, jedes ASCII-Zeichen der LAU steht auch im Namen (ohne Groß/klein), jedes Zeichen mit
 * Akzent ist Platzhalter (mindestens eins), Fläche wie bei popByName; bei mehreren die passendste Fläche. null ohne eindeutigen Treffer.
 * @param {string} name @param {Map<number, any[]>} byLen @param {number|null} area
 */
export function wildcardMatch(name, byLen, area) {
  const a = [...String(name || '').normalize('NFC')]; if (a.length < 3) return null;
  let best = null, ratio = Infinity;
  for (const r of byLen.get(a.length) || []) {
    const b = [...String(r.name).normalize('NFC')]; let wild = 0, ok = true;
    for (let i = 0; i < b.length && ok; i++) { if (/[\x00-\x7f]/.test(b[i])) ok = b[i].toLowerCase() === a[i].toLowerCase(); else wild++; }
    if (!ok || !wild || wild * 2 > b.length) continue; // höchstens die Hälfte Platzhalter (griechische LAU-Namen passen sonst auf jeden gleich langen Namen)
    const q = r.area && area ? Math.max(r.area, area) / Math.max(1e-6, Math.min(r.area, area)) : 1; if (q < ratio) { ratio = q; best = r; }
  }
  return best && ratio <= POP.maxAreaRatio ? best : null;
}

/** SPARQL für Wikidata: Gemeinden der Klassen mit Einwohnerzahl und Lage */
export const wdQuery = (/** @type {readonly string[]} */ classes) => `SELECT ?i (MAX(?p) AS ?pop) (SAMPLE(?c) AS ?coord) WHERE { VALUES ?k { ${classes.map(q => `wd:${q}`).join(' ')} } ?i wdt:P31 ?k; wdt:P1082 ?p; wdt:P625 ?c. FILTER NOT EXISTS { ?i wdt:P576 [] } } GROUP BY ?i`;

/**
 * Wikidata-Antwort → Einwohner je Gemeindefläche (Lage der Gemeinde in der Fläche, Summe), properties.pop an Ort und Stelle.
 * @param {any} fc @param {any} json SPARQL-JSON
 */
export function popByPoints(fc, json, { onlyMissing = false } = {}) {
  // onlyMissing: nur Gemeinden ohne Einwohnerzahl aus dem LAU-Schritt (Punkte in schon versorgten Gemeinden zählen nicht, sonst doppelt)
  const idx = buildMunicipalityIndex(fc), sums = new Map(), have = new Set(onlyMissing ? (fc?.features || []).filter((/** @type {any} */ f) => f.properties?.pop > 0).map((/** @type {any} */ f) => f.properties.ags) : []); let points = 0, inside = 0;
  for (const b of json?.results?.bindings || []) {
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b?.coord?.value || ''), pop = Math.round(+b?.pop?.value); if (!m || !(pop > 0)) continue;
    points++; const hit = assignMunicipality(idx, +m[2], +m[1]); if (!hit?.ags || have.has(hit.ags)) continue;
    inside++; sums.set(hit.ags, (sums.get(hit.ags) || 0) + pop);
  }
  let matched = 0, sum = 0;
  for (const f of fc?.features || []) { if (have.has(f.properties?.ags)) continue; const v = sums.get(f.properties?.ags); if (v) { f.properties.pop = v; matched++; sum += v; } else if (f.properties) f.properties.pop = null; }
  return { matched, merged: 0, total: fc?.features?.length || 0, pop: sum, points, inside };
}

/**
 * Kreisschlüssel je Gemeinde (properties.kreis, Polen: die ersten vier Ziffern des TERC) aus Wikidata-Punkten: Mehrheit der Punkte in der Fläche.
 * @param {any} fc @param {any} json SPARQL-Antwort mit ?t (TERC) und ?c (Lage)
 */
export function kreisByPoints(fc, json) {
  const idx = buildMunicipalityIndex(fc), votes = new Map(); let points = 0;
  for (const b of json?.results?.bindings || []) {
    const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b?.c?.value || ''), t = String(b?.t?.value || ''); if (!m || !/^(0[2468]|1[02468]|2[02468]|3[02])\d{5}$/.test(t)) continue; // nur TERC mit gültiger Woiwodschaft
    const hit = assignMunicipality(idx, +m[2], +m[1]); if (!hit?.ags) continue; points++;
    const k = t.slice(0, 4), v = votes.get(hit.ags) || votes.set(hit.ags, new Map()).get(hit.ags); v.set(k, (v.get(k) || 0) + 1);
  }
  let set = 0;
  for (const f of fc?.features || []) { const p = f.properties || (f.properties = {}), v = votes.get(p.ags); delete p.kreis; if (v) { p.kreis = [...v].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0]; set++; } }
  return { set, points, total: fc?.features?.length || 0 };
}
