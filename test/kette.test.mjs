// Lauf-Ketten (lib/pulse-kette.js, scripts/kette.mjs, 8.12.2026): Fehlstart nach Minuten, hängende Läufe, Partnerkette
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../lib/pulse-kette.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0; const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); bad++; } else console.log('ok:', m); };
const now = Date.parse('2026-12-08T12:00:00Z'), iso = (x) => new Date(x).toISOString();

// Lage: laufend, frisch wartend, hängend (wartet über 10 Min. ohne Start), eigener und älterer Lauf zählen nicht
const rs = [{ id: 9, status: 'queued', conclusion: null, created_at: iso(now - 20 * 60e3) }, { id: 8, status: 'queued', conclusion: null, created_at: iso(now - 2 * 60e3) },
  { id: 7, status: 'in_progress', conclusion: null, created_at: iso(now - 5 * 60e3), run_started_at: iso(now - 4 * 60e3) }, { id: 5, status: 'completed', conclusion: 'success', created_at: iso(now - 30 * 60e3), updated_at: iso(now - 20 * 60e3) }];
const s = K.chainState(rs, { now, self: 6 });
assert(s.active.map(r => r.id).join() === '8,7' && s.stuck.map(r => r.id).join() === '9' && s.lastOk === now - 20 * 60e3, `Lage: 8 wartet frisch, 7 läuft, 9 hängt (${JSON.stringify(s.active.map(r => r.id))})`);
assert(K.startState(null, { now, t0: now - 30e3 }) === 'wartet' && K.startState(null, { now, t0: now - 120e3 }) === 'keiner'
  && K.startState({ id: 1, status: 'completed', conclusion: 'startup_failure', created_at: iso(now - 150e3) }, { now, t0: now - 160e3 }) === 'fehlstart'
  && K.startState({ id: 1, status: 'queued', conclusion: null, created_at: iso(now - 400e3) }, { now, t0: now - 410e3 }) === 'haengt'
  && K.startState({ id: 1, status: 'queued', conclusion: null, created_at: iso(now - 60e3) }, { now, t0: now - 70e3 }) === 'wartet'
  && K.startState({ id: 1, status: 'in_progress', conclusion: null, created_at: iso(now - 60e3) }, { now, t0: now - 70e3 }) === 'ok', 'Start: wartet, keiner, Fehlstart, hängt (über 6 Min.), läuft');
assert(K.partnerNeeds([{ id: 3, status: 'queued', conclusion: null, created_at: iso(now - 3 * 3600e3) }], { now, staleMin: 40 }).kick && K.partnerNeeds([{ id: 3, status: 'queued', conclusion: null, created_at: iso(now - 3 * 3600e3) }], { now, staleMin: 40 }).cancel[0] === 3
  && !K.partnerNeeds(rs, { now, staleMin: 40 }).kick && K.partnerNeeds([{ id: 2, status: 'completed', conclusion: 'success', created_at: iso(now - 50 * 60e3) }], { now, staleMin: 40 }).kick
  && !K.partnerNeeds([{ id: 2, status: 'completed', conclusion: 'success', created_at: iso(now - 20 * 60e3) }], { now, staleMin: 40 }).kick, 'Partner: nur hängender Lauf → abbrechen und anstoßen; aktiv → nichts; 50 Min. still → anstoßen; vor 20 Min. → nichts');
assert(JSON.stringify(K.taktOf('10', '2026-12-09', '2026-12-08')) === '{"takt":10,"bis":"2026-12-09","waitS":300}' && K.taktOf('10', '2026-12-07', '2026-12-08').takt === 20 && K.taktOf('3', '2026-12-09', '2026-12-08').takt === 5
  && K.taktOf('', '', '2026-12-08').waitS === 900 && K.taktOf('x', 'kaputt', '2026-12-08').takt === 20, 'Takt wie bisher im Workflow: Vorgabe 20 Min., eigener Takt bis zum Datum, mindestens 5');

// Ablauf gegen eine gespielte API
const run = (cmd, scenario) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kette-')), log = path.join(dir, 'api.log');
  let out = '', code = 0;
  try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/kette.mjs'), cmd], { env: { ...process.env, KETTE_FAKE: path.join(ROOT, 'test/kette-fake.mjs'), KETTE_FAKE_LOG: log, KETTE_SCENARIO: scenario, GITHUB_RUN_ID: '500', GITHUB_REPOSITORY: 'x/y', GH_TOKEN: '' }, encoding: 'utf8' }); }
  catch (e) { out = String(e.stdout || ''); code = e.status; }
  return { out, code, api: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [] };
};
const disp = (r, wf) => r.api.filter(l => l === `POST /actions/workflows/${wf}/dispatches`).length;
{ const r = run('sammler', 'ok'); assert(r.code === 0 && disp(r, 'collect.yml') === 1 && disp(r, 'waechter.yml') === 0 && /Takt 20 Min.*warte 900 s/.test(r.out) && /Partnerkette waechter.yml: aktiv/.test(r.out), `Sammler normal: ein Anstoß, Wächter aktiv (${r.out.split('\n').filter(Boolean).slice(-3).join(' | ')})`); }
{ const r = run('sammler', 'neben'); assert(r.code === 0 && disp(r, 'energie.yml') === 1 && disp(r, 'oepnv-live.yml') === 0 && disp(r, 'collect.yml') === 1, 'Nebenläufe: Energie angestoßen, laufendes „ÖPNV live“ nicht doppelt, Sammler-Kette unverändert'); }
{ const r = run('sammler', 'fehlstart'); assert(r.code === 0 && disp(r, 'collect.yml') === 2 && /collect.yml: fehlstart/.test(r.out), `Fehlstart erst nach 2 Min. erkannt → zweiter Anstoß (${disp(r, 'collect.yml')})`); }
{ const r = run('sammler', 'haengt'); assert(r.code === 0 && disp(r, 'collect.yml') === 2 && r.api.some(l => /^POST \/actions\/runs\/\d+\/cancel$/.test(l)) && /collect.yml: haengt/.test(r.out), 'hängender neuer Lauf: abbrechen, neu anstoßen'); }
{ const r = run('sammler', 'wdeadhang'); assert(r.code === 0 && disp(r, 'waechter.yml') === 1 && r.api.includes('POST /actions/runs/300/cancel') && /Partnerkette waechter.yml: hängt/.test(r.out), 'Wächter hängt seit Stunden in der Warteschlange: Sammler bricht ihn ab und stößt einen neuen an'); }
{ const r = run('waechter', 'ok'); assert(r.code === 0 && disp(r, 'waechter.yml') === 1 && disp(r, 'collect.yml') === 0 && /Kette intakt/.test(r.out), 'Wächter: Sammler-Kette intakt, nächste Prüfung angestoßen'); }
{ const r = run('pruefen', 'wdeadhang'); assert(r.code === 0 && disp(r, 'waechter.yml') === 1 && disp(r, 'collect.yml') === 0, 'Prüfung aus einer dritten Kette: hängenden Wächter ersetzen, Sammler läuft'); }
// Vorlagen rufen das Skript auf
const tpl = (f) => readFileSync(path.join(ROOT, 'scripts', f), 'utf8');
assert(/node scripts\/kette\.mjs sammler/.test(tpl('collect-workflow.yml')) && /node scripts\/kette\.mjs waechter/.test(tpl('waechter-workflow.yml')) && /node scripts\/kette\.mjs pruefen/.test(tpl('chronos-workflow.yml')),
  'Vorlagen: Sammler, Wächter und Chronos rufen scripts/kette.mjs');

// Pausen des Sammlers für die Status-Seite
{ const T0 = Date.parse('2026-12-07T18:00:00Z'), m = 60e3, ats = [T0, T0 + 20 * m, T0 + 40 * m, T0 + 340 * m, T0 + 360 * m];
  const p = K.runPauses(ats); const by = K.pauseMinutesByDay(p, ['2026-12-07', '2026-12-08'], (t) => new Date(t + 3600e3).toISOString().slice(0, 10), (d) => Date.parse(`${d}T00:00:00Z`) - 3600e3);
  assert(p.length === 1 && p[0].min === 280 && by["2026-12-07"] === 240 && by['2026-12-08'] === 40, `Pause von 20:00 (Lauf 19:40 + Takt) bis 0:40 Ortszeit: 280 Min., 240 am 7., 40 am 8. (${JSON.stringify(by)})`); }
// Sammler-Pausen je Ortsstunde für die Prognose (latest.pauses) und Lieferlücken ohne diese Stunden
{ const T0 = Date.parse('2026-12-07T18:00:00Z'), m = 60e3, ats = [T0, T0 + 20 * m, T0 + 40 * m, T0 + 340 * m, T0 + 360 * m];
  const dOf = (t) => new Date(t + 3600e3).toISOString().slice(0, 10), hOf = (t) => new Date(t + 3600e3).getUTCHours();
  const P = K.pauseHours(K.runPauses(ats), { dayOf: dOf, hourOf: hOf });
  assert(P.length === 2 && P[0].day === '2026-12-07' && P[0].mask === (0b1111 << 20) && P[0].min === 240 && P[1].mask === 1 && P[1].min === 40,
    `Pause 20:00–0:40 Ortszeit: Stunden 20–23 am 7., Stunde 0 am 8. (40 Min. ≥ 30) (${JSON.stringify(P)})`);
  const G = K.withoutPauses([{ day: '2026-12-07', mask: (1 << 19) | (1 << 20), op: 'x' }, { day: '2026-12-08', mask: 1, op: 'y' }, { day: '2026-12-06', mask: 4, op: 'z' }], P);
  assert(G.length === 2 && G[0].mask === 1 << 19 && G[1].day === '2026-12-06', 'Lieferlücke ohne die Stunden der Sammler-Pause, ganz verdeckte entfallen'); }
console.log(`\n${bad ? `${bad} Fehler` : 'alle ok'}`); if (bad) process.exitCode = 1;
