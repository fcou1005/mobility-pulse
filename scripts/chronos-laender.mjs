// Chronos-2 für die Länder (29.11.2026, Felix: Europa und Japan „wie Deutschland“): Eingaben je Land aus dem Datenstand (laender/<Land>/events,
// weather, calendar.json), aufgeteilt auf mehrere Rechen-Jobs (Matrix im Workflow „Chronos-2“). Aufteilung nach Rechenaufwand (Gruppen × Stunden
// × Läufe), größte zuerst auf den jeweils leichtesten Job – bei gleichem Datenstand immer gleich.
// Aufruf: node scripts/chronos-laender.mjs <Datenstand> <Ausgabeordner> <Job 0…n-1> <Jobs n>  → <Ausgabeordner>/<Land>.json, Liste auf stdout
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chronosBundle, CHRONOS } from '../lib/pulse-chronos.js';

const [dir, out, shardArg = '0', shardsArg = '1'] = process.argv.slice(2), shard = +shardArg, shards = Math.max(1, +shardsArg);
if (!dir || !out || !(shard >= 0 && shard < shards)) { console.error('Aufruf: node scripts/chronos-laender.mjs <Datenstand> <Ausgabeordner> <Job> <Jobs>'); process.exit(2); }
const list = async (/** @type {string} */ d, /** @type {number} */ n) => (existsSync(d) ? (await readdir(d)).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-n).map(f => path.join(d, f)) : []);
const now = process.env.NOW ? Date.parse(process.env.NOW) : Date.now(), root = path.join(dir, 'laender');
/** @type {Array<{ cc: string, b: any, cost: number }>} */ const all = [];
for (const cc of existsSync(root) ? (await readdir(root)).filter(x => /^[A-Z]{2}$/.test(x)).sort() : []) {
  const d = path.join(root, cc);
  try {
    const docs = []; for (const f of await list(path.join(d, 'events'), CHRONOS.contextDays + CHRONOS.backDays)) docs.push(JSON.parse(await readFile(f, 'utf8')));
    const weather = []; for (const f of await list(path.join(d, 'weather'), CHRONOS.contextDays + CHRONOS.backDays + 3)) weather.push(JSON.parse(await readFile(f, 'utf8')));
    const cf = path.join(d, 'calendar.json'), calendar = existsSync(cf) ? JSON.parse(await readFile(cf, 'utf8')) : null;
    const b = chronosBundle({ docs, calendar, weather, now }); if (!b?.runs?.[0]?.groups?.length) continue;
    all.push({ cc, b, cost: b.runs.reduce((/** @type {number} */ a, /** @type {any} */ r) => a + r.groups.length * (r.n + r.horizon), 0) });
  } catch (e) { console.error(`${cc}: ${/** @type {any} */ (e).message} – übersprungen`); }
}
const load = Array(shards).fill(0), mine = [];
for (const x of all.sort((a, b) => b.cost - a.cost || a.cc.localeCompare(b.cc))) { const i = load.indexOf(Math.min(...load)); load[i] += x.cost; if (i === shard) mine.push(x); }
await mkdir(out, { recursive: true });
for (const x of mine) await writeFile(path.join(out, `${x.cc}.json`), JSON.stringify(x.b));
console.log(mine.map(x => x.cc).join(' '));
console.error(`Chronos-Länder Job ${shard + 1}/${shards}: ${mine.map(x => `${x.cc} ${x.b.runs[0].groups.length} Gruppen`).join(', ') || 'keine'} (Aufwand ${load[shard]} von ${load.reduce((a, c) => a + c, 0)})`);
