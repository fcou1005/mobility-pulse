// @ts-check
// Angebotswechsel (01.01.2027): Anbieter neu in einer Gemeinde, neue Stadt, Flotte abgezogen, keine Daten mehr, wieder da – aus dem Vergleich
// mit allem, was je gesehen wurde. Fehlalarme vermeiden: „neu“ erst an zwei Tagen, „abgezogen“ erst nach drei vollen Tagen bei laufendem Feed;
// ist der Feed gestört, frühestens nach drei Wochen „keine Daten mehr“. Stand in angebot.json (Sammler, Phase angebot).

export const ANGEBOT = Object.freeze({ minNew: 10, confirmDays: 2, pendingDays: 7, minGone: 20, goneShare: 0.1, goneDays: 3, stillDays: 21, histDays: 3, keepDays: 90, maxItems: 500 });
const LIVE = new Set(['live', 'delayed', 'empty']);
const DAY = 864e5;
const dayDiff = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);
const median = (/** @type {number[]} */ xs) => { const a = [...xs].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const agsOf = (/** @type {string} */ key) => key.slice(0, key.indexOf('|'));
// nur Gemeinden: die Historie führt auch Bundessummen („DE||Art“)
const isPair = (/** @type {string} */ key) => /^(?!DE\|)[^|]+\|./.test(key);

/**
 * Was laut Tageshistorie (history/daily.json series „AGS|Anbieter|Art“ → Tag → [verfügbar, gesamt, …]) schon da war: je Paar der Median der
 * Tageswerte und der letzte Tag mit normaler Flotte; Paare an weniger als histDays Tagen zählen nicht.
 * @param {any} daily @returns {Record<string, { n: number, last: string }>}
 */
export function seedFromDaily(daily) {
  /** @type {Record<string, Record<string, number>>} */ const by = {};
  for (const [k, days] of Object.entries(/** @type {Record<string, Record<string, any[]>>} */ (daily?.series || {}))) {
    const [ags, op] = k.split('|'); if (!isPair(`${ags}|${op}`)) continue;
    const m = (by[`${ags}|${op}`] ||= {});
    for (const [d, v] of Object.entries(days)) m[d] = (m[d] || 0) + (Number(v?.[1]) || 0);
  }
  /** @type {Record<string, { n: number, last: string }>} */ const out = {};
  for (const [k, m] of Object.entries(by)) {
    const days = Object.keys(m).filter((d) => m[d] > 0).sort(); if (days.length < ANGEBOT.histDays) continue;
    const n = median(days.map((d) => m[d]));
    out[k] = { n: Math.round(n), last: /** @type {string} */ (days.filter((d) => m[d] >= ANGEBOT.goneShare * n).at(-1)) };
  }
  return out;
}

/** Paare „AGS|Anbieter“ dieses Laufs aus latest.json: Fahrzeuge je Art, liefernde Quellen, nicht bloß „vereinzelt“ @param {any} latest */
export function currentPairs(latest) {
  /** @type {Record<string, { n: number, types: Record<string, number>, src: string[], shown: boolean }>} */ const out = {};
  for (const [k, g] of Object.entries(/** @type {Record<string, any>} */ (latest?.groups || {}))) {
    const [ags, op, type] = k.split('|'); if (!op || !(g.total > 0)) continue;
    const p = (out[`${ags}|${op}`] ||= { n: 0, types: {}, src: [], shown: latest?.municipalities?.[ags]?.presence?.ops?.[op] !== 'vereinzelt' });
    p.n += g.total; p.types[type] = (p.types[type] || 0) + g.total;
  }
  for (const s of latest?.sources || []) {
    if (s.candidate || s.status === 'retired' || s.status === 'duplicate') continue;
    // auch ohne Fahrzeuge merken (gestörter Feed, leere Flotte): sonst weiß der Ausgangsstand nicht, welche Quelle zu einem Paar gehört
    for (const ags of s.municipalities || []) (out[`${ags}|${s.operator}`] ||= { n: 0, types: {}, src: [], shown: false }).src.push(s.id);
  }
  return out;
}

/** Läuft mindestens eine der Quellen eines Paars? @param {any} latest @returns {(ids: string[]) => boolean} */
export function healthyOf(latest) {
  const live = new Set((latest?.sources || []).filter((/** @type {any} */ s) => LIVE.has(s.status)).map((/** @type {any} */ s) => s.id));
  return (ids) => (ids || []).some((id) => live.has(id));
}

/**
 * Einen Lauf einarbeiten. prev = voriger Stand oder null (dann ist alles Vorhandene Ausgangsstand, ohne Meldungen).
 * @param {any} prev
 * @param {{ day: string, now: number, current: ReturnType<typeof currentPairs>, history?: ReturnType<typeof seedFromDaily>, healthy: (ids: string[]) => boolean, name?: (ags: string) => string }} o
 */
export function update(prev, { day, now, current, history = {}, healthy, name = (a) => a }) {
  /** @type {Record<string, any>} */ const pairs = {};
  /** @type {any[]} */ const events = [];
  if (!prev) {
    for (const k of new Set([...Object.keys(history), ...Object.keys(current)])) {
      const h = history[k], c = current[k]; if (!h && !c?.n) continue;
      const n = c?.n || 0, r = Math.max(h?.n || 0, n), low = !n || n < ANGEBOT.goneShare * r;
      pairs[k] = { s: 'da', r, ok: low && h ? h.last : day, h: day, l: 0, src: c?.src || [] };
    }
    return { state: { since: day, at: now, pairs, items: [] }, events };
  }
  // Gemeinden, in denen vor diesem Lauf schon ein Angebot bekannt war („neu“ statt „neue Stadt“)
  const known = new Set(Object.entries(prev.pairs || {}).filter(([, p]) => p.s !== 'warte').map(([k]) => agsOf(k)));
  for (const k of new Set([...Object.keys(prev.pairs || {}), ...Object.keys(current)])) {
    if (!isPair(k)) continue;
    const c = current[k], n = c?.n || 0, ags = agsOf(k), op = k.slice(ags.length + 1);
    const p = prev.pairs?.[k] ? { ...prev.pairs[k] } : { s: 'warte', r: n, c: 0, src: c?.src || [] };
    const emit = (/** @type {string} */ t, /** @type {any} */ extra = {}) => events.push({ t, ags, op, name: name(ags), day, at: now, n, types: c?.types || {}, ...extra });
    if (c?.src?.length) p.src = c.src;
    if (p.s === 'da') {
      if (n && n >= ANGEBOT.goneShare * p.r) {
        p.ok = day; p.l = 0; delete p.ld;
        if (p.h !== day) { p.h = day; p.r = n > p.r ? n : Math.round(p.r * 0.95 + n * 0.05); }
      } else if (p.r >= ANGEBOT.minGone) {
        if (healthy(p.src)) {
          if (p.ld !== day && p.ok !== day) { p.l = (p.l || 0) + 1; p.ld = day; }
          if (p.l > ANGEBOT.goneDays) { emit('weg', { r: p.r, since: p.ok }); p.s = 'weg'; p.c = 0; }
        } else if (dayDiff(p.ok, day) >= ANGEBOT.stillDays) { emit('still', { r: p.r, since: p.ok }); p.s = 'weg'; p.c = 0; }
      }
    } else if (n >= ANGEBOT.minNew && c?.shown && p.h !== day) {
      if (p.h && p.s === 'warte' && dayDiff(p.h, day) > ANGEBOT.pendingDays) p.c = 0;
      p.c = (p.c || 0) + 1; p.h = day;
      if (p.c >= ANGEBOT.confirmDays) { emit(p.s === 'weg' ? 'zurueck' : known.has(ags) ? 'neu' : 'stadt'); Object.assign(p, { s: 'da', r: n, ok: day, l: 0, c: 0 }); delete p.ld; }
    }
    // nie bestätigte Kleinstmengen nicht ewig mitschleppen
    if (p.s === 'warte' && !n && (!p.h || dayDiff(p.h, day) > ANGEBOT.pendingDays)) continue;
    pairs[k] = p;
  }
  const keep = (/** @type {any} */ e) => dayDiff(e.day, day) <= ANGEBOT.keepDays;
  return { state: { since: prev.since, at: now, pairs, items: [...events, ...(prev.items || []).filter(keep)].slice(0, ANGEBOT.maxItems) }, events };
}

/** Fahrzeugarten in Worten, größte zuerst */
const TYPE_DE = { scooter: 'E-Scooter', ebike: 'E-Bikes', bike: 'Fahrräder', cargo: 'Lastenräder', car: 'Autos', moped: 'E-Roller' };
const fmt = (/** @type {number} */ x) => new Intl.NumberFormat('de-DE').format(x);
const typeText = (/** @type {Record<string, number>} */ types, /** @type {number} */ n) => Object.entries(types || {}).sort((a, b) => b[1] - a[1])
  .map(([k, v]) => `${fmt(v)} ${TYPE_DE[/** @type {keyof typeof TYPE_DE} */ (k)] || 'Fahrzeuge'}`).join(', ') || `${fmt(n)} Fahrzeuge`;
const dateDe = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
const TITLE = { stadt: (/** @type {any} */ e) => `Neue Stadt: Sharing in ${e.name}`, neu: (/** @type {any} */ e) => `${e.op}: neu in ${e.name}`, weg: (/** @type {any} */ e) => `${e.op}: abgezogen aus ${e.name}`, still: (/** @type {any} */ e) => `${e.op}: keine Daten mehr aus ${e.name}`, zurueck: (/** @type {any} */ e) => `${e.op}: wieder in ${e.name}` };
const TEXT = {
  stadt: (/** @type {any} */ e) => `${e.op} ist jetzt in ${e.name} (${typeText(e.types, e.n)}). Bisher gab es dort kein Angebot in den Daten.`,
  neu: (/** @type {any} */ e) => `${e.op} ist jetzt in ${e.name} (${typeText(e.types, e.n)}).`,
  weg: (/** @type {any} */ e) => `Seit ${dateDe(e.since)} kaum noch Fahrzeuge (vorher rund ${fmt(e.r)}). Der Feed läuft – die Flotte ist abgezogen oder pausiert.`,
  still: (/** @type {any} */ e) => `Seit ${dateDe(e.since)} keine Fahrzeuge mehr in den Daten (vorher rund ${fmt(e.r)}). Der Feed ist gestört oder eingestellt.`,
  zurueck: (/** @type {any} */ e) => `${e.op} ist wieder in ${e.name} (${typeText(e.types, e.n)}).`,
};
const MANY = { stadt: 'neu in', neu: 'neu in', weg: 'abgezogen aus', still: 'keine Daten mehr aus', zurueck: 'wieder in' };

/**
 * Für die Liste auf der Seite: Einträge der letzten days Tage je Tag, Art und Anbieter zusammengefasst, Neuestes zuerst, Orte nach Name.
 * scope = AGS der gewählten Gemeinde oder 'DE', op = gewählter Anbieter oder 'all'.
 * @param {any[]} items @param {{ day: string, days?: number, scope?: string, op?: string }} o
 * @returns {{ day: string, t: string, op: string, places: any[] }[]}
 */
export function groupItems(items, { day, days = 30, scope = 'DE', op = 'all' }) {
  /** @type {Map<string, { day: string, t: string, op: string, places: any[] }>} */ const by = new Map();
  for (const e of items || []) {
    if (dayDiff(e.day, day) > days || (scope !== 'DE' && e.ags !== scope) || (op !== 'all' && e.op !== op)) continue;
    const k = `${e.day}|${e.t}|${e.op}`;
    (by.get(k) || by.set(k, { day: e.day, t: e.t, op: e.op, places: [] }).get(k))?.places.push(e);
  }
  const order = ['stadt', 'weg', 'still', 'neu', 'zurueck'];
  for (const g of by.values()) g.places.sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
  return [...by.values()].sort((a, b) => b.day.localeCompare(a.day) || order.indexOf(a.t) - order.indexOf(b.t) || a.op.localeCompare(b.op, 'de'));
}

/** Einträge für Alarme und Feeds: je Gemeinde einer; ab drei Gemeinden je Anbieter und Art gemeinsamer Titel für Push @param {any[]} events @param {number} now */
export function alarmItems(events, now) {
  /** @type {Map<string, any[]>} */ const by = new Map();
  for (const e of events || []) { const k = `${e.t}|${e.op}`; by.set(k, [...(by.get(k) || []), e]); }
  const out = [];
  for (const xs of by.values()) {
    for (const e of xs) {
      const t = /** @type {keyof typeof TITLE} */ (e.t);
      const item = /** @type {any} */ ({ id: `angebot:${e.ags}:${encodeURIComponent(e.op)}:${now}`, at: now, ags: e.ags, kind: 'angebot', op: e.op, level: t === 'weg' || t === 'still' ? 'warn' : 'info', title: TITLE[t](e), text: TEXT[t](e) });
      if (xs.length >= 3) item.bundle = { id: `angebot:${t}:${encodeURIComponent(e.op)}:${now}`, munis: xs.length, feeds: 0, title: `${e.op}: ${MANY[t]} ${xs.length} Gemeinden` };
      out.push(item);
    }
  }
  return out;
}
