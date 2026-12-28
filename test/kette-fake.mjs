// Gespielte GitHub-API für test/kette.test.mjs (KETTE_FAKE): virtuelle Uhr, Läufe je Workflow, Verhalten neuer Läufe je Szenario (KETTE_SCENARIO).
// Schreibt jeden Aufruf nach KETTE_FAKE_LOG (eine Zeile je Aufruf).
import { appendFileSync } from 'node:fs';

const T0 = Date.parse('2026-12-08T12:00:00Z');
let t = T0, nextId = 1000;
const sc = process.env.KETTE_SCENARIO || 'ok', LOG = process.env.KETTE_FAKE_LOG;
const iso = (/** @type {number} */ x) => new Date(x).toISOString();
/** @type {Record<string, any[]>} */
const runs = { 'collect.yml': [], 'waechter.yml': [], 'energie.yml': [], 'oepnv-live.yml': [] };
if (sc === 'neben') runs['oepnv-live.yml'].push({ id: 480, status: 'in_progress', conclusion: null, created_at: iso(T0 - 600e3), run_started_at: iso(T0 - 590e3) });
// Ausgangslage: der eigene Lauf (GITHUB_RUN_ID 500) und je Szenario hängende oder alte Läufe
runs['collect.yml'].push({ id: 500, status: 'in_progress', conclusion: null, created_at: iso(T0 - 600e3), run_started_at: iso(T0 - 590e3) });
if (sc === 'wdeadhang') runs['waechter.yml'].push({ id: 300, status: 'queued', conclusion: null, created_at: iso(T0 - 7200e3), run_started_at: null });
else runs['waechter.yml'].push({ id: 490, status: 'in_progress', conclusion: null, created_at: iso(T0 - 300e3), run_started_at: iso(T0 - 290e3) });
let dispatches = 0;
const logLine = (/** @type {string} */ s) => { if (LOG) appendFileSync(LOG, `${s}\n`); };
// je neuem Lauf: wie verhält er sich (Zeitpunkte relativ zur Erstellung)
const behave = (/** @type {string} */ wf, /** @type {number} */ n) => {
  if (wf === 'collect.yml' && sc === 'fehlstart' && n === 1) return { failAfter: 120e3 };
  if (wf === 'collect.yml' && sc === 'haengt' && n === 1) return { never: true };
  return { startAfter: 30e3 };
};
const update = () => { for (const list of Object.values(runs)) for (const r of list) {
  if (r.status !== 'queued' || !r.b) continue;
  if (r.b.failAfter && t - r.c >= r.b.failAfter) { r.status = 'completed'; r.conclusion = 'startup_failure'; }
  else if (r.b.startAfter && t - r.c >= r.b.startAfter) { r.status = 'in_progress'; r.run_started_at = iso(r.c + r.b.startAfter); }
} };
export const now = () => t;
export const sleep = async (/** @type {number} */ ms) => { t += ms; update(); };
const res = (/** @type {number} */ status, /** @type {any} */ body = null) => ({ ok: status < 300, status, json: async () => body });
/** @param {string} url @param {any} o */
export async function fetch(url, o = {}) {
  const m = o.method || 'GET', p = url.replace(/^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+/, '');
  logLine(`${m} ${p}`);
  if (url.includes('raw.githubusercontent.com')) return res(200, { at: t - 60e3 });
  let x;
  if ((x = /^\/actions\/workflows\/([^/]+)\/runs/.exec(p))) return res(200, { workflow_runs: [...(runs[x[1]] || [])].sort((a, b) => b.id - a.id).map(({ b, c, ...r }) => r) });
  if ((x = /^\/actions\/workflows\/([^/]+)\/dispatches$/.exec(p))) {
    const wf = x[1], n = runs[wf].filter(r => r.id > 500).length + 1; dispatches++;
    runs[wf].push({ id: ++nextId, status: 'queued', conclusion: null, created_at: iso(t + 2000), run_started_at: null, c: t + 2000, b: behave(wf, n) });
    return res(204);
  }
  if ((x = /^\/actions\/runs\/(\d+)\/(cancel|force-cancel)$/.exec(p))) { for (const list of Object.values(runs)) for (const r of list) if (r.id === +x[1]) { r.status = 'completed'; r.conclusion = 'cancelled'; } return res(202); }
  if (p.startsWith('/issues')) return res(200, []);
  return res(200, {});
}
