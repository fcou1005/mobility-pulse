// Angekündigte ÖPNV-Einschränkung im Feed (11.12.2026, ÖPNV-6b: lib/pulse-alarme.js, Quelle oepnv/<AGS>.json einschraenkungen.tage)
import * as AL from '../lib/pulse-alarme.js';
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

const now = Date.parse('2026-12-11T12:00:00Z'), latest = { groups: { 'A|Voi': { total: 120, available: 90 }, 'B|Voi': { total: 20, available: 20 }, 'C|Voi': { total: 80, available: 60 } }, sources: [] };
const ein = { A: [['2026-12-11', 0.12, ['S1', '42'], 0], ['2026-12-12', 0.02, [], 0]], B: [['2026-12-11', 0.3, ['U1'], 0]], C: [['2026-12-12', 0, [], 40]] };
const p0 = AL.snapshot({ latest }), s1 = AL.snapshot({ latest, ein }), a1 = AL.detect(p0, s1, { now, muniName: (a) => `Stadt ${a}` });
const s2 = AL.snapshot({ latest, ein }), a2 = AL.detect(s1, s2, { now: now + 1200e3 });
const s3 = AL.snapshot({ latest }), a3 = AL.detect(s2, s3, { now: now + 2400e3 }), s4 = AL.snapshot({ latest, ein }), a4 = AL.detect(s3, s4, { now: now + 3600e3 });
const s5 = AL.snapshot({ latest, ein: { A: [['2026-12-12', 0.2, ['S1'], 0]] } }), a5 = AL.detect(s4, s5, { now: now + 4800e3 });
const tA = a1.find(x => x.ags === 'A'), tC = a1.find(x => x.ags === 'C');
assert(a1.length === 2 && tA?.kind === 'einschr' && /ÖPNV eingeschränkt in Stadt A: heute rund 12 % weniger Fahrten/.test(tA.title) && /am stärksten: S1, 42/.test(tA.text) && /90 verfügbare Sharing-Fahrzeuge/.test(tA.text) && tA.level === 'info'
  && /Ersatzverkehr/.test(tC?.title || '') && /Ersatzverkehr mit 40 Fahrten/.test(tC?.text || '') && !a1.some(x => x.ags === 'B') && a2.length === 0 && a3.length === 0 && a4.length === 0
  && a5.length === 1 && /Samstag/.test(a5[0].title) && a5[0].level === 'warn' && AL.KINDS.includes('einschr') && AL.KIND_DE.einschr === 'ÖPNV eingeschränkt',
  `ÖPNV eingeschränkt: einmal je Gemeinde und Tag, ab 5 % weniger Fahrten oder 20 Fahrten Ersatzverkehr, nur ab 50 Fahrzeugen, bei fehlender Angabe nicht erneut; neuer Tag neu (${a1.map(x => x.title).join(' · ')} | ${a5.map(x => x.title)})`);

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
