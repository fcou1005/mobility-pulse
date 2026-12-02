// CityBikes-Kontingent (nur Sammler, Node): die öffentliche API erlaubt 300 Abrufe je Stunde (docs.citybik.es/api, Stand 2.12.2026; Kopfzeilen
// ratelimit-remaining/-reset). Der deutsche Lauf und die parallelen Länderläufe (31-welt) teilen sich im Lauf eine Adresse und schreiben den
// zuletzt gemeldeten Stand in eine Datei im Temp-Ordner. Ist das Kontingent aufgebraucht, wird bis zum Reset nicht mehr abgerufen
// (Zwischenstand bzw. Status des vorigen Laufs), statt die übrigen Netze mit 429 zu leeren (2.12.2026: 109 von 486 Netzen, HR/SI/FI/RO/SE ganz).
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CB_QUOTA = Object.freeze({ reserve: 2, fallbackResetS: 600 });
export const CB_HOST = /(^|\.)citybik\.es$/;
export const cbQuotaFile = () => process.env.CB_QUOTA_FILE || path.join(os.tmpdir(), 'mobility-pulse-citybikes-quota.json');

/** Stand aus den Antwort-Kopfzeilen (auch x-ratelimit-*); bei 429 ohne Angaben: leer bis Retry-After bzw. 10 Min. @param {(k: string) => string | null} get */
export function quotaFromHeaders(get, status, now = Date.now()) {
  const n = (/** @type {string} */ k) => { const v = get(k) ?? get(`x-${k}`); return v == null || v === '' ? null : Number(v); };
  const rem = n('ratelimit-remaining'), reset = n('ratelimit-reset'), lim = n('ratelimit-limit');
  if (rem != null && Number.isFinite(rem)) return { remaining: rem, limit: lim != null && Number.isFinite(lim) ? lim : null, resetAt: now + (reset != null && Number.isFinite(reset) && reset >= 0 ? reset : CB_QUOTA.fallbackResetS) * 1000, at: now };
  if (status === 429) { const ra = Number(get('retry-after')); return { remaining: 0, limit: null, resetAt: now + (ra > 0 ? ra : CB_QUOTA.fallbackResetS) * 1000, at: now }; }
  return null;
}

/** aufgebraucht bis zum Reset (Rest höchstens CB_QUOTA.reserve) @param {any} q */
export const quotaExhausted = (q, now = Date.now()) => !!q && now < q.resetAt && q.remaining <= CB_QUOTA.reserve;

export function readQuota(file = cbQuotaFile()) { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } }

/** @param {any} q */
export function writeQuota(q, file = cbQuotaFile()) {
  if (!q) return;
  try { const tmp = `${file}.${process.pid}`; writeFileSync(tmp, JSON.stringify(q)); renameSync(tmp, file); } catch { /* nur Hinweis für parallele Läufe */ }
}
