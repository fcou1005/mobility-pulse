// Mobility Pulse – Veranstaltungsziele und Überhang nach Terminen (S-10 der Arbeitsliste 11.12.2026: aus lib/pulse-event-places.js
// ausgelagert, das 573 von 600 Zeilen hatte). Importe weiter über die Fassade lib/pulse-event-places.js (export * from hier).
// Ringimport mit der Fassade (OVERHANG_MIN, supplyNear): beide nur in Funktionskörpern benutzt, also erst nach dem Laden.
import { OVERHANG_MIN, supplyNear } from './pulse-event-places.js';

const median = (/** @type {number[]} */ a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };

/**
 * Veranstaltungsziele (8.12.2026): Protokoll der Schätzungen vor dem Termin (Phase alarme) und Abgleich danach (Phase sport-termine).
 * recordTarget: Eintrag je Termin und Ort anlegen oder vor Beginn den letzten Bestand nachtragen; matchTargets: gemessene Ist/Grundlinie aus
 * venueEffects details eintragen (extra = Ist − Grundlinie), limited = das Angebot hat die Fahrten begrenzt (weniger Fahrzeuge vor Ort als Bedarf
 * und mindestens 80 % von ihnen zusätzlich genutzt). Rückgabe jeweils die neue Liste (höchstens TARGETS.keepDays Tage).
 */
export const TARGETS = Object.freeze({ keepDays: 60, limitedShare: 0.8 });
/** @param {any[]} list @param {any} e (event-supply-Eintrag) @param {{ now: number, day: string, pk: string, alarmed?: Set<string>|null }} o */
export function recordTarget(list, e, { now, day, pk, alarmed = null }) {
  const out = [...(list || [])], x = out.find(t => t.key === e.key);
  // opsLast (9.12.2026): Lücke je Anbieter [Anbieter, Fahrzeuge im Umkreis, Ziel] beim letzten Stand vor Beginn – für „dauerhaft zu knapp“ (targetStreaks)
  if (!x) out.push({ key: e.key, pk, day, ags: e.ags, place: e.place, title: e.title, beginn: e.beginn, need: e.need, ...(e.needBase != null && e.needBase !== e.need ? { needBase: e.needBase } : {}), avail: e.avail, at: now, availLast: e.avail, atLast: now, ...(e.opTargets?.length ? { opsLast: e.opTargets } : {}), ...(e.ov ? { ov: e.ov, lat: e.lat, lon: e.lon, endMs: e.endMs, opsAvailLast: e.ops || {}, ...(e.ovF != null ? { ovF: e.ovF } : {}), ...(e.ovSkip ? { ovSkip: true } : {}) } : {}), measured: null });
  else if (now < e.beginn) { x.availLast = e.avail; x.atLast = now; if (e.opTargets?.length) x.opsLast = e.opTargets; if (x.ov) x.opsAvailLast = e.ops || {}; }
  if (alarmed?.has(e.key)) (x || out[out.length - 1]).alarmAt ??= now; // Alarm „wenig Fahrzeuge“ gegeben → Ergebnis wird nach dem Termin gemeldet
  return out.filter(t => now - (t.beginn || 0) < TARGETS.keepDays * 86400e3);
}
/** @param {any[]} list @param {any[]} details [Ort, Tag, Ist, Grundlinie, Art] @param {string} today */
export function matchTargets(list, details, today) {
  const by = new Map((details || []).map(d => [`${d[0]}|${d[1]}`, d]));
  return (list || []).map(t => {
    if (t.measured || !(t.day < today)) return t;
    const d = by.get(`${t.pk}|${t.day}`); if (!d) return t;
    const extra = Math.round(d[2] - d[3]), lim = t.availLast < t.need && extra >= TARGETS.limitedShare * t.availLast;
    return { ...t, measured: { ist: d[2], base: d[3], extra, how: d[4], limited: lim } };
  });
}
/**
 * Einschätzung eines gemessenen Ziels (8.12.2026, Prognose-Tabelle, Ergebnis-Meldung, Wochenbericht): 'limited' = das Angebot war die Grenze,
 * 'hit' = zusätzliche Fahrten innerhalb ±30 % des Bedarfs, sonst 'less' bzw. 'more'; null ohne Messung.
 * @param {any} z auflagen/veranstaltungsziele.json-Eintrag
 */
export const targetVerdict = (z) => (!z?.measured ? null : z.measured.limited ? 'limited' : z.measured.extra >= 0.7 * z.need && z.measured.extra <= 1.3 * z.need ? 'hit' : z.measured.extra < z.need ? 'less' : 'more');
/**
 * Ergebnis nach dem Termin (8.12.2026): für Ziele mit Alarm „wenig Fahrzeuge“ (alarmAt) und Messung, die noch nicht gemeldet sind, je ein Eintrag fürs
 * Alarm-Protokoll und den Feed der Gemeinde (Art event, level info, follow = Nachtrag; zählt im Wochenbericht nicht als Alarm). Markiert reportedAt.
 * Rückgabe { items (neue Liste), results }.
 * @param {any[]|null|undefined} list @param {{ now: number, fmt?: (n: number) => string }} o
 */
export function targetResults(list, { now, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const results = /** @type {any[]} */ ([]);
  const items = (list || []).map(z => {
    if (!z.alarmAt || !z.measured || z.reportedAt) return z;
    const v = targetVerdict(z), m = z.measured;
    const say = { limited: 'Das Angebot war die Grenze: mit mehr Fahrzeugen wären vermutlich mehr Fahrten entstanden.', hit: 'Die Schätzung lag richtig (±30 %).', less: 'Weniger als geschätzt – die Warnung war hier zu vorsichtig.', more: 'Mehr als geschätzt.' }[/** @type {string} */ (v)];
    // an die Anbieter, die vor Beginn eine Lücke hatten (9.12.2026, opsLast): der Nachtrag erscheint auch in deren Feeds
    const gap = (z.opsLast || []).filter((/** @type {any[]} */ r) => r[2] > r[1]);
    results.push({ id: `event-result:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, follow: true, level: 'info', title: `${z.place}: Ergebnis nach ${z.title}`,
      text: `Im Umkreis von 500 m begannen ${fmt(Math.max(0, m.extra))} Fahrten mehr als an Tagen ohne Termin (${fmt(m.ist)} statt ${fmt(Math.round(m.base))}); geschätzt waren rund ${fmt(z.need)}, vor Beginn standen ${fmt(z.availLast)} verfügbare Fahrzeuge dort.${gap.length ? ` Lücke je Anbieter vor Beginn: ${gap.map((/** @type {any[]} */ r) => `${r[0]} ${fmt(r[1])} von ${fmt(r[2])}`).join(', ')}.` : ''} ${say}`,
      ...(gap.length ? { ops: gap.map((/** @type {any[]} */ r) => r[0]) } : {}) });
    return { ...z, reportedAt: now };
  });
  return { items, results };
}
/**
 * Dauerhaft zu knapp (9.12.2026): war das Angebot an einem Ort bei den letzten STREAK.n gemessenen Terminen jedes Mal die Grenze und hat keiner davon
 * schon gemeldet (streakAt), ein Alarm event mit den Anbietern mit der größten Lücke (opsLast des letzten Termins, höchstens STREAK.maxOps) in ops –
 * er erscheint in deren Feeds. Danach erst wieder nach STREAK.n weiteren begrenzten Terminen. Rückgabe { items (letzter mit streakAt), results }.
 * @param {any[]|null|undefined} list @param {{ now: number, fmt?: (n: number) => string }} o
 */
export const STREAK = Object.freeze({ n: 3, maxOps: 3 });
export function targetStreaks(list, { now, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const items = [...(list || [])], results = /** @type {any[]} */ ([]), by = /** @type {Map<string, number[]>} */ (new Map());
  items.forEach((z, i) => { if (z?.measured && z.pk) { const a = by.get(z.pk) || []; a.push(i); by.set(z.pk, a); } });
  for (const idx of by.values()) {
    const last = idx.sort((a, b) => items[a].beginn - items[b].beginn).slice(-STREAK.n).map(i => items[i]);
    if (last.length < STREAK.n || !last.every(z => z.measured.limited) || last.some(z => z.streakAt)) continue;
    const z = last[last.length - 1], gap = (z.opsLast || []).filter((/** @type {any[]} */ r) => r[2] > r[1]).sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => (b[2] - b[1]) - (a[2] - a[1])).slice(0, STREAK.maxOps);
    const ex = Math.round(median(last.map(x => Math.max(0, x.measured.extra)))), av = Math.round(median(last.map(x => x.availLast ?? x.avail ?? 0))), nd = Math.round(median(last.map(x => x.need)));
    results.push({ id: `event-streak:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, title: `${z.place}: ${STREAK.n}-mal in Folge zu wenig Fahrzeuge`,
      text: `Bei den letzten ${STREAK.n} Terminen (${last.map(x => x.title).join(', ')}) war das Angebot die Grenze: im Mittel ${fmt(ex)} Fahrten mehr als an Tagen ohne Termin bei ${fmt(av)} verfügbaren Fahrzeugen im Umkreis von 500 m, gebraucht wurden rund ${fmt(nd)}.${gap.length ? ` Größte Lücke zuletzt: ${gap.map((/** @type {any[]} */ r) => `${r[0]} ${fmt(r[1])} von ${fmt(r[2])}`).join(', ')}.` : ''} Zum nächsten Termin früher und mehr Fahrzeuge hinstellen.`,
      ...(gap.length ? { ops: gap.map((/** @type {any[]} */ r) => r[0]) } : {}) });
    const k = items.indexOf(z); items[k] = { ...z, streakAt: now };
  }
  return { items, results };
}
/**
 * Überhang nachmessen (10.12.2026): für Ziele mit vorgemerktem Überhang (ov, wirkung.anreise; die Disposition merkt die Abholung vor) im ersten Lauf
 * fromMin–toMin Minuten nach dem Ende die verfügbaren Fahrzeuge im Umkreis (supplyNear) gegen den letzten Stand vor Beginn: extra = jetzt − vorher.
 * Urteil 'yes' (≥ 70 % von ov), 'part' (≥ 30 %), sonst 'no'; markiert after = { at, avail, extra, v } und meldet je Termin einen Nachtrag (Art event,
 * follow, info) an die Gemeinde und die Anbieter mit dem größten Zuwachs (ops, höchstens 3). Schon eingesammelte Fahrzeuge fehlen in der Zählung.
 * Rückgabe { items (neue Liste), results }.
 * @param {any[]|null|undefined} list @param {{ now: number, vehicles?: any[], stations?: any[]|null, fmt?: (n: number) => string }} o
 */
export const AFTER_CHECK = Object.freeze({ fromMin: 120, toMin: 360, yes: 0.7, part: 0.3, maxOps: 3 });
export function overhangChecks(list, { now, vehicles = [], stations = null, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const C = AFTER_CHECK, results = /** @type {any[]} */ ([]);
  const items = (list || []).map(z => {
    if (!(z?.ov > 0) || z.after || !(z.endMs > 0) || z.lat == null || now < z.endMs + C.fromMin * 60e3 || now > z.endMs + C.toMin * 60e3) return z;
    // gelernt (11.12.2026, overhangFactors): vorgemerkt war ov × ovF; ovSkip oder 0 = nicht vorgemerkt → still messen (Urteil gegen ov), ohne Nachtrag
    const noted = z.ovSkip ? 0 : Math.round(z.ov * (z.ovF ?? 1)), ref = noted || z.ov;
    const s = supplyNear(z, vehicles, { stations }), before = z.availLast ?? z.avail ?? 0, extra = s.n - before, v = extra >= C.yes * ref ? 'yes' : extra >= C.part * ref ? 'part' : 'no';
    // Zuwachs je Anbieter (11.12.2026, after.ops, overhangOpShares): alle Anbieter vor Beginn oder jetzt, negativ als 0
    const opsR = Object.fromEntries([...new Set([...Object.keys(s.ops), ...Object.keys(z.opsAvailLast || {})])].map(op => [op, Math.max(0, (s.ops[op] || 0) - (z.opsAvailLast?.[op] || 0))]));
    const rise = Object.entries(opsR).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, C.maxOps);
    if (!noted) return { ...z, after: { at: now, avail: s.n, extra, v, noted: 0, ops: opsR } };
    const say = { yes: 'Der Überhang stand wirklich da – die Abholung lohnt sich hier.', part: 'Ein Teil davon stand da.', no: 'Kaum Überhang – die vorgemerkte Abholung war hier wohl unnötig.' }[v];
    const h = Math.round((now - z.endMs) / 360e4 * 10) / 10;
    results.push({ id: `event-after:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, follow: true, level: 'info', title: `${z.place}: Überhang nach ${z.title} nachgemessen`,
      text: `Vorgemerkt waren rund ${fmt(noted)} Fahrzeuge zum Einsammeln${z.ovF != null && z.ovF !== 1 ? ` (gelernt: ${fmt(Math.round(z.ovF * 100))} % des üblichen Überhangs von ${fmt(z.ov)})` : ''}. ${fmt(h)} h nach dem Ende standen im Umkreis von 500 m ${fmt(s.n)} verfügbare Fahrzeuge, vor Beginn ${fmt(before)} (${extra >= 0 ? '+' : '−'}${fmt(Math.abs(extra))}${rise.length ? `; Zuwachs ${rise.map(r => `${r[0]} +${fmt(/** @type {number} */ (r[1]))}`).join(', ')}` : ''}). ${say} Schon eingesammelte Fahrzeuge zählen nicht mit.`,
      ...(rise.length ? { ops: rise.map(r => r[0]) } : {}) });
    return { ...z, after: { at: now, avail: s.n, extra, v, noted, ops: opsR } };
  });
  return { items, results };
}
/**
 * Überhang lernen (11.12.2026): je Ort aus den letzten lastN Nachmessungen (after) der Median von extra / ov (gekappt 0 bis maxF) als Faktor f auf
 * den Überhang, den die Disposition vormerkt – ab minN Nachmessungen; skip, wenn die letzten skipN alle „unnötig“ waren (dann merkt die Disposition
 * dort nichts mehr vor, gemessen wird still weiter, ein Treffer hebt skip wieder auf). Rückgabe { Ort: { f, n, skip? } }.
 * @param {any[]|null|undefined} list
 */
export const AFTER_LEARN = Object.freeze({ minN: 2, lastN: 5, skipN: 3, maxF: 1.5, minRise: 10 });
export function overhangFactors(list) {
  const C = AFTER_LEARN, by = /** @type {Map<string, any[]>} */ (new Map()), out = /** @type {Record<string, { f: number, n: number, skip?: boolean }>} */ ({});
  for (const z of list || []) if (z?.after && z.ov > 0 && z.pk) { const a = by.get(z.pk) || []; a.push(z); by.set(z.pk, a); }
  for (const [pk, a] of by) {
    const last = a.sort((x, y) => x.beginn - y.beginn).slice(-C.lastN), skip = last.length >= C.skipN && last.slice(-C.skipN).every(z => z.after.v === 'no');
    if (last.length < C.minN) continue;
    out[pk] = { f: +Math.min(C.maxF, Math.max(0, median(last.map(z => z.after.extra / z.ov)))).toFixed(2), n: last.length, ...(skip ? { skip: true } : {}) };
  }
  return out;
}
/**
 * Überhang je Anbieter (11.12.2026): Anteil jedes Anbieters am Zuwachs (after.ops) der letzten lastN Nachmessungen je Ort mit zusammen mindestens
 * minRise Fahrzeugen Zuwachs, ab minN solchen – statt nach Flottengröße aufzuteilen. Anbieter, die da waren, aber nichts dazubekamen, stehen mit 0.
 * Rückgabe { Ort: { Anbieter: Anteil } }.
 * @param {any[]|null|undefined} list
 */
export function overhangOpShares(list) {
  const C = AFTER_LEARN, by = /** @type {Map<string, any[]>} */ (new Map()), out = /** @type {Record<string, Record<string, number>>} */ ({});
  for (const z of list || []) { const r = z?.after?.ops; if (!r || !z.pk) continue; const tot = Object.values(r).reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (+x || 0), 0); if (tot < C.minRise) continue; const a = by.get(z.pk) || []; a.push(z); by.set(z.pk, a); }
  for (const [pk, a] of by) {
    const last = a.sort((x, y) => x.beginn - y.beginn).slice(-C.lastN); if (last.length < C.minN) continue;
    const sum = /** @type {Record<string, number>} */ ({}); for (const z of last) for (const [op, x] of Object.entries(z.after.ops)) sum[op] = (sum[op] || 0) + (+x || 0);
    const tot = Object.values(sum).reduce((x, y) => x + y, 0); if (tot > 0) out[pk] = Object.fromEntries(Object.entries(sum).map(([op, x]) => [op, +(x / tot).toFixed(2)]));
  }
  return out;
}
const clockDe = (/** @type {number} */ ms) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(ms);
/**
 * Überhang-Vorschau (11.12.2026, Runde M): für Ziele mit vorgemerktem Überhang (ov × ovF, nicht skip), einmal je Termin vor dem Ende, ein Eintrag
 * an die Gemeinde und die Anbieter mit der erwarteten Zahl je Anbieter – Anteil gelernt aus dem Zuwachs (overhangOpShares), sonst nach den
 * Fahrzeugen am Ort vor Beginn (opsAvailLast). Art event, follow, info; markiert previewed. Rückgabe { items, results }.
 * @param {any[]|null|undefined} list @param {{ now: number, fromH?: number, maxOps?: number, fmt?: (n: number) => string }} o
 */
export function overhangPreviews(list, { now, fromH = 2, maxOps = 3, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const learned = overhangOpShares(list), results = /** @type {any[]} */ ([]);
  const items = (list || []).map(z => {
    if (!(z?.ov > 0) || z.ovSkip || z.previewed || !(z.endMs > now)) return z;
    const noted = Math.round(z.ov * (z.ovF ?? 1)); if (!(noted > 0)) return z;
    const L = learned[z.pk], near = z.opsAvailLast || {}, tot = Object.values(near).reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (+x || 0), 0);
    const share = L || (tot > 0 ? Object.fromEntries(Object.entries(near).map(([op, x]) => [op, (+x || 0) / tot])) : {});
    const per = Object.entries(share).map(([op, x]) => [op, Math.round(noted * x)]).filter(r => /** @type {number} */ (r[1]) > 0).sort((a, b) => /** @type {number} */ (b[1]) - /** @type {number} */ (a[1])).slice(0, maxOps);
    results.push({ id: `event-ov:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, follow: true, level: 'info', title: `${z.place}: Überhang nach ${z.title} erwartet`,
      text: `Nach dem Ende (gegen ${clockDe(z.endMs)}) bleiben dort meist rund ${fmt(noted)} Fahrzeuge mehr stehen als abfahren${z.ovF != null && z.ovF !== 1 ? ' (aus den Nachmessungen gelernt)' : ''}.${per.length ? ` Erwartet je Anbieter: ${per.map(r => `${r[0]} rund ${fmt(/** @type {number} */ (r[1]))}`).join(', ')} (${L ? 'nach dem Zuwachs bei früheren Terminen' : 'nach den Fahrzeugen am Ort vor Beginn'}).` : ''} Die Disposition merkt die Abholung ab ${clockDe(z.endMs + fromH * 3600e3)} vor.`,
      ...(per.length ? { ops: per.map(r => r[0]) } : {}) });
    return { ...z, previewed: now };
  });
  return { items, results };
}
/** vorgemerkter Überhang (11.12.2026): roher Überhang ov (wirkung.anreise) ab OVERHANG_MIN × gelernter Faktor; null ohne Vormerkung (zu klein, skip, Faktor 0) */
export const overhangNoted = (/** @type {number|null|undefined} */ ov, /** @type {{ f: number, skip?: boolean }|undefined} */ L) => (!(ov != null && ov >= OVERHANG_MIN) || L?.skip ? null : Math.round(ov * (L?.f ?? 1)) || null);
/** Überhang einer Gemeinde in einem Zeitraum (11.12.2026, Wochenbericht): { n, yes, part, no } der vorgemerkten und nachgemessenen Termine von von bis bis (Tage). */
export function overhangSummary(/** @type {any[]|null|undefined} */ list, /** @type {string} */ ags, /** @type {string} */ von, /** @type {string} */ bis) {
  const o = { n: 0, yes: 0, part: 0, no: 0 };
  for (const z of list || []) { if (z.ags !== ags || !(z.day >= von && z.day <= bis) || !(z.after?.noted > 0)) continue; o.n++; o[/** @type {'yes'|'part'|'no'} */ (z.after.v)]++; }
  return o;
}
/** Bilanz der Ziele einer Gemeinde in einem Zeitraum (Wochenbericht): { n, hit, limited, less, more } der gemessenen Termine von von bis bis (Tage). */
export function targetSummary(/** @type {any[]|null|undefined} */ list, /** @type {string} */ ags, /** @type {string} */ von, /** @type {string} */ bis) {
  const o = { n: 0, hit: 0, limited: 0, less: 0, more: 0 };
  for (const z of list || []) { if (z.ags !== ags || !(z.day >= von && z.day <= bis)) continue; const v = targetVerdict(z); if (!v) continue; o.n++; o[v]++; }
  return o;
}
/**
 * Ziele aus den Treffern lernen (8.12.2026): je Ort aus den gemessenen Veranstaltungszielen ein Faktor auf den Bedarf – Median von
 * zusätzliche Fahrten / Bedarf (ohne frühere Anpassung, needBase) ab minN gemessenen Terminen, begrenzt auf minF…maxF; hat das Angebot die Fahrten
 * mindestens limitedMin-mal begrenzt (die Messung zeigt dann nur, was die Fahrzeuge hergaben), mindestens limitedF und Alarm earlierH Stunden früher.
 * Rückgabe { [Ort]: { n, lim, f, earlierH } } nur für Orte mit mindestens minN gemessenen Terminen.
 */
export const LEARN = Object.freeze({ minN: 2, minF: 0.6, maxF: 1.5, limitedMin: 2, limitedF: 1.3, earlierH: 1.5 });
/** @param {any[]|null|undefined} items auflagen/veranstaltungsziele.json items */
export function targetFactors(items) {
  const by = /** @type {Record<string, { r: number[], lim: number }>} */ ({});
  for (const t of items || []) { const nb = t.needBase ?? t.need; if (!t.measured || !(nb > 0) || !t.pk) continue; const o = (by[t.pk] ??= { r: [], lim: 0 }); o.r.push(t.measured.extra / nb); if (t.measured.limited) o.lim++; }
  const out = /** @type {Record<string, { n: number, lim: number, f: number, earlierH: number }>} */ ({});
  for (const [pk, o] of Object.entries(by)) {
    if (o.r.length < LEARN.minN) continue; const b = o.r.sort((x, y) => x - y), n = b.length, med = (b[(n - 1) >> 1] + b[n >> 1]) / 2, lim = o.lim >= LEARN.limitedMin;
    const f = Math.min(LEARN.maxF, Math.max(lim ? LEARN.limitedF : LEARN.minF, med));
    out[pk] = { n, lim: o.lim, f: +f.toFixed(2), earlierH: lim ? LEARN.earlierH : 0 };
  }
  return out;
}
/**
 * Lernverlauf je Ort (9.12.2026): je Ort und ISO-Kalenderwoche (Tag des Termins) gemessene Termine, davon getroffen (±30 %) und vom Angebot begrenzt,
 * und der Faktor nach dieser Woche (targetFactors über alle Termine bis zum Sonntag; null = noch unter LEARN.minN). Letzte `weeks` Wochen mit Messung.
 * Rückgabe { weeks: ['2026-W49', …], rows: [{ pk, place, ags, n, cells: { [Woche]: { n, hit, lim, f } } }] } (Orte nach Terminen).
 * @param {any[]|null|undefined} items auflagen/veranstaltungsziele.json items
 */
export function targetHistory(items, { weeks = 6 } = {}) {
  const wk = (/** @type {string} */ day) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); const y = d.getUTCFullYear();
    return { key: `${y}-W${String(1 + Math.floor((d.getTime() - Date.UTC(y, 0, 1, 12)) / 604800e3)).padStart(2, '0')}`, sun: new Date(d.getTime() + 3 * 864e5).toISOString().slice(0, 10) }; };
  const M = (items || []).filter(z => z?.measured && z.pk).map(z => ({ z, day: z.day || new Date(z.beginn).toISOString().slice(0, 10) }));
  const W = /** @type {Map<string, string>} */ (new Map()); for (const x of M) { const w = wk(x.day); W.set(w.key, w.sun); }
  const keys = [...W.keys()].sort().slice(-weeks), rows = /** @type {Record<string, any>} */ ({});
  for (const k of keys) {
    const sun = /** @type {string} */ (W.get(k)), F = targetFactors(M.filter(x => x.day <= sun).map(x => x.z));
    for (const { z, day } of M) { if (wk(day).key !== k) continue; const r = (rows[z.pk] ??= { pk: z.pk, place: z.place, ags: z.ags || null, n: 0, cells: {} }), c = (r.cells[k] ??= { n: 0, hit: 0, lim: 0, f: null });
      c.n++; r.n++; const v = targetVerdict(z); if (v === 'hit') c.hit++; if (v === 'limited') c.lim++; }
    for (const r of Object.values(rows)) if (r.cells[k]) r.cells[k].f = F[r.pk]?.f ?? null;
  }
  return { weeks: keys, rows: Object.values(rows).sort((a, b) => b.n - a.n || String(a.place).localeCompare(String(b.place))) };
}
