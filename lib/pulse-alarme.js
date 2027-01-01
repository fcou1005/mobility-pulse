// @ts-check
import { winterMonth } from './pulse-feiertage.js';
import { ZONE } from './pulse-zone.js';
// Mobility Pulse — Alarme und Feeds (S5.2, F3): Ereignisse je Gemeinde und Thema aus dem Vergleich mit dem vorigen Lauf, als Atom-Feed
// (feeds/<AGS>.xml alle Themen, feeds/<AGS>-<Thema>.xml je Thema). Themen: Obergrenze überschritten, Quelle aus, Zonen geändert,
// Preise geändert, Flottensprung. Ein Ereignis steht spätestens einen Lauf später im Feed (der Vergleich läuft in jedem Lauf).

export const KINDS = ['cap', 'source', 'zone', 'price', 'fleet', 'oepnv', 'demand', 'gap', 'event', 'storm', 'einschr', 'fahrplan', 'lizenz', 'laden', 'angebot'];
// Arten mit eigenem Feed je Gemeinde; „lizenz“ (T-1), „laden“ (30.12.2026) und „angebot“ (1.01.2027), alle selten, stehen nur im Gesamt-Feed der Gemeinde – sonst je 1.300 fast leere Dateien mehr
export const FEED_KINDS = KINDS.filter(k => k !== 'lizenz' && k !== 'laden' && k !== 'angebot');
export const KIND_DE = { cap: 'Obergrenze', source: 'Quelle aus', zone: 'Zonen geändert', price: 'Preise geändert', fleet: 'Flottensprung', oepnv: 'ÖPNV gestört', demand: 'Nachfrage weicht ab', gap: 'Liefert kaum Fahrzeuge', event: 'Veranstaltung ohne Fahrzeuge', storm: 'Unwetter', woche: 'Wochenbericht', briefing: 'Tagesbriefing' , einschr: 'ÖPNV eingeschränkt', fahrplan: 'Fahrplanwechsel', lizenz: 'Lizenz geändert', laden: 'Ladestationen gestört', angebot: 'Anbieter neu oder weg' };
/** ÖPNV-Alarm: nur Gemeinden ab so vielen Fahrzeugen und so vielen Halten mit Echtzeit in der Stunde, höchstens einer je Gemeinde in so vielen Stunden.
 * Mit 20 Fahrzeugen und ohne Halte-Grenze kamen am 16.11.2026 in drei Stunden 42 Alarme, 34 davon aus Kleinstädten. */
export const PT_MIN_FLEET = 100, PT_MIN_STOPS = 150, PT_QUIET_H = 6;
/** Schwelle des Alarms, strenger als das Kennzeichen „gestört“ (15 % Ausfall oder 30 % verspätet): im Feierabendverkehr des 16.11.2026 lagen
 * 13 Großstädte in einem Lauf bei 30 bis 44 % verspätet und ohne Ausfälle – Alltag, kein Anlass für eine Meldung. */
export const PT_ALARM = Object.freeze({ skipShare: 0.15, lateShare: 0.5 });
const ptStrong = (/** @type {any} */ c) => !!c && c.n > 0 && (c.skip >= PT_ALARM.skipShare * c.n || c.late >= PT_ALARM.lateShare * c.n);
export const KEEP_DAYS = 60, MAX_ITEMS = 3000;
const DOWN = new Set(['error', 'gone', 'auth']); // „aus“: nicht erreichbar, verschwunden, Zugang verweigert (veraltet flattert, zählt nicht)
// Quelle aus erst nach SRC_RUNS Läufen in Folge (6.12.2026): MOBIDROM NRW fiel 2.–6.12. zwei- bis dreimal am Tag für einen Lauf aus, jedes Mal 69 Meldungen
export const SRC_RUNS = 2;
/** Sammelmeldung: gleicher Anbieter in so vielen Gemeinden im selben Lauf aus → ein Eintrag für Push und Protokoll */
export const BUNDLE = Object.freeze({ minMunis: 3, listMax: 12 });
/**
 * Für Push und Protokoll: Einträge einer Sammelmeldung zu einem zusammenfassen (Gemeinden im Text, ags 'DE'); andere bleiben.
 * @param {any[]} items @param {(ags: string) => string} [muniName]
 */
export function bundleItems(items, muniName = (a) => a) {
  const out = [], seen = new Map();
  for (const x of items || []) {
    if (!x?.bundle) { out.push(x); continue; }
    let b = seen.get(x.bundle.id); if (!b) { b = { id: x.bundle.id, at: x.at, ags: 'DE', kind: x.kind, op: x.op, level: x.level, title: x.bundle.title ? x.bundle.title : x.kind === 'gap' ? `${x.op}: in ${x.bundle.munis} Gemeinden kaum Fahrzeuge` : `${x.op}: ${x.bundle.feeds} Feeds in ${x.bundle.munis} Gemeinden nicht erreichbar`, names: [] }; seen.set(x.bundle.id, b); out.push(b); }
    b.names.push(muniName(x.ags));
  }
  for (const b of seen.values()) { const n = b.names.length; b.text = `Betroffen: ${b.names.slice(0, BUNDLE.listMax).join(', ')}${n > BUNDLE.listMax ? ` und ${n - BUNDLE.listMax} weitere` : ''}.`; if (b.kind !== 'angebot') b.text += ` ${b.kind === 'gap' ? 'Die Quelle meldet keinen Fehler, liefert aber weniger als die Hälfte der üblichen Fahrzeuge – bis dahin sind die Zahlen dort zu niedrig.' : 'Bis die Feeds wieder laufen, fehlen ihre Fahrzeuge in allen Zahlen.'}`; delete b.names; }
  return out;
}
/**
 * Push je Lauf bündeln (14.12.2026, W-1): Nach bundleItems kamen weiter Fluten derselben Art, vor allem Unwetter (13.12. 01:06 UTC: 37 Gemeinden mit
 * derselben Glätte-Warnung = 20 Push-Nachrichten, mehr schnitt die Grenze ab). Ab PUSH.minKind Einträgen einer Art im selben Lauf geht eine Sammelnachricht
 * (ags 'DE') statt der einzelnen: Anzahl, die häufigsten Angaben nach dem Doppelpunkt im Titel (bei Unwetter die Warnung), Gemeinden; Stufe = schärfste.
 * Feeds und Protokoll bleiben unberührt (dort stehen die Einträge je Gemeinde).
 */
export const PUSH = Object.freeze({ minKind: 4, listMax: 10, detailMax: 3 });
const LEVEL_RANK = { info: 0, warn: 1, bad: 2 };
/** @param {any[]} items Einträge für Push (nach bundleItems) @param {(ags: string) => string} [muniName] @param {number} [now] */
export function pushBundle(items, muniName = (a) => a, now = Date.now()) {
  /** @type {Map<string, any[]>} */ const by = new Map(); for (const x of items || []) by.set(x.kind, [...(by.get(x.kind) || []), x]);
  const out = [];
  for (const [kind, xs] of by) {
    if (xs.length < PUSH.minKind) { out.push(...xs); continue; }
    /** @type {Map<string, number>} */ const det = new Map(); for (const x of xs) { const d = String(x.title || '').split(': ').slice(1).join(': ').trim(); if (d) det.set(d, (det.get(d) || 0) + 1); }
    const top = [...det].sort((a, b) => b[1] - a[1]).slice(0, PUSH.detailMax), names = [...new Set(xs.map(x => (x.ags === 'DE' ? x.title : muniName(x.ags))))];
    const level = xs.reduce((m, x) => (LEVEL_RANK[/** @type {'info'|'warn'|'bad'} */ (x.level)] ?? 0) > (LEVEL_RANK[/** @type {'info'|'warn'|'bad'} */ (m)] ?? 0) ? x.level : m, 'info');
    out.push({ id: `push:${kind}:${now}`, at: now, ags: 'DE', kind, op: null, level, bundled: xs.length,
      title: `${KIND_DE[/** @type {keyof typeof KIND_DE} */ (kind)] || kind}: ${xs.length} Meldungen${top.length ? ` – ${top.map(([d, n]) => (det.size > 1 ? `${d} (${n})` : d)).join(', ')}` : ''}`,
      text: `${kind === 'storm' ? 'Gemeinden' : 'Betroffen'}: ${names.slice(0, PUSH.listMax).join(', ')}${names.length > PUSH.listMax ? ` und ${names.length - PUSH.listMax} weitere` : ''}. Einzeln in den Feeds der Städte.` });
  }
  return out;
}
/** Datenausfall bei laufender Quelle (7.12.2026, aus forecast latest.dataGaps): ab GAP.hours Stunden in Folge unter der Hälfte der üblichen Fahrzeuge
 * eines Anbieters in einer Gemeinde, einmal je Ausfall (über Mitternacht bis GAP.keepH Stunden ohne neuen Eintrag als derselbe Ausfall) */
export const GAP = Object.freeze({ hours: 3, keepH: 6 });
/** Veranstaltung ohne Fahrzeuge (8.12.2026): höchstens leadH Stunden vor Beginn, an Orten mit gemessener Wirkung (veranstaltungen.json wirkung);
 * Bedarf = dort zuletzt gemessene zusätzliche Fahrtbeginne im Fenster (Ist − Grundlinie, Median), Alarm unter share × Bedarf verfügbaren Fahrzeugen ≤ 500 m. */
export const EVENT = Object.freeze({ leadH: 2.5, minNeed: 20, share: 1 });
const FLEET_REL = 0.3, FLEET_ABS = 30; // Flottensprung: ±30 % und mindestens 30 Fahrzeuge gegenüber dem vorigen Lauf
/** Winterpause (24.12.2026), nur Roller: höchstens left der Flotte übrig bzw. mindestens gapShare der Fahrzeugstunden fehlen */
export const PAUSE = Object.freeze({ left: 0.1, gapShare: 0.9 });
const PAUSE_WHY = 'In den Wintermonaten ist das meist eine geplante Pause des Anbieters, kein Ausfall.';
const ZONE_REL = 0.05, ZONE_ABS = 5; // Zonen: ±5 % und mindestens 5 Flächen
/** Nachfrage-Alarm (1.12.2026): Fahrtbeginne heute bisher gegen den Plan der Prognose (forecast/series.json, Gemeinde, nur volle Stunden mit beiden
 * Werten), höchstens einer je Gemeinde und Tag. Rückblick 24.–30.11.2026 (43–49 Großstädte mit ≥ 300 geplanten Fahrtbeginnen): außer Essen und Dortmund
 * (Fehler der Prognose, behoben mit EXPOSURE.maxGap) lag keine Stadt-Tag-Abweichung über 37 %; ±40 % ist darum ein Anlass. */
export const DEMAND = Object.freeze({ rel: 0.4, minPlan: 300, minHours: 6 });
/** Heute bisher je Gemeinde aus forecast/series.json: { AGS: { ist, plan, hours, day } } (nur Stunden vor der laufenden) @param {any} series @param {number} hourNow */
export function demandNow(series, hourNow) {
  const day = series?.today, D = day ? series?.days?.[day] : null, out = /** @type {Record<string, any>} */ ({}); if (!D) return out;
  for (const [k, v] of Object.entries(D)) {
    if (!k.startsWith('ags:') || !Array.isArray(/** @type {any} */ (v).a) || !Array.isArray(/** @type {any} */ (v).p)) continue;
    let ist = 0, plan = 0, hours = 0; for (let h = 0; h < Math.min(24, hourNow); h++) { const a = /** @type {any} */ (v).a[h], q = /** @type {any} */ (v).p[h]; if (Number.isFinite(a) && Number.isFinite(q)) { ist += a; plan += q; hours++; } }
    if (plan >= DEMAND.minPlan && hours >= DEMAND.minHours) out[k.slice(4)] = { ist: Math.round(ist), plan: Math.round(plan), hours, day };
  }
  return out;
}

/** Preise einer Quelle als Kurzform (Entsperren, Minuten- und Kilometerpreis je Tarif), damit nur echte Änderungen zählen */
export function priceSig(/** @type {any[]} */ plans) {
  return planSigs(plans).sort().join('|');
}
/** Kurzform je Tarif (Bestandteile von priceSig) */
const planSigs = (/** @type {any[]} */ plans) => (plans || []).map(p => `${p.name || p.id}:${p.unlock ?? ''}:${(p.perMin || []).map((/** @type {any} */ r) => `${r.start}-${r.rate}`).join('/')}:${(p.perKm || []).map((/** @type {any} */ r) => `${r.start}-${r.rate}`).join('/')}`);
/** 32-Bit-Kennung (FNV-1a, hex) einer Tarif-Kurzform, damit der Zustand klein bleibt */
export const sigHash = (/** @type {string} */ x) => { let h = 0x811c9dc5; for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
/**
 * Bekannte Tarife je Quelle mit letztem Auftreten (ms); Tarife, die länger als keepDays fehlen, fallen heraus. Wochenend- und Aktionstarife
 * kehren wieder (Lime 7./9. und 14./16.11.2026, Aktionstarif fast täglich): sie lösen keinen Alarm mehr aus, nur ein nie gesehener Tarif.
 * @param {any} prev @param {any} cur @param {number} now
 */
export function carryPriceSeen(prev, cur, now, keepDays = PRICE_KEEP_DAYS) {
  /** @type {Record<string, Record<string, number>>} */ const out = {};
  const seen = seenOf(prev);
  for (const [id, m] of Object.entries(seen)) for (const [h, at] of Object.entries(m)) if (now - at <= keepDays * 86400e3) (out[id] ||= {})[h] = at;
  for (const [id, hs] of Object.entries(cur?.plans || {})) for (const h of /** @type {string[]} */ (hs)) (out[id] ||= {})[h] = now;
  cur.priceSeen = out; return out;
}
export const PRICE_KEEP_DAYS = 35;
/** Bekannte Tarife aus dem vorigen Zustand; ältere Zustände ohne priceSeen: Tarife aus prices (Kurzform je Quelle) */
const seenOf = (/** @type {any} */ prev) => {
  if (prev?.priceSeen) return prev.priceSeen;
  /** @type {Record<string, Record<string, number>>} */ const o = {};
  for (const [id, sig] of Object.entries(prev?.prices || {})) for (const part of String(sig).split('|').filter(Boolean)) (o[id] ||= {})[sigHash(part)] = Date.now();
  return o;
};

/**
 * Zustand eines Laufs für den Vergleich. latest: { sources, groups }; caps: R.capsCheck(...); pricing: pricing.json.
 * gaps: forecast/latest.json dataGaps (Lieferlücken), today/hour: Ortstag und -stunde des Laufs.
 * events: bevorstehende Veranstaltungen mit Bedarf und Fahrzeugen im Umkreis (Phase alarme), je { key, ags, place, title, beginn, endMs, bis, avail, ops, need, ist, base,
 *   needBase?, learned?, curve?, inflow? } (need = needBase × gelernter Faktor, lib/pulse-event-places.js targetFactors; curve = Abreisekurve departureCurves;
 *   inflow = Anreise arrivalEffects, zählt zum Angebot; opTargets = [[Anbieter, im Umkreis, Ziel]] opTargets).
 * @param {{ latest: any, caps?: any[]|null, pricing?: any, pt?: Record<string, any>|null, dem?: Record<string, any>|null, gaps?: any[]|null, today?: string|null, hour?: number|null, events?: any[]|null }} o
 */
/** Unwetter-Alarm (11.12.2026, S-7, lib/pulse-unwetter.js): nur Gemeinden ab so vielen Fahrzeugen, je Warnung einmal */
export const STORM = Object.freeze({ minFleet: 50, keep: 20 });
/** Angekündigte ÖPNV-Einschränkung (11.12.2026, ÖPNV-6b, lib/pulse-oepnv-einschr.js tage): heute oder morgen mindestens minShare weniger Fahrten oder
 * minSev Fahrten im Ersatzverkehr, nur Gemeinden ab minFleet Fahrzeugen, je Gemeinde und Tag einmal */
export const EIN_AL = Object.freeze({ minFleet: 50, minShare: 0.05, minSev: 20, strong: 0.15, keep: 20 });
export function snapshot({ latest, caps = null, pricing = null, pt = null, dem = null, gaps = null, today = null, hour = null, events = null, storm = null, ein = null, laden = null }) {
  /** @type {{ caps: Record<string, any>, src: Record<string, any>, zones: Record<string, number>, prices: Record<string, string>, fleet: Record<string, number>, pt?: Record<string, any>, plans?: Record<string, string[]>, gap?: Record<string, any>, ev?: Record<string, any>, priceSeen?: Record<string, Record<string, number>> }} */
  const s = { caps: {}, src: {}, zones: {}, prices: {}, fleet: {} };
  for (const c of caps || []) for (const x of [c, ...(c.operators || [])]) s.caps[`${c.ags}|${x.op || ''}`] = { status: x.status, total: x.total, limit: x.limit, ort: c.ort };
  for (const r of latest?.sources || []) {
    if (r.candidate || ['duplicate', 'retired'].includes(r.status)) continue;
    s.src[r.id] = { status: r.status, op: r.operator || r.name || r.id, munis: (r.municipalities || []).slice(0, 40), ...(r.frozenSince ? { frozen: r.frozenSince, n: r.counts?.vehicles ?? null } : {}) };
    if (Number.isFinite(r.zones?.count)) s.zones[r.id] = r.zones.count;
  }
  for (const p of pricing?.plans || []) if (p.sourceId) { s.prices[p.sourceId] = priceSig(p.plans); (s.plans ||= {})[p.sourceId] = [...new Set(planSigs(p.plans).map(sigHash))]; }
  for (const [k, g] of Object.entries(latest?.groups || {})) { const [ags, op, type] = k.split('|'); const key = `${ags}|${op}`; s.fleet[key] = (s.fleet[key] || 0) + (g.total || 0); if (type === 'scooter' || type === 'moped') (/** @type {any} */ (s).roller ||= {})[key] = 1; }
  // ÖPNV (Phase oepnv, ctx.ptNow): letzte volle Ortsstunde je Gemeinde mit Flotte, dazu die verfügbaren Sharing-Fahrzeuge
  if (dem) /** @type {any} */ (s).dem = dem;
  // Gemeinden mit auffällig vielen gestörten Ladepunkten (lib/pulse-laden-stoer.js, laden/lage.json stoer); null = Stand nicht abrufbar
  if (laden) /** @type {any} */ (s).laden = Object.fromEntries(laden.map(x => [x.ags, x]));
  // Datenausfälle heute je Gemeinde und Anbieter: Stunden in Folge bis zur letzten markierten Stunde (höchstens 2 Stunden vor jetzt)
  if (gaps && today && hour != null) { const g0 = {}; for (const g of gaps) {
    if (g.day !== today || g.scope === 'DE') continue; let top = -1; for (let h = Math.min(23, hour); h >= Math.max(0, hour - 2); h--) if ((g.mask >> h) & 1) { top = h; break; }
    if (top < 0) continue; let run = 0; for (let h = top; h >= 0 && ((g.mask >> h) & 1); h--) run++;
    g0[`${g.scope}|${g.op}`] = { run, from: top - run + 1, share: g.share }; }
    /** @type {any} */ (s).gap = g0; }
  if (events) { const e0 = {}; for (const e of events) e0[e.key] = { ...e }; /** @type {any} */ (s).ev = e0; }
  if (storm) { const tot = {}, av = {}; for (const [k, g] of Object.entries(latest?.groups || {})) { const a = k.split('|')[0]; tot[a] = (tot[a] || 0) + (g.total || 0); av[a] = (av[a] || 0) + (g.available ?? g.total ?? 0); }
    /** @type {any} */ (s).storm = {}; for (const [a, rows] of storm) if ((tot[a] || 0) >= STORM.minFleet) /** @type {any} */ (s).storm[a] = { rows, veh: av[a] || 0 }; }
  if (ein) { const tot = {}, av = {}; for (const [k, g] of Object.entries(latest?.groups || {})) { const a = k.split('|')[0]; tot[a] = (tot[a] || 0) + (g.total || 0); av[a] = (av[a] || 0) + (g.available ?? g.total ?? 0); }
    /** @type {any} */ (s).ein = {}; for (const [a, rows] of Object.entries(/** @type {Record<string, any[][]>} */ (ein))) { const r = (rows || []).filter(x => x[1] >= EIN_AL.minShare || x[3] >= EIN_AL.minSev); if (r.length && (tot[a] || 0) >= EIN_AL.minFleet) /** @type {any} */ (s).ein[a] = { rows: r, veh: av[a] || 0 }; } }
  if (pt) { const tot = {}, av = {}; for (const [k, g] of Object.entries(latest?.groups || {})) { const a = k.split('|')[0]; tot[a] = (tot[a] || 0) + (g.total || 0); av[a] = (av[a] || 0) + (g.available ?? g.total ?? 0); }
    /** @type {any} */ (s).pt = {}; for (const [a, x] of Object.entries(pt)) if ((tot[a] || 0) >= PT_MIN_FLEET && x.n >= PT_MIN_STOPS) /** @type {any} */ (s).pt[a] = { ...x, veh: av[a] || 0 }; }
  return s;
}

/**
 * Neue Ereignisse aus dem Vergleich zweier Zustände (ohne vorigen Zustand: keine – der erste Lauf meldet nichts nach).
 * @param {ReturnType<typeof snapshot>|null} prev @param {ReturnType<typeof snapshot>} cur @param {{ now: number, fmt?: (n: number) => string, muniName?: (ags: string) => string }} o
 */
export function detect(prev, cur, { now, fmt = (n) => new Intl.NumberFormat('de-DE').format(n), muniName = (a) => a }) {
  if (!prev) return [];
  /** @type {Array<{ id: string, at: number, ags: string, kind: string, op: string|null, title: string, text: string, level: string, src?: string, ref?: string, bundle?: { id: string, munis: number, feeds: number } }>} */
  const out = [];
  const add = (kind, ags, op, title, text, level) => out.push({ id: `${kind}:${ags}:${encodeURIComponent(op || '-')}:${now}`, at: now, ags, kind, op: op || null, title, text, level });
  // Roller-Flotten (auch die früherer Läufe, damit eine längere Pause erkannt bleibt)
  const roller = (/** @type {any} */ (cur).roller = { ...(/** @type {any} */ (prev).roller || {}), ...(/** @type {any} */ (cur).roller || {}) });
  const winter = winterMonth(new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(now)), pauseTitle = (/** @type {string} */ op, /** @type {string} */ ags) => `${op}: Winterpause in ${muniName(ags)}?`;
  for (const [k, c] of Object.entries(cur.caps)) {
    const p = prev.caps[k]; if (c.status !== 'over' || p?.status === 'over') continue;
    const [ags, op] = k.split('|');
    add('cap', ags, op || null, `${op ? `${op}: ` : ''}Obergrenze in ${c.ort || muniName(ags)} überschritten`, `${fmt(c.total)} E-Scooter bei erlaubten ${fmt(c.limit)} (amtliche Grenze, data/reference.json).`, 'bad');
  }
  const srcFrom = out.length;
  for (const [id, r] of Object.entries(cur.src)) {
    // Zähler der Läufe in Folge „aus“ (r.down, im Zustand gespeichert); vorher „aus“ ohne Zähler (Zustand vor 6.12.2026) gilt als schon gemeldet
    const p = prev.src[id], pd = p && DOWN.has(p.status) ? (p.down ?? SRC_RUNS + 1) : 0; r.down = DOWN.has(r.status) ? (p ? pd + 1 : SRC_RUNS + 1) : 0;
    // Feed eingefroren (9.12.2026, latest.json sources frozenSince): einmal beim Übergang; die Fahrzeuge zählen ab dann nicht (Status stale)
    if (r.frozen && !p?.frozen) for (const ags of r.munis) { add('source', ags, r.op, `${r.op}: Feed eingefroren`, `Quelle ${id} liefert seit ${fmt(Math.round((now - r.frozen) / 3600e3))} Stunden dieselben ${r.n != null ? `${fmt(r.n)} ` : ''}Fahrzeuge an denselben Stellen, obwohl der Zeitstempel frisch ist – vermutlich an der Quelle eingefroren. Bis sich der Inhalt wieder ändert, zählen sie nicht (Bestand, Fahrten, Prognose).`, 'warn'); out[out.length - 1].src = id; }
    // Feed läuft wieder (10.12.2026): war eingefroren, jetzt ändert sich der Inhalt wieder (Status live/verzögert) – einmal, mit der Dauer
    if (p?.frozen && !r.frozen && (r.status === 'live' || r.status === 'delayed')) for (const ags of r.munis) { add('source', ags, r.op, `${r.op}: Feed läuft wieder`, `Quelle ${id} liefert wieder wechselnde Fahrzeuge (eingefroren seit gut ${fmt(Math.max(1, Math.round((now - p.frozen) / 3600e3)))} Stunden). Die Fahrzeuge zählen ab diesem Lauf wieder.`, 'info'); out[out.length - 1].src = id; }
    if (r.down !== SRC_RUNS) continue;
    for (const ags of r.munis) { add('source', ags, r.op, `${r.op}: offener Feed nicht erreichbar`, `Quelle ${id} meldet seit ${SRC_RUNS} Läufen „${r.status}“. Bis sie wieder läuft, fehlen die Fahrzeuge dieses Feeds in allen Zahlen.`, 'warn'); out[out.length - 1].src = id; }
  }
  // Sammelmeldung (6.12.2026): fällt ein Anbieter gleichzeitig in mindestens BUNDLE.minMunis Gemeinden aus (MOBIDROM-Blip: ~69 Einträge), bleibt
  // je Gemeinde ein Eintrag (Feeds der Städte), mit Verweis auf die gemeinsame Störung; Push und Protokoll nehmen sie zusammen (bundleItems)
  { const by = new Map(); for (const x of out.slice(srcFrom)) { let a = by.get(x.op); if (!a) by.set(x.op, a = []); a.push(x); }
    for (const [op, xs] of by) {
      const ags = new Set(xs.map(x => x.ags)), feeds = new Set(xs.map(x => x.src)); if (ags.size < BUNDLE.minMunis) continue;
      for (const x of xs) { x.bundle = { id: `source:${encodeURIComponent(op || '-')}:${now}`, munis: ags.size, feeds: feeds.size }; x.text += ` Gleichzeitig ${ags.size - 1} weitere Gemeinden (${feeds.size} Feeds) – Störung bei ${op}, nicht nur hier.`; }
    } }
  // Datenausfall bei laufender Quelle (GAP): nicht, wenn schon „Quelle aus“ für diesen Anbieter dort gilt
  const gapFrom = out.length, curG = /** @type {any} */ (cur).gap, prevG = /** @type {any} */ (prev).gap || {};
  if (curG) {
    const down = new Set(); for (const r of Object.values(cur.src)) if (DOWN.has(r.status) || r.frozen) for (const a of r.munis) down.add(`${a}|${r.op}`); // eingefroren: schon „Feed eingefroren“
    for (const [k, g] of Object.entries(curG)) {
      g.alarmed = !!prevG[k]?.alarmed; g.seen = now; if (g.alarmed || g.run < GAP.hours || down.has(k)) continue;
      const i = k.indexOf('|'), ags = k.slice(0, i), op = k.slice(i + 1);
      // Winterpause (24.12.2026): fehlt im Winter fast alles und die Quelle läuft, ist es meist eine geplante Pause
      if (winter && roller[k] && (g.share || 0) >= PAUSE.gapShare) add('gap', ags, op, pauseTitle(op, ags), `Seit ${String(g.from).padStart(2, '0')} Uhr fast keine Fahrzeuge (${Math.round((g.share || 0) * 100)} % fehlen), die Quelle meldet keinen Fehler. ${PAUSE_WHY}`, 'info');
      else add('gap', ags, op, `${op}: liefert kaum Fahrzeuge`, `Seit ${String(g.from).padStart(2, '0')} Uhr weniger als die Hälfte der üblichen Fahrzeuge (${Math.round((g.share || 0) * 100)} % fehlen). Die Quelle meldet keinen Fehler – Feed leer oder Flotte abgezogen; bis dahin sind die Zahlen dieser Gemeinde zu niedrig.`, 'warn');
      g.alarmed = true;
    }
    for (const [k, p] of Object.entries(prevG)) if (p?.alarmed && !curG[k] && now - (p.seen || 0) < GAP.keepH * 3600e3) curG[k] = { ...p, run: 0 }; // über Mitternacht derselbe Ausfall
  }
  { const by = new Map(); for (const x of out.slice(gapFrom)) { let a = by.get(x.op); if (!a) by.set(x.op, a = []); a.push(x); }
    for (const [op, xs] of by) { const n = new Set(xs.map(x => x.ags)).size; if (n < BUNDLE.minMunis) continue;
      for (const x of xs) { x.bundle = { id: `gap:${encodeURIComponent(op || '-')}:${now}`, munis: n, feeds: 0 }; x.text += ` Gleichzeitig ${n - 1} weitere Gemeinden – Ausfall bei ${op}, nicht nur hier.`; } } }
  // Veranstaltung ohne Fahrzeuge: einmal je Termin und Ort; der Zustand hält gemeldete Termine bis zu ihrem Ende; learned = aus den Treffern gelernt
  // Abreisekurve (8.12.2026, veranstaltungen.json wirkung.kurven): [Termine, Spitze in Minuten nach dem Ende, Dauer in Stunden]
  const curveTxt = (/** @type {any} */ e) => (!Array.isArray(e.curve) ? '' : ` Die meisten Fahrten beginnen dort ${e.curve[1] >= 0 ? `${fmt(e.curve[1])} Minuten nach` : `${fmt(-e.curve[1])} Minuten vor`} dem Ende, für etwa ${fmt(e.curve[2])} Stunden (${fmt(e.curve[0])} Termine gemessen).`);
  // je Anbieter (8.12.2026, opTargets): Fahrzeuge im Umkreis gegen das Ziel nach Flottenanteil
  const opTxt = (/** @type {any} */ e) => (!e.opTargets?.length ? '' : ` Je Anbieter (Ziel nach Flottenanteil in der Stadt): ${e.opTargets.map((/** @type {any[]} */ r) => `${r[0]} ${fmt(r[1])} von ${fmt(r[2])}`).join(', ')}.`);
  const learnTxt = (/** @type {any} */ e) => (!e.learned || e.need === (e.needBase ?? e.need) ? '' : ` Nach ${fmt(e.learned.n)} gemessenen Terminen hier ${e.need > e.needBase ? 'angehoben' : 'gesenkt'} auf rund ${fmt(e.need)}${e.learned.lim >= 2 ? ` – ${fmt(e.learned.lim)}-mal reichte das Angebot nicht, daher früher gewarnt` : ''}.`);
  const curE = /** @type {any} */ (cur).ev, prevE = /** @type {any} */ (prev).ev || {};
  if (curE) {
    const hm = (/** @type {number} */ t) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(t);
    for (const [k, e] of Object.entries(curE)) {
      // inflow (8.12.2026, wirkung.anreise): Fahrzeuge, die mit den Gästen ankommen, zählen zum Angebot
      e.alarmed = !!prevE[k]?.alarmed; if (e.alarmed || !(e.need >= EVENT.minNeed) || e.avail + (e.inflow || 0) >= EVENT.share * e.need) continue;
      const ops = Object.entries(e.ops || {}).sort((a, b) => b[1] - a[1]).map(([o, n]) => `${o} ${fmt(n)}`).join(', ');
      add('event', e.ags, e.place, `${e.place}: wenig Fahrzeuge vor ${e.title}`, `Beginn ${hm(e.beginn)} Uhr. Im Umkreis von 500 m stehen ${fmt(e.avail)} verfügbare Fahrzeuge${ops ? ` (${ops})` : ''}${e.inflow > 0 ? `, mit den Gästen kommen meist rund ${fmt(e.inflow)} dazu` : ''}; bei früheren Terminen begannen dort im Fenster ${fmt(e.ist)} statt ${fmt(Math.round(e.base))} Fahrten – rund ${fmt(e.needBase ?? e.need)} mehr.${learnTxt(e)}${opTxt(e)} Fahrzeuge bis zum Ende (≈ ${e.bis} Uhr) an die Ausgänge bringen.${curveTxt(e)}`, 'warn');
      out[out.length - 1].ref = k; e.alarmed = true; if (e.opTargets?.length) /** @type {any} */ (out[out.length - 1]).ops = e.opTargets.filter((/** @type {any[]} */ r) => r[2] > r[1]).map((/** @type {any[]} */ r) => r[0]); // Feeds je Anbieter // ref = Termin (Ort|Beginn): Ergebnis nach dem Termin (lib/pulse-event-places.js targetResults)
    }
    for (const [k, p] of Object.entries(prevE)) if (p?.alarmed && !curE[k] && now < (p.endMs || 0)) curE[k] = p;
  }
  for (const x of out.slice(srcFrom)) delete x.src;
  for (const [id, n] of Object.entries(cur.zones)) {
    const p = prev.zones[id]; if (p == null || Math.abs(n - p) < ZONE_ABS || Math.abs(n - p) < ZONE_REL * Math.max(p, 1)) continue;
    const r = cur.src[id]; if (!r) continue;
    for (const ags of r.munis) add('zone', ags, r.op, `${r.op}: Zonen geändert`, `Der Feed meldet ${fmt(n)} statt ${fmt(p)} Zonenflächen (Quelle ${id}).`, 'info');
  }
  const seen = seenOf(prev);
  for (const [id, sig] of Object.entries(cur.prices)) {
    const p = prev.prices[id]; if (p == null || p === sig) continue;
    if (seen[id] && (cur.plans?.[id] || []).every((/** @type {string} */ h) => seen[id][h] != null)) continue; // nur bekannte Tarife (wiederkehrend)
    const r = cur.src[id]; if (!r) continue;
    for (const ags of r.munis) add('price', ags, r.op, `${r.op}: Preise geändert`, `Die Tarife im Feed (system_pricing_plans) haben sich geändert (Quelle ${id}); Einzelheiten unter Auswerten › Leistung › Preise.`, 'info');
  }
  for (const [k, n] of Object.entries(cur.fleet)) {
    const p = prev.fleet[k]; if (p == null) continue;
    const d = n - p; if (Math.abs(d) < FLEET_ABS || Math.abs(d) < FLEET_REL * Math.max(p, 1)) continue;
    // Rückgang bei ausgefallener oder eingefrorener Quelle des Anbieters dort, Anstieg bei ihrer Rückkehr: kein eigener Flottenalarm (10.12.2026; sonst
    // neben „Quelle aus“ / „Feed eingefroren“ doppelt, und schon im ersten Lauf des Ausfalls, bevor „Quelle aus“ nach SRC_RUNS Läufen kommt)
    const [ags, op] = k.split('|'), held = (/** @type {any} */ sn) => Object.values(sn.src).some((/** @type {any} */ r) => (DOWN.has(r.status) || r.frozen) && r.op === op && r.munis.includes(ags));
    if (d < 0 ? held(cur) : held(prev)) continue;
    if (winter && roller[k] && d < 0 && n <= p * PAUSE.left) { add('fleet', ags, op, pauseTitle(op, ags), `${fmt(n)} statt ${fmt(p)} Fahrzeuge im Feed seit dem vorigen Lauf, der Feed läuft weiter. ${PAUSE_WHY}`, 'info'); continue; }
    add('fleet', ags, op, `${op}: Flotte ${d > 0 ? 'gewachsen' : 'geschrumpft'} in ${muniName(ags)}`, `${fmt(n)} statt ${fmt(p)} Fahrzeuge im Feed seit dem vorigen Lauf (${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}).`, d < 0 ? 'warn' : 'info');
  }
  // ÖPNV gestört: Wechsel auf stark gestört (PT_ALARM) in der letzten vollen Stunde; der erste Lauf mit ÖPNV-Zahlen meldet nichts
  const cp = /** @type {any} */ (cur).pt, pp = /** @type {any} */ (prev).pt;
  if (cp) for (const [ags, c] of Object.entries(/** @type {Record<string, any>} */ (cp))) {
    const p = pp?.[ags]; c.alarmAt = p?.alarmAt || 0;
    if (!pp || !ptStrong(c) || ptStrong(p) || now - c.alarmAt < PT_QUIET_H * 3600e3) continue;
    const pc = (/** @type {number} */ x) => fmt(Math.round(x / c.n * 100));
    add('oepnv', ags, null, `ÖPNV in ${muniName(ags)} gestört`, `Zwischen ${c.hour} und ${c.hour + 1} Uhr fielen ${pc(c.skip)} % der ${fmt(c.n)} Halte mit Echtzeit aus, ${pc(c.late)} % waren mindestens 5 Minuten verspätet (gtfs.de). Im Stadtgebiet stehen ${fmt(c.veh)} Sharing-Fahrzeuge bereit.`, 'warn'); c.alarmAt = now;
  }
  // Unwetter (S-7): je Warnung (Art und Beginn) einmal; seen trägt die gemeldeten Warnungen weiter
  const ps = /** @type {any} */ (prev).storm; let cs = /** @type {any} */ (cur).storm;
  // Abruf ausgefallen oder Wetterzelle diesmal nicht abgerufen: gemeldete, noch laufende Warnungen weitertragen (sonst kämen sie erneut)
  if (ps) { cs = /** @type {any} */ (cur).storm ||= {}; for (const [a, p] of Object.entries(/** @type {Record<string, any>} */ (ps))) if (!cs[a] && p.rows?.some((/** @type {any[]} */ r) => r[3] > now)) cs[a] = p; }
  if (cs) { const hm = (/** @type {number} */ t) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(t);
    for (const [ags, c] of Object.entries(/** @type {Record<string, any>} */ (cs))) {
      const seen = new Set(ps?.[ags]?.seen || []);
      for (const r of c.rows) { const k = `${r[0]}|${r[2]}`; if (seen.has(k)) continue; seen.add(k);
        add('storm', ags, null, `Unwetter in ${muniName(ags)}: ${r[1] || r[0]} ab ${hm(r[2])}`, `DWD-Warnung ${r[1] || r[0]} von ${hm(r[2])} bis ${hm(r[3])} (Stufe ${r[4]} von 4). Im Stadtgebiet stehen ${fmt(c.veh)} verfügbare Fahrzeuge – vorher einsammeln oder sicher abstellen; die Disposition nennt die Ladenhüter zuerst.`, r[4] >= 3 ? 'bad' : 'warn'); }
      c.seen = [...seen].slice(-STORM.keep);
    } }
  // Angekündigte ÖPNV-Einschränkung (ÖPNV-6b): je Gemeinde und Tag einmal; gemeldete Tage tragen sich weiter, solange sie nicht vorbei sind
  const pe = /** @type {any} */ (prev).ein; let ce = /** @type {any} */ (cur).ein; const todayL = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(now);
  if (pe) { ce = /** @type {any} */ (cur).ein ||= {}; for (const [a, p] of Object.entries(/** @type {Record<string, any>} */ (pe))) if (!ce[a] && p.seen?.some((/** @type {string} */ d) => d >= todayL)) ce[a] = { rows: [], veh: 0, seen: p.seen }; }
  if (ce) for (const [ags, c] of Object.entries(/** @type {Record<string, any>} */ (ce))) {
    const seen = new Set((pe?.[ags]?.seen || c.seen || []).filter((/** @type {string} */ d) => d >= todayL));
    for (const r of c.rows) { if (seen.has(r[0])) continue; seen.add(r[0]);
      const dl = r[0] === todayL ? 'heute' : new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(Date.parse(`${r[0]}T12:00:00Z`)), pct = fmt(Math.round(r[1] * 100));
      add('einschr', ags, null, `ÖPNV eingeschränkt in ${muniName(ags)}: ${dl}${r[1] >= EIN_AL.minShare ? ` rund ${pct} % weniger Fahrten` : ' mit Ersatzverkehr'}`,
        `${r[1] >= EIN_AL.minShare ? `Laut Fahrplan fahren ${dl} rund ${pct} % weniger Fahrten als an üblichen Tagen derselben Art${r[2]?.length ? ` (am stärksten: ${r[2].join(', ')})` : ''}.` : 'Laut Fahrplan fährt Ersatzverkehr.'}${r[3] > 0 ? ` Ersatzverkehr mit ${fmt(r[3])} Fahrten.` : ''} Im Stadtgebiet stehen ${fmt(c.veh)} verfügbare Sharing-Fahrzeuge – mit mehr Nachfrage rechnen.`, r[1] >= EIN_AL.strong ? 'warn' : 'info'); }
    c.seen = [...seen].sort().slice(-EIN_AL.keep);
  }
  // Nachfrage weicht ab (DEMAND): einmal je Gemeinde und Tag, sobald ±40 % gegen den Plan bei genug Stunden
  const cd = /** @type {any} */ (cur).dem, pd = /** @type {any} */ (prev).dem;
  if (cd) for (const [ags, c] of Object.entries(/** @type {Record<string, any>} */ (cd))) {
    const p = pd?.[ags]; c.alarmDay = p?.alarmDay || null;
    const r = c.ist / c.plan - 1; if (Math.abs(r) < DEMAND.rel || c.alarmDay === c.day) continue;
    c.alarmDay = c.day; const pct = `${r > 0 ? '+' : '−'}${fmt(Math.round(Math.abs(r) * 100))} %`;
    add('demand', ags, null, `Nachfrage in ${muniName(ags)} ${r > 0 ? 'deutlich über' : 'deutlich unter'} Plan (${pct})`,
      `Heute bisher ${fmt(c.ist)} Fahrtbeginne statt geplant ${fmt(c.plan)} (${pct}, ${fmt(c.hours)} volle Stunden). ${r > 0 ? 'Mögliche Gründe: Veranstaltung, Ausfall im ÖPNV, gutes Wetter – Fahrzeuge werden knapp.' : 'Mögliche Gründe: Quelle liefert nur teilweise, Unwetter, Sperrung – Feed und Ausfälle prüfen.'}`, r > 0 ? 'info' : 'warn');
  }
  // Ladestationen gestört (30.12.2026): einmal je Störung (Beginn since); ohne Stand bleibt das Gemeldete gemerkt
  const cl = /** @type {any} */ (cur).laden, pl = /** @type {any} */ (prev).laden;
  if (!cl) { if (pl) /** @type {any} */ (cur).laden = pl; }
  else for (const [ags, x] of Object.entries(/** @type {Record<string, any>} */ (cl))) {
    if (pl?.[ags]?.since === x.since) continue;
    add('laden', ags, null, `Ladestationen in ${x.name}: viele gestört`, `${fmt(x.broken)} von ${fmt(x.points)} Ladepunkten sind gestört (${fmt(Math.round(x.broken / x.points * 100))} %), üblich sind dort ${fmt(Math.round(x.usual * 100))} %.${x.op ? ` Die meisten bei ${x.op[0]} (${fmt(x.op[1])}).` : ''} Laut Meldungen der Betreiber (MobiData BW).`, 'warn');
  }
  return out;
}

/** Protokoll fortschreiben: neue zuerst, 60 Tage, höchstens 3000 Einträge */
export function updateLog(/** @type {any} */ prev, /** @type {any[]} */ fresh, /** @type {{ now: number, state: any }} */ { now, state }) {
  const seen = new Set(fresh.map(x => x.id));
  const items = [...fresh, ...((prev?.items || []).filter((/** @type {any} */ x) => !seen.has(x.id) && now - x.at <= KEEP_DAYS * 864e5))].slice(0, MAX_ITEMS);
  return { at: now, items, state };
}

const xml = (s) => String(s ?? '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] || c));
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
/**
 * Atom-Feed (RFC 4287) für eine Gemeinde, optional ein Thema. base: öffentliche Adresse der Seite (…/mobility-pulse/),
 * dataBase: Adresse des Datenzweigs (für rel="self"). Ohne Einträge gilt als updated der Stand der Feed-Liste (fester Wert, keine Unruhe im Zweig).
 * @param {{ ags: string, name: string, kind?: string|null, items: any[], base: string, dataBase: string, since: number }} o
 */
/** Feed-Name eines Anbieters (9.12.2026): feeds/<AGS>-op-<slug>.xml, slug = Kleinbuchstaben, Ziffern und Bindestriche */
export const opSlug = (/** @type {string} */ op) => String(op).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'anbieter';
/** Betrifft der Alarm den Anbieter? op des Eintrags oder (Veranstaltung) Lücke in ops */
export const forOp = (/** @type {any} */ x, /** @type {string} */ op) => x.op === op || (Array.isArray(x.ops) && x.ops.includes(op));
export function atomFeed({ ags, name, kind = null, items, base, dataBase, since, op = /** @type {string|null} */ (null) }) {
  const list = items.filter(x => x.ags === ags && (!kind || x.kind === kind) && (!op || forOp(x, op))).slice(0, 100);
  const file = `feeds/${ags}${op ? `-op-${opSlug(op)}` : kind ? `-${kind}` : ''}.xml`;
  const updated = list.length ? list[0].at : since;
  const title = `Mobility Pulse – ${name}${op ? `: ${op}` : kind ? `: ${KIND_DE[kind]}` : ''}`;
  const page = op ? `${base}?scope=${ags}&op=${encodeURIComponent(op)}#live` : `${base}?scope=${ags}#stadt`; // Anbieter-Feed (9.12.2026): Lage mit Filter auf den Anbieter
  const entries = list.map(x => `  <entry>
    <id>tag:fcou1005.github.io,2026:${xml(x.id)}</id>
    <title>${xml(x.title)}</title>
    <updated>${iso(x.at)}</updated>
    <link rel="alternate" type="text/html" href="${xml(page)}"/>
    <category term="${xml(x.kind)}" label="${xml(KIND_DE[x.kind] || x.kind)}"/>
    <summary type="text">${xml(x.text)}</summary>
  </entry>`).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="de">
  <id>tag:fcou1005.github.io,2026:${xml(file)}</id>
  <title>${xml(title)}</title>
  <subtitle>${xml(kind === 'woche' || kind === 'briefing' ? `${KIND_DE[kind]} aus offenen Sharing-Daten` : kind ? `Alarme zum Thema ${KIND_DE[kind]} aus offenen Sharing-Daten` : 'Alarme aus offenen Sharing-Daten: Obergrenze, Quelle aus, Zonen, Preise, Flottensprung')}</subtitle>
  <updated>${iso(updated)}</updated>
  <author><name>Mobility Pulse</name><uri>${xml(base)}</uri></author>
  <link rel="self" type="application/atom+xml" href="${xml(`${dataBase}${file}`)}"/>
  <link rel="alternate" type="text/html" href="${xml(page)}"/>
  <generator uri="https://github.com/fcou1005/mobility-pulse">Mobility Pulse</generator>
${entries}
</feed>
`;
}
