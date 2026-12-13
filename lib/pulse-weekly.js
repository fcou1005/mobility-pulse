// @ts-check
// Mobility Pulse — Wochenbericht am Montag (7.12.2026): je Gemeinde die abgelaufene Woche (Mo–So) gegen die Woche davor – Fahrten, je Anbieter,
// Fahrten je verfügbares Fahrzeug und Tag (events/daily-summary.json), Alarme der Woche (auflagen/alarme.json) und was diese Woche ansteht
// (Veranstaltungen mit Ort, dazu die gemessene Wirkung am Ort, veranstaltungen.json wirkung). Reine Funktionen; der Sammler (Phase alarme,
// scripts/collect/wochenbericht.mjs) liest die Dateien, schreibt auflagen/wochenbericht.json und schickt den Bericht per ntfy.

export const WEEKLY = Object.freeze({ fromHour: 6, lateDays: 1, minTrips: 100, maxOps: 3, maxEvents: 3, keepWeeks: 12, feedItems: 6, dropShare: 0.3, fleetTol: 0.15, dropMinTrips: 100 });
const fmtDe = (/** @type {number} */ n, d = 0) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
const addDays = (/** @type {string} */ day, /** @type {number} */ n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const weekday = (/** @type {string} */ day) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Montag
const chg = (/** @type {number} */ a, /** @type {number} */ b) => { if (!(b > 0)) return ''; const r = a / b - 1, p = Math.round(Math.abs(r) * 100); return p === 0 ? ' (±0 %)' : ` (${r > 0 ? '+' : '−'}${fmtDe(p)} %)`; };

/** ISO-Kalenderwoche eines Tages, z. B. { key: '2026-W49', kw: 49 } */
export function isoWeek(/** @type {string} */ day) {
  const th = Date.parse(`${addDays(day, 3 - weekday(day))}T12:00:00Z`), y = new Date(th).getUTCFullYear(); // Donnerstag derselben Woche
  const kw = 1 + Math.floor((th - Date.UTC(y, 0, 1, 12)) / 604800e3);
  return { key: `${y}-W${String(kw).padStart(2, '0')}`, kw };
}
/**
 * Fällig? Montag ab fromHour (bei Ausfall noch bis lateDays Tage danach), einmal je Woche. Rückgabe die Berichtswoche oder null.
 * @param {string|null} lastKey @param {string} today @param {number} hour
 */
export function weeklyDue(lastKey, today, hour) {
  const wd = weekday(today); if (wd > WEEKLY.lateDays || (wd === 0 && hour < WEEKLY.fromHour)) return null;
  const mon = addDays(today, -wd), von = addDays(mon, -7), bis = addDays(mon, -1), w = isoWeek(von);
  return w.key === lastKey ? null : { ...w, von, bis, prevVon: addDays(von, -7), prevBis: addDays(von, -1) };
}
/**
 * Kennzahlen einer Gemeinde aus events/daily-summary.json (groups 'AGS|Anbieter|Art' → je Tag [start, end, reloc, swap, vmin]).
 * @param {any} sum @param {string} ags @param {{ von: string, bis: string, prevVon: string, prevBis: string }} w
 */
export function weekFigures(sum, ags, w) {
  const days = sum?.days || [], f = sum?.fields || [], iS = f.indexOf('start'), iV = f.indexOf('vmin');
  const ix = (/** @type {string} */ a, /** @type {string} */ b) => days.map((/** @type {string} */ d, /** @type {number} */ i) => (d >= a && d <= b ? i : -1)).filter((/** @type {number} */ i) => i >= 0);
  const cur = ix(w.von, w.bis), prev = ix(w.prevVon, w.prevBis), ops = /** @type {Record<string, number[]>} */ ({});
  let t = 0, tp = 0, v = 0, vp = 0;
  for (const [k, rows] of Object.entries(sum?.groups || {})) {
    if (!k.startsWith(`${ags}|`)) continue; const op = k.split('|')[1], o = (ops[op] ??= [0, 0, 0, 0]); // Fahrten, Vorwoche, vmin, vmin Vorwoche
    for (const i of cur) { const r = rows[i]; if (!r) continue; t += r[iS] || 0; v += r[iV] || 0; o[0] += r[iS] || 0; o[2] += r[iV] || 0; }
    for (const i of prev) { const r = rows[i]; if (!r) continue; tp += r[iS] || 0; vp += r[iV] || 0; o[1] += r[iS] || 0; o[3] += r[iV] || 0; }
  }
  const perVeh = (/** @type {number} */ n, /** @type {number} */ vm) => (vm > 0 ? n / (vm / 1440) : null); // vmin = Fahrzeugminuten verfügbar → Fahrten je Fahrzeug und Tag
  const r2 = (/** @type {number|null} */ x) => (x == null ? null : +x.toFixed(2));
  // je Anbieter (8.12.2026): [Anbieter, Fahrten, Vorwoche, je Fahrzeug und Tag, Vorwoche, Fahrzeuge im Schnitt, Vorwoche] – Auslastung nur, wo Bestand
  // gemessen (vmin > 0); Fahrzeuge im Schnitt = verfügbare Fahrzeugminuten / 1.440 / Tage
  const veh = (/** @type {number} */ vm, /** @type {number} */ nd) => (vm > 0 && nd > 0 ? Math.round(vm / 1440 / nd) : null);
  return { trips: t, prevTrips: tp, days: cur.length, prevDays: prev.length, perVeh: perVeh(t, v), prevPerVeh: perVeh(tp, vp),
    ops: Object.entries(ops).filter(([, n]) => n[0] > 0).sort((a, b) => b[1][0] - a[1][0]).map(([op, n]) => [op, n[0], n[1], r2(perVeh(n[0], n[2])), r2(perVeh(n[1], n[3])), veh(n[2], cur.length), veh(n[3], prev.length)]) };
}
/**
 * Verlauf je Gemeinde (8.12.2026): Fahrten und Fahrten je Fahrzeug und Tag je ISO-Woche (nur vollständige Wochen mit 7 Tagen in
 * events/daily-summary.json), zusammengeführt mit dem bisherigen Verlauf (gleiche Woche: neuer Wert), höchstens WEEKLY.keepWeeks Wochen.
 * Rückgabe [[Wochenschlüssel, KW, Montag, Fahrten, je Fahrzeug|null]] aufsteigend.
 * idx = groupsByAgs(sum) (einmal je Lauf, sonst je Gemeinde alle Gruppen durchsucht). type (8.12.2026): nur diese Fahrzeugart (verlaufArt),
 * op: nur dieser Anbieter (verlaufOp).
 * @param {any} sum @param {string} ags @param {any[][]} prev @param {Map<string, any[][]>|null} [idx] @param {string|null} [type] @param {string|null} [op]
 */
export function weekHistory(sum, ags, prev = [], idx = null, type = null, op = null) {
  const days = sum?.days || [], f = sum?.fields || [], iS = f.indexOf('start'), iV = f.indexOf('vmin'), by = new Map(), mine = ((idx || groupsByAgs(sum)).get(ags) || []).filter((/** @type {any[]} */ g) => (!type || g[0] === type) && (!op || g[2] === op));
  days.forEach((/** @type {string} */ d, /** @type {number} */ i) => { const w = isoWeek(d), mon = addDays(d, -weekday(d)); let o = by.get(w.key); if (!o) by.set(w.key, o = { kw: w.kw, mon, n: new Set(), t: 0, v: 0 }); o.n.add(d);
    for (const [, rows] of mine) { const r = rows[i]; if (r) { o.t += r[iS] || 0; o.v += r[iV] || 0; } } });
  const out = new Map((prev || []).map(r => [r[0], r]));
  for (const [key, o] of by) if (o.n.size === 7 && o.t > 0) out.set(key, [key, o.kw, o.mon, Math.round(o.t), o.v > 0 ? +(o.t / (o.v / 1440 / 7) / 7).toFixed(2) : null]);
  return [...out.values()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).slice(-WEEKLY.keepWeeks);
}
/**
 * Wochen-Einträge je Anbieter für feeds/<AGS>-op-<Anbieter>.xml (9.12.2026): Fahrten mit Veränderung (nur bei gleich vielen Tagen), Anteil und Rang
 * nach Fahrten in der Gemeinde, Fahrten je verfügbares Fahrzeug und Tag mit Vorwoche und Rang (wo gemessen), Flotte im Mittel.
 * b = wochenbericht.json gemeinden[AGS] (anbieter [Anbieter, Fahrten, Vorwoche, je Fahrzeug, Vorwoche, Fahrzeuge, Vorwoche]).
 * @param {{ ags: string, name: string, week: { key: string, kw: number, von: string, bis: string }, b: any, at: number }} o
 */
export function opWeekItems({ ags, name, week, b, at }) {
  const rows = (b?.anbieter || []).filter((/** @type {any[]} */ r) => r[1] > 0), same = b?.tage === b?.tageVorwoche, tot = b?.fahrten || rows.reduce((x, r) => x + r[1], 0);
  const util = rows.filter((/** @type {any[]} */ r) => r[3] != null).sort((x, y) => y[3] - x[3]), dm = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
  return rows.map((/** @type {any[]} */ r, /** @type {number} */ i) => {
    const u = util.findIndex(x => x[0] === r[0]), lines = [`Fahrten: ${fmtDe(r[1])}${same ? chg(r[1], r[2]) : ''}, Anteil ${fmtDe(Math.round(r[1] / Math.max(1, tot) * 100))} % aller Fahrten in ${name} (Rang ${i + 1} ${rows.length >= 6 ? 'unter den 6 größten' : `von ${rows.length}`}).`];
    const fr = (b?.feeds || []).find((/** @type {any[]} */ f) => f[0] === r[0]); if (fr) lines.push(fr[1] >= RELIABLE ? 'Feed: durchgehend geliefert.' : `Feed: lieferte in ${fmtDe(Math.floor(fr[1] * 100))} % der Läufe (${downText(fr)}).`); // 10.12.2026
    if (u >= 0) lines.push(`Je verfügbares Fahrzeug und Tag ${fmtDe(r[3], 1)}${r[4] != null ? ` (Vorwoche ${fmtDe(r[4], 1)})` : ''}, Rang ${u + 1} von ${util.length}${r[5] ? `; Flotte im Mittel ≈ ${fmtDe(r[5])} Fahrzeuge${r[6] ? ` (Vorwoche ${fmtDe(r[6])})` : ''}` : ''}.`);
    return { id: `woche:${ags}:${encodeURIComponent(r[0])}:${week.key}`, at, ags, kind: 'woche', op: r[0], level: 'info', title: `${r[0]} in ${name}, KW ${week.kw} (${dm(week.von)} bis ${dm(week.bis)})`, text: lines.join('\n') };
  });
}
/** ab diesem Anteil verfügbarer Läufe gilt ein Feed in der Woche als durchgehend (10.12.2026) */
export const RELIABLE = 0.99;
/**
 * Zuverlässigkeit der Feeds je Anbieter in einer Gemeinde (10.12.2026). ledger: Jahresbuch (auflagen/verfuegbarkeit-<Jahr>.json, sources[id].d[Tag] =
 * [Läufe, verfügbar, Fehler]; Jahreswechsel: beide Jahre übergeben), srcAgs: coverage.json sourceAgs (zuletzt bekannte Gemeinden je Quelle, auch
 * während eines Ausfalls), ops: Quelle → Anbieter (ohne Dubletten und Kandidaten). Rückgabe [[Anbieter, Anteil verfügbarer Läufe, Stunden aus]]
 * (Stunden = Anteil nicht verfügbar × Tage mit Läufen × 24), die schwächsten zuerst. Eingefroren zählt nicht als verfügbar (Status stale).
 * @param {{ ledgers: any[], srcAgs: Record<string, string[]>|null, ops: Record<string, string>, ags: string, week: { von: string, bis: string } }} o
 */
export function feedReliability({ ledgers, srcAgs, ops, ags, week }) {
  const by = /** @type {Record<string, [number, number, Set<string>, number]>} */ ({});
  for (const [id, list] of Object.entries(srcAgs || {})) {
    if (!list.includes(ags) || !ops[id]) continue; const o = (by[ops[id]] ??= [0, 0, new Set(), 0]);
    for (const L of ledgers || []) for (const [day, r] of Object.entries(L?.sources?.[id]?.d || {})) if (day >= week.von && day <= week.bis && r[0] > 0) { o[0] += r[0]; o[1] += r[1]; o[2].add(day); o[3] += r[2] || 0; }
  }
  // 4. Wert (11.12.2026): davon Stunden mit Fehler (Feed nicht erreichbar, Jahresbuch r[2]); der Rest war veraltet oder eingefroren
  return Object.entries(by).filter(([, o]) => o[0] > 0).map(([op, o]) => { const down = Math.round((1 - o[1] / o[0]) * o[2].size * 24); return [op, +(o[1] / o[0]).toFixed(3), down, Math.min(down, Math.round(o[3] / o[0] * o[2].size * 24))]; })
    .sort((a, b) => /** @type {number} */ (a[1]) - /** @type {number} */ (b[1]) || String(a[0]).localeCompare(String(b[0])));
}
/**
 * Ausfall-Trend (11.12.2026): Verlauf der Feed-Zuverlässigkeit je Gemeinde (wochenbericht.json verlaufFeeds[AGS] = [[Woche, KW, Montag, feeds]],
 * feeds wie feedReliability, höchstens TREND.keep Wochen; das Jahresbuch hält Tage nur 10 Tage einzeln, ältere Wochen lassen sich nicht nachrechnen).
 * weakFeeds: Anbieter, die in den letzten TREND.inARow aufeinanderfolgenden Wochen unter TREND.below lagen → [[Anbieter, [[KW, Anteil, Stunden aus], …]]].
 */
export const TREND = Object.freeze({ keep: 8, below: 0.95, inARow: 2 });
/** Stunden aus mit Ursache (11.12.2026): „rund 8 Stunden aus: 5 nicht erreichbar, 3 veraltet oder eingefroren“ @param {any[]} f feedReliability-Zeile */
export const downText = (f) => `rund ${fmtDe(f[2])} Stunden aus${f[3] == null || !(f[2] > 0) ? '' : f[3] >= f[2] ? ', nicht erreichbar' : f[3] > 0 ? `: ${fmtDe(f[3])} nicht erreichbar, ${fmtDe(f[2] - f[3])} veraltet oder eingefroren` : ', veraltet oder eingefroren'}`;
/** @param {any[]|null|undefined} list @param {{ key: string, kw: number, von: string }} week @param {any[][]|null|undefined} feeds */
export function feedHistory(list, week, feeds) {
  const rest = (list || []).filter(e => e[0] !== week.key); if (!feeds?.length) return rest;
  return [...rest, [week.key, week.kw, week.von, feeds]].sort((a, b) => String(a[2]).localeCompare(String(b[2]))).slice(-TREND.keep);
}
/** @param {any[]|null|undefined} hist */
export function weakFeeds(hist) {
  const last = (hist || []).slice(-TREND.inARow); if (last.length < TREND.inARow) return [];
  for (let i = 1; i < last.length; i++) if (Math.round((Date.parse(`${last[i][2]}T12:00:00Z`) - Date.parse(`${last[i - 1][2]}T12:00:00Z`)) / 864e5) !== 7) return [];
  const out = [];
  for (const f of last[last.length - 1][3] || []) {
    const rows = last.map(e => { const g = (e[3] || []).find((/** @type {any[]} */ x) => x[0] === f[0]); return g ? [e[1], g[1], g[2], ...(g[3] != null ? [g[3]] : [])] : null; }); // 4. Wert (11.12.2026): Stunden nicht erreichbar
    if (rows.every(r => r && r[1] < TREND.below)) out.push([f[0], rows]);
  }
  return out;
}
/**
 * Alarm „Feed zwei Wochen in Folge unter 95 %“ (11.12.2026, Phase alarme liest den Wochenbericht): je Gemeinde und Anbieter aus weakFeeds der
 * Berichtswoche, einmal je Woche (seen = Kennungen im Protokoll). Art source, warn, op = Anbieter (erscheint auch in dessen Feed).
 * @param {any} doc auflagen/wochenbericht.json @param {{ now: number, seen?: Set<string>, name?: (ags: string) => string }} o
 */
export function feedTrendAlarms(doc, { now, seen = new Set(), name = (a) => a }) {
  const out = [], key = doc?.woche?.key; if (!key) return out;
  for (const [ags, hist] of Object.entries(doc.verlaufFeeds || {})) {
    if (hist[hist.length - 1]?.[0] !== key) continue;
    for (const [op, rows] of weakFeeds(hist)) {
      const id = `feed-trend:${ags}:${encodeURIComponent(op)}:${key}`; if (seen.has(id)) continue;
      out.push({ id, at: now, ags, kind: 'source', op, level: 'warn', title: `${op}: Feed ${TREND.inARow} Wochen in Folge unter ${fmtDe(TREND.below * 100)} %`,
        text: `${op} lieferte in ${name(ags)} ${rows.map((/** @type {any[]} */ r) => `in KW ${r[0]} ${fmtDe(Math.floor(r[1] * 100))} %`).join(' und ')} der Läufe (${rows.some((/** @type {any[]} */ r) => r[3] != null) ? rows.map((/** @type {any[]} */ r) => `KW ${r[0]}: ${downText([op, r[1], r[2], r[3]])}`).join('; ') : `rund ${rows.map((/** @type {any[]} */ r) => fmtDe(r[2])).join(' bzw. ')} Stunden aus`}). Die übliche Auflage verlangt 96 % im Kalenderjahr.` });
    }
  }
  return out;
}
/** Gruppen der Tageszusammenfassung je Gemeinde: Map(AGS → [[Fahrzeugart, Zeilen der Gruppe, Anbieter]]) @param {any} sum */
export function groupsByAgs(sum) { const m = new Map(); for (const [k, rows] of Object.entries(sum?.groups || {})) { const p = k.split('|'); let l = m.get(p[0]); if (!l) m.set(p[0], l = []); l.push([p[2] || '', rows, p[1] || '']); } return m; }
/** Anbieter einer Gemeinde in der Tageszusammenfassung (für verlaufOp) @param {Map<string, any[][]>} idx @param {string} ags */
export const opsOf = (idx, ags) => [...new Set((idx.get(ags) || []).map((/** @type {any[]} */ g) => g[2]).filter(Boolean))].sort();
/** Fahrzeugarten einer Gemeinde in der Tageszusammenfassung (für verlaufArt) @param {Map<string, any[][]>} idx @param {string} ags */
export const typesOf = (idx, ags) => [...new Set((idx.get(ags) || []).map((/** @type {any[]} */ g) => g[0]).filter(Boolean))].sort();
const KIND = /** @type {Record<string, string>} */ ({ source: 'Quelle', cap: 'Obergrenze', zones: 'Zonen', price: 'Preise', fleet: 'Flotte', oepnv: 'ÖPNV', demand: 'Nachfrage', gap: 'Lieferlücke', event: 'Veranstaltung' });
/**
 * Text des Berichts (deutsch wie die übrigen Feeds).
 * targets (8.12.2026): Bilanz der Veranstaltungsziele der Woche (lib/pulse-event-places.js targetSummary).
 * @param {{ name: string, week: { kw: number, von: string, bis: string }, fig: any, alarms?: Record<string, number>, events?: any[], nextCount?: number, targets?: { n: number, hit: number, limited: number, less: number, more: number }|null, feeds?: any[][]|null, overhang?: { n: number, yes: number, part: number, no: number }|null, weak?: any[][]|null, pt?: any, wb?: any }} o
 */
export function weeklyText({ name, week, fig, alarms = {}, events = [], nextCount = 0, targets = null, feeds = null, overhang = null, weak = null, pt = null, wb = null }) {
  if (!fig || !(fig.trips >= WEEKLY.minTrips)) return null;
  const dm = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`, lines = [];
  const same = fig.days === fig.prevDays;
  lines.push(`Fahrten: ${fmtDe(fig.trips)}${same ? chg(fig.trips, fig.prevTrips) : ''}${fig.days < 7 ? ` (Daten für ${fig.days} von 7 Tagen)` : ''}${fig.perVeh != null ? `; je verfügbares Fahrzeug und Tag ${fmtDe(fig.perVeh, 1)}${fig.prevPerVeh != null ? ` (Vorwoche ${fmtDe(fig.prevPerVeh, 1)})` : ''}` : ''}.`);
  if (fig.ops.length > 1) lines.push(`Anbieter: ${fig.ops.slice(0, WEEKLY.maxOps).map((/** @type {any[]} */ o) => `${o[0]} ${fmtDe(o[1])}${same ? chg(o[1], o[2]) : ''}`).join(', ')}.`);
  const util = fig.ops.filter((/** @type {any[]} */ o) => o[3] != null).slice(0, WEEKLY.maxOps); // Auslastung je Anbieter (8.12.2026)
  if (fig.ops.length > 1 && util.length) lines.push(`Fahrten je Fahrzeug und Tag: ${util.map((/** @type {any[]} */ o) => `${o[0]} ${fmtDe(o[3], 1)}${o[4] != null ? ` (Vorwoche ${fmtDe(o[4], 1)})` : ''}`).join(', ')}.`);
  // Auslastung fällt (8.12.2026): ein Anbieter mit mindestens dropShare weniger Fahrten je Fahrzeug bei fast gleicher Flotte (±fleetTol)
  const drops = same ? fig.ops.filter((/** @type {any[]} */ o) => o[3] != null && o[4] > 0 && o[2] >= WEEKLY.dropMinTrips && o[3] <= (1 - WEEKLY.dropShare) * o[4] && o[5] > 0 && o[6] > 0 && Math.abs(o[5] / o[6] - 1) <= WEEKLY.fleetTol) : [];
  if (drops.length) lines.push(`Auffällig: ${drops.slice(0, WEEKLY.maxOps).map((/** @type {any[]} */ o) => `${o[0]} ${fmtDe(o[3], 1)} statt ${fmtDe(o[4], 1)} Fahrten je Fahrzeug und Tag${chg(o[3], o[4])} bei gleicher Flotte (≈ ${fmtDe(o[5])} Fahrzeuge)`).join('; ')} – mehr Fahrzeuge als Nachfrage oder ungünstig verteilt.`);
  const al = Object.entries(alarms).filter(([, n]) => n > 0), nAl = al.reduce((s, [, n]) => s + n, 0);
  lines.push(nAl ? `Alarme: ${fmtDe(nAl)} (${al.sort((a, b) => b[1] - a[1]).map(([k, n]) => `${KIND[k] || k} ${fmtDe(n)}`).join(', ')}).` : 'Keine Alarme.');
  // Zuverlässigkeit der Feeds (10.12.2026, feedReliability): Anbieter unter 99 % mit Anteil der Läufe und Stunden aus
  if (feeds?.length) { const low = feeds.filter((/** @type {any[]} */ f) => f[1] < RELIABLE);
    lines.push(low.length ? `Feeds: ${low.slice(0, WEEKLY.maxOps).map((/** @type {any[]} */ f) => `${f[0]} lieferte in ${fmtDe(Math.floor(f[1] * 100))} % der Läufe (${downText(f)})`).join(', ')}${feeds.length > low.length ? `; ${feeds.length - low.length === 1 ? 'der übrige' : `die übrigen ${fmtDe(feeds.length - low.length)}`} durchgehend` : ''}.` : feeds.length === 1 ? `Feed ${feeds[0][0]}: durchgehend.` : `Feeds: alle ${fmtDe(feeds.length)} Anbieter durchgehend.`); }
  // Ausfall-Trend (11.12.2026, weakFeeds): zwei Wochen in Folge unter 95 %
  if (weak?.length) lines.push(`${TREND.inARow} Wochen in Folge unter ${fmtDe(TREND.below * 100)} %: ${weak.slice(0, WEEKLY.maxOps).map((/** @type {any[]} */ w) => `${w[0]} (${w[1].map((/** @type {any[]} */ r) => `KW ${r[0]}: ${fmtDe(Math.floor(r[1] * 100))} %`).join(', ')})`).join(', ')}.`);
  if (targets?.n) { const parts = [['hit', 'getroffen'], ['limited', 'vom Angebot begrenzt'], ['less', 'weniger als geschätzt'], ['more', 'mehr als geschätzt']].filter(([k]) => /** @type {any} */ (targets)[k] > 0).map(([k, w]) => `${fmtDe(/** @type {any} */ (targets)[k])} ${w}`);
    lines.push(`Veranstaltungsziele: ${fmtDe(targets.n)} ${targets.n === 1 ? 'Termin' : 'Termine'} gemessen – ${parts.join(', ')}.`); }
  // Überhang nach Terminen (11.12.2026, lib/pulse-event-places.js overhangSummary): vorgemerkt und nachgemessen
  if (overhang?.n) { const parts = [['yes', 'stand wirklich da'], ['part', 'teilweise'], ['no', 'kaum Überhang']].filter(([k]) => /** @type {any} */ (overhang)[k] > 0).map(([k, w]) => `${fmtDe(/** @type {any} */ (overhang)[k])} ${w}`);
    lines.push(`Überhang nach Terminen: ${fmtDe(overhang.n)} ${overhang.n === 1 ? 'Termin' : 'Termine'} nachgemessen – ${parts.join(', ')}.`); }
  if (pt) lines.push(ptText(pt)); // ÖPNV der Woche (12.12.2026, N-4)
  if (wb) lines.push(wbText(wb)); // Wettbewerb je Zelle (12.12.2026, N-6)
  if (events.length) lines.push(`Diese Woche: ${fmtDe(nextCount || events.length)} Termine, die größten: ${events.slice(0, WEEKLY.maxEvents).map(e => `${e.titel} (${[e.ort, e.tag].filter(Boolean).join(', ')})${e.wirkung ? ` – dort zuletzt ${e.wirkung} Fahrtbeginne im Umkreis` : ''}`).join('; ')}.`);
  return { title: `Wochenbericht ${name}, KW ${week.kw} (${dm(week.von)} bis ${dm(week.bis)})`, text: lines.join('\n') }; // Titel nur Latin-1: geht als HTTP-Kopfzeile an ntfy
}
/**
 * ÖPNV der Woche (12.12.2026, N-4) aus oepnv/<AGS>.json: Anteil pünktlicher Halte (unter 5 Min. verspätet, nicht ausgefallen) und ausgefallener Halte über die Tage der Berichtswoche
 * (hours), die unpünktlichsten Linien (lines, abklingend gezählt, ab minLineN Halten), wo Verspätung entsteht (abschnitte.tag) und angekündigte
 * Einschränkungen der nächsten 7 Tage (einschraenkungen.tage ab 5 % weniger Fahrten oder mit Ersatzverkehr). null ohne genug Halte.
 * @param {any} doc @param {{ von: string, bis: string }} week @param {string} today
 */
export function ptWeek(doc, week, today, { minN = 1000, minLineN = 500 } = {}) {
  const H = doc?.hours; if (!H?.days) return null; let n = 0, late = 0, skip = 0;
  H.days.forEach((/** @type {string} */ d, /** @type {number} */ i) => { if (d < week.von || d > week.bis) return; for (let h = 0; h < 24; h++) { n += H.n[i]?.[h] || 0; late += H.late[i]?.[h] || 0; skip += H.skip[i]?.[h] || 0; } });
  if (n < minN) return null;
  const lines = (doc.lines?.rows || []).filter((/** @type {any[]} */ r) => r[2] >= minLineN).map((/** @type {any[]} */ r) => [r[0], r[1], r[4] / r[2]]).sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => b[2] - a[2]).slice(0, 3);
  const segs = (doc.abschnitte?.tag || []).slice(0, 2).map((/** @type {any[]} */ r) => [r[0], r[2], r[3], r[9]]);
  const until = new Date(Date.parse(`${today}T12:00:00Z`) + 6 * 864e5).toISOString().slice(0, 10);
  const ein = (doc.einschraenkungen?.tage || []).filter((/** @type {any[]} */ r) => r[0] >= today && r[0] <= until && (r[1] >= 0.05 || r[3] > 0)).slice(0, 3);
  // Anschlüsse (12.12.2026, P-3): Anteil geplatzter Umstiege der Stadt und die Stationen mit dem höchsten Anteil ab 50 Umstiegen (anschluss, abklingend 7 Tage)
  const U = doc.anschluss, ums = U?.gesamt?.[0] >= 300 ? { share: U.gesamt[1] / U.gesamt[0], n: U.gesamt[0], top: (U.rows || []).filter((/** @type {any[]} */ r) => r[3] >= 50).slice(0, 3).map((/** @type {any[]} */ r) => [r[0], r[5]]) } : null;
  // Fahrplanwechsel (P-3): Änderungen im Bericht der Woche mit dem Wechsel, die Wirkung auf Sharing im Bericht der Woche danach
  const F = doc.fahrplanwechsel, fpw = F?.tag && F.tag >= week.von && F.tag <= week.bis ? { ...F, mode: 'change' } : F?.tag && F.sharing && F.tag >= addDays(week.von, -7) && F.tag < week.von ? { ...F, mode: 'wirkung' } : null;
  // Echtzeit-Abdeckung der Woche (Q-2): Anteil laufender Fahrten mit Echtzeit, gewichtet mit den gezählten Fahrten je Tag (echtzeit.tage)
  let ra = 0, rn = 0; for (const r of doc.echtzeit?.tage || []) if (r[0] >= week.von && r[0] <= week.bis && r[1] != null) { ra += r[1] * r[2]; rn += r[2]; }
  // Fahrplan-Abdeckung der Woche (13.12.2026, V-2): Anteil der Echtzeit-Fahrten, die der Fahrplan kennt, gewichtet wie oben (fahrplan.tage)
  let pa = 0, pn = 0; for (const r of doc.fahrplan?.tage || []) if (r[0] >= week.von && r[0] <= week.bis && r[1] != null) { pa += r[1] * r[2]; pn += r[2]; }
  return { n, punkt: (n - late - skip) / n, ausfall: skip / n, lines, segs, ein, ums, fpw, rt: rn >= 200 ? ra / rn : null, pl: pn >= 200 ? pa / pn : null };
}
const ptText = (/** @type {any} */ p) => {
  const pc = (/** @type {number} */ x) => `${fmtDe(Math.round(x * 1000) / 10, 1)} %`, dd = (/** @type {string} */ d) => `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d.slice(8, 10)}.${d.slice(5, 7)}.`;
  const dm = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`, F = p.fpw, names = (/** @type {any[][]} */ a) => a.slice(0, 4).map(r => r[0]).join(', ');
  const more = [p.ums ? `Anschlüsse: ${pc(p.ums.share)} von ${fmtDe(p.ums.n)} gezählten Umstiegen geplatzt${p.ums.top.length ? `; am häufigsten an ${p.ums.top.map((/** @type {any[]} */ r) => `${r[0]} (${pc(r[1])})`).join(', ')}` : ''}.` : '',
    F?.mode === 'change' && F.luecke != null ? `Fahrplanwechsel am ${dm(F.tag)}: Fahrplan unvollständig gemeldet (${F.lueckeArt === 'vorwoche' ? `Echtzeit-Daten bei ${pc(F.luecke)} der Vorwoche` : `nur ${pc(F.luecke)} der Echtzeit-Fahrten stehen im veröffentlichten Fahrplan`}); der Vergleich der Linien ist ausgesetzt.` :
    F?.mode === 'change' ? `Fahrplanwechsel am ${dm(F.tag)}: werktags ${fmtDe(F.gesamt[1])} statt ${fmtDe(F.gesamt[0])} Fahrten${(F.rows || []).some((/** @type {any[]} */ r) => !r[2]) ? `; neu: ${names(F.rows.filter((/** @type {any[]} */ r) => !r[2]))}` : ''}${(F.rows || []).some((/** @type {any[]} */ r) => !r[3]) ? `; entfallen: ${names(F.rows.filter((/** @type {any[]} */ r) => !r[3]))}` : ''}.` : '',
    F?.mode === 'wirkung' ? `Fahrplanwechsel am ${dm(F.tag)}: Sharing-Fahrten in der Woche danach ${F.sharing.wirkung >= 0 ? '+' : '−'}${fmtDe(Math.abs(Math.round(F.sharing.wirkung * 1000) / 10), 1)} % gegenüber der Woche davor, bereinigt um die Entwicklung in ganz Deutschland.` : ''].filter(Boolean);
  return [`ÖPNV: ${pc(p.punkt)} der Halte pünktlich (unter 5 Minuten Verspätung), ${pc(p.ausfall)} ausgefallen${p.lines.length ? `; am unpünktlichsten ${p.lines.map((/** @type {any[]} */ l) => `${l[0]} (${pc(l[2])})`).join(', ')}` : ''}${p.segs.length ? `; Verspätung entsteht vor allem ${p.segs.map((/** @type {any[]} */ s) => `zwischen ${s[1]} und ${s[2]} (${s[0]}, +${fmtDe(s[3], 1)} min je Fahrt)`).join(' und ')}` : ''}.${p.rt != null && p.rt < 0.5 ? ` Echtzeit gab es nur für ${pc(p.rt)} der laufenden Fahrten; die Werte gelten für diesen Teil.` : ''}${p.pl != null && p.pl < 0.5 ? ` Der veröffentlichte Fahrplan kannte nur ${pc(p.pl)} der Echtzeit-Fahrten (ein Verbund fehlt im Fahrplan); Linienwerte sind unvollständig.` : ''}${p.ein.length ? ` Angekündigt: ${p.ein.map((/** @type {any[]} */ r) => `${dd(r[0])} ${r[1] >= 0.05 ? `rund ${fmtDe(Math.round(r[1] * 100))} % weniger Fahrten` : 'Ersatzverkehr'}`).join(', ')}.` : ''}`, ...more].join('\n');
};
/**
 * ÖPNV-Verlauf je Gemeinde (12.12.2026, P-4): [[Woche, KW, Montag, Halte, Anteil pünktlich, Anteil ausgefallen]], höchstens keepWeeks, gleiche Woche ersetzt.
 * @param {any[][]|null|undefined} hist @param {{ key: string, kw: number, von: string }} week @param {{ n: number, punkt: number, ausfall: number, rt?: number|null }|null|undefined} o
 */
export function ptHistory(hist, week, o) {
  const h = (hist || []).filter(r => r[0] !== week.key); if (o) h.push([week.key, week.kw, week.von, o.n, Math.round(o.punkt * 1e4) / 1e4, Math.round(o.ausfall * 1e4) / 1e4, o.rt == null ? null : Math.round(o.rt * 1000) / 1000]);
  return h.sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-WEEKLY.keepWeeks);
}
/**
 * ÖPNV-Städtevergleich der Woche (P-4) aus wochenbericht.json verlaufPt: Rangliste nach Anteil pünktlicher Halte der neuesten Woche (ab minN Halten), mit
 * Vorwoche (Wert, Rang, Veränderung in Prozentpunkten). Rückgabe { key, kw, mon, rows: [{ ags, n, punkt, ausfall, rt, prev, chg, rank, prevRank }] } oder null. rt = Anteil laufender Fahrten mit Echtzeit (Q-2, null ohne Messung).
 * @param {any} doc
 */
export function ptRanking(doc, { minN = 5000 } = {}) {
  const V = /** @type {Record<string, any[][]>} */ (doc?.verlaufPt || {}); let key = '';
  for (const l of Object.values(V)) { const k = l?.[l.length - 1]?.[0]; if (k > key) key = k; }
  if (!key) return null;
  const mon = Object.values(V).map(l => l.find(r => r[0] === key)?.[2]).find(Boolean), prevMon = mon ? addDays(mon, -7) : null, cur = [], prevRows = [];
  for (const [ags, l] of Object.entries(V)) {
    const a = l.find(r => r[0] === key), b = l.find(r => r[2] === prevMon), okB = b && b[3] >= minN;
    if (a && a[3] >= minN) cur.push({ ags, n: a[3], punkt: a[4], ausfall: a[5], rt: a[6] ?? null, prev: okB ? b[4] : null, chg: okB ? Math.round((a[4] - b[4]) * 1e4) / 1e4 : null, rank: 0, prevRank: /** @type {number|null} */ (null) });
    if (okB) prevRows.push({ ags, v: b[4] });
  }
  cur.sort((x, y) => y.punkt - x.punkt || y.n - x.n); prevRows.sort((x, y) => y.v - x.v);
  const pr = new Map(prevRows.map((r, i) => [r.ags, i + 1])); cur.forEach((r, i) => { r.rank = i + 1; r.prevRank = r.prev != null ? pr.get(r.ags) ?? null : null; });
  return { key, kw: +key.slice(-2), mon, rows: cur };
}
/**
 * Wettbewerb der Woche (12.12.2026, N-6) aus ops-input/wettbewerb/<AGS>.json (scripts/collect/wettbewerb.mjs: letzte 7 Tage gegen die 7 davor): je
 * Zelle führt der Anbieter mit dem höchsten mittleren Bestand, wenn er mindestens minVeh Fahrzeuge hat und lead-mal so viele wie der Zweite (sonst
 * zählt die Zelle als offen). Je Anbieter Zellen vorn in beiden Wochen; Wechsel = Zellen mit Führung in beiden Wochen und anderem Anbieter, mit den
 * zwei häufigsten Richtungen. null ohne Vorwoche, mit weniger als zwei Anbietern oder unter minCells Zellen mit Führung in beiden Wochen.
 * @param {any} doc
 */
export function wbWeek(doc, { minVeh = 1, lead = 1.2, minCells = 20 } = {}) {
  if (!doc?.rows?.length || !doc.runs?.[0] || !doc.runs?.[1]) return null;
  /** @type {Map<string, any[][]>} */ const by = new Map(); for (const r of doc.rows) { let c = by.get(r[0]); if (!c) by.set(r[0], c = []); c.push(r); }
  const top = (/** @type {any[][]} */ rows, /** @type {number} */ i) => { const x = rows.filter(r => r[i] != null).sort((a, b) => b[i] - a[i]); return x.length && x[0][i] >= minVeh && !(x[1] && x[0][i] < lead * x[1][i]) ? x[0][1] : null; };
  /** @type {Map<string, number[]>} */ const cnt = new Map(), moves = new Map(); let both = 0, changed = 0;
  for (const rows of by.values()) {
    const a = top(rows, 2), b = top(rows, 3);
    for (const [op, j] of /** @type {[string|null, number][]} */ ([[a, 0], [b, 1]])) if (op) { const x = cnt.get(op) || [0, 0]; x[j]++; cnt.set(op, x); }
    if (a && b) { both++; if (a !== b) { changed++; const k = `${b}|${a}`; moves.set(k, /** @type {any} */ ((moves.get(k) || 0) + 1)); } }
  }
  if (cnt.size < 2 || both < minCells) return null;
  return { days: doc.days, both, changed, ops: [...cnt].map(([op, [n, p]]) => [op, n, p]).sort((x, y) => /** @type {number} */ (y[1]) - /** @type {number} */ (x[1])),
    moves: [...moves].sort((x, y) => /** @type {any} */ (y[1]) - /** @type {any} */ (x[1])).slice(0, 2).map(([k, n]) => [...k.split('|'), n]) };
}
const wbText = (/** @type {any} */ w) => `Wettbewerb (Zellen à 250 m, in denen ein Anbieter mit klarem Abstand die meisten Fahrzeuge hat, letzte 7 Tage gegen die 7 davor): ${w.ops.slice(0, WEEKLY.maxOps).map((/** @type {any[]} */ o) => `${o[0]} ${fmtDe(o[1])} (Vorwoche ${fmtDe(o[2])})`).join(', ')}; Führung gewechselt in ${fmtDe(w.changed)} von ${fmtDe(w.both)} Zellen${w.moves.length ? `, vor allem ${w.moves.map((/** @type {any[]} */ m) => `von ${m[0]} zu ${m[1]} (${fmtDe(m[2])})`).join(', ')}` : ''}.`;
/**
 * Städtevergleich der Woche (8.12.2026, Ansicht „Städte“): Rangliste der Gemeinden nach Fahrten je verfügbares Fahrzeug und Tag in der letzten
 * vollständigen ISO-Woche aus auflagen/wochenbericht.json verlauf, mit Vorwoche (Wert, Rang, Veränderung). Nur Gemeinden mit mindestens minTrips
 * Fahrten in der Woche (Vorwoche ebenso, sonst ohne Vergleich). op = Anbieter (verlaufOp, geht vor), type = Fahrzeugart (verlaufArt), sonst alle (verlauf).
 * Rückgabe { key, kw, mon, rows: [{ ags, trips, perVeh, prev, chg, rank, prevRank }] }.
 * @param {any} doc @param {{ minTrips?: number, type?: string|null, op?: string|null }} [o]
 */
export function weekRanking(doc, { minTrips = 700, type = null, op = null } = {}) {
  // je Fahrzeugart (8.12.2026): verlaufArt[AGS][Art]; E-Scooter und Stationsräder haben sehr verschiedene Fahrten je Fahrzeug; je Anbieter: verlaufOp[AGS][Anbieter]
  const sub = (/** @type {any} */ src, /** @type {string} */ k) => /** @type {Record<string, any[][]>} */ (Object.fromEntries(Object.entries(src || {}).map(([a, m]) => [a, /** @type {any} */ (m)?.[k]]).filter(([, l]) => l?.length)));
  const V = op && op !== 'all' ? sub(doc?.verlaufOp, op) : type && type !== 'all' ? sub(doc?.verlaufArt, type) : /** @type {Record<string, any[][]>} */ (doc?.verlauf || {}); let key = '';
  for (const l of Object.values(V)) { const k = l?.[l.length - 1]?.[0]; if (k > key) key = k; }
  if (!key) return null;
  const cur = [], prevRows = [], mon = Object.values(V).map(l => l.find(r => r[0] === key)?.[2]).find(Boolean), prevMon = mon ? addDays(mon, -7) : null;
  for (const [ags, l] of Object.entries(V)) {
    const a = l.find(r => r[0] === key), b = l.find(r => r[2] === prevMon);
    if (a && a[3] >= minTrips && a[4] != null) cur.push({ ags, trips: a[3], perVeh: a[4], prev: b && b[3] >= minTrips && b[4] != null ? b[4] : null, chg: /** @type {number|null} */ (null), rank: 0, prevRank: /** @type {number|null} */ (null) });
    if (b && b[3] >= minTrips && b[4] != null) prevRows.push({ ags, v: b[4] });
  }
  cur.sort((x, y) => y.perVeh - x.perVeh || y.trips - x.trips); prevRows.sort((x, y) => y.v - x.v);
  const pr = new Map(prevRows.map((r, i) => [r.ags, i + 1]));
  cur.forEach((r, i) => { r.rank = i + 1; r.prevRank = r.prev != null ? pr.get(r.ags) ?? null : null; r.chg = r.prev > 0 ? +(r.perVeh / r.prev - 1).toFixed(3) : null; });
  return { key, kw: +key.slice(-2), mon, rows: cur };
}
/**
 * Wochenberichte der Länder in einer Push-Nachricht (8.12.2026, Phase welt): je Land die Gemeinde mit den meisten Fahrten der Woche, mit Fahrten je
 * Fahrzeug und Veränderung zur Vorwoche (nur bei gleich vielen Tagen). docs = [[Land, auflagen/wochenbericht.json]]; fällig, wenn mindestens share der
 * Länder mit Bericht dieselbe neueste Woche haben. Rückgabe { key, title, text } oder null.
 * @param {Array<[string, any]>} docs @param {{ share?: number, max?: number, lang?: string }} [o]
 */
const RISER_MIN = 0.1;
export function landsWeekly(docs, { share = 0.8, max = 12, lang = 'de' } = {}) {
  const have = docs.filter(([, d]) => d?.woche?.key && Object.keys(d.gemeinden || {}).length); if (!have.length) return null;
  const key = have.map(([, d]) => d.woche.key).sort().at(-1), cur = have.filter(([, d]) => d.woche.key === key); if (cur.length < share * have.length) return null;
  const dn = (() => { try { return new Intl.DisplayNames([lang], { type: 'region' }); } catch { return null; } })();
  const cityOf = (/** @type {any} */ d, /** @type {string} */ ags) => /Wochenbericht (.+), KW/.exec(d.gemeinden?.[ags]?.title || '')?.[1] || ags;
  const rows = cur.map(([cc, d]) => { const [ags, g] = /** @type {[string, any]} */ (Object.entries(d.gemeinden).sort((a, b) => (b[1].fahrten || 0) - (a[1].fahrten || 0))[0]);
    // Aufsteiger (8.12.2026): größtes Plus bei Fahrten je Fahrzeug und Tag gegen die Vorwoche (weekRanking, beide Wochen ≥ 700 Fahrten), ab +10 %
    const up = (weekRanking(d)?.rows || []).filter(r => r.chg != null && r.chg >= RISER_MIN && r.ags !== ags && d.gemeinden?.[r.ags]).sort((a, b) => /** @type {number} */ (b.chg) - /** @type {number} */ (a.chg))[0] || null;
    return { cc, land: dn?.of(cc) || cc, city: cityOf(d, ags), trips: g.fahrten || 0, prev: g.tageVorwoche === g.tage ? g.vorwoche : null, perVeh: g.jeFahrzeug,
      up: up ? { city: cityOf(d, up.ags), chg: up.chg, perVeh: up.perVeh } : null }; })
    .sort((a, b) => b.trips - a.trips);
  const w = cur[0][1].woche, [, m1, d1] = w.von.split('-'), [, m2, d2] = w.bis.split('-');
  const line = (/** @type {any} */ r) => `${r.land} · ${r.city}: ${fmtDe(r.trips)} Fahrten${r.prev > 0 ? ` (${r.trips >= r.prev ? '+' : '−'}${fmtDe(Math.round(Math.abs(r.trips / r.prev - 1) * 100))} %)` : ''}${r.perVeh != null ? `, ${fmtDe(r.perVeh, 1)} je Fahrzeug und Tag` : ''}${r.up ? `; Aufsteiger ${r.up.city} +${fmtDe(Math.round(r.up.chg * 100))} % (${fmtDe(r.up.perVeh, 1)})` : ''}`;
  return { key, title: `Wochenberichte der Länder, KW ${w.kw} (${d1}.${m1}. bis ${d2}.${m2}.)`,
    text: `${rows.slice(0, max).map(line).join('\n')}${rows.length > max ? `\n${fmtDe(rows.length - max)} weitere Länder in der Ansicht „Länder“.` : ''}` };
}
