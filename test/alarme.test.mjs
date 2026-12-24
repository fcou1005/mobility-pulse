// Alarme und Feeds (S5.2, lib/pulse-alarme.js): Ereignisse aus dem Vergleich zweier Läufe, Protokoll, Atom-Feed nach RFC 4287
import * as AL from '../lib/pulse-alarme.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };

const src = (id, op, status, zones, munis = ['08125000']) => ({ id, operator: op, status, municipalities: munis, zones: zones == null ? null : { count: zones } });
const plan = (rate) => [{ name: 'Standard', unlock: 1, perMin: [{ start: 0, rate }], perKm: [] }];
const lat0 = { sources: [src('voi_hn', 'Voi', 'live', 100), src('lime_hn', 'Lime', 'live', 40), src('dup', 'Lime', 'duplicate', 40)], groups: { '08125000|Voi|scooter': { total: 400 }, '08125000|Lime|scooter': { total: 300 } } };
const caps0 = [{ ags: '08125000', ort: 'Heilbronn', status: 'ok', total: 700, limit: 900, operators: [{ op: 'Voi', status: 'near', total: 400, limit: 450 }] }];
const s0 = AL.snapshot({ latest: lat0, caps: caps0, pricing: { plans: [{ sourceId: 'voi_hn', plans: plan(0.19) }] } });
assert(AL.detect(null, s0, { now: 1 }).length === 0, 'erster Lauf ohne vorigen Zustand: keine Alarme');
assert(AL.detect(s0, s0, { now: 2 }).length === 0, 'unveränderter Stand: keine Alarme');
const lat1 = { sources: [src('voi_hn', 'Voi', 'live', 112), src('lime_hn', 'Lime', 'error', 40), src('dup', 'Lime', 'gone', 40)], groups: { '08125000|Voi|scooter': { total: 470 }, '08125000|Lime|scooter': { total: 180 } } };
const caps1 = [{ ags: '08125000', ort: 'Heilbronn', status: 'ok', total: 650, limit: 900, operators: [{ op: 'Voi', status: 'over', total: 470, limit: 450 }] }];
const s1 = AL.snapshot({ latest: lat1, caps: caps1, pricing: { plans: [{ sourceId: 'voi_hn', plans: plan(0.22) }] } });
const ev = AL.detect(s0, s1, { now: 3, muniName: () => 'Heilbronn' });
const kinds = ev.map(x => x.kind).sort().join(',');
assert(kinds === 'cap,price,zone', `drei Themen erkannt, Quelle aus erst im zweiten Lauf, kein Flottenalarm für Lime, solange seine Quelle aus ist (${kinds})`);
// 6.12.2026: Quelle aus erst nach AL.SRC_RUNS Läufen in Folge (MOBIDROM NRW flatterte 2.–6.12. zwei- bis dreimal am Tag für einen Lauf: je 69 Meldungen)
const s1b = AL.snapshot({ latest: lat1, caps: caps1, pricing: { plans: [{ sourceId: 'voi_hn', plans: plan(0.22) }] } }), ev2 = AL.detect(s1, s1b, { now: 4 }).filter(x => x.kind === 'source');
const s1c = AL.snapshot({ latest: lat1, caps: caps1, pricing: { plans: [{ sourceId: 'voi_hn', plans: plan(0.22) }] } }), ev3 = AL.detect(s1b, s1c, { now: 5 }).filter(x => x.kind === 'source');
const blip0 = AL.snapshot({ latest: lat0 }), blip1 = AL.snapshot({ latest: lat1 }), blip2 = AL.snapshot({ latest: lat0 }); AL.detect(blip0, blip1, { now: 6 }); const evB = AL.detect(blip1, blip2, { now: 7 }).filter(x => x.kind === 'source');
const legacy = AL.snapshot({ latest: lat1 }); for (const r of Object.values(legacy.src)) delete r.down; const evL = AL.detect(legacy, AL.snapshot({ latest: lat1 }), { now: 8 }).filter(x => x.kind === 'source');
assert(AL.SRC_RUNS === 2 && ev2.length === 1 && /seit 2 Läufen/.test(ev2[0].text) && ev3.length === 0 && evB.length === 0 && s1c.src.lime_hn.down === 3 && blip2.src.lime_hn.down === 0 && evL.length === 0,
  'Quelle aus: ein Lauf Ausfall meldet nichts, zwei Läufe in Folge melden einmal, danach keine Wiederholung; alter Zustand ohne Zähler meldet nicht nach');
assert(ev.find(x => x.kind === 'cap')?.op === 'Voi' && /470.*450/.test(ev.find(x => x.kind === 'cap').text), 'Obergrenze: Anbieter Voi, 470 bei erlaubten 450');
assert(ev2.length === 1 && ev2[0].op === 'Lime', 'Quelle aus: nur die gezählte Quelle, nicht die Dublette');
// 7.12.2026: Datenausfall bei laufender Quelle (dataGaps): ab 3 Stunden in Folge, einmal je Ausfall, über Mitternacht derselbe; nicht bei „Quelle aus“
{ const lat = { sources: [src('rr', 'RegioRad Stuttgart', 'live', null, ['08111000']), src('nx', 'nextbike', 'error', null, ['08221000'])], groups: {} };
  const gaps = (day, mask) => [{ day, scope: '08111000', op: 'RegioRad Stuttgart', mask, vh: 300, share: 0.97 }, { day, scope: 'DE', op: 'RegioRad Stuttgart', mask, vh: 300, share: 0.97 }, { day, scope: '08221000', op: 'nextbike', mask, vh: 50, share: 1 }];
  const run = (h) => (1 << (h + 1)) - 1; // Stunden 0..h
  const s1 = AL.snapshot({ latest: lat, gaps: gaps('2026-12-07', run(9) & ~3), today: '2026-12-07', hour: 10 }), s0 = AL.snapshot({ latest: lat, gaps: [], today: '2026-12-07', hour: 9 });
  const e1 = AL.detect(s0, s1, { now: 100 }).filter(x => x.kind === 'gap');
  assert(e1.length === 1 && e1[0].ags === '08111000' && /Seit 02 Uhr weniger als die Hälfte.*97 % fehlen/.test(e1[0].text) && s1.gap['08111000|RegioRad Stuttgart'].alarmed,
    `Datenausfall: RegioRad Stuttgart seit 2 Uhr (8 Stunden) → ein Alarm; Land-Eintrag und nextbike („Quelle aus“) nicht (${e1.map(x => x.title)})`);
  const s2 = AL.snapshot({ latest: lat, gaps: gaps('2026-12-07', run(10)), today: '2026-12-07', hour: 11 });
  assert(!AL.detect(s1, s2, { now: 200 }).some(x => x.kind === 'gap'), 'derselbe Ausfall im nächsten Lauf: kein zweiter Alarm');
  const s3 = AL.snapshot({ latest: lat, gaps: [], today: '2026-12-08', hour: 0 }), s4 = AL.snapshot({ latest: lat, gaps: gaps('2026-12-08', run(3)), today: '2026-12-08', hour: 4 });
  AL.detect(s2, s3, { now: 300 }); assert(!AL.detect(s3, s4, { now: 400 }).some(x => x.kind === 'gap'), 'über Mitternacht (bis 6 Stunden ohne Eintrag) derselbe Ausfall: kein neuer Alarm');
  const s5 = AL.snapshot({ latest: lat, gaps: gaps('2026-12-08', run(1)), today: '2026-12-08', hour: 2 });
  assert(!AL.detect(s0, s5, { now: 500 }).some(x => x.kind === 'gap'), 'unter 3 Stunden: noch kein Alarm');
  const many = ['08111000', '08115003', '08116019'].map(a => ({ day: '2026-12-07', scope: a, op: 'deer', mask: run(9), vh: 40, share: 1 }));
  const bm = AL.bundleItems(AL.detect(s0, AL.snapshot({ latest: lat, gaps: many, today: '2026-12-07', hour: 10 }), { now: 600 }).filter(x => x.kind === 'gap'));
  assert(bm.length === 1 && bm[0].title === 'deer: in 3 Gemeinden kaum Fahrzeuge' && /meldet keinen Fehler/.test(bm[0].text), `Sammelmeldung für Datenausfälle (${bm.map(x => x.title)})`); }
// 8.12.2026: Veranstaltung ohne Fahrzeuge – weniger verfügbare Fahrzeuge ≤ 500 m als zuletzt gemessene zusätzliche Fahrten, einmal je Termin bis zu seinem Ende
{ const lat = { sources: [], groups: {} }, t0 = Date.parse('2026-12-09T18:00:00Z');
  const ev = (avail, need = 70) => [{ key: 'Q1|1', ags: '08111000', place: 'MHPArena', title: 'VfB – Lille', beginn: t0, endMs: t0 + 4 * 3600e3, bis: '23:00', avail, ops: { Lime: avail }, need, ist: 82, base: 11.5 }];
  const s0 = AL.snapshot({ latest: lat, events: [] }), s1 = AL.snapshot({ latest: lat, events: ev(23) });
  const e1 = AL.detect(s0, s1, { now: t0 - 2 * 3600e3 }).filter(x => x.kind === 'event');
  assert(e1.length === 1 && e1[0].ref === 'Q1|1' && e1[0].op === 'MHPArena' && e1[0].title === 'MHPArena: wenig Fahrzeuge vor VfB – Lille' && /Beginn 19:00 Uhr.*23 verfügbare Fahrzeuge \(Lime 23\).*82 statt 12 Fahrten – rund 70 mehr.*≈ 23:00/.test(e1[0].text),
    `Alarm vor der Veranstaltung mit Bedarf und Bestand (${e1.map(x => x.text)})`);
  const s2 = AL.snapshot({ latest: lat, events: ev(20) }), s3 = AL.snapshot({ latest: lat, events: [] });
  assert(!AL.detect(s1, s2, { now: t0 - 3600e3 }).some(x => x.kind === 'event') && (AL.detect(s2, s3, { now: t0 }), s3.ev['Q1|1']?.alarmed), 'derselbe Termin: kein zweiter Alarm; gemeldet bleibt bis zum Ende im Zustand');
  assert(!AL.detect(s0, AL.snapshot({ latest: lat, events: ev(80) }), { now: 1 }).some(x => x.kind === 'event') && !AL.detect(s0, AL.snapshot({ latest: lat, events: ev(5, 10) }), { now: 1 }).some(x => x.kind === 'event'),
    'genug Fahrzeuge oder kleiner Bedarf (unter 20 Fahrten): kein Alarm');
  const ox = AL.detect(s0, AL.snapshot({ latest: lat, events: [{ ...ev(23, 91)[0], opTargets: [['Lime', 0, 17], ['Voi', 5, 24]] }] }), { now: 1 }).find(x => x.kind === 'event');
  assert(/ Je Anbieter \(Ziel nach Flottenanteil in der Stadt\): Lime 0 von 17, Voi 5 von 24\. Fahrzeuge/.test(ox?.text || '') && /** @type {any} */ (ox)?.ops?.join() === 'Lime,Voi', `Lücke je Anbieter im Alarm (${ox?.text})`);
  const ix = AL.detect(s0, AL.snapshot({ latest: lat, events: [{ ...ev(23, 91)[0], inflow: 70 }] }), { now: 1 }).filter(x => x.kind === 'event');
  const iy = AL.detect(s0, AL.snapshot({ latest: lat, events: [{ ...ev(23, 91)[0], inflow: 30 }] }), { now: 1 }).find(x => x.kind === 'event');
  assert(!ix.length && /stehen 23 verfügbare Fahrzeuge.*, mit den Gästen kommen meist rund 30 dazu;/.test(iy?.text || ''), `Anreise zählt zum Angebot (23 + 70 ≥ 91: kein Alarm; 23 + 30: Alarm mit Hinweis) (${iy?.text})`);
  const lx = AL.detect(s0, AL.snapshot({ latest: lat, events: [{ ...ev(23, 91)[0], needBase: 70, learned: { n: 3, lim: 2, f: 1.3, earlierH: 1.5 }, curve: [4, 25, 1.5] }] }), { now: 1 }).find(x => x.kind === 'event');
  assert(/rund 70 mehr\. Nach 3 gemessenen Terminen hier angehoben auf rund 91 – 2-mal reichte das Angebot nicht, daher früher gewarnt\..*beginnen dort 25 Minuten nach dem Ende, für etwa 1,5 Stunden \(4 Termine gemessen\)\./.test(lx?.text || ''), `gelernter Bedarf und Abreisekurve im Text (${lx?.text})`); }
// 6.12.2026: Sammelmeldung – derselbe Anbieter in ≥ 3 Gemeinden im selben Lauf aus: je Gemeinde ein Eintrag mit Verweis, für Push einer
{ const latA = { sources: [src('cambio_a', 'cambio', 'live', null, ['05111000', '05315000']), src('cambio_b', 'cambio', 'live', null, ['05913000']), src('voi_x', 'Voi', 'live', null, ['08111000'])], groups: {} };
  const latB = { sources: latA.sources.map(r => ({ ...r, status: 'error' })), groups: {} };
  const a = AL.snapshot({ latest: latA }), b1 = AL.snapshot({ latest: latB }), b2 = AL.snapshot({ latest: latB }); AL.detect(a, b1, { now: 10 });
  const evS = AL.detect(b1, b2, { now: 11 }).filter(x => x.kind === 'source'), cam = evS.filter(x => x.op === 'cambio'), bund = AL.bundleItems(evS, (g) => ({ '05111000': 'Düsseldorf', '05315000': 'Köln', '05913000': 'Dortmund' })[g] || g);
  assert(cam.length === 3 && cam.every(x => x.bundle?.munis === 3 && x.bundle.feeds === 2 && /2 weitere Gemeinden \(2 Feeds\) – Störung bei cambio/.test(x.text)) && !evS.find(x => x.op === 'Voi')?.bundle && !('src' in cam[0]),
    'Sammelmeldung: cambio in 3 Gemeinden aus → je Gemeinde ein Eintrag mit Verweis auf die gemeinsame Störung, Voi (eine Gemeinde) einzeln');
  assert(bund.length === 2 && bund[0].ags === 'DE' && bund[0].title === 'cambio: 2 Feeds in 3 Gemeinden nicht erreichbar' && /Düsseldorf, Köln, Dortmund/.test(bund[0].text) && bund[1].op === 'Voi',
    `Push und Protokoll: ein Eintrag je Sammelmeldung mit den Gemeinden (${bund.map(x => x.title).join(' | ')})`); }
{ const evL = AL.detect(s0, AL.snapshot({ latest: { ...lat1, sources: lat1.sources.map(r => (r.operator === 'Lime' ? { ...r, status: 'live' } : r)) } }), { now: 3 });
  assert(evL.find(x => x.kind === 'fleet')?.op === 'Lime' && !evL.some(x => x.kind === 'fleet' && x.op === 'Voi'), 'Flottensprung (Quellen laufen): Lime −120 (−40 %), Voi +70 (+17,5 %) bleibt unter der Schwelle'); }
assert(AL.detect(s1, s1, { now: 4 }).filter(x => x.kind !== 'source').length === 0, 'Obergrenze bleibt überschritten: kein zweiter Alarm');
// wiederkehrende Tarife (Lime: Wochenend- und Aktionstarif): nur ein nie gesehener Tarif löst den Alarm aus
{ const D = 86400e3, pr = (rate) => ({ plans: [{ sourceId: 'voi_hn', plans: plan(rate) }] }), snap = (rate) => AL.snapshot({ latest: lat0, caps: caps0, pricing: pr(rate) });
  const a = snap(0.19); AL.carryPriceSeen(null, a, 0);
  const b = snap(0.25), eb = AL.detect(a, b, { now: D }); AL.carryPriceSeen(a, b, D);
  const c = snap(0.19), ec = AL.detect(b, c, { now: 2 * D }); AL.carryPriceSeen(b, c, 2 * D);
  const d = snap(0.25), ed = AL.detect(c, d, { now: 3 * D }); AL.carryPriceSeen(c, d, 3 * D);
  const e = snap(0.29), ee = AL.detect(d, e, { now: 4 * D });
  const old = { ...a }; delete old.priceSeen; delete old.plans; const eo = AL.detect(old, snap(0.19), { now: 5 * D });
  assert(eb.filter(x => x.kind === 'price').length === 1 && !ec.some(x => x.kind === 'price') && !ed.some(x => x.kind === 'price') && ee.filter(x => x.kind === 'price').length === 1 && !eo.some(x => x.kind === 'price') && Object.keys(d.priceSeen.voi_hn).length === 2,
    'Preise: neuer Tarif meldet, Rückkehr zu bekanntem Tarif nicht, älterer Zustand ohne Tarifliste zählt seine Tarife als bekannt');
  const late = snap(0.19); AL.carryPriceSeen(d, late, 3 * D + AL.PRICE_KEEP_DAYS * D + 1); assert(Object.keys(late.priceSeen.voi_hn).length === 1, 'Tarife, die über 35 Tage fehlen, fallen aus der Liste'); }
// ÖPNV gestört (16.11.2026): Wechsel auf gestört, Ruhezeit 6 h, erster Lauf still, kleine Flotten nicht
{
  const H = 3600e3, lat = { sources: [], groups: { '08125000|Voi|scooter': { total: 400, available: 350 }, '08999999|Voi|scooter': { total: 50 }, '08125001|Voi|scooter': { total: 400 } } };
  const mk = (flag) => AL.snapshot({ latest: lat, pt: { '08125000': { day: '2026-11-16', hour: 16, n: 500, skip: flag === 2 ? 0 : flag ? 90 : 5, late: flag === 2 ? 200 : flag ? 110 : 30, flag: flag ? 1 : 0 }, '08999999': { day: '2026-11-16', hour: 16, n: 500, skip: 200, late: 0, flag: 1 }, '08125001': { day: '2026-11-16', hour: 16, n: 50, skip: 20, late: 0, flag: 1 } } });
  const a0 = AL.snapshot({ latest: lat }), a1 = mk(0), a2 = mk(1), a3 = mk(0), a4 = mk(1), a5 = mk(1);
  assert(AL.detect(a0, mk(1), { now: 10 * H }).length === 0, 'ÖPNV: erster Lauf mit ÖPNV-Zahlen meldet nichts');
  const e2 = AL.detect(a1, a2, { now: 20 * H, muniName: () => 'Heilbronn' });
  assert(e2.length === 1 && e2[0].kind === 'oepnv' && e2[0].ags === '08125000' && /18 % der 500 Halte/.test(e2[0].text) && /22 % waren/.test(e2[0].text) && /350 Sharing-Fahrzeuge/.test(e2[0].text), `ÖPNV: Wechsel auf gestört meldet einmal, mit Anteilen und Fahrzeugen (${e2[0]?.text})`);
  assert(AL.detect(a2, a3, { now: 21 * H }).length === 0 && AL.detect(a3, a4, { now: 22 * H }).length === 0, 'ÖPNV: erneut gestört nach 2 h bleibt still (Ruhezeit 6 h)');
  assert(AL.detect(a4, a5, { now: 23 * H }).length === 0, 'ÖPNV: bleibt gestört, kein zweiter Alarm');
  const b0 = mk(0); AL.detect(a5, b0, { now: 24 * H }); assert(AL.detect(b0, mk(1), { now: 27 * H }).length === 1, 'ÖPNV: nach 7 h Ruhe wieder ein Alarm');
  assert(AL.detect(mk(0), mk(2), { now: 40 * H }).length === 0, 'ÖPNV: 40 % verspätet ohne Ausfälle ist gestört, aber kein Alarm (erst ab 50 % verspätet oder 15 % Ausfall)');
  assert(!a2.pt['08999999'] && !a2.pt['08125001'], 'ÖPNV: Gemeinden unter 100 Fahrzeugen oder unter 150 Halten in der Stunde ohne Alarm');
}
// Protokoll: neue zuerst, 60 Tage
const log = AL.updateLog({ items: [{ id: 'alt', at: 3 - 61 * 864e5, ags: '08125000', kind: 'zone', title: 'x' }] }, ev, { now: 3, state: s1 });
assert(log.items.length === ev.length && log.items[0].at === 3, 'Protokoll: neue Einträge vorn, älter als 60 Tage fällt weg');
// Atom-Feed
const xml = AL.atomFeed({ ags: '08125000', name: 'Heilbronn <Stadt>', kind: null, items: log.items, base: 'https://fcou1005.github.io/mobility-pulse/', dataBase: 'https://raw.githubusercontent.com/fcou1005/mobility-pulse/data/', since: 1 });
assert(/^<\?xml version="1\.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/.test(xml), 'Atom: XML-Kopf und Namensraum');
for (const el of ['id', 'title', 'updated', 'author']) assert(new RegExp(`<feed[^]*?<${el}[ >]`).test(xml), `Atom: <feed> hat <${el}>`);
assert(/<link rel="self" type="application\/atom\+xml" href="https:\/\/raw\.githubusercontent\.com\/fcou1005\/mobility-pulse\/data\/feeds\/08125000\.xml"\/>/.test(xml), 'Atom: rel="self" zeigt auf die Datei im Datenzweig');
const entries = xml.split('<entry>').slice(1);
assert(entries.length === ev.length && entries.every(e => /<id>tag:fcou1005\.github\.io,2026:[^<\s]+<\/id>/.test(e) && /<updated>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ<\/updated>/.test(e) && /<title>[^<]+<\/title>/.test(e)), 'Atom: jeder Eintrag mit id (tag-URI ohne Leerzeichen), title, updated (RFC 3339)');
assert(xml.includes('Heilbronn &lt;Stadt&gt;') && !/<title>[^<]*<Stadt>/.test(xml), 'Atom: Sonderzeichen maskiert');
const opened = (xml.match(/<(feed|entry|author)\b/g) || []).length, closed = (xml.match(/<\/(feed|entry|author)>/g) || []).length;
assert(opened === closed, `Atom: Elemente geschlossen (${opened} = ${closed})`);
const one = AL.atomFeed({ ags: '08125000', name: 'Heilbronn', kind: 'cap', items: log.items, base: 'b/', dataBase: 'd/', since: 1 });
assert(one.split('<entry>').length === 2 && one.includes('feeds/08125000-cap.xml'), 'Feed je Thema: nur Einträge des Themas');
const empty = AL.atomFeed({ ags: '08111000', name: 'Stuttgart', kind: null, items: log.items, base: 'b/', dataBase: 'd/', since: 1794500000000 });
assert(!empty.includes('<entry>') && empty.includes(`<updated>${new Date(1794500000000).toISOString().replace(/\.\d{3}Z$/, 'Z')}</updated>`), 'leerer Feed: gültig, updated = fester Stand (keine Unruhe im Datenzweig)');
// Nachfrage weicht ab (1.12.2026): einmal je Gemeinde und Tag ab ±40 %, nur volle Stunden vor der laufenden
{ const ser = { today: '2026-12-01', days: { '2026-12-01': { 'ags:A': { a: Array(24).fill(30), p: Array(24).fill(60) }, 'ags:B': { a: Array(24).fill(55), p: Array(24).fill(60) }, 'ags:C': { a: Array(24).fill(1), p: Array(24).fill(2) } } } };
  const d10 = AL.demandNow(ser, 10), d3 = AL.demandNow(ser, 3);
  const base = { latest: { sources: [], groups: {} } }, s0 = AL.snapshot(base), s1 = AL.snapshot({ ...base, dem: d10 });
  const e1 = AL.detect(s0, s1, { now: 10, muniName: (a) => a }), s2 = AL.snapshot({ ...base, dem: AL.demandNow(ser, 12) }), e2 = AL.detect(s1, s2, { now: 11, muniName: (a) => a });
  assert(d10.A?.ist === 300 && d10.A?.plan === 600 && d10.A?.hours === 10 && !d3.A && !d10.C && e1.length === 1 && e1[0].kind === 'demand' && e1[0].ags === 'A' && /−50 %/.test(e1[0].title) && e2.length === 0,
    `Nachfrage-Alarm: A −50 % einmal am Tag, B −8 % nicht, C zu klein, unter 6 Stunden nichts (${e1.map(x => x.title).join('; ')})`); }
// Feeds je Anbieter (9.12.2026): nur Alarme mit diesem Anbieter (op) oder seiner Lücke bei einer Veranstaltung (ops)
{ const items = [{ id: 'a', at: 2, ags: '08111000', kind: 'gap', op: 'Voi', title: 'Voi: liefert kaum Fahrzeuge', text: 't', level: 'warn' }, { id: 'b', at: 1, ags: '08111000', kind: 'event', op: 'MHPArena', ops: ['Bolt', 'Voi'], title: 'MHPArena', text: 't', level: 'warn' },
    { id: 'c', at: 1, ags: '08111000', kind: 'gap', op: 'Lime', title: 'Lime', text: 't', level: 'warn' }];
  const x = AL.atomFeed({ ags: '08111000', name: 'Stuttgart', op: 'Voi', items, base: 'https://x/', dataBase: 'https://d/', since: 1 }), y = AL.atomFeed({ ags: '08111000', name: 'Stuttgart', op: 'Call a Bike', items, base: 'https://x/', dataBase: 'https://d/', since: 1 });
  assert(AL.opSlug('Call a Bike') === 'call-a-bike' && AL.opSlug('Tier–Dott ÖPNV') === 'tier-dott-opnv' && (x.match(/<entry>/g) || []).length === 2 && x.includes('Mobility Pulse – Stuttgart: Voi') && x.includes('08111000-op-voi.xml') && !y.includes('<entry>') && x.includes('href="https://x/?scope=08111000&amp;op=Voi#live"') && y.includes('op=Call%20a%20Bike#live'),
    'Feed je Anbieter: eigene Ausfälle und Veranstaltungslücken, Name als Kurzform, Links auf die Lage mit Filter auf den Anbieter'); }
// Feed eingefroren (9.12.2026): einmal beim Übergang, an Gemeinde und Anbieter; kein Flotten-Rückgang und kein „liefert kaum Fahrzeuge“ dazu
{ const now = 1e12, fr = { ...src('stella', 'stella', 'stale', null, ['08111000']), frozenSince: now - 25 * 3600e3, counts: { vehicles: 169 } };
  const a0 = AL.snapshot({ latest: { sources: [src('stella', 'stella', 'live', null, ['08111000']), src('voi', 'stella', 'live', null, ['08111000'])], groups: { '08111000|stella|moped': { total: 200 } } } });
  const a1 = AL.snapshot({ latest: { sources: [fr, src('voi', 'stella', 'live', null, ['08111000'])], groups: { '08111000|stella|moped': { total: 31 } } }, gaps: [{ day: '2026-12-09', scope: '08111000', op: 'stella', mask: 0b111111, share: 0.84 }], today: '2026-12-09', hour: 5 });
  const e1 = AL.detect(a0, a1, { now }), again = AL.detect(a1, a1, { now: now + 1 }), x = e1.find(y => y.kind === 'source');
  assert(e1.length === 1 && x?.title === 'stella: Feed eingefroren' && x.text.includes('seit 25 Stunden dieselben 169 Fahrzeuge') && x.op === 'stella' && AL.forOp(x, 'stella') && !again.some(y => y.kind === 'source'),
    `Feed eingefroren: „${x?.title}“ einmal, ohne Flotten- und Lückenalarm dazu (${e1.map(y => y.kind).join(', ')})`); }
// Quelle aus (10.12.2026): eine von zwei Quellen des Anbieters fällt aus – kein „Flotte geschrumpft“ und bei der Rückkehr kein „gewachsen“
{ const L = (/** @type {string} */ st, /** @type {number} */ n) => ({ sources: [src('voi_a', 'Voi', st, null, ['08111000']), src('voi_b', 'Voi', 'live', null, ['08111000'])], groups: { '08111000|Voi|scooter': { total: n } } });
  const a = AL.snapshot({ latest: L('live', 1000) }), b = AL.snapshot({ latest: L('error', 400) }), c = AL.snapshot({ latest: L('live', 1000) }), d = AL.snapshot({ latest: L('live', 400) });
  const e1 = AL.detect(a, b, { now: 1 }), e2 = AL.detect(b, c, { now: 2 }), e3 = AL.detect(a, d, { now: 3 });
  assert(!e1.some(x => x.kind === 'fleet') && !e2.some(x => x.kind === 'fleet') && e3.some(x => x.kind === 'fleet'), 'Quelle aus: kein Flottenalarm beim Ausfall und bei der Rückkehr, ohne Ausfall weiter „geschrumpft“'); }
// Feed läuft wieder (10.12.2026): eingefroren → live einmal „läuft wieder“ mit Dauer; eingefroren → error nicht
{ const now = 1e12, fz = { ...src('stella', 'stella', 'stale', null, ['08111000']), frozenSince: now - 30 * 3600e3, counts: { vehicles: 169 } };
  const a = AL.snapshot({ latest: { sources: [fz], groups: {} } }), b = AL.snapshot({ latest: { sources: [src('stella', 'stella', 'live', null, ['08111000'])], groups: { '08111000|stella|moped': { total: 150 } } } }), c = AL.snapshot({ latest: { sources: [src('stella', 'stella', 'error', null, ['08111000'])], groups: {} } });
  const e = AL.detect(a, b, { now }).filter(x => x.kind === 'source'), f = AL.detect(a, c, { now }).filter(x => x.kind === 'source');
  assert(e.length === 1 && e[0].title === 'stella: Feed läuft wieder' && e[0].level === 'info' && e[0].text.includes('seit gut 30 Stunden') && !f.some(x => /läuft wieder/.test(x.title)), `Feed läuft wieder: „${e[0]?.title}“, nicht bei Wechsel auf Fehler`); }
// W-1 (14.12.2026): Push je Lauf bündeln – ab 4 Einträgen einer Art eine Sammelnachricht, darunter einzeln; Stufe die schärfste
{ const nm = { '08111000': 'Stuttgart', '05315000': 'Köln', '09162000': 'München', '11000000': 'Berlin', '02000000': 'Hamburg' };
  const st = (ags, w, lv = 'warn') => ({ id: `storm:${ags}:${w}`, at: 1, ags, kind: 'storm', op: null, level: lv, title: `Unwetter in ${nm[ags]}: ${w} ab So., 01:00`, text: 'x' });
  const items = [st('08111000', 'GLÄTTE'), st('05315000', 'GLÄTTE'), st('09162000', 'GLÄTTE', 'bad'), st('11000000', 'FROST'), { id: 'f', at: 1, ags: '08111000', kind: 'fleet', level: 'info', title: 'Voi: Flotte gewachsen in Stuttgart', text: 'y' }];
  const pb = AL.pushBundle(items, (a) => nm[a] || a, 7), s = pb.find(x => x.kind === 'storm');
  assert(pb.length === 2 && s.bundled === 4 && s.ags === 'DE' && s.level === 'bad' && s.title === 'Unwetter: 4 Meldungen – GLÄTTE ab So., 01:00 (3), FROST ab So., 01:00 (1)'
    && s.text === 'Gemeinden: Stuttgart, Köln, München, Berlin. Einzeln in den Feeds der Städte.' && s.id === 'push:storm:7' && pb.find(x => x.kind === 'fleet').id === 'f', `W-1: Sammel-Push (${s?.title})`);
  assert(AL.pushBundle(items.slice(0, 3)).length === 3 && AL.pushBundle([]).length === 0, 'W-1: unter 4 Einträgen einzeln'); }
// Winterpause (24.12.2026): im Winter fast alle Fahrzeuge weg, Feed läuft – als Pause melden, nicht als Ausfall
{ const lat = (n) => ({ sources: [src('zeus_hd', 'Zeus', 'live', null, ['08221000'])], groups: { '08221000|Zeus|scooter': { total: n } } });
  const winter = Date.parse('2026-12-20T10:00:00Z'), summer = Date.parse('2026-07-20T10:00:00Z');
  const a = AL.snapshot({ latest: lat(200) }), b = AL.snapshot({ latest: lat(4) });
  const w = AL.detect(a, b, { now: winter, muniName: () => 'Heidelberg' }).find(x => x.kind === 'fleet');
  assert(w?.title === 'Zeus: Winterpause in Heidelberg?' && w.level === 'info' && /4 statt 200.*kein Ausfall/.test(w.text), `Winterpause statt „geschrumpft“ (${w?.title}: ${w?.text})`);
  const s = AL.detect(AL.snapshot({ latest: lat(200) }), AL.snapshot({ latest: lat(4) }), { now: summer, muniName: () => 'Heidelberg' }).find(x => x.kind === 'fleet');
  const h = AL.detect(AL.snapshot({ latest: lat(200) }), AL.snapshot({ latest: lat(90) }), { now: winter, muniName: () => 'Heidelberg' }).find(x => x.kind === 'fleet');
  assert(/geschrumpft/.test(s?.title || '') && s.level === 'warn' && /geschrumpft/.test(h?.title || ''), `im Sommer oder bei halber Flotte weiter „geschrumpft“ (${s?.title} / ${h?.title})`);
  const g = (share) => AL.snapshot({ latest: lat(0), gaps: [{ day: '2026-12-20', scope: '08221000', op: 'Zeus', mask: (1 << 10) - 1, vh: 80, share }], today: '2026-12-20', hour: 9 });
  const g0 = AL.snapshot({ latest: lat(0), gaps: [], today: '2026-12-20', hour: 8 });
  const full = AL.detect(g0, g(0.98), { now: winter, muniName: () => 'Heidelberg' }).find(x => x.kind === 'gap');
  assert(full?.title === 'Zeus: Winterpause in Heidelberg?' && full.level === 'info' && /kein Ausfall/.test(full.text), `auch die Lücken-Meldung nennt die Pause (${full?.title})`); }
console.log(`${bad ? '✗' : '✓'} alarme: ${ok} ok, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
