// @ts-check
// Mobility Pulse — Fahrplanwechsel-Vergleich (12.12.2026, N-3 der Arbeitsliste): Was ändert sich je Stadt am Fahrplanwechsel (zweiter Sonntag im
// Dezember und im Juni, fwPeriods in lib/pulse-oepnv-einschr.js)? Je Linie die üblichen Fahrten eines Werktags (Mo–Fr, Median über die Werktage)
// vorher und nachher, aus den Fahrten je Linie und Tag des Fahrplan-Zwischenspeichers (planDayCounts). Der Vergleich ist nur möglich, solange das
// Fahrplanfenster (ab gestern) Werktage auf beiden Seiten hat; der Sammler merkt sich das letzte Ergebnis und veröffentlicht es keepDays Tage lang.
// Wirkung auf Sharing: Fahrtbeginne der Gemeinde in den 7 Tagen ab dem Wechsel gegen die 7 Tage davor, geteilt durch dasselbe Verhältnis für ganz
// Deutschland (Differenz der Differenzen, ohne Bereinigung von Wetter und Ferien), sobald 7 Tage danach gemessen sind.
import { dayKind, fwPeriods, EIN } from './pulse-oepnv-einschr.js';

export const FPW = Object.freeze({ minTrips: 4, minChange: 0.2, top: 30, keepDays: 35, days: 7, earlyDays: 2, gapDrop: 0.6 }); // gapDrop: V-1, Fahrplanlücke nur bei weniger als 60 % der Fahrten nachher
export const FPW_FIELDS = Object.freeze(['linie', 'art', 'vorher', 'nachher']);
const DAY = 86400e3, dayStr = (/** @type {string} */ d0, /** @type {number} */ i) => new Date(Date.parse(`${d0}T12:00:00Z`) + i * DAY).toISOString().slice(0, 10);
const median = (/** @type {number[]} */ a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Vergleich für eine Gemeinde: { tag (erster Tag nach dem Wechsel), vorher: [Werktage], nachher: [Werktage], gesamt: [vorher, nachher], neu, weg, fields,
 * rows: [Linie, Art, vorher, nachher] (neue, entfallene und um mindestens minChange geänderte Linien ab minTrips Fahrten) } oder null, wenn das Fenster
 * keinen Wechsel mit Werktagen auf beiden Seiten enthält.
 * @param {Map<string, number[]>|undefined} lines Linie|Art → Fahrten je Tag @param {string} day0 @param {Set<number>} [skip] Tage ohne Vergleich (einNational: Ferien, Datenende)
 */
export function fpwDoc(lines, day0, skip = new Set()) {
  if (!lines?.size) return null; const n = [...lines.values()][0].length, per = fwPeriods(day0, n), days = Array.from({ length: n }, (_, i) => dayStr(day0, i));
  const cut = per.findIndex((p, i) => i > 0 && p !== per[i - 1]); if (cut < 0) return null;
  const before = [], after = []; for (let i = 0; i < n; i++) if (dayKind(days[i]) === 0 && !skip.has(i)) (i < cut ? before : after).push(i);
  if (!before.length || after.length < 2) return null;
  // je Linienname zusammen (12.12.2026): wechselt eine Linie mit dem Fahrplan ihre Verkehrsart im Feed (RE1 Regional- → Fernverkehrs-Typ, Berliner
  // M-Linien), stünde sie sonst einmal als entfallen und einmal als neu da; Art = die mit den meisten Fahrten
  const vor = byName(lines, before), aft = byName(lines, after), d = compare(vor, aft); if (!d) return null;
  // vor/aft: je Linie bleiben im Zwischenspeicher, damit das Nachher später aus einem neueren Fahrplan neu gerechnet werden kann (Q-1); nicht veröffentlicht
  return { tag: days[cut], vorher: before.map(i => days[i]), nachher: after.map(i => days[i]), ...d, vor: Object.fromEntries(vor), aft: Object.fromEntries(aft) };
}
/** Median je Linienname über die Tage idx: Map Name → [Fahrten, Art] (Art mit den meisten Fahrten) @param {Map<string, number[]>} lines @param {number[]} idx */
function byName(lines, idx) {
  /** @type {Map<string, [number, string, number]>} */ const by = new Map();
  for (const [k, a] of lines) { const [linie, art] = k.split('|'); if (EIN.skipArt.includes(art)) continue; const v = median(idx.map(i => a[i])), x = by.get(linie) || [0, art, -1]; x[0] += v; if (v > x[2]) { x[1] = art; x[2] = v; } by.set(linie, x); }
  return new Map([...by].map(([k, x]) => [k, /** @type {[number, string]} */ ([x[0], x[1]])]));
}
/** Vergleich aus Vorher und Nachher je Linienname: { gesamt, neu, weg, fields, rows, more } oder null ohne Fahrten @param {Map<string, [number, string]>} vor @param {Map<string, [number, string]>} aft */
function compare(vor, aft) {
  const rows = []; let tb = 0, ta = 0, neu = 0, weg = 0;
  for (const linie of new Set([...vor.keys(), ...aft.keys()])) {
    const [b, ab] = vor.get(linie) || [0, null], [c, ac] = aft.get(linie) || [0, null]; tb += b; ta += c; if (Math.max(b, c) < FPW.minTrips) continue;
    if (!b) neu++; else if (!c) weg++;
    if (!b || !c || Math.abs(c - b) / b >= FPW.minChange) rows.push([linie, (b >= c ? ab : ac) || ab || ac, Math.round(b), Math.round(c)]);
  }
  if (!tb && !ta) return null;
  rows.sort((/** @type {any[]} */ x, /** @type {any[]} */ y) => Math.abs(y[3] - y[2]) - Math.abs(x[3] - x[2]) || (x[0] < y[0] ? -1 : 1));
  return { gesamt: [Math.round(tb), Math.round(ta)], neu, weg, fields: FPW_FIELDS, rows: rows.slice(0, FPW.top), more: Math.max(0, rows.length - FPW.top) };
}
/** Linien ohne Fahrten nach dem Wechsel (ab minTrips vorher) @param {Record<string, [number, string]>|null|undefined} vor @param {Record<string, [number, string]>|null|undefined} aft */
export const fpwGone = (vor, aft) => Object.entries(vor || {}).filter(([k, [b]]) => b >= FPW.minTrips && !(aft?.[k]?.[0] > 0)).map(([k]) => k);
/**
 * Nachher neu (12.12.2026, Q-1): aus einem neueren Fahrplan, sobald er mindestens 2 Werktage ab dem Wechsel enthält, gegen das gemerkte Vorher. Trägt ein
 * Verbund seinen neuen Fahrplan erst nach dem Wechsel nach, stimmt der Vergleich danach wieder. seen: Linien, die laut Echtzeit nach dem Wechsel fahren –
 * stehen sie im Fahrplan noch ohne Fahrten, zählen sie nicht als entfallen (Feld gesehen). Rückgabe der aktualisierte Vergleich oder null.
 * @param {any} d gemerkter Vergleich @param {Record<string, [number, string]>} vor @param {Record<string, [number, string]>|null} aft0 gemerktes Nachher
 * @param {Map<string, number[]>|undefined} lines @param {string|null} day0 @param {Set<number>} [skip] @param {Set<string>} [seen]
 */
export function fpwRefresh(d, vor, aft0, lines, day0, skip = new Set(), seen = new Set(), teil = null) {
  if (!d?.tag || !vor) return null; const n = lines?.size && day0 ? [...lines.values()][0].length : 0; const days = Array.from({ length: n }, (_, i) => dayStr(/** @type {string} */ (day0), i));
  const after = []; for (let i = 0; i < n; i++) if (days[i] >= d.tag && dayKind(days[i]) === 0 && !skip.has(i)) after.push(i);
  const V = new Map(Object.entries(vor)); const fresh = after.length >= 2 && lines, A = fresh ? byName(/** @type {Map<string, number[]>} */ (lines), after) : new Map(Object.entries(aft0 || {})), nachher = fresh ? after.map(i => days[i]) : d.nachher;
  if (!A.size) return null;
  // Teilweises Vorher (V-1, aus dem alten Format): Linien außerhalb der gemeldeten Zeilen gelten als unverändert
  if (teil != null) for (const [k, x] of A) if (!V.has(k)) V.set(k, x);
  // Linien, die laut Echtzeit fahren, aber im Fahrplan ohne Fahrten stehen: mit dem Vorher weiterführen (nicht entfallen)
  const gesehen = [...V].filter(([k, [b]]) => b >= FPW.minTrips && seen.has(k) && !(A.get(k)?.[0] > 0)).map(([k]) => k);
  for (const k of gesehen) A.set(k, V.get(k)); const c = compare(V, A); if (!c) return null;
  if (teil != null) { c.gesamt[0] = Math.round(teil); c.teilweise = true; }
  return { ...d, nachher, ...c, gesehen: gesehen.length ? gesehen : undefined, aft: Object.fromEntries(A) };
}

/**
 * Zustand im alten Format (v1: { tag, at, nb, by }) ins Format von Q-1 (v2: zusätzlich vor, aft, weg0, seen) (13.12.2026, V-1). Vorher und Nachher je Linie
 * nur aus den gemeldeten Zeilen (höchstens FPW.top, geänderte Linien); teil = gemeldete Summe vorher je Gemeinde, fpwRefresh ergänzt die übrigen Linien als
 * unverändert. weg0 = Zeilen mit Fahrten vorher und keinen nachher.
 * @param {any} st
 */
export function fpwMigrate(st) {
  const vor = {}, aft = {}, weg0 = {}, teil = {};
  for (const [g, d] of Object.entries(st.by || {})) {
    const rows = /** @type {any[][]} */ (d?.rows || []);
    vor[g] = Object.fromEntries(rows.filter(r => r[2] > 0).map(r => [r[0], [r[2], r[1]]])); aft[g] = Object.fromEntries(rows.filter(r => r[3] > 0).map(r => [r[0], [r[3], r[1]]]));
    weg0[g] = rows.filter(r => r[2] >= FPW.minTrips && !r[3]).map(r => r[0]); teil[g] = d?.gesamt?.[0] ?? 0;
  }
  return { ...st, v: 2, vor, aft, weg0, teil, seen: {} };
}

/**
 * Wirkung auf Sharing aus events/daily-summary.json (days, groups 'AGS|Anbieter|Art' → [[start, …] je Tag]): { vorher, nachher, de, wirkung } oder null,
 * solange nicht je FPW.days Tage vor und ab dem Wechsel gemessen sind. wirkung = (nachher ÷ vorher) ÷ (Deutschland nachher ÷ vorher) − 1.
 * Seit 13.12.2026 (T-3): today schließt den angebrochenen Tag aus (vorher zählte am 6. Tag nach dem Wechsel der laufende Tag mit). Solange die 7 Tage
 * nach dem Wechsel nicht voll sind, ab 2 vollen Tagen eine vorläufige Wirkung: jeder volle Tag ab dem Wechsel gegen denselben Wochentag der Vorwoche
 * (vorlaeufig: true, tage: Zahl der Tage); die Vorwoche ist dabei dieselbe Folge von Wochentagen, darum ohne Verzerrung durch Wochenenden.
 * @param {any} daily @param {string} tag @param {{ today?: string|null }} [o]
 * @returns {Map<string, { vorher: number, nachher: number, de: number, wirkung: number, tage: number, vorlaeufig?: boolean }>}
 */
export function fpwSharing(daily, tag, { today = null } = {}) {
  const out = new Map(), days = daily?.days || [], i0 = days.indexOf(tag); if (i0 < FPW.days) return out;
  const full = (/** @type {number} */ i) => i < days.length && (!today || days[i] < today);
  /** @type {Array<[number, number]>} */ let pairs = [];
  if (full(i0 + FPW.days - 1)) for (let k = 0; k < FPW.days; k++) pairs.push([i0 - FPW.days + k, i0 + k]);
  else { for (let i = i0; i < i0 + FPW.days && full(i); i++) pairs.push([i - 7, i]); if (pairs.length < FPW.earlyDays) return out; }
  const by = new Map(); let B = 0, A = 0;
  for (const [g, rows] of Object.entries(daily.groups || {})) {
    const ags = g.slice(0, g.indexOf('|')); let b = 0, a = 0;
    for (const [ib, ia] of pairs) { b += rows[ib]?.[0] || 0; a += rows[ia]?.[0] || 0; }
    const x = by.get(ags) || [0, 0]; x[0] += b; x[1] += a; by.set(ags, x); B += b; A += a;
  }
  if (!B || !A) return out; const de = A / B, early = pairs.length < FPW.days, minB = early ? Math.ceil((100 * pairs.length) / FPW.days) : 100;
  for (const [ags, [b, a]] of by) if (b >= minB) out.set(ags, { vorher: b, nachher: a, de: Math.round(de * 1000) / 1000, wirkung: Math.round(((a / b) / de - 1) * 1000) / 1000, tage: pairs.length, ...(early ? { vorlaeufig: true } : {}) });
  return out;
}

/**
 * Feed-Einträge zum Fahrplanwechsel (12.12.2026, P-1 der Arbeitsliste): je Gemeinde einmal (Kennung fpw:<AGS>:<Tag>), vom Tag vor dem Wechsel bis
 * after Tage danach, ab minFleet Sharing-Fahrzeugen und nur mit neuen, entfallenen oder geänderten Linien, die sich um mindestens minDelta Fahrten je
 * Werktag ändern (kleine Linien und Rundungen bleiben weg). by: AGS → fpwDoc; veh: AGS → Fahrzeuge.
 * @param {Record<string, any>|null|undefined} by @param {{ now: number, today: string, seen?: Set<string>, name?: (ags: string) => string, veh?: Record<string, number> }} o
 */
export const FPW_AL = Object.freeze({ minFleet: 50, before: 1, after: 3, minDelta: 8, list: 4, manyGone: 5, korrDays: 14 });
export function fpwAlarms(by, { now, today, seen = new Set(), name = (a) => a, veh = {} }) {
  const out = [], fmt = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE').format(x);
  for (const [ags, d] of Object.entries(by || {})) {
    if (!d?.tag || (veh[ags] || 0) < FPW_AL.minFleet) continue;
    // Korrektur (Q-1): Linien, die die erste Meldung als entfallen nannte, fahren laut Echtzeit oder nachgemeldetem Fahrplan doch – einmal je Gemeinde
    const kid = `fpw-korr:${ags}:${d.tag}`, kd = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${d.tag}T12:00:00Z`)) / DAY;
    if (d.korrigiert?.length && !seen.has(kid) && kd >= 0 && kd <= FPW_AL.korrDays) {
      const K = /** @type {any[][]} */ (d.korrigiert), how = (/** @type {string} */ w) => K.filter(x => x[1] === w).map(x => x[0]), e = how('echtzeit'), f = how('fahrplan');
      out.push({ id: kid, at: now, ags, kind: 'fahrplan', level: 'info', title: `Fahrplanwechsel in ${name(ags)}: ${K.length === 1 ? '1 Linie fährt' : `${fmt(K.length)} Linien fahren`} doch`,
        text: `Anders als zuerst gemeldet ${K.length === 1 ? 'fährt' : 'fahren'} ${K.map(x => x[0]).join(', ')} auch nach dem Wechsel${e.length ? ` (${e.join(', ')} laut Echtzeit` : ''}${f.length ? `${e.length ? '; ' : ' ('}${f.join(', ')} laut nachgemeldetem Fahrplan` : ''}). Werktags fahren jetzt laut Fahrplan ${fmt(d.gesamt[1])} statt ${fmt(d.gesamt[0])} Fahrten; die Disposition nimmt nur noch die Halte tatsächlich gekürzter Linien als Ziele.` });
    }
    // Fahrplanlücke (V-1): Echtzeit-Fahrzeuge fahren auf Linien, die der veröffentlichte Fahrplan nicht kennt – einmal je Gemeinde und Wechsel
    const lid = `fpw-luecke:${ags}:${d.tag}`;
    if (d.luecke != null && !seen.has(lid) && kd >= 0 && kd <= FPW_AL.korrDays) {
      const nw = (d.rows || []).filter((/** @type {any[]} */ r) => r[2] && !r[3]).length + (d.more || 0);
      out.push({ id: lid, at: now, ags, kind: 'fahrplan', level: 'info', title: `Fahrplan für ${name(ags)} unvollständig gemeldet`,
        text: `Nach dem Fahrplanwechsel kennt der veröffentlichte Fahrplan werktags nur ${fmt(d.gesamt[1])} statt ${fmt(d.gesamt[0])} Fahrten, ${d.lueckeArt === 'vorwoche' ? `und die Echtzeit-Daten der Stadt liegen heute bei ${fmt(Math.round(d.luecke * 100))} % desselben Wochentags der Vorwoche: Der Verbund fehlt in Fahrplan und Echtzeit, seine Fahrzeuge fahren aber weiter.` : `und nur ${fmt(Math.round(d.luecke * 100))} % der Echtzeit-Fahrten stehen darin: Die Fahrzeuge fahren weiter, der Verbund hat den neuen Fahrplan noch nicht gemeldet.`}${nw ? ` Die ${fmt(nw)} als entfallen gezählten Linien sind unsicher.` : ''} Die Disposition nennt ihre Halte nicht als Ziele; Abfahrtstafel, Prognose je Fahrt und Taktlücken sind für die Stadt unvollständig, bis der Fahrplan nachgeliefert ist.` });
    }
    if (d.luecke != null) continue; // keine Meldung „entfallen“ aus einem unvollständigen Fahrplan
    const id = `fpw:${ags}:${d.tag}`, dd = (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${d.tag}T12:00:00Z`)) / DAY; if (seen.has(id) || dd < -FPW_AL.before || dd > FPW_AL.after) continue;
    const big = (d.rows || []).filter((/** @type {any[]} */ r) => !r[2] || !r[3] || Math.abs(r[3] - r[2]) >= FPW_AL.minDelta); if (!big.length) continue;
    const neu = big.filter((/** @type {any[]} */ r) => !r[2]), weg = big.filter((/** @type {any[]} */ r) => !r[3]), less = big.filter((/** @type {any[]} */ r) => r[2] && r[3] && r[3] < r[2]), more = big.filter((/** @type {any[]} */ r) => r[2] && r[3] && r[3] > r[2]);
    const rest = (/** @type {any[]} */ a) => (a.length > FPW_AL.list ? ` und ${fmt(a.length - FPW_AL.list)} weitere` : '');
    const L = (/** @type {any[][]} */ a) => a.slice(0, FPW_AL.list).map(r => r[0]).join(', ') + rest(a), C = (/** @type {any[][]} */ a) => a.slice(0, FPW_AL.list).map(r => `${r[0]} (${fmt(r[2])} → ${fmt(r[3])})`).join(', ') + rest(a);
    const parts = /** @type {string[]} */ ([neu.length && `${fmt(neu.length)} neu`, weg.length && `${fmt(weg.length)} entfallen`, less.length && `${fmt(less.length)} seltener`, more.length && `${fmt(more.length)} häufiger`].filter(Boolean));
    const p = d.gesamt?.[0] ? Math.round((d.gesamt[1] / d.gesamt[0] - 1) * 100) : null, dl = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${d.tag}T12:00:00Z`));
    out.push({ id, at: now, ags, kind: 'fahrplan', level: 'info', title: `Fahrplanwechsel in ${name(ags)}: Linien ${parts.join(', ')}`,
      text: `${dd <= 0 ? 'Ab' : 'Seit'} ${dl} gilt der neue Fahrplan. Werktags (Mo–Fr) fahren laut Fahrplan ${fmt(d.gesamt[1])} statt ${fmt(d.gesamt[0])} Fahrten${p != null ? ` (${p >= 0 ? '+' : '−'}${fmt(Math.abs(p))} %)` : ''}.${neu.length ? ` Neu: ${L(neu)}.` : ''}${weg.length ? ` Entfallen: ${L(weg)}.` : ''}${less.length ? ` Seltener: ${C(less)}.` : ''}${more.length ? ` Häufiger: ${C(more)}.` : ''}`
        + `${weg.length || less.length ? ' Wo Linien seltener fahren oder entfallen, ist mit mehr Nachfrage nach Sharing zu rechnen; die Disposition nennt die meistbedienten Halte dieser Linien zwei Wochen lang als Ziele.' : ''}`
        + `${weg.length >= FPW_AL.manyGone ? ` Grundlage ist der heute veröffentlichte Fahrplan. Wenn so viele Linien entfallen (hier ${fmt(weg.length)}), hat oft ein Verbund den neuen Fahrplan noch nicht vollständig gemeldet.` : ''}` });
  }
  return out;
}
/**
 * Linien, deren Halte Ziele werden (P-2): entfallen oder um minChange seltener, mindestens minDelta Fahrten je Werktag weniger – als Schlüssel
 * 'Linie|Art' der Fahrplan-Zählung (alle Arten des Namens, außer skipArt). @param {any} d fpwDoc @param {Iterable<string>} keys Schlüssel der Gemeinde
 */
export const fpwCutKeys = (d, keys) => { const names = new Set((d?.rows || []).filter((/** @type {any[]} */ r) => r[2] && r[2] - r[3] >= FPW_AL.minDelta && (r[2] - r[3]) / r[2] >= FPW.minChange).map((/** @type {any[]} */ r) => r[0]));
  return new Set([...keys].filter(k => { const [n, a] = k.split('|'); return names.has(n) && !EIN.skipArt.includes(a); })); };
