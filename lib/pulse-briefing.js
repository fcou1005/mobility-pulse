// @ts-check
// Mobility Pulse — Tagesbriefing am Morgen (18.11.2026, F32): je Gemeinde ein Eintrag mit Prognose des Tages, Akku, ÖPNV, Veranstaltungen und
// Obergrenze; einmal je Ortstag ab BRIEFING.fromHour, als Atom-Feed feeds/<AGS>-briefing.xml und (nur für ausgewählte Gemeinden) per ntfy.
// Reine Funktionen; der Sammler (Phase alarme) liest die Dateien und schreibt Feed und Zustand.

export const BRIEFING = Object.freeze({ fromHour: 6, maxEvents: 3, maxLines: 3, pushDefault: ['08111000'] });

/**
 * Prognose des Ortstags day aus forecast/latest.json (horizon.local, municipalities[AGS] je Horizont-Stunde): { total, peakH, peak, hours }.
 * @param {any} fc @param {string} ags @param {string} day
 */
export function dayForecast(fc, ags, day) {
  const local = fc?.horizon?.local || [], row = fc?.municipalities?.[ags]; if (!row) return null;
  let total = 0, peak = -1, peakH = null, hours = 0;
  local.forEach((/** @type {any[]} */ x, /** @type {number} */ i) => { if (x[0] !== day || !Number.isFinite(row[i])) return; total += row[i]; hours++; if (row[i] > peak) { peak = row[i]; peakH = x[1]; } });
  return hours ? { total: Math.round(total), peakH, peak: Math.round(peak), hours } : null;
}

/**
 * ÖPNV aus oepnv/<AGS>.json: Pünktlichkeit des Vortags (Stunden ohne Lücke), erwartete Verspätung der nächsten 3 Stunden, Linien mit den
 * höchsten erwarteten Anteilen. Rückgabe { yOk, yDay, late3, skip3, lines } oder null.
 * @param {any} doc @param {string} yesterday
 */
export function ptBrief(doc, yesterday) {
  if (!doc) return null;
  const H = doc.hours, i = H?.days?.indexOf(yesterday) ?? -1;
  let yOk = null;
  if (i >= 0) { let n = 0, bad = 0; for (let h = 0; h < 24; h++) { if (H.gap?.[i]?.[h]) continue; n += H.n[i][h] || 0; bad += (H.skip[i][h] || 0) + (H.late[i][h] || 0); } yOk = n ? (n - bad) / n : null; }
  const nx = (doc.prognose?.next || []).slice(0, 3), late3 = nx.length ? nx.reduce((s, x) => s + x[2], 0) / nx.length : null, skip3 = nx.length ? nx.reduce((s, x) => s + x[3], 0) / nx.length : null;
  const lines = (doc.prognose?.lines || []).slice(0, BRIEFING.maxLines).map((/** @type {any[]} */ l) => l[0]);
  return yOk == null && late3 == null ? null : { yOk, yDay: yesterday, late3, skip3, lines };
}

// Texte je Sprache (Runde AJ, 16.12.2026): Feed und Push bleiben deutsch, der Sammler schreibt textEn dazu (englische Oberfläche, „Meine Stadt“)
const NUM = { de: 'de-DE', en: 'en-GB' }, NF = new Map();
const num = (/** @type {'de'|'en'} */ l, /** @type {number} */ n, d = 0) => { const k = `${l}${d}`; let f = NF.get(k); if (!f) NF.set(k, (f = new Intl.NumberFormat(NUM[l], { maximumFractionDigits: d, minimumFractionDigits: d }))); return f.format(n); };
const TXT = {
  de: { fc: 'Prognose: {n} Fahrtbeginne', peak: ', Spitze {a}–{b} Uhr ({p})', akkuNow: 'Akku: jetzt {now} Fahrzeuge unter 20 %, bis 8 Uhr {m} weitere.', akku: 'Akku: bis 8 Uhr {m} Fahrzeuge zusätzlich unter 20 %.',
    pt: 'ÖPNV: gestern {ok} pünktlich', pt3: '; nächste 3 Stunden erwartet {late} verspätet, {skip} ausgefallen', ptLines: ' (am stärksten: {l})', ev: 'Veranstaltungen: ', seats: '{n} Plätze',
    rev: 'Gestern: ', revItem: '{place} {v} ({x} statt rund {need} zusätzliche Fahrten)', more: '; {n} weitere', cap: 'Obergrenze: {a} von {b} E-Scootern ({p}).', title: 'Briefing {name}, {d}.{m}.{y}',
    V: { hit: 'getroffen', limited: 'Angebot zu knapp', less: 'weniger als geschätzt', more: 'mehr als geschätzt' } },
  en: { fc: 'Forecast: {n} trip starts', peak: ', peak {a}:00–{b}:00 ({p})', akkuNow: 'Battery: {now} vehicles below 20 % now, {m} more by 08:00.', akku: 'Battery: {m} more vehicles below 20 % by 08:00.',
    pt: 'Public transport: {ok} on time yesterday', pt3: '; next 3 hours {late} expected late, {skip} cancelled', ptLines: ' (most affected: {l})', ev: 'Events: ', seats: '{n} seats',
    rev: 'Yesterday: ', revItem: '{place} {v} ({x} instead of about {need} extra trips)', more: '; {n} more', cap: 'Cap: {a} of {b} e-scooters ({p}).', title: 'Briefing {name}, {d}/{m}/{y}',
    V: { hit: 'on target', limited: 'supply too short', less: 'fewer than estimated', more: 'more than estimated' } },
};
const fill = (/** @type {string} */ s, /** @type {Record<string, any>} */ v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
/**
 * Text des Briefings (deutsch wie die übrigen Feeds; lang 'en' für die englische Oberfläche). parts: { fc, akku: akku.totals, pt, events: [{ titel, ort, cap, zeit }], cap: { total, limit } }.
 * review: [{ place, v (targetVerdict), extra, need }] gemessene Veranstaltungsziele des Vortags
 * @param {{ name: string, day: string, fc?: any, akku?: any, pt?: any, events?: any[], cap?: any, review?: any[] }} o @param {'de'|'en'} [lang]
 */
export function briefingText({ name, day, fc = null, akku = null, pt = null, events = [], cap = null, review = [] }, lang = 'de') {
  const [y, m, d] = day.split('-'), lines = [], T = TXT[lang] || TXT.de, n = (/** @type {number} */ x, k = 0) => num(lang, x, k), pct = (/** @type {number} */ x, k = 0) => `${n(x * 100, k)} %`;
  if (fc) lines.push(`${fill(T.fc, { n: n(fc.total) })}${fc.peakH != null ? fill(T.peak, { a: fc.peakH, b: fc.peakH + 1, p: n(fc.peak) }) : ''}.`);
  // morning zählt nur, wer bis zum Ziel neu unter 20 % fällt (lib/pulse-akku.js)
  if (akku && Number.isFinite(akku.morning)) lines.push(fill(Number.isFinite(akku.nowLow) ? T.akkuNow : T.akku, { now: n(akku.nowLow), m: n(akku.morning) }));
  if (pt) lines.push(`${fill(T.pt, { ok: pt.yOk == null ? '–' : pct(pt.yOk) })}${pt.late3 == null ? '' : fill(T.pt3, { late: pct(pt.late3, 1), skip: pct(pt.skip3, 1) })}${pt.lines?.length ? fill(T.ptLines, { l: pt.lines.join(', ') }) : ''}.`);
  if (events.length) lines.push(`${T.ev}${events.slice(0, BRIEFING.maxEvents).map(e => `${e.titel}${e.ort ? ` (${e.ort}${e.cap ? `, ${fill(T.seats, { n: n(e.cap) })}` : ''})` : ''}${e.zeit ? ` ${e.zeit}` : ''}`).join('; ')}.`);
  // Rückblick (8.12.2026): gemessene Veranstaltungsziele von gestern (lib/pulse-event-places.js targetVerdict), auch ohne Alarm
  if (review.length) lines.push(`${T.rev}${review.slice(0, BRIEFING.maxEvents).map(r => fill(T.revItem, { place: r.place, v: /** @type {any} */ (T.V)[r.v] || '', x: n(Math.max(0, Math.round(r.extra))), need: n(r.need) })).join('; ')}${review.length > BRIEFING.maxEvents ? fill(T.more, { n: n(review.length - BRIEFING.maxEvents) }) : ''}.`);
  if (cap && cap.limit) lines.push(fill(T.cap, { a: n(cap.total), b: n(cap.limit), p: pct(cap.total / cap.limit) }));
  if (!lines.length) return null;
  return { title: fill(T.title, { name, d, m, y }), text: lines.join('\n') };
}

/** Ist ein Briefing fällig? Einmal je Ortstag ab fromHour. @param {string|null} lastDay @param {string} day @param {number} hour */
export const briefingDue = (lastDay, day, hour, o = BRIEFING) => hour >= o.fromHour && lastDay !== day;
