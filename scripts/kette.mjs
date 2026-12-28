#!/usr/bin/env node
// Lauf-Ketten am Leben halten (8.12.2026, Entscheidungen in lib/pulse-kette.js). Aufrufe aus den Workflows:
//   node scripts/kette.mjs sammler   – letzter Schritt in collect.yml: warten (Takt), nächsten Sammler anstoßen und prüfen, dass er wirklich startet;
//                                      danach den Wächter prüfen (hängt er oder fehlt er, neu anstoßen)
//   node scripts/kette.mjs waechter  – ganzer Schritt in waechter.yml: Ausfall-Issues, Sammler-Kette prüfen, 14 Min. warten, nächsten Wächter anstoßen
//   node scripts/kette.mjs pruefen   – einmalige Prüfung beider Ketten (zusätzlich aus chronos.yml, viermal am Tag)
// Umgebung: GH_TOKEN (Token des Workflows, actions: write), GITHUB_REPOSITORY, GITHUB_RUN_ID; für sammler TAKT_IN, BIS_IN.
// Test ohne GitHub: KETTE_FAKE=<Modul> ersetzt fetch und sleep (test/kette.test.mjs).
import { KETTE, chainState, partnerNeeds, startState, taktOf } from '../lib/pulse-kette.js';

const REPO = process.env.GITHUB_REPOSITORY || 'fcou1005/mobility-pulse', TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
const ME = +(process.env.GITHUB_RUN_ID || 0), SERVER = process.env.GITHUB_SERVER_URL || 'https://github.com';
const fake = process.env.KETTE_FAKE ? await import(process.env.KETTE_FAKE) : null;
const doFetch = fake?.fetch || fetch, sleep = fake?.sleep || ((/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms))), clock = fake?.now || Date.now;
const log = (/** @type {string} */ s) => console.log(s), warn = (/** @type {string} */ s) => console.log(`::warning::${s}`);
const berlin = (/** @type {number} */ t, /** @type {Intl.DateTimeFormatOptions} */ o) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...o }).format(t);
const todayBerlin = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(clock());

/** @param {string} method @param {string} p @param {any} [body] */
async function gh(method, p, body) {
  const r = await doFetch(`https://api.github.com/repos/${REPO}${p}`, { method, headers: { authorization: `Bearer ${TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${method} ${p}: HTTP ${r.status}`);
  return r.status === 204 || r.status === 202 ? null : r.json();
}
/** @param {string} wf @returns {Promise<any[]>} */
const runs = async (wf) => (await gh('GET', `/actions/workflows/${wf}/runs?per_page=15`))?.workflow_runs || [];
/** hängenden Lauf abbrechen (erst normal, sonst erzwungen) @param {number} id */
async function cancel(id) {
  try { await gh('POST', `/actions/runs/${id}/cancel`); log(`Lauf ${id} abgebrochen (hing in der Warteschlange)`); }
  catch { try { await gh('POST', `/actions/runs/${id}/force-cancel`); log(`Lauf ${id} erzwungen abgebrochen`); } catch (e) { warn(`Lauf ${id} ließ sich nicht abbrechen: ${/** @type {any} */ (e).message}`); } }
}
/**
 * Anstoßen und prüfen, dass der Lauf wirklich startet; Fehlstart oder Hängen → erneut (höchstens KETTE.tries, bis deadline).
 * @param {string} wf @param {Record<string, string>|null} inputs @param {number} deadline
 */
async function kick(wf, inputs, deadline) {
  for (let i = 1; i <= KETTE.tries && clock() < deadline; i++) {
    const t0 = clock() - 5000;
    try { await gh('POST', `/actions/workflows/${wf}/dispatches`, { ref: 'main', ...(inputs ? { inputs } : {}) }); }
    catch (e) { warn(`Anstoßen von ${wf} fehlgeschlagen (Versuch ${i}): ${/** @type {any} */ (e).message}`); await sleep(30e3); continue; }
    let st = 'wartet', newest = null;
    while (st === 'wartet' && clock() < deadline) {
      await sleep(KETTE.pollS * 1000);
      const rs = await runs(wf).catch(() => []);
      newest = rs.filter(r => r.id > ME && Date.parse(r.created_at) >= t0).sort((a, b) => b.id - a.id)[0] || null;
      st = startState(newest, { now: clock(), t0 });
    }
    log(`${wf}: ${st}${newest ? ` (Lauf ${newest.id})` : ''}`);
    if (st === 'ok') return true;
    if (newest && (st === 'haengt' || st === 'wartet')) await cancel(newest.id);
    warn(`${wf} startet nicht (${st}), neuer Versuch`);
    await sleep(30e3);
  }
  return false;
}
/** Partnerkette prüfen und bei Bedarf anstoßen @param {string} wf @param {number} deadline */
async function partner(wf, deadline) {
  try {
    const n = partnerNeeds(await runs(wf), { now: clock(), staleMin: /** @type {any} */ (KETTE.partnerStaleMin)[wf] ?? 40 });
    for (const id of n.cancel) await cancel(id);
    log(`Partnerkette ${wf}: ${n.why}${n.kick ? ' – stoße an' : ''}`);
    if (n.kick) await kick(wf, null, deadline);
  } catch (e) { warn(`Partnerkette ${wf}: ${/** @type {any} */ (e).message}`); }
}
/** Nebenläufe anstoßen (Energie, ÖPNV live), ohne auf den Start zu warten; ein Fehler hält die Kette nicht auf */
async function neben() {
  for (const [wf, min] of Object.entries(KETTE.neben)) try {
    const s = chainState(await runs(wf), { now: clock() }), alt = (clock() - s.lastCreated) / 60e3; for (const r of s.stuck) await cancel(r.id);
    if (s.active.length || alt < min) { log(`Nebenlauf ${wf}: ${s.active.length ? 'aktiv' : `vor ${Math.round(alt)} Min.`}`); continue; }
    await gh('POST', `/actions/workflows/${wf}/dispatches`, { ref: 'main' }); log(`Nebenlauf ${wf} angestoßen`);
  } catch (e) { log(`Nebenlauf ${wf}: ${/** @type {any} */ (e).message}`); }
}
/** Ausfall-Issue (Label „ausfall“), höchstens eins offen @param {string} title @param {string} body */
async function issue(title, body) {
  try {
    const open = await gh('GET', '/issues?labels=ausfall&state=open&per_page=1'); if (open?.length) return;
    await gh('POST', '/labels', { name: 'ausfall', color: 'B60205', description: 'Sammler-Teilausfall (automatisch)' }).catch(() => {});
    await gh('POST', '/issues', { title, body, labels: ['ausfall'] }); log(`Issue angelegt: ${title}`);
  } catch (e) { warn(`Issue: ${/** @type {any} */ (e).message}`); }
}

async function sammler() {
  await neben();
  const start = clock(), deadline = start + 30 * 60e3; // Job-Grenze 40 Min., der Sammler braucht davor bis zu 10
  const others = async () => { const s = chainState(await runs('collect.yml'), { now: clock(), self: ME }); for (const r of s.stuck) await cancel(r.id); return s.active.length; };
  if (await others()) { log('Ein anderer Lauf ist aktiv oder wartet, keine zweite Kette'); await partner('waechter.yml', deadline); return true; }
  const { takt, bis, waitS } = taktOf(process.env.TAKT_IN, process.env.BIS_IN, todayBerlin());
  log(`Takt ${takt} Min. (bis ${bis || 'unbegrenzt'}), warte ${waitS} s`);
  await sleep(waitS * 1000);
  if (await others()) { log('Inzwischen läuft ein anderer Lauf, keine zweite Kette'); await partner('waechter.yml', deadline); return true; }
  const ok = await kick('collect.yml', takt !== 20 ? { takt: String(takt), takt_bis: bis } : null, deadline);
  log(ok ? 'Nächster Lauf angestoßen' : 'Nächster Lauf startet nicht');
  await partner('waechter.yml', deadline);
  return ok;
}

async function waechter() {
  const start = clock(), deadline = start + 40 * 60e3, now = clock();
  const cr = await runs('collect.yml').catch(() => []), cs = chainState(cr, { now });
  if (cs.lastOk && now - cs.lastOk > 3600e3) await issue(`Sammler: kein erfolgreicher Lauf seit ${berlin(cs.lastOk, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`, `Der Wächter stößt neu an. Lauf: ${SERVER}/${REPO}/actions/runs/${ME}`);
  try { // S3.2: veröffentlichter Datenstand älter als 45 Min. (Läufe grün, aber nichts kommt an)
    const r = await doFetch(`https://raw.githubusercontent.com/${REPO}/data/status.json`, { signal: AbortSignal.timeout(20000) }); const at = r.ok ? (await r.json())?.at : null;
    if (at && now - at > 2700e3) await issue(`Datenstand veraltet: status.json von ${berlin(at, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`, `status.json ist älter als 45 Minuten (Veröffentlichung im Branch data prüfen). Lauf: ${SERVER}/${REPO}/actions/runs/${ME}`);
  } catch { /* nicht lesbar: nächste Prüfung */ }
  const newer = async () => chainState(await runs('waechter.yml'), { now: clock(), self: ME }).active.length;
  if (await newer()) { log('Neuerer Wächter-Lauf wartet – keine zweite Kette'); return true; }
  // Sammler-Kette: aktiv (laufend oder frisch wartend)? Hängende Läufe abbrechen; ohne aktiven Lauf nach 60 s erneut prüfen, dann anstoßen
  const collectActive = async () => { const s = chainState(await runs('collect.yml'), { now: clock() }); for (const r of s.stuck) await cancel(r.id); return s.active.length; };
  let n = await collectActive(); log(`Aktive Sammler-Läufe: ${n}`);
  if (!n) { await sleep(60e3); n = await collectActive(); if (!n) { log('Kein Sammler-Lauf aktiv – Kette abgerissen, stoße neu an'); if (await kick('collect.yml', null, start + 12 * 60e3)) log('Sammler angestoßen'); } }
  else log('Kette intakt');
  await sleep(840e3);
  if (await newer()) { log('Inzwischen wartet ein neuerer Wächter-Lauf – Ende'); return true; }
  const ok = await kick('waechter.yml', null, deadline);
  log(ok ? 'Nächste Prüfung angestoßen' : 'Nächste Prüfung startet nicht');
  return ok;
}

async function pruefen() {
  const deadline = clock() + 8 * 60e3;
  await partner('collect.yml', deadline); await partner('waechter.yml', deadline);
  return true;
}

const cmd = process.argv[2], fn = { sammler, waechter, pruefen }[/** @type {'sammler'} */ (cmd)];
if (!fn) { console.error('Aufruf: node scripts/kette.mjs sammler|waechter|pruefen'); process.exit(2); }
if (!TOKEN && !fake) { console.error('GH_TOKEN fehlt'); process.exit(2); }
process.exitCode = (await fn().catch(e => { console.error(e); return false; })) ? 0 : 1;
