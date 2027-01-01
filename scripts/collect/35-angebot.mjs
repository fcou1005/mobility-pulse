// Sammler, Phase „angebot“ (1.01.2027): Anbieter neu in einer Gemeinde, neue Stadt, abgezogen, wieder da (lib/pulse-angebot.js) → angebot.json;
// die Wechsel dieses Laufs gehen in ctx.angebot an die Phase „alarme“ (Feeds und Push). Der erste Lauf meldet nichts (Ausgangsstand aus latest
// und den letzten 30 Tagen der Historie). Ein unlesbarer Stand wird nicht überschrieben.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as AN from '../../lib/pulse-angebot.js';
import * as SV from '../../lib/pulse-schema.js';
import { dayOf } from '../../lib/pulse-track.js';

export async function run(ctx) {
  const { DATA, latest, log, now } = ctx;
  ctx.angebot = [];
  try {
    const file = path.join(DATA, 'angebot.json');
    const prev = existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : null;
    const dailyFile = path.join(DATA, 'history', 'daily.json');
    const history = !prev && existsSync(dailyFile) ? AN.seedFromDaily(JSON.parse(await readFile(dailyFile, 'utf8'))) : {};
    const name = (/** @type {string} */ a) => latest?.municipalities?.[a]?.name || ctx.boundaries?.features?.find((/** @type {any} */ f) => f.properties.ags === a)?.properties.name || a;
    const { state, events } = AN.update(prev, { day: dayOf(now), now, current: AN.currentPairs(latest), history, healthy: AN.healthyOf(latest), name });
    await writeFile(file, JSON.stringify(SV.withSchema('angebot', state)));
    ctx.angebot = events;
    const count = (/** @type {string} */ t) => events.filter((e) => e.t === t).length;
    log(`Angebot: ${Object.keys(state.pairs).length} Paare Gemeinde|Anbieter${events.length ? `; ${['stadt', 'neu', 'weg', 'still', 'zurueck'].filter(count).map((t) => `${t} ${count(t)}`).join(', ')}` : ''}${prev ? '' : ' (Ausgangsstand)'}`);
  } catch (e) { log(`Angebot: ${e.message}`); }
}
