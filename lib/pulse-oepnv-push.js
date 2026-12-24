// @ts-check
// Mobility Pulse — Push für „Meine Verbindungen“ (N-12, 24.12.2026): die gemerkten Strecken stehen als ein geheimer Wert (Secret NTFY_MEINE)
// beim Betreiber der Seite; vor jeder Abfahrt prüfen Sammler und ÖPNV-live-Lauf die Echtzeit und melden Verspätung oder möglichen Ausfall
// an ein ntfy-Thema. Reine Funktionen; Versand in scripts/oepnv-meine-push.mjs. Handbuch: handbuch/oepnv.md.
import { departures } from './pulse-oepnv-tafel.js';
import { atOf, hhmmOf, normList } from './pulse-oepnv-meine.js';
import { hashStr } from './pulse-core-base.js';

export const PUSH = Object.freeze({
  /** Minuten vor der gemerkten Uhrzeit, ab denen geprüft wird (der Sammler läuft alle rund 25 Minuten) */
  beforeMin: 45,
  /** so lange danach noch prüfen */
  afterMin: 5,
  /** ab so viel Verspätung melden (Minuten) */
  minDelay: 5,
  /** erneut melden erst je so viele Minuten mehr Verspätung */
  again: 10,
  /** Abfahrt gilt als die gemerkte, wenn ihre geplante Zeit höchstens so weit abweicht (Minuten) */
  matchMin: 5,
  /** ältere Live-Datei zählt nicht (Minuten) */
  staleMin: 20,
  topic: /^[A-Za-z0-9_-]{12,64}$/,
});

/** Wert für das Secret: Thema und Verbindungen kompakt @param {any[]} list @param {string} topic */
export const pushSecret = (list, topic) => JSON.stringify({ thema: topic, v: normList(list).map(e => [e.ags, e.station, e.linie, e.art, e.hhmm]) });

/** @param {string|undefined|null} s @returns {{ topic: string, list: any[] }|null} */
export function parseSecret(s) {
  try {
    const j = JSON.parse(String(s || ''));
    if (!PUSH.topic.test(String(j?.thema))) return null;
    const list = normList((j.v || []).map((/** @type {any[]} */ r) => ({ ags: r[0], station: r[1], linie: r[2], art: r[3], hhmm: r[4] })));
    return list.length ? { topic: j.thema, list } : null;
  } catch { return null; }
}

/** nächster Termin der gemerkten Uhrzeit im Prüffenster, sonst null @param {string} hhmm @param {number} now */
function due(hhmm, now) {
  for (const add of [0, 1]) { const t = atOf(hhmm, now, add); if (t >= now - PUSH.afterMin * 60e3 && t <= now + PUSH.beforeMin * 60e3) return t; }
  return null;
}

/**
 * Meldungen: [{ id, ags, kind: 'spaet'|'ausfall', delayMin, title, body }]. id enthält keine Klartexte und ändert sich je Tag und je
 * PUSH.again Minuten mehr Verspätung. @param {any[]} list @param {(ags: string) => any} liveOf oepnv/live/<AGS>.json oder null @param {number} now
 */
export function alerts(list, liveOf, now) {
  const out = [];
  for (const e of list) {
    const t = due(e.hhmm, now); if (t == null) continue;
    const live = liveOf(e.ags); if (!live?.at || now - live.at > PUSH.staleMin * 60e3) continue;
    const deps = departures(live, e.station, now, { max: 2000, backSec: 3600 }).filter(d => !d.endet);
    let best = null;
    for (const d of deps) {
      if (e.linie != null && d.linie !== e.linie) continue;
      const off = Math.abs(d.at - (d.verspaetung_s || 0) * 1000 - t); if (off > PUSH.matchMin * 60e3) continue;
      if (!best || off < best.off) best = { off, d };
    }
    const name = e.linie || 'Deine Verbindung', base = `${e.ags}|${e.station}|${e.linie}|${e.hhmm}|${hhmmOf(t)}|${new Date(t).toISOString().slice(0, 10)}`;
    if (best) {
      const min = Math.round((best.d.verspaetung_s || 0) / 60); if (best.d.plan || min < PUSH.minDelay) continue;
      out.push({ id: `mp-${hashStr(`${base}|${Math.floor((min - PUSH.minDelay) / PUSH.again)}`)}`, ags: e.ags, kind: 'spaet', delayMin: min, title: `${name}: ${min} Min. später`,
        body: `${e.station}: ${hhmmOf(t)} fährt voraussichtlich um ${hhmmOf(best.d.at)}${best.d.ziel ? ` Richtung ${best.d.ziel}` : ''}.` });
    } else if (deps.length && e.linie != null && (live.ausfall?.lines || []).some((/** @type {any[]} */ r) => r[0] === e.linie && r[2] > 0)) {
      out.push({ id: `mp-${hashStr(`${base}|ausfall`)}`, ags: e.ags, kind: 'ausfall', delayMin: null, title: `${name}: möglicher Ausfall`,
        body: `${e.station}: Die Abfahrt um ${hhmmOf(t)} steht nicht in den Echtzeitdaten, auf der Linie fallen Fahrten aus.` });
    }
  }
  return out;
}
