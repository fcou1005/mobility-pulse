// Sammler (Phase oepnv): Taktlücken je Haltestelle (11.12.2026, ÖPNV-9 der Arbeitsliste, lib/pulse-oepnv-luecken.js).
// Lücken aus dem Fahrplan des Zwischenspeichers je Tagesart; Sharing in der Lücke aus diesem Lauf (ctx.allVehicles, ctx.allStations), Zustand je Feed
// in TRACK_DIR/oepnv-luecken<sfx>.json.gz. Rückgabe: (AGS) → Feld luecken oder null.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as LU from '../../lib/pulse-oepnv-luecken.js';
import { dayKind } from '../../lib/pulse-oepnv-einschr.js';
import { offsetMs } from '../../lib/pulse-zone.js';
import { dayOf } from '../../lib/pulse-track.js';

const DAY = 86400e3, addDay = (/** @type {string} */ d, /** @type {number} */ n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** @param {any} ctx @param {{ plan: any, ix: any, skip: Set<number>, now: number, sfx: string }} o */
export async function lueRun(ctx, { plan, ix, skip, now, sfx }) {
  const none = () => null; if (!plan?.P || !ix) return none;
  const P = plan.P, today = dayOf(now), ti = Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${P.day0}T12:00:00Z`)) / DAY);
  const idx = LU.repDays(P.days, ti, (i) => dayKind(addDay(P.day0, i)), skip), days = idx.map(i => (i == null ? null : addDay(P.day0, i)));
  const file = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-luecken${sfx}.json.gz`) : null; let st = null;
  try { st = file && existsSync(file) ? JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) : null; } catch { st = null; }
  if (st?.v !== LU.LUE.version) st = LU.emptyLue();
  // Lücken hängen nur vom Fahrplan und den gewählten Tagen ab: einmal je Tag rechnen (rund 60 s), sonst aus dem Zustand
  const gKey = `${P.day0}|${P.builtAt ?? ''}|${days.join()}|${P.trips}`;
  if (st.gaps?.key !== gKey) st.gaps = { key: gKey, by: [...LU.planGaps(P, ix, idx)] };
  const gaps = new Map(/** @type {Array<[string, any[][]]>} */ (st.gaps.by));
  const loc = now + offsetMs(now), minNow = Math.floor((loc % DAY) / 60e3);
  const obs = LU.observe(st, gaps, dayKind(today), minNow, LU.nearCounter(ctx.allVehicles || [], ctx.allStations || []), today);
  LU.pruneLue(st, addDay(today, -LU.LUE.keepDays)); if (file) await writeFile(file, gzipSync(JSON.stringify(st)));
  ctx.log(`ÖPNV-Taktlücken: ${[...gaps.values()].reduce((a, l) => a + l.length, 0)} Lücken in ${gaps.size} Gemeinden (Tage ${days.map(d => d?.slice(5) ?? '–').join(', ')}), ${obs} in diesem Lauf beobachtet, ${Object.keys(st.k).length} im Zustand`);
  return (/** @type {string} */ ags) => LU.lueDoc(st, ags, gaps.get(ags), days);
}
