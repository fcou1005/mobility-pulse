// Sammler, Phase „laden“ (22.12.2026): Belegung öffentlicher Ladepunkte je Gemeinde aus der OCPDB von MobiData BW (offen, ohne Konto;
// Echtzeit der Betreiber aus der Mobilithek). Einmal je Stunde (im Aufbau alle 15 Min.), nur Deutschland. Rücksicht auf den öffentlichen Dienst:
//   Stamm  (Ladepunkt → Gemeinde, Klasse): Standorte der Echtzeit-Quellen mit offener Lizenz; solange er aufgebaut wird, je Lauf BUILD_MS
//          nur dafür (ohne Lage), danach einmal am Tag nur geänderte (modified_since, STAMM_BUDGET_MS). Privat: laden/stamm.json.gz.
//   Lage   je Stunde: ein Abruf aller Status (DATEX II, rund 5 MB gepackt; 15 s); frei = Bestand − belegt − gestört − unbekannt.
//   Profil, Prognose und alle Dateien: scripts/energie/laden-stand.mjs.
// Seit 28.12.2026 kennt der Stamm auch die Standorte (v 3); ein fertiger v2-Stamm liefert weiter die Lage, während die Standorte dazukommen.
// Veröffentlicht: laden/lage.json, laden/orte/<Land>.json, laden/gemeinden.json (Datenvertrag „laden“, schemas/laden.schema.json). LADEN_URL='' schaltet die Phase ab (Tests).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import * as LD from '../../lib/pulse-laden.js';
import * as LO from '../../lib/pulse-laden-orte.js';
import { publishLaden } from '../energie/laden-stand.mjs';
import { LAND, ZONE } from '../../lib/pulse-zone.js';

const ENERGIE_STAND = 'https://raw.githubusercontent.com/fcou1005/mobility-pulse/energie-de/stand.json';
const PAUSE_MS = +(process.env.LADEN_PAUSE_MS ?? 5000), PAGE_PAUSE_MS = +(process.env.LADEN_PAGE_PAUSE_MS ?? process.env.LADEN_PAUSE_MS ?? 12000), BUDGET_MS = +process.env.LADEN_BUDGET_MS || 240000, BUILD_MS = +process.env.LADEN_BUILD_MS || 240000, RETRY_MS = +(process.env.LADEN_RETRY_MS ?? 20000), STAMM_BUDGET_MS = +process.env.LADEN_STAMM_MS || 60000, EVERY_MS = (process.env.ENERGIE ? 18 : 55) * 60e3, EVERY_BUILD_MS = 15 * 60e3, REFRESH_MS = 24 * 3600e3;

/** hat der eigene Sammler in den letzten 3 Stunden veröffentlicht? */
async function energieFresh(/** @type {number} */ now, /** @type {string} */ UA) {
  try { const r = await fetch(ENERGIE_STAND, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) }); return r.ok && now - (+(await r.json()).at || 0) < 3 * 3600e3; } catch { return false; }
}
/** @param {any} ctx @param {{ gem?: any, routen?: any[] }} [plan] Einwohner und Strecken für die Planung (nur scripts/energie.mjs) */
export async function run(ctx, plan = {}) {
  const { DATA, now, log, UA } = ctx, base = process.env.LADEN_URL ?? LD.LADEN.base;
  if (!base || LAND !== 'DE') return;
  // Seit 28.12.2026 übernimmt der eigene Sammler (Branch energie-de, scripts/energie.mjs); solange der läuft, fragt dieser Lauf nichts ab
  if (!process.env.ENERGIE && process.env.LADEN_URL == null && await energieFresh(now, UA)) return;
  const dir = path.join(DATA, 'laden'), stFile = path.join(dir, 'stamm.json.gz'), prFile = path.join(dir, 'profil.json.gz'), outFile = path.join(dir, 'lage.json');
  let prev = null; try { prev = existsSync(outFile) ? JSON.parse(await readFile(outFile, 'utf8')) : null; } catch { prev = null; }
  // höchstens ein Versuch je Stunde, auch wenn der letzte nichts veröffentlicht hat (laden/versuch.json)
  const tryFile = path.join(dir, 'versuch.json'); let lastTry = 0, wasBuilding = false;
  try { if (existsSync(tryFile)) { const t = JSON.parse(await readFile(tryFile, 'utf8')); lastTry = +t.at || 0; wasBuilding = !!t.aufbau; } } catch { lastTry = 0; }
  // im Aufbau (noch keine neue Lage) schon beim nächsten Lauf weitermachen (24.12.2026)
  if (Math.max(prev?.at || 0, lastTry) > now - (wasBuilding ? EVERY_BUILD_MS : EVERY_MS)) return;
  await mkdir(dir, { recursive: true }); await writeFile(tryFile, JSON.stringify({ at: now }));
  let lastErr = '', deadline = Date.now() + BUDGET_MS;
  const get1 = async (/** @type {string} */ rel, ms = 60000) => {
    const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), ms);
    try { const r = await fetch(new URL(rel, base), { signal: ctrl.signal, headers: { 'user-agent': UA, accept: 'application/json' } }); if (r.ok) return await r.json(); lastErr = `HTTP ${r.status}`; await r.body?.cancel().catch(() => {}); return null; }
    catch (e) { lastErr = /** @type {Error} */ (e).name === 'AbortError' ? 'Zeitüberschreitung' : String(/** @type {any} */ (e)?.cause?.code || /** @type {Error} */ (e).message); return null; } finally { clearTimeout(tm); }
  };
  // Der Dienst begrenzt Anfragen (HTTP 429 schon bei einer Anfrage alle 3 s; der Sammler holt dort auch Sharing-Feeds):
  // nacheinander mit PAUSE_MS Abstand, bei 429 bis zu dreimal länger warten
  const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
  let lastAt = 0;
  // Seiten des Stamms (tries 2, 28.12.2026): der Dienst zählt Massenabfragen je Minute; nach einer Ablehnung eine Minute Ruhe, nach der zweiten hört
  // der Lauf mit dem Stamm auf (halt) und macht beim nächsten weiter, statt jede Quelle neu zu versuchen und den Sammler aufzuhalten
  let halt = false;
  const get = async (/** @type {string} */ rel, /** @type {number|undefined} */ ms = undefined, { tries = 4, pause = PAUSE_MS } = {}) => {
    for (let i = 0; i < tries; i++) {
      if (Date.now() > deadline) { lastErr = 'Zeitbudget erreicht'; return null; } // den Sammler je Schritt höchstens das Budget aufhalten
      const wait = lastAt + pause - Date.now(); if (wait > 0) await sleep(wait);
      const j = await get1(rel, ms); lastAt = Date.now(); if (j) return j;
      if (tries < 4 && i === tries - 1) { halt = lastErr === 'HTTP 429'; break; }
      await sleep(lastErr === 'HTTP 429' ? RETRY_MS * (tries < 4 ? 3 : i + 1) : RETRY_MS / 6);
    }
    return null;
  };
  try {
    const t0 = Date.now(), src = await get('sources');
    // Quellenliste nicht erreichbar: die des letzten Laufs (gleiche Lizenzen), sonst aufhören
    const sources = src ? LD.openRealtime(src.items || []) : (prev?.quellen || []).map((/** @type {any} */ q) => ({ uid: q.uid, name: q.name, license: q.lizenz, by: q.von ?? null, url: null }));
    if (!sources.length) { log(`Laden: keine Echtzeit-Quellen erreichbar (${lastErr || 'leere Liste'})`); return; }
    await mkdir(dir, { recursive: true });
    let st = null; try { st = existsSync(stFile) ? JSON.parse(gunzipSync(await readFile(stFile)).toString('utf8')) : null; } catch (e) { log('Laden: Stamm unlesbar, neu:', /** @type {Error} */ (e).message); }
    // v2 (24.12.2026): Stamm mit Kennungen für den Status-Export. Ein v1-Stamm bleibt als Bestand erhalten und wird neu eingelesen.
    if (st?.v === 1) st = { v: 2, evse: st.evse, src: {} };
    // v3 (28.12.2026): Stamm mit Standorten. War v2 vollständig, bleibt die Lage aktuell (ready), bis alle Standorte eingelesen sind.
    if (st?.v === 2) st = { v: 3, evse: st.evse, s: {}, o: {}, src: {}, ready: Object.keys(st.src || {}).length > 0 && Object.values(st.src).every((/** @type {any} */ q) => q.full || q.since) };
    if (st?.v !== 3) st = { v: 3, evse: {}, s: {}, o: {}, src: {}, ready: false };
    let changed = false;
    // Stamm: je Quelle Seiten bis zum Ende (offset), dann täglich nur Änderungen; Quellen, die weggefallen sind, bleiben bis zur nächsten vollen Runde.
    // Solange der Stamm noch aufgebaut wird, nutzt ein Lauf sein Budget nur dafür (BUILD_MS) und veröffentlicht keine Lage.
    const building = sources.some(s => !st.src[s.uid]?.full), stammMs = building ? BUILD_MS : STAMM_BUDGET_MS; deadline = t0 + stammMs + 30000;
    for (const s of sources) {
      const q = (st.src[s.uid] ||= { offset: 0, done: false, since: null, full: null });
      if (q.done && q.full && now - q.full < REFRESH_MS) continue;
      if (q.done) { q.since = new Date(q.full).toISOString().slice(0, 19) + 'Z'; q.offset = 0; q.done = false; q.full = null; }
      if (q.offset === 0 && !q.started) q.started = now;
      while (Date.now() - t0 < stammMs) {
        const page = await get(`locations?source_uid=${encodeURIComponent(s.uid)}&limit=${LD.LADEN.page}&offset=${q.offset}${q.since ? `&modified_since=${q.since}` : ''}`, 120000, { tries: 2, pause: PAGE_PAUSE_MS });
        if (!page) break;
        Object.assign(st, LD.addLocations(st, page.items || []), LO.addSites(st, page.items || [])); changed = true;
        q.offset += (page.items || []).length;
        if (!page.next_path || !(page.items || []).length) { q.done = true; q.full = q.started || now; q.started = null; break; }
      }
      if (halt || Date.now() - t0 >= stammMs) break;
    }
    if (halt) log('Laden: Dienst drosselt (429), Standorte im nächsten Lauf weiter');
    const done = sources.filter(s => st.src[s.uid]?.full).length; if (done === sources.length) st.ready = true;
    if (changed || !existsSync(stFile)) await writeFile(stFile, gzipSync(JSON.stringify(st))); // 4 MB, nur bei neuen Standorten schreiben
    const partial = building && done < sources.length; if (partial) await writeFile(tryFile, JSON.stringify({ at: now, aufbau: true }));
    if (partial && !st.ready) { log(`Laden: Stamm im Aufbau, ${Object.keys(st.evse).length} Ladepunkte (${done}/${sources.length} Quellen fertig), ${((Date.now() - t0) / 1000).toFixed(0)} s`); return; }
    deadline = Date.now() + BUDGET_MS;
    // Lage: alle Status in einem Abruf (Blättern durch /v1/evses scheiterte an der Drosselung)
    const json = await get(`${LD.LADEN.export}?source_uids=${encodeURIComponent(sources.map(s => s.uid).join(','))}&limit=1000000`, 120000);
    const entries = json ? LD.statusEntries(json) : null;
    if (!entries) { log(`Laden: Lage nicht erreichbar (${lastErr || 'unerwartete Antwort'})`); return; }
    await publishLaden({ dir, st, entries, sources, partial, done, changed, now, tz: ZONE, log, ...plan });
  } catch (e) { log('Laden: Fehler', /** @type {Error} */ (e).message); }
}
