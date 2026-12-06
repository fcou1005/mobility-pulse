// Veranstaltungs-Scanner (6.12.2026): Termine großer Orte ohne gepflegte Programmseite selbst finden – in Deutschland und in allen Ländern.
// Orte: Wikidata (CC0), Bauwerke mit Kapazität ≥ 5.000 Plätzen im Land (P17), je Land die Landessprache für den Namen. Termine: die eigene Webseite
// des Orts (Wikidata P856) – erst die Startseite, dann bis zu zwei Unterseiten, deren Link nach Programm aussieht („events“, „agenda“,
// „programma“, „calendrier“, „kalender“ …). Gelesen wird nur, was sprachunabhängig ist: schema.org-Events (JSON-LD), ICS-Kalender und
// <time datetime>-Angaben in Terminkarten (nicht bei Stadien: Vereinsseiten listen Auswärtsspiele). robots.txt wird beachtet, kein Konto, kein Schlüssel.
// Je Lauf höchstens SCAN.perRun Orte und SCAN.budgetMs, je Ort mit Terminen alle SCAN.refreshH Stunden, ohne Termine alle SCAN.retryEmptyDays Tage.
import { htmlTree, jsonLdEvents, icsEvents, textOf, berlinUtc, VENUES, wikidataVenueQuery } from './pulse-context.js';
import { dayOf } from './pulse-track.js';
import { textDateEvents } from './pulse-venue-dates.js';

export const SCAN = Object.freeze({ perRun: 4, perRunDE: 4, budgetMs: 8000, budgetMsDE: 8000, timeoutMs: 6000, refreshH: 24, retryEmptyDays: 3, rediscoverDays: 7, maxLinks: 2, maxBytes: 2e6, maxItems: 300, venueRetryH: 6 });

/** Land (ISO 3166-1 alpha-2) → Wikidata-Objekt des Staats (P17) */
export const VENUE_QID = Object.freeze({
  DE: 'Q183', AT: 'Q40', BE: 'Q31', BG: 'Q219', BA: 'Q225', CH: 'Q39', CY: 'Q229', CZ: 'Q213', DK: 'Q35', EE: 'Q191', ES: 'Q29', FI: 'Q33', FR: 'Q142',
  GB: 'Q145', GR: 'Q41', HR: 'Q224', HU: 'Q28', IE: 'Q27', IS: 'Q189', IT: 'Q38', LI: 'Q347', LT: 'Q37', LU: 'Q32', LV: 'Q211', MT: 'Q233', NL: 'Q55',
  NO: 'Q20', PL: 'Q36', PT: 'Q45', RO: 'Q218', RS: 'Q403', SE: 'Q34', SI: 'Q215', SK: 'Q214', TR: 'Q43', UA: 'Q212', JP: 'Q17',
});
/** Sprachen für den Ortsnamen (erste vorhandene gewinnt, danach Englisch und Deutsch) */
export const VENUE_LANGS = Object.freeze({
  AT: ['de'], BE: ['nl', 'fr'], BG: ['bg'], BA: ['bs', 'hr', 'sr'], CH: ['de', 'fr', 'it'], CY: ['el'], CZ: ['cs'], DK: ['da'], EE: ['et'], ES: ['es'], FI: ['fi'],
  FR: ['fr'], GB: ['en'], GR: ['el'], HR: ['hr'], HU: ['hu'], IE: ['en'], IS: ['is'], IT: ['it'], LI: ['de'], LT: ['lt'], LU: ['fr', 'lb'], LV: ['lv'], MT: ['en', 'mt'],
  NL: ['nl'], NO: ['nb', 'no'], PL: ['pl'], PT: ['pt'], RO: ['ro'], RS: ['sr'], SE: ['sv'], SI: ['sl'], SK: ['sk'], TR: ['tr'], UA: ['uk'], JP: ['ja'],
});
/** SPARQL für die Orte eines Lands; Deutschland unverändert wie bisher (lib/pulse-context.js wikidataVenueQuery) */
export function venueQuery(cc = 'DE', minCap = VENUES.minCap) {
  if (cc === 'DE' || !VENUE_QID[cc]) return wikidataVenueQuery(minCap);
  const langs = [...new Set([...(VENUE_LANGS[cc] || []), 'en', 'de'])];
  return `SELECT ?i ?l ?c ?p ?w ?addr (GROUP_CONCAT(DISTINCT ?tl; separator="|") AS ?types) WHERE {
 ?i wdt:P17 wd:${VENUE_QID[cc]}; wdt:P1083 ?c; wdt:P625 ?p. FILTER(?c >= ${+minCap})
 OPTIONAL { ?i wdt:P856 ?w } OPTIONAL { ?i wdt:P6375 ?addr }
 OPTIONAL { ?i wdt:P31 ?t. ?t rdfs:label ?tl FILTER(lang(?tl)="de") }
${langs.map((g, k) => ` OPTIONAL { ?i rdfs:label ?l${k} FILTER(lang(?l${k})="${g}") }`).join('\n')}
 BIND(COALESCE(${langs.map((_, k) => `?l${k}`).join(', ')}) AS ?l)
 FILTER NOT EXISTS { ?i wdt:P576 ?end }
} GROUP BY ?i ?l ?c ?p ?w ?addr`;
}

const walk = (n, f) => { if (typeof n === 'string') return; f(n); for (const c of n.children) walk(c, f); };
const abs = (u, base) => { try { const x = new URL(String(u).replace(/^webcal:/i, 'https:'), base); return /^https?:$/.test(x.protocol) ? x.href.replace(/#.*$/, '') : null; } catch { return null; } };
const site = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2).join('.'); } catch { return ''; } };
// Programm-Unterseiten in vielen Sprachen (Pfad zählt doppelt, Linktext einfach); Tickets-Shops, Anmeldung, Presse und Dateien nicht
export const AGENDA_RE = /(^|[^a-z])(events?|evenementen|evenemang|evenements?|événements?|eventi|eventos|agenda|programm?e?|programma|programa|programmation|calendar|calendrier|calendario|kalender|kalendarz|kalendář|veranstaltungen|spielplan|konzerte|concerts?|concerten|concerti|conciertos|shows?|whats-?on|what-s-on|fixtures|schedule|arrangementer|tapahtumat|wydarzenia|akce|rendezvények|esemenyek|etkinlikler|wydarzenia)([^a-z]|$)|イベント|スケジュール|公演/i;
const AGENDA_NO = /login|signin|account|cart|warenkorb|presse|press|news|nieuws|actualit|jobs|karriere|career|datenschutz|privacy|impressum|cookie|\.(pdf|jpe?g|png|gif|zip|docx?|ics)(\?|$)|^webcal:/i;
/** Links auf Programm-Unterseiten derselben Seite, beste zuerst (höchstens 6) */
export function agendaLinks(tree, baseUrl) {
  const home = site(baseUrl), score = new Map();
  walk(tree, (a) => {
    if (a.tag !== 'a' || !a.attrs.href) return;
    const u = abs(a.attrs.href, baseUrl); if (!u || site(u) !== home || u === abs(baseUrl, baseUrl) || AGENDA_NO.test(u)) return;
    let path = ''; try { path = decodeURIComponent(new URL(u).pathname); } catch { return; }
    const s = (AGENDA_RE.test(path) ? 2 : 0) + (AGENDA_RE.test(textOf(a).slice(0, 60)) ? 1 : 0) - Math.max(0, path.split('/').filter(Boolean).length - 2) * 0.5; // flache Pfade vor tiefen (Einzeltermin)
    if (s > 0) score.set(u, Math.max(score.get(u) ?? -9, s));
  });
  return [...score].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).slice(0, 6).map(x => x[0]);
}
/** ICS-Kalender, auf die die Seite verweist (Link mit .ics, webcal: oder type text/calendar) */
export function calLinks(tree, baseUrl) {
  const out = new Set();
  walk(tree, (n) => { if ((n.tag !== 'a' && n.tag !== 'link') || !n.attrs.href) return; if (/\.ics(\?|$)|^webcal:/i.test(n.attrs.href) || /text\/calendar/i.test(n.attrs.type || '')) { const u = abs(n.attrs.href, baseUrl); if (u && !/\/private[-_]/i.test(u)) out.add(u); } }); // geheime Kalender-Adressen (Google „private-…“) nicht
  return [...out].slice(0, 3);
}
const SKIP_NAME = /^(tickets?|more|plus|meer|mehr|infos?|details?|buy|kaufen|koop|acheter|comprar|biglietti|read more|lees meer|en savoir plus|weiterlesen|mehr erfahren|book now|jetzt buchen)$/i;
/** Terminkarten mit <time datetime="YYYY-MM-DD[THH:MM]">: künftige Tage bis maxDay, Name aus Überschrift oder Link im Block */
export function timeEvents(tree, baseUrl, { today, maxDay }) {
  const out = [], seen = new Set();
  walk(tree, (n) => {
    if (n.tag !== 'time') return;
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(n.attrs.datetime || '').trim()); if (!m || m[1] < today || m[1] > maxDay) return;
    let el = n.parent, name = '', url = null;
    for (let i = 0; i < 5 && el && el.tag !== '#root'; i++, el = el.parent) {
      if (textOf(el).length > 600) break;
      const f = /** @type {{ h: any, a: any }} */ ({ h: null, a: null }); walk(el, (x) => { if (!f.h && /^h[1-5]$/.test(x.tag)) f.h = x; if (!f.a && x.tag === 'a' && x.attrs.href) f.a = x; });
      const cand = [f.h, f.a].map(x => (x ? textOf(x) : '')).find(s => s.length >= 3 && !SKIP_NAME.test(s));
      if (cand) { name = cand; url = f.a ? abs(f.a.attrs.href, baseUrl) : null; break; }
    }
    name = name.replace(/\s+/g, ' ').trim(); if (name.length < 3) return;
    const start = m[2] ? `${m[1]}T${m[2]}:${m[3]}` : m[1], k = `${name}|${start}`; if (seen.has(k)) return; seen.add(k);
    out.push({ name: name.slice(0, 140), start, place: '', url: url || baseUrl, type: null });
  });
  return out;
}
/** Seite → Termine (schema.org zuerst, bei Stadien Spiele nur mit Ortsangabe; sonst <time>-Karten, sonst Datum als Text – beides nicht bei Stadien) und Verweise für den nächsten Schritt */
export function pageItems(body, baseUrl, { today, stadium = false, maxDay = null }) {
  const tree = htmlTree(String(body || '').slice(0, SCAN.maxBytes)), last = maxDay || dayOf(Date.parse(`${today}T12:00:00Z`) + VENUES.aheadDays * 86400e3);
  const safe = (f) => { try { return f(); } catch { return []; } }; // sehr tief verschachtelte Seiten (offene Tags): Rekursion zu tief → als leer
  const ld = safe(() => jsonLdEvents(tree)).map(e => ({ ...e, name: plain(e.name), place: plain(e.place) })).filter(e => e.start.slice(0, 10) >= today && e.start.slice(0, 10) <= last && !(stadium && !e.place && /Sports/i.test(e.type))).map(e => ({ ...e, url: (e.url && abs(e.url, baseUrl)) || baseUrl }));
  const te = ld.length || stadium ? [] : safe(() => timeEvents(tree, baseUrl, { today, maxDay: last })), tx = ld.length || te.length || stadium ? [] : safe(() => textDateEvents(tree, baseUrl, { today, maxDay: last }));
  const items = ld.length ? ld : te.length ? te : tx; // schema.org, sonst <time>-Karten, sonst Karten mit Datum als Text (lib/pulse-venue-dates.js)
  return { items: items.slice(0, SCAN.maxItems), how: ld.length ? 'ld' : te.length ? 'zeit' : tx.length ? 'text' : null, links: safe(() => agendaLinks(tree, baseUrl)), ics: safe(() => calLinks(tree, baseUrl)) };
}
/** Kalender → Termine; bei Stadien nur mit Ortsangabe (Vereinskalender führen Auswärtsspiele: Wankdorf 6.12.2026 „Servette – YB“) */
export const icsItems = (text, today, stadium = false) => icsEvents(text).filter(e => String(e.start).slice(0, 10) >= today && (!stadium || e.place)).map(e => ({ name: plain(e.name), start: e.utc ? `${e.start}Z` : e.start, place: plain(e.place), url: e.url || null, type: null })).slice(0, SCAN.maxItems);
// Text aus JSON-LD und ICS kann HTML-Entitäten enthalten („Karol G &#8211; …“)
const plain = (s) => (s ? textOf(htmlTree(String(s))) : '');

// Gehört ein Termin zu diesem Ort? Nur dann nicht, wenn der Ortsname des Termins zu einem anderen bekannten Ort passt (Auswärtsspiel, Schwesterhalle)
const GENERIC = new Set(['stadion', 'stadium', 'stade', 'estadio', 'stadio', 'arena', 'hall', 'halle', 'hala', 'dome', 'centre', 'center', 'park', 'theatre', 'theater', 'teatro', 'sport', 'sports', 'municipal', 'national', 'city', 'club', 'football', 'fussball', 'ground', 'grounds', 'the', 'and', 'des', 'del', 'della', 'der', 'die', 'das', 'von', 'van', 'het', 'les', 'los', 'las', 'auditorium', 'palais', 'palacio', 'palazzo', 'complex', 'complexe', 'olimpico']);
const toks = (s) => new Set(String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9぀-ヿ一-鿿]+/).filter(w => w.length >= 4 && !GENERIC.has(w)));
export function placeIndex(venues) { const ix = new Map(); for (const v of venues || []) for (const w of toks(v.name)) { let s = ix.get(w); if (!s) ix.set(w, s = new Set()); s.add(v.id); } return ix; }
export function placeOk(place, v, ix) {
  const p = toks(place); if (!p.size) return true;
  const mine = toks(v.name); for (const w of p) if (mine.has(w)) return true;
  for (const w of p) for (const id of ix?.get(w) || []) if (id !== v.id) return false;
  return true;
}
/** Termine → Zeilen wie lib/pulse-context.js calendarRows: [id, name, Beginn UTC ms, Ort-ID, Art, null, url, ohneZeit (0 mit Uhrzeit, 2 ohne)] */
export function autoRows(items, v, srcId, { now, ix = null }) {
  const out = [], seen = new Set(), until = now + VENUES.aheadDays * 86400e3, from = berlinUtc(dayOf(now), 0, 0);
  for (const it of items || []) {
    if (!it?.name || (it.place && !placeOk(it.place, v, ix))) continue;
    const st = String(it.start || ''), allDay = st.length === 10; if (!/^\d{4}-\d{2}-\d{2}/.test(st)) continue;
    const t = allDay ? berlinUtc(st, 0, 0) : /(Z|[+-]\d{2}:?\d{2})$/.test(st) ? Date.parse(st.length === 17 ? `${st.slice(0, 16)}:00Z` : st) : berlinUtc(st.slice(0, 10), +st.slice(11, 13), +st.slice(14, 16));
    if (!Number.isFinite(t) || t < from || t > until) continue;
    const key = `${t}|${it.name}`; if (seen.has(key)) continue; seen.add(key);
    out.push([`${srcId}|${t}|${v.id}`, String(it.name).slice(0, 140), t, v.id, it.type && it.type !== 'Event' ? String(it.type).replace(/Event$/, '') : null, null, it.url || v.web, allDay ? 2 : 0]);
  }
  return out.sort((a, b) => a[2] - b[2]);
}
/** Orte, die dran sind: mit Webseite, in Gemeinden mit Sharing-Daten, ohne gepflegten Kalender; nie gelesene zuerst, dann die ältesten, große vor kleinen */
export function dueVenues(venues, state, { now, munis = null, skip = new Set() }) {
  return (venues || []).filter(v => v.web && v.ags && (!munis || munis.has(v.ags)) && !skip.has(v.id) && v.cap >= VENUES.modelMinCap).filter(v => {
    const s = state?.[v.id]; if (!s?.at) return true;
    return now - s.at >= (s.n > 0 ? SCAN.refreshH * 3600e3 : SCAN.retryEmptyDays * 86400e3);
  }).sort((a, b) => (state?.[a.id]?.at || 0) - (state?.[b.id]?.at || 0) || b.cap - a.cap || a.id.localeCompare(b.id));
}
/**
 * Einen Ort lesen. io: { fetchText(url, accept) → { ok, status, text }, allowed(url) → bool, left() → ms Restbudget, now, ix }.
 * Rückgabe { state: { at, url?, how?, n, foundAt?, err? }, rows, read? } – state.url merkt sich die Seite mit Terminen für die nächsten Läufe.
 */
export async function scanVenue(v, prev, io) {
  const { now } = io, today = dayOf(now), stadium = /stadion|stadium/i.test(v.types || ''), errs = [];
  const read = async (url, ics = false) => {
    if (io.left() <= 0) { errs.push('Zeit'); return null; }
    if (!(await io.allowed(url))) { errs.push('robots.txt'); return null; }
    try { const r = await io.fetchText(url, ics ? 'text/calendar' : 'text/html'); if (!r?.ok) { errs.push(`HTTP ${r?.status ?? '–'}`); return null; } return String(r.text || ''); } catch (e) { errs.push(String(e?.message || e).slice(0, 40)); return null; }
  };
  const done = (items, url, how) => { const rows = autoRows(items, v, `auto:${v.id}`, { now, ix: io.ix }); return rows.length ? { state: { at: now, url, how, n: rows.length, foundAt: prev?.url === url && prev?.foundAt ? prev.foundAt : now }, rows, items: items.filter(it => it?.name && (!it.place || placeOk(it.place, v, io.ix))) } : null; };
  const viaIcs = async (list) => { for (const u of list.slice(0, 1)) { const b = await read(u, true); if (b != null) { const got = done(icsItems(b, today, stadium), u, 'ics'); if (got) return got; } } return null; };
  // bekannte Seite mit Terminen (bis zur nächsten Suche nach SCAN.rediscoverDays Tagen)
  if (prev?.url && prev.n > 0 && now - (prev.foundAt || 0) < SCAN.rediscoverDays * 86400e3 && !/\/private[-_]/i.test(prev.url)) {
    const b = await read(prev.url, prev.how === 'ics');
    if (b != null) { const got = prev.how === 'ics' ? done(icsItems(b, today, stadium), prev.url, 'ics') : (() => { const P = pageItems(b, prev.url, { today, stadium }); return done(P.items, prev.url, P.how); })(); if (got) return got; }
  }
  const home = await read(v.web);
  if (home == null) return { state: { at: now, n: 0, err: errs[0] || 'Abruf fehlgeschlagen' }, rows: [] };
  const P = pageItems(home, v.web, { today, stadium });
  let got = done(P.items, v.web, P.how) || await viaIcs(P.ics); if (got) return got;
  for (const u of P.links.slice(0, SCAN.maxLinks)) {
    const b = await read(u); if (b == null) continue;
    const Q = pageItems(b, u, { today, stadium }); got = done(Q.items, u, Q.how) || await viaIcs(Q.ics); if (got) return got;
  }
  // read: Startseite gelesen, aber keine Termine – frühere Termine dieses Orts gelten dann nicht mehr (Sammler ersetzt sie durch nichts)
  return { state: { at: now, n: 0, err: errs.length ? [...new Set(errs)].join(', ').slice(0, 80) : P.links.length ? 'Programmseite ohne lesbare Termine' : 'keine Programmseite gefunden' }, rows: [], read: true };
}

// Workflow „Termine“ (6.12.2026 abends, scripts/termine.mjs): Orte, deren Programmseite der Sammler nicht lesen kann (meist per JavaScript geladen),
// einmal je Woche mit Chromium darstellen und dieselben Regeln anwenden; Ergebnis in termine.json → orte[Land].venues[Ort] = { at, url, how, n, items }.
// Die Zeiten bleiben als Ortszeit-Text (items), der Länderlauf rechnet sie in seiner Zeitzone um (wfRows).
export const WF = Object.freeze({ maxItems: 80, perLand: 60, refreshH: 12, renderMs: 25e3 });
/**
 * Orte für die Darstellung: der Sammler hat sie gelesen und nichts gefunden (nicht wegen robots.txt), älteste zuerst, große vor kleinen.
 * @param {Record<string, any>} docs Land → veranstaltungen.json @param {Record<string, any>} prevOrte termine.json orte des letzten Laufs
 */
export function wfCandidates(docs, prevOrte = {}) {
  const out = [];
  for (const [cc, d] of Object.entries(docs || {})) {
    const auto = d?.auto || {}, prev = prevOrte?.[cc]?.venues || {};
    const list = (d?.venues || []).filter(v => v.web && v.cap >= VENUES.modelMinCap && auto[v.id] && !(auto[v.id].n > 0) && !/robots/i.test(auto[v.id].err || ''))
      .sort((a, b) => (prev[a.id]?.at || 0) - (prev[b.id]?.at || 0) || b.cap - a.cap || a.id.localeCompare(b.id)).slice(0, WF.perLand);
    for (const v of list) out.push({ cc, v, prev: prev[v.id] || null, ix: d.__ix || (d.__ix = placeIndex(d.venues)) });
  }
  // abwechselnd je Land, damit ein knappes Zeitbudget nicht nur das erste Land liest
  const by = new Map(); for (const x of out) { if (!by.has(x.cc)) by.set(x.cc, []); by.get(x.cc).push(x); }
  const lanes = [...by.values()], mixed = []; for (let i = 0; lanes.some(l => l[i]); i++) for (const l of lanes) if (l[i]) mixed.push(l[i]);
  return mixed;
}
/** Ergebnis aus termine.json → Zeilen im Länderlauf; Orte, bei denen der eigene Scanner Termine findet, nicht doppelt @param {Record<string, any>} wfVenues orte[LAND].venues */
export function wfRows(wfVenues, venues, auto, { now, ix = null }) {
  const byId = new Map((venues || []).map(v => [v.id, v])), rows = [];
  for (const [vid, s] of Object.entries(wfVenues || {})) {
    const v = byId.get(vid); if (!v || auto?.[vid]?.n > 0 || !Array.isArray(s?.items) || !s.items.length) continue;
    rows.push(...autoRows(s.items, v, `wf:${vid}`, { now, ix }).map(r => (r[6] === v.web && s.url ? Object.assign(r, { 6: s.url }) : r)));
  }
  return rows;
}
