// Lizenz-Assistent (12.12.2026, R-4, F25): Welche Quellen darf ich für welchen Zweck nutzen, und wie nenne ich sie? Grundlage ist die Einstufung
// der kommerziellen Nutzung je Quelle (commercialUse, Marktauftritt M2). Keine Rechtsberatung: maßgeblich bleiben die Bedingungen der Quelle.
import { commercialUse, normalizeLicense } from './pulse-core-base.js';

/** Zwecke: intern auswerten (nicht kommerziell), veröffentlichen (nicht kommerziell), kommerziell (Kundenbericht, Beratung, Produkt) */
export const LZ_PURPOSES = Object.freeze(['intern', 'oeffentlich', 'kommerziell']);
// Lizenzen ohne Pflicht zur Namensnennung
const NO_ATTR = /^(CC0-1\.0|dl-de\/zero-2-0)$/;

/**
 * Urteil je Quelle für einen Zweck: ok (erlaubt), nein, fragen (Bedingungen ungeklärt oder nur mit Vertrag).
 * @param {{ k: string, uses?: string[] }} cu @param {string} purpose
 * @returns {'ok'|'nein'|'fragen'}
 */
export function verdictFor(cu, purpose) {
  if (cu.uses) return cu.uses.includes(purpose) ? 'ok' : cu.k === 'ungeklaert' || !cu.uses.length ? 'fragen' : 'nein';
  if (cu.k === 'ja') return 'ok';
  if (cu.k === 'nein') return purpose === 'kommerziell' ? 'nein' : 'ok';
  return 'fragen';
}

/**
 * Quellen nach Urteil, je Anbieter und Lizenz zusammengefasst, dazu die Namensnennung für die erlaubten.
 * groups: [{ urteil, operator, licence, url, why, n, attr, nc, sa, feeds (bis 40 Feed-Adressen) }]; attribution: Zeilen „Anbieter: Lizenz“ (ohne CC0/dl-de/zero);
 * shareAlike: eine erlaubte Quelle verlangt Weitergabe unter gleichen Bedingungen (CC BY-SA, ODbL); nc: eine erlaubte ist nur nicht kommerziell nutzbar.
 * @param {any[]} recs latest.sources @param {string} purpose
 */
export function licenceAdvice(recs, purpose) {
  /** @type {Map<string, any>} */ const by = new Map();
  for (const r of recs || []) {
    const cu = commercialUse(r.licenseId || r.license, r.licenseUrl, r.url), urteil = verdictFor(cu, purpose);
    const n = normalizeLicense(r.licenseId || r.license, r.licenseUrl), mb = !r.licenseId && !r.license && !r.licenseUrl && /MobiData/.test(cu.why);
    const licence = mb ? 'dl-de/by-2-0' : n.id || (r.licenseUrl || r.license ? String(r.licenseUrl || r.license).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : null);
    const op = r.operator || r.name || r.id, k = `${urteil}|${op}|${licence}`;
    const g = by.get(k) || { urteil, operator: op, licence, url: n.url || cu.src || null, why: cu.why, n: 0, attr: r.attribution || op, nc: cu.k === 'nein', sa: /^CC-BY-SA-|^ODbL-1\.0$/.test(licence || ''), feeds: /** @type {string[]} */ ([]) };
    g.n++; if (r.url && !g.feeds.includes(r.url) && g.feeds.length < 40) g.feeds.push(r.url); by.set(k, g);
  }
  const groups = [...by.values()].sort((a, b) => b.n - a.n || String(a.operator).localeCompare(String(b.operator), 'de'));
  const ok = groups.filter(g => g.urteil === 'ok'), lines = new Map();
  for (const g of ok) if (!NO_ATTR.test(g.licence || '')) lines.set(`${g.attr}|${g.licence}`, `${g.attr}${g.licence ? ` (${g.licence})` : ''}`);
  return { purpose, groups, attribution: [...lines.values()].sort((a, b) => a.localeCompare(b, 'de')), shareAlike: purpose !== 'intern' && ok.some(g => g.sa), nc: ok.some(g => g.nc),
    count: { ok: ok.reduce((a, g) => a + g.n, 0), nein: groups.filter(g => g.urteil === 'nein').reduce((a, g) => a + g.n, 0), fragen: groups.filter(g => g.urteil === 'fragen').reduce((a, g) => a + g.n, 0) } };
}

const RANK = { ok: 2, fragen: 1, nein: 0 };
/**
 * Bestes Urteil je Gemeinde und Anbieter unter dessen Quellen (ohne Dubletten und stillgelegte): Map Gemeinde → Map Anbieter → ok | fragen | nein.
 * @param {any[]} recs @param {string} purpose @param {{ ags?: string|null }} [o] @returns {Map<string, Map<string, string>>}
 */
export function bestVerdicts(recs, purpose, { ags = null } = {}) {
  const best = new Map();
  for (const r of recs || []) {
    if (!r.operator || ['duplicate', 'retired'].includes(r.status)) continue;
    const v = verdictFor(commercialUse(r.licenseId || r.license, r.licenseUrl, r.url), purpose);
    for (const g of r.municipalities || []) { if (ags && g !== ags) continue; const m = best.get(g) || new Map(), cur = m.get(r.operator); if (cur == null || RANK[v] > RANK[/** @type {'ok'} */ (cur)]) m.set(r.operator, v); best.set(g, m); }
  }
  return best;
}
/**
 * Fahrzeuge nach Urteil (12.12.2026, S-1): je Gemeinde und Anbieter zählt der Bestand (latest.municipalities[AGS].operators[Anbieter].total);
 * das Urteil ist das beste unter den Quellen dieses Anbieters, die die Gemeinde abdecken (ein Spiegel mit offener Lizenz macht die Daten nutzbar,
 * auch wenn der Direktfeed sie nicht freigibt). Ohne Quelle für die Gemeinde: fragen. ags = null → alle Gemeinden.
 * @param {any[]} recs latest.sources @param {Record<string, any>} munis latest.municipalities @param {string} purpose @param {{ ags?: string|null }} [o]
 * @returns {{ ok: number, fragen: number, nein: number, total: number, byOp: Array<{ operator: string, urteil: string, n: number }> }}
 */
export function vehicleCoverage(recs, munis, purpose, { ags = null } = {}) {
  const best = bestVerdicts(recs, purpose, { ags });
  const out = { ok: 0, fragen: 0, nein: 0, total: 0 }, byOp = new Map();
  for (const [g, m] of Object.entries(munis || {})) {
    if (ags && g !== ags) continue;
    for (const [op, x] of Object.entries(m?.operators || {})) {
      const n = x?.total || 0; if (!n) continue; const u = /** @type {'ok'|'fragen'|'nein'} */ (best.get(g)?.get(op) || 'fragen');
      out[u] += n; out.total += n; const k = `${op}|${u}`; byOp.set(k, (byOp.get(k) || 0) + n);
    }
  }
  return { ...out, byOp: [...byOp].map(([k, n]) => ({ operator: k.split('|')[0], urteil: k.split('|')[1], n })).sort((a, b) => b.n - a.n) };
}

/**
 * Anfrage-Text für eine Lizenz (12.12.2026, S-2): an einen Anbieter, dessen Feed keine Lizenz nennt oder eigene Bedingungen hat. Nur Text zum
 * Kopieren – die Seite verschickt nichts. lang: de | en. feeds: Feed-Adressen; purpose: Zweck wie im Assistenten.
 * @param {{ operator: string, feeds: string[], why?: string, purpose: string, lang?: string, site?: string }} o
 */
export function requestText({ operator, feeds: all, why = '', purpose, lang = 'de', site = 'https://fcou1005.github.io/mobility-pulse/' }) {
  // eigene Feeds des Anbieters vor Kopien in Verzeichnissen (CityBikes, MobiData BW, MOBIDROM NRW): die Anfrage gilt dem Anbieter
  const own = all.filter(u => !/citybik\.es|mobidata-bw\.de|mobilitaetsdaten\.nrw|mobidrom/i.test(u)), feeds = own.length ? own : all;
  const list = feeds.slice(0, 5).map(u => `- ${u}`).join('\n') + (feeds.length > 5 ? `\n- … (${feeds.length - 5} more)` : '');
  if (lang === 'en') {
    const use = { intern: 'internal, non-commercial analysis', oeffentlich: 'non-commercial publication of aggregated figures (per municipality and day, no vehicle IDs)', kommerziell: 'commercial use of aggregated figures (e.g. reports for cities and operators; per municipality and day, no vehicle IDs)' }[purpose] || purpose;
    return `Subject: Licence for your public GBFS feed (${operator})\n\nHello,\n\nI analyse publicly reachable GBFS feeds of shared mobility operators (Mobility Pulse, ${site}). Your feed${feeds.length > 1 ? 's' : ''}\n${list}\n${why === 'ohne Angabe' || !why ? 'state no licence' : 'refer to your own terms'}. I would like to use the data for: ${use}.\n\nMay I use the data for this purpose, and under which licence (for example CC BY 4.0 or ODbL)? I will gladly credit you as the source.\n\nKind regards\n[Name]`;
  }
  const use = { intern: 'interne, nicht kommerzielle Auswertung', oeffentlich: 'nicht kommerzielle Veröffentlichung zusammengefasster Zahlen (je Gemeinde und Tag, ohne Fahrzeugkennungen)', kommerziell: 'kommerzielle Nutzung zusammengefasster Zahlen (z. B. Berichte für Städte und Betreiber; je Gemeinde und Tag, ohne Fahrzeugkennungen)' }[purpose] || purpose;
  return `Betreff: Lizenz für Ihren öffentlichen GBFS-Feed (${operator})\n\nGuten Tag,\n\nich werte die öffentlich erreichbaren GBFS-Feeds von Sharing-Anbietern aus (Mobility Pulse, ${site}). Ihr${feeds.length > 1 ? 'e Feeds' : ' Feed'}\n${list}\n${why === 'ohne Angabe' || !why ? `nenn${feeds.length > 1 ? 'en' : 't'} keine Lizenz` : `verweis${feeds.length > 1 ? 'en' : 't'} auf eigene Bedingungen`}. Ich möchte die Daten für folgenden Zweck nutzen: ${use}.\n\nDarf ich die Daten dafür verwenden, und unter welcher Lizenz (zum Beispiel CC BY 4.0 oder Datenlizenz Deutschland – Namensnennung 2.0)? Gern nenne ich Sie als Quelle.\n\nMit freundlichen Grüßen\n[Name]`;
}

// ---------- Lizenz-Wächter (12.12.2026, T-1): Änderungen der Lizenzangabe je Quelle ----------
// Zustand { v: 1, cur: { Quelle: 'Lizenz | Lizenz-URL' }, pend: { Quelle: [neu, Läufe, seit] }, log: [[Zeit, Quelle, Anbieter, vorher, nachher, k vorher, k nachher]] }.
// Eine Änderung zählt erst, wenn sie stable Läufe in Folge gilt; verglichen werden nur gezählte Quellen, die in diesem Lauf geantwortet haben
// (live, delayed) – ein fehlgeschlagener Abruf ohne system_information darf keine „Lizenz weg“-Meldung auslösen. Erster Lauf: nur merken.
export const LZW = Object.freeze({ stable: 3, keepDays: 60, maxAgs: 10, maxLog: 500 });
const DAYMS = 864e5;
/** @param {any} r */
const lv = (r) => `${r.licenseId || r.license || ''} | ${r.licenseUrl || ''}`;
/** @param {string} v @param {string} [url] */
export const lzK = (v, url) => { const [id, u] = String(v).split(' | '); return commercialUse(id || undefined, u || undefined, url).k; };
/** Lesbare Lizenzangabe @param {string} v */
export const lzLabel = (v) => { const [id, u] = String(v).split(' | '); return id || (u ? u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : 'ohne Angabe'); };

/**
 * @param {any} prev Zustand des letzten Laufs @param {any[]} recs latest.sources @param {{ now: number }} o
 * @returns {{ state: any, changes: Array<{ at: number, id: string, operator: string, url: string|null, municipalities: string[], from: string, to: string, kFrom: string, kTo: string }> }}
 */
export function licenceWatch(prev, recs, { now }) {
  const st = prev?.v === 1 ? { v: 1, cur: { ...prev.cur }, pend: { ...prev.pend }, log: [...(prev.log || [])] } : { v: 1, cur: {}, pend: {}, log: [] }, changes = [];
  for (const r of recs || []) {
    if (!r?.id || r.candidate || !['live', 'delayed'].includes(r.status)) continue;
    const v = lv(r), c = st.cur[r.id];
    if (c == null) { st.cur[r.id] = v; continue; }
    if (v === c) { delete st.pend[r.id]; continue; }
    const p = st.pend[r.id]?.[0] === v ? st.pend[r.id] : (st.pend[r.id] = [v, 0, now]);
    if (++p[1] < LZW.stable) continue;
    changes.push({ at: now, id: r.id, operator: r.operator || r.name || r.id, url: r.url || null, municipalities: (r.municipalities || []).slice(0, LZW.maxAgs), from: c, to: v, kFrom: lzK(c, r.url), kTo: lzK(v, r.url) });
    st.cur[r.id] = v; delete st.pend[r.id];
  }
  st.log = [...changes.map(c => [c.at, c.id, c.operator, c.from, c.to, c.kFrom, c.kTo]), ...st.log].filter(x => x[0] >= now - LZW.keepDays * DAYMS).slice(0, LZW.maxLog);
  return { state: st, changes };
}

const K_DE = { ja: 'erlaubt', nein: 'nicht erlaubt', ungeklaert: 'ungeklärt' }, K_RANK = { nein: 0, ungeklaert: 1, ja: 2 };
/**
 * Feed-Einträge (Art „lizenz“) und Push-Nachrichten: je Anbieter und Wechsel (vorher → nachher) eine Nachricht; Einträge je abgedeckter Gemeinde
 * (höchstens maxAgs, sonst Deutschland), damit sie in den Feeds der Städte stehen.
 * @param {ReturnType<typeof licenceWatch>['changes']} changes @param {{ now: number, name?: (ags: string) => string }} o
 */
export function licenceAlarms(changes, { now, name = (a) => a }) {
  /** @type {Map<string, any>} */ const by = new Map();
  for (const c of changes) { const k = `${c.operator}|${c.from}|${c.to}`, b = by.get(k) || { ...c, n: 0, munis: /** @type {string[]} */ ([]) }; b.n++; for (const a of c.municipalities) if (!b.munis.includes(a)) b.munis.push(a); by.set(k, b); }
  const items = [], pushes = [];
  for (const b of by.values()) {
    const better = K_RANK[/** @type {'ja'} */ (b.kTo)] > K_RANK[/** @type {'ja'} */ (b.kFrom)], worse = K_RANK[/** @type {'ja'} */ (b.kTo)] < K_RANK[/** @type {'ja'} */ (b.kFrom)];
    const where = b.munis.length && b.munis.length <= 3 ? ` (${b.munis.map(name).join(', ')})` : b.munis.length ? ` (${b.munis.length} Gemeinden)` : '';
    const title = `Lizenz geändert: ${b.operator}${where}`;
    const text = `${b.n === 1 ? 'Der Feed' : `${b.n} Feeds`} von ${b.operator} ${b.n === 1 ? 'nennt' : 'nennen'} jetzt ${lzLabel(b.to)} (vorher ${lzLabel(b.from)}). Kommerzielle Nutzung: ${K_DE[/** @type {'ja'} */ (b.kTo)]} (vorher ${K_DE[/** @type {'ja'} */ (b.kFrom)]}).${better ? ' Im Lizenz-Assistenten und in DATA-LICENSE.md gilt die neue Angabe ab sofort.' : ''}`;
    const level = worse ? 'warn' : 'info', slug = String(b.operator).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    pushes.push({ title, text, level, kind: 'lizenz', ags: b.munis.length === 1 ? b.munis[0] : 'DE' });
    for (const ags of b.munis.length ? b.munis.slice(0, LZW.maxAgs) : ['DE']) items.push({ id: `lz:${ags}:${slug}:${now}`, at: now, ags, kind: 'lizenz', level, title, text, op: b.operator });
  }
  return { items, pushes };
}

// ---------- U-2 (13.12.2026): gemerkte Lizenz-Anfragen ----------
// Im Browser gespeichert ({ Anbieter: { at: 'JJJJ-MM-TT', purpose, urteil, licence, feeds } }); hier gegen die aktuellen Quellen geprüft – mit dem Zweck der
// Anfrage, damit ein Wechsel des Zwecks in der Ansicht nicht als Änderung zählt, und nur mit den angefragten Feeds (sonst überdeckt ein offener Spiegel,
// z. B. Dott über MobiData BW, den Direktfeed, um den es in der Anfrage geht). Bestes Urteil unter diesen Quellen (erlaubt vor fragen vor nicht erlaubt).
/** Stand eines Anbieters für einen Zweck: bestes Urteil mit der Lizenzangabe der größten Gruppe dazu, null ohne Quelle; feeds grenzt auf diese Adressen ein
 * @param {any[]} recs @param {string} op @param {string} purpose @param {string[]|null} [feeds] */
export function opVerdict(recs, op, purpose, feeds = null) {
  const only = Array.isArray(feeds) && feeds.length ? new Set(feeds) : null;
  const gs = licenceAdvice(recs.filter(r => (r.operator || r.name || r.id) === op && (!only || only.has(r.url))), purpose).groups.sort((a, b) => RANK[b.urteil] - RANK[a.urteil] || b.n - a.n);
  return gs.length ? { urteil: gs[0].urteil, licence: gs[0].licence || null } : null;
}
/** @param {Record<string, { at: string, purpose: string, urteil: string, licence: string|null, feeds?: string[] }>|null} asked @param {any[]} recs @param {{ today: string }} o */
export function askedStatus(asked, recs, { today }) {
  return Object.entries(asked || {}).filter(([, a]) => a && /^\d{4}-\d{2}-\d{2}$/.test(a.at) && LZ_PURPOSES.includes(a.purpose)).map(([op, a]) => {
    const now = opVerdict(recs, op, a.purpose, a.feeds), days = Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${a.at}T12:00:00Z`)) / 864e5));
    return { operator: op, at: a.at, days, purpose: a.purpose, was: { urteil: a.urteil, licence: a.licence || null }, now, changed: !now || now.urteil !== a.urteil || now.licence !== (a.licence || null) };
  }).sort((x, y) => Number(y.changed) - Number(x.changed) || (x.at < y.at ? 1 : x.at > y.at ? -1 : x.operator.localeCompare(y.operator, 'de')));
}
