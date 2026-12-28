#!/usr/bin/env node
// Laptop-Schritte prüfen (handbuch/laptop.md): Sind die Workflow-Dateien eingespielt, läuft „ÖPNV live“, ist die Repo-Beschreibung gesetzt?
// Ohne Anmeldung und ohne Abhängigkeiten (öffentliche GitHub-Adressen): node scripts/laptop-check.mjs
// Ausgabe je Schritt: „erledigt“, „offen“ (mit dem, was fehlt) oder „nicht prüfbar“. Exit 0, wenn nichts offen ist.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'fcou1005/mobility-pulse', RAW = `https://raw.githubusercontent.com/${REPO}`, API = `https://api.github.com/repos/${REPO}`;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const get = async (url, json = false) => { try { const r = await fetch(url, { headers: { 'user-agent': 'mobility-pulse-laptop-check', accept: json ? 'application/vnd.github+json' : '*/*' } }); if (!r.ok) return { status: r.status }; return { status: 200, body: json ? await r.json() : await r.text() }; } catch (e) { return { status: 0, err: String(/** @type {any} */ (e)?.message || e) }; } };
// Kopfkommentar und Leerzeilen am Rand zählen nicht (Vorlage: „# Vorlage für …“, eingespielt: „# Nur über die Weboberfläche ändern …“)
export const norm = (/** @type {string} */ s) => s.replace(/\r\n/g, '\n').split('\n').map(l => l.replace(/\s+$/, '')).join('\n').replace(/^(?:#.*\n|\n)+/, '').replace(/\n+$/, '');
/** erste abweichende Zeile zweier Texte (nach norm), für die Meldung */
export const firstDiff = (/** @type {string} */ a, /** @type {string} */ b) => { const x = norm(a).split('\n'), y = norm(b).split('\n'); for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) return { line: i + 1, want: (x[i] ?? '(Ende)').trim().slice(0, 90), have: (y[i] ?? '(Ende)').trim().slice(0, 90) }; return null; };

const STEPS = [
  ['L1', 'collect.yml', 'collect'], ['L1', 'waechter.yml', 'waechter'], ['L1', 'chronos.yml', 'chronos'],
  ['L2', 'geo.yml', 'geo'], ['L3', 'oepnv-live.yml', 'oepnv-live'], ['L7', 'energie.yml', 'energie'],
];

async function main() {
  const out = []; let open = 0, unknown = 0;
  const say = (/** @type {string} */ id, /** @type {'erledigt'|'offen'|'nicht prüfbar'} */ st, /** @type {string} */ txt) => { if (st === 'offen') open++; if (st === 'nicht prüfbar') unknown++; out.push(`${st === 'erledigt' ? '✓' : st === 'offen' ? '✗' : '?'} ${id.padEnd(3)} ${st.padEnd(13)} ${txt}`); };
  for (const [id, file, tpl] of STEPS) {
    const want = await readFile(path.join(ROOT, 'scripts', `${tpl}-workflow.yml`), 'utf8').catch(() => null) ?? (await get(`${RAW}/main/scripts/${tpl}-workflow.yml`)).body;
    const have = await get(`${RAW}/main/.github/workflows/${file}`);
    if (!want) { say(id, 'nicht prüfbar', `Vorlage scripts/${tpl}-workflow.yml nicht lesbar`); continue; }
    if (have.status === 404) { say(id, 'offen', `.github/workflows/${file} fehlt – aus scripts/${tpl}-workflow.yml anlegen`); continue; }
    if (have.status !== 200) { say(id, 'nicht prüfbar', `.github/workflows/${file}: ${have.status || have.err}`); continue; }
    const d = firstDiff(want, have.body);
    say(id, d ? 'offen' : 'erledigt', d ? `.github/workflows/${file} weicht ab Zeile ${d.line} von der Vorlage ab (Vorlage: „${d.want}“)` : `.github/workflows/${file} entspricht der Vorlage`);
  }
  // L4: ÖPNV live veröffentlicht (Branch oepnv-live, höchstens 45 Min. alt) und der Sammler läuft
  const idx = await get(`${RAW}/oepnv-live/oepnv/live/index.json`, false);
  if (idx.status === 404) say('L4', 'offen', 'Branch oepnv-live hat noch keinen Stand – Actions → ÖPNV live → Run workflow');
  else if (idx.status !== 200) say('L4', 'nicht prüfbar', `oepnv-live: ${idx.status || idx.err}`);
  else { let at = null; try { const j = JSON.parse(idx.body); at = j.at ?? Date.parse(j.generatedAt); } catch { /* unlesbar */ } const min = at ? Math.round((Date.now() - at) / 60000) : null; say('L4', min != null && min <= 45 ? 'erledigt' : 'offen', min == null ? 'oepnv/live/index.json ohne Zeitangabe' : `ÖPNV live zuletzt vor ${min} Min. veröffentlicht${min > 45 ? ' – Lauf prüfen (Actions → ÖPNV live)' : ''}`); }
  const st = await get(`${RAW}/data/status.json`);
  if (st.status === 200) { let min = null; try { min = Math.round((Date.now() - JSON.parse(st.body).at) / 60000); } catch { /* unlesbar */ } say('L4', min != null && min <= 60 ? 'erledigt' : 'offen', `Sammler: letzter Datenstand vor ${min ?? '?'} Min.${min != null && min > 60 ? ' – Kette steht, Actions → Sammler → Run workflow' : ''}`); }
  else say('L4', 'nicht prüfbar', `status.json: ${st.status || st.err}`);
  // L5: Beschreibung, Website und Themen des Repos
  const repo = await get(API, true);
  if (repo.status !== 200) say('L5', 'nicht prüfbar', `GitHub-API: ${repo.status || repo.err}`);
  else { const miss = [!repo.body.description && 'Beschreibung', !repo.body.homepage && 'Website', !(repo.body.topics || []).length && 'Themen'].filter(Boolean); say('L5', miss.length ? 'offen' : 'erledigt', miss.length ? `Repo-Angaben fehlen: ${miss.join(', ')}` : 'Beschreibung, Website und Themen gesetzt'); }
  console.log(out.join('\n'));
  console.log(`\n${open ? `${open} offen` : 'nichts offen'}${unknown ? `, ${unknown} nicht prüfbar (Netz?)` : ''}. Anleitung: handbuch/laptop.md`);
  process.exit(open ? 1 : 0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
