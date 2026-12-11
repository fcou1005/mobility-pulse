// Unwetter-Einsammeln (11.12.2026, S-7: lib/pulse-unwetter.js, Alarm „Unwetter“ in lib/pulse-alarme.js)
import * as UW from '../lib/pulse-unwetter.js';
import * as AL from '../lib/pulse-alarme.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

const A = (event_de, severity, code, onH, offH, now, extra = {}) => ({ status: 'actual', event_de, severity, event_code: code, onset: new Date(now + onH * 3600e3).toISOString(), expires: new Date(now + offH * 3600e3).toISOString(), ...extra });
const now = Date.parse('2026-12-11T12:00:00Z');
assert(UW.stormKind({ event_de: 'STURMBÖEN', severity: 'moderate', event_code: 52 }) === 'wind' && UW.stormKind({ event_de: 'WINDBÖEN', severity: 'minor', event_code: 51 }) === null && UW.stormKind({ event_de: 'GLÄTTE', severity: 'minor' }) === 'eis'
  && UW.stormKind({ event_de: 'LEICHTER SCHNEEFALL', severity: 'minor' }) === null && UW.stormKind({ event_de: 'SCHNEEFALL', severity: 'moderate' }) === 'schnee' && UW.stormKind({ event_de: 'GEWITTER', severity: 'moderate' }) === null
  && UW.stormKind({ event_de: 'UNWETTER mit HEFTIGEM STARKREGEN und GEWITTER', severity: 'severe' }) === 'gewitter' && UW.stormKind({ event_de: 'NEBEL', severity: 'moderate' }) === null,
  'Unwetter: Sturm ab Sturmböen, Glätte immer, Schnee ab markant, Gewitter ab unwetterartig; Windböen, Nebel nicht');
const alerts = { c1: [A('STURMBÖEN', 'moderate', 52, 6, 15, now), A('STURMBÖEN', 'moderate', 52, 6, 15, now), A('GLÄTTE', 'minor', 84, 20, 24, now), A('FROST', 'minor', 22, 1, 5, now), A('ORKANBÖEN', 'extreme', 55, -3, -1, now), A('STURMBÖEN', 'moderate', 52, 1, 3, now, { status: 'test' })], c2: [] };
const S = UW.stormByAgs(alerts, { A: 'c1', B: 'c1', C: 'c2' }, now);
assert(S.size === 2 && S.get('A').length === 1 && S.get('A')[0][0] === 'wind' && S.get('A')[0][2] === now + 6 * 3600e3 && S.get('A')[0][4] === 2 && !S.has('C'),
  `Unwetter je Gemeinde: Sturm in 6 Std. (doppelt einmal), Glätte erst in 20 Std. (außerhalb 12 Std.), abgelaufene und Test-Warnung nicht (${JSON.stringify([...S])})`);

// Alarm: einmal je Warnung; Gemeinden unter 50 Fahrzeugen nicht; beim Ausfall des Abrufs nicht erneut
const latest = { groups: { 'A|Voi': { total: 120, available: 100 }, 'B|Voi': { total: 20, available: 20 } }, sources: [] };
const p0 = AL.snapshot({ latest }), s1 = AL.snapshot({ latest, storm: S }), a1 = AL.detect(p0, s1, { now, muniName: (a) => `Stadt ${a}` });
const s2 = AL.snapshot({ latest, storm: S }), a2 = AL.detect(s1, s2, { now: now + 1200e3 });
const s3 = AL.snapshot({ latest }), a3 = AL.detect(s2, s3, { now: now + 2400e3 }), s4 = AL.snapshot({ latest, storm: S }), a4 = AL.detect(s3, s4, { now: now + 3600e3 });
assert(a1.length === 1 && a1[0].kind === 'storm' && a1[0].ags === 'A' && /Unwetter in Stadt A: STURMBÖEN ab/.test(a1[0].title) && /100 verfügbare Fahrzeuge/.test(a1[0].text) && a1[0].level === 'warn' && a2.length === 0 && a3.length === 0 && a4.length === 0
  && AL.KINDS.includes('storm') && AL.KIND_DE.storm === 'Unwetter',
  `Unwetter-Alarm: einmal, nur ab 50 Fahrzeugen, nach Ausfall des Abrufs nicht erneut (${a1.map(x => x.title)}; ${a2.length}/${a3.length}/${a4.length})`);

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
