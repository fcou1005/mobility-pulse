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
 * Fahrzeuge nach Urteil (12.12.2026, S-1): je Gemeinde und Anbieter zählt der Bestand (latest.municipalities[AGS].operators[Anbieter].total);
 * das Urteil ist das beste unter den Quellen dieses Anbieters, die die Gemeinde abdecken (ein Spiegel mit offener Lizenz macht die Daten nutzbar,
 * auch wenn der Direktfeed sie nicht freigibt). Ohne Quelle für die Gemeinde: fragen. ags = null → alle Gemeinden.
 * @param {any[]} recs latest.sources @param {Record<string, any>} munis latest.municipalities @param {string} purpose @param {{ ags?: string|null }} [o]
 * @returns {{ ok: number, fragen: number, nein: number, total: number, byOp: Array<{ operator: string, urteil: string, n: number }> }}
 */
export function vehicleCoverage(recs, munis, purpose, { ags = null } = {}) {
  /** @type {Map<string, Map<string, string>>} */ const best = new Map(); // Gemeinde → Anbieter → Urteil
  for (const r of recs || []) {
    if (!r.operator || ['duplicate', 'retired'].includes(r.status)) continue;
    const v = verdictFor(commercialUse(r.licenseId || r.license, r.licenseUrl, r.url), purpose);
    for (const g of r.municipalities || []) { if (ags && g !== ags) continue; const m = best.get(g) || new Map(), cur = m.get(r.operator); if (cur == null || RANK[v] > RANK[/** @type {'ok'} */ (cur)]) m.set(r.operator, v); best.set(g, m); }
  }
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
