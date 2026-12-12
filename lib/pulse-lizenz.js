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
 * groups: [{ urteil, operator, licence, url, why, n, attr, nc, sa }]; attribution: Zeilen „Anbieter: Lizenz“ (ohne CC0/dl-de/zero);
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
    const g = by.get(k) || { urteil, operator: op, licence, url: n.url || cu.src || null, why: cu.why, n: 0, attr: r.attribution || op, nc: cu.k === 'nein', sa: /^CC-BY-SA-|^ODbL-1\.0$/.test(licence || '') };
    g.n++; by.set(k, g);
  }
  const groups = [...by.values()].sort((a, b) => b.n - a.n || String(a.operator).localeCompare(String(b.operator), 'de'));
  const ok = groups.filter(g => g.urteil === 'ok'), lines = new Map();
  for (const g of ok) if (!NO_ATTR.test(g.licence || '')) lines.set(`${g.attr}|${g.licence}`, `${g.attr}${g.licence ? ` (${g.licence})` : ''}`);
  return { purpose, groups, attribution: [...lines.values()].sort((a, b) => a.localeCompare(b, 'de')), shareAlike: purpose !== 'intern' && ok.some(g => g.sa), nc: ok.some(g => g.nc),
    count: { ok: ok.reduce((a, g) => a + g.n, 0), nein: groups.filter(g => g.urteil === 'nein').reduce((a, g) => a + g.n, 0), fragen: groups.filter(g => g.urteil === 'fragen').reduce((a, g) => a + g.n, 0) } };
}
