// CityBikes-Kontingent (lib/pulse-cb-quota.js): Stand aus Kopfzeilen, Sperre bis zum Reset, Datei für parallele Länderläufe
import * as Q from '../lib/pulse-cb-quota.js';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

const T = Date.parse('2026-12-02T17:45:00Z'), H = (o) => (k) => o[k] ?? null;
const a = Q.quotaFromHeaders(H({ 'ratelimit-remaining': '41', 'ratelimit-limit': '300', 'ratelimit-reset': '1832' }), 200, T);
assert(a.remaining === 41 && a.limit === 300 && a.resetAt === T + 1832e3 && !Q.quotaExhausted(a, T), 'Kopfzeilen ratelimit-*: Rest 41 von 300, Reset in 1832 s, nicht aufgebraucht');
const b = Q.quotaFromHeaders(H({ 'x-ratelimit-remaining': '2', 'x-ratelimit-reset': '60' }), 200, T);
assert(b.remaining === 2 && Q.quotaExhausted(b, T) && !Q.quotaExhausted(b, T + 61e3), `Rest ≤ ${Q.CB_QUOTA.reserve} (x-ratelimit-*): gesperrt bis zum Reset, danach frei`);
const c = Q.quotaFromHeaders(H({ 'retry-after': '120' }), 429, T), d = Q.quotaFromHeaders(H({}), 429, T);
assert(c.remaining === 0 && c.resetAt === T + 120e3 && d.resetAt === T + Q.CB_QUOTA.fallbackResetS * 1000 && Q.quotaFromHeaders(H({}), 200, T) === null, '429 ohne Angaben: gesperrt bis Retry-After bzw. 10 Min.; 200 ohne Angaben ändert nichts');

const dir = mkdtempSync(path.join(os.tmpdir(), 'cbq-')), f = path.join(dir, 'q.json');
assert(Q.readQuota(f) === null, 'ohne Datei: kein Stand');
Q.writeQuota(b, f); Q.writeQuota(null, f);
assert(Q.readQuota(f)?.remaining === 2 && Q.quotaExhausted(Q.readQuota(f), T), 'Datei: geschriebener Stand für die anderen Läufe lesbar, leerer Stand überschreibt nicht');
rmSync(dir, { recursive: true, force: true });
assert(Q.CB_HOST.test('api.citybik.es') && !Q.CB_HOST.test('citybik.es.example.org') && !Q.CB_HOST.test('localhost'), 'nur api.citybik.es zählt');

// Abrufplan (6.12.2026): eingefrorene Netze 1× am Tag, unveränderte jeden zweiten Lauf aus dem Zwischenstand
assert(Q.staleReuseMs({ feedAgeMs: 31 * 86400e3 }) === 24 * 3600e3 && Q.staleReuseMs({ feedAgeMs: 3 * 86400e3 }) === 2 * 3600e3 && Q.staleReuseMs(null) === 2 * 3600e3, 'veraltet: seit über 30 Tagen eingefroren 24 h ohne Abruf, sonst 2 h');
const net = (b) => ({ network: { stations: [{ id: 'a', free_bikes: b, empty_slots: 3, timestamp: String(Math.random()) }, { id: 'b', free_bikes: 1, empty_slots: 0 }] } });
assert(Q.cbFingerprint(net(2)) === Q.cbFingerprint(net(2)) && Q.cbFingerprint(net(2)) !== Q.cbFingerprint(net(3)) && Q.cbFingerprint({}) === null, 'Fingerabdruck: Bestände zählen, Zeitstempel nicht');
const cc = { json: net(2), at: T - 20 * 60e3, same: 1 }, live = { status: 'live' };
assert(Q.skipUnchanged(cc, live, T) && !Q.skipUnchanged({ ...cc, same: 0 }, live, T) && !Q.skipUnchanged({ ...cc, skippedAt: T - 60e3 }, live, T) && !Q.skipUnchanged({ ...cc, at: T - 30 * 60e3 }, live, T) && !Q.skipUnchanged(cc, { status: 'error' }, T),
  'unverändert: einmal aus dem Zwischenstand, nicht zweimal hintereinander, nicht älter als 25 Min., nur für laufende Netze');
