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

// Abrufplan (6.12.2026): Netze, deren Stand an der Quelle länger als CB_REUSE.deadAgeMs eingefroren ist (47 Netze in 16 Ländern, Luxemburg seit
// 495 Tagen), nur einmal am Tag abrufen, andere veraltete alle staleMs; ein Netz, dessen letzter Abruf gegenüber dem davor nichts geändert hat,
// jeden zweiten Lauf aus dem Zwischenstand (höchstens unchangedMs alt) – Italien: 122 Netze live, je Abruf 1,2 s Abstand.
export const CB_REUSE = Object.freeze({ staleMs: 2 * 3600e3, deadAgeMs: 30 * 86400e3, deadMs: 24 * 3600e3, unchangedMs: 25 * 60e3 });
/** Wie lange ein veraltetes Netz (Status stale im vorigen Lauf) ohne Abruf bleibt @param {any} p Quelle des vorigen Laufs */
export const staleReuseMs = (p) => ((p?.feedAgeMs ?? 0) > CB_REUSE.deadAgeMs ? CB_REUSE.deadMs : CB_REUSE.staleMs);
/** Fingerabdruck der Bestände eines Netzes (Räder, freie Plätze, E-Räder je Station; Zeitstempel zählen nicht) @param {any} json */
export function cbFingerprint(json) {
  const st = json?.network?.stations; if (!Array.isArray(st)) return null;
  let h = 0; for (const s of st) { const x = `${s?.id}|${s?.free_bikes}|${s?.empty_slots}|${s?.extra?.ebikes ?? ''}|${s?.extra?.normal_bikes ?? ''};`; for (let i = 0; i < x.length; i++) h = (h * 31 + x.charCodeAt(i)) | 0; }
  return `${st.length}:${(h >>> 0).toString(36)}`;
}
/** Zwischenstand statt Abruf? Nur bei unverändertem letztem Abruf (same ≥ 1), höchstens einmal je Abruf, nur für laufende Netze @param {any} c Zwischenstand @param {any} p voriger Lauf */
export const skipUnchanged = (c, p, now) => !!c?.json && (c.same || 0) >= 1 && now - c.at < CB_REUSE.unchangedMs && !((c.skippedAt || 0) > c.at) && ['live', 'delayed'].includes(p?.status);
