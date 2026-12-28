// Tankstellen in Frankreich (28.12.2026): Preise aus dem offenen Strom des Wirtschaftsministeriums (Licence Ouverte 2.0), ein Abruf je Lauf. Der Verlauf beginnt
// mit data/tanken-FR-verlauf.json (Jahresdatei 2026) und wächst danach täglich (tanken/verlauf.json.gz, privat: letzte Preise je Tankstelle).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import * as T from '../../lib/pulse-tanken.js';
import * as SV from '../../lib/pulse-schema.js';
import { readGz, writeGz } from './laden-stand.mjs';
import { getJson } from './quellen.mjs';

const URL_ = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/exports/json', r3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;
/** @param {{ dir: string, now: number, ua: string, tz: string, seed: string, log: (s: string) => void }} o */
export async function tankenFr({ dir, now, ua, tz, seed, log }) {
  await mkdir(path.join(dir, 'orte'), { recursive: true });
  const S = T.stations(await getJson(process.env.TANKEN_URL || URL_, { ua }), now); if (S.length < 100 && !process.env.TANKEN_URL) throw new Error(`nur ${S.length} Tankstellen`);
  const f = path.join(dir, 'verlauf.json.gz'), day = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(now)); let v = await readGz(f);
  if (!v) { const s = JSON.parse(await readFile(seed, 'utf8')); v = { tag: s.tage.at(-1), basis: {}, jetzt: {}, tage: s.tage, d: s.d }; }
  v = T.advance(v, S, day); await writeGz(f, v);
  const sum = T.priceSummary(S), tage = v.tage.slice(-90), p = /** @type {Record<string, number[]>} */ ({}), prog = /** @type {any} */ ({}), treffer = /** @type {any} */ ({});
  for (const k of Object.keys(sum)) { let x = sum[k].mittel; const back = []; for (let i = v.d[k].length - 1; i >= Math.max(0, v.d[k].length - tage.length); i--) { back.push(r3(x)); x -= v.d[k][i]; } p[k] = back.reverse(); prog[k] = T.outlookPrice(v.d[k]); treffer[k] = T.hindcast(v.d[k]); }
  const by = T.byDep(S), dep = Object.fromEntries(Object.entries(by).map(([d, rows]) => [d, Object.fromEntries(T.FUELS.map((k, i) => { const q = rows.map(r => r[T.PUMP.p][i]).filter((/** @type {number} */ x) => x > 0); return [k, q.length >= 3 ? r3(q.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0) / q.length) : null]; }).filter(([, x]) => x != null))]));
  await writeFile(path.join(dir, 'lage.json'), JSON.stringify(SV.withSchema('tanken', { at: now, tz, stationen: S.length, sum, verlauf: { tage, p }, prog, treffer, dep, namen: Object.fromEntries(S.filter(s => s.dep && s.dn).map(s => [s.dep, s.dn])) })));
  for (const [d, o] of Object.entries(by)) await writeFile(path.join(dir, 'orte', `${d}.json`), JSON.stringify(SV.withSchema('tanken', { at: now, o })));
  log(`Tanken: ${S.length} Tankstellen, Diesel ${sum.gazole?.mittel} €, in 7 Tagen ${prog.gazole?.[6] >= 0 ? '+' : ''}${((prog.gazole?.[6] || 0) * 100).toFixed(1)} Cent`);
}
