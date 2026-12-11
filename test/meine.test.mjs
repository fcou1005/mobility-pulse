// Meine Verbindungen (11.12.2026, ÖPNV-8: lib/pulse-oepnv-meine.js)
process.env.PULSE_TZ = 'Europe/Berlin';
const MY = await import('../lib/pulse-oepnv-meine.js');
let fails = 0, oks = 0;
const assert = (c, m) => { if (!c) { fails++; console.error('FEHLER:', m); } else { oks++; console.log('ok:', m); } };

// Liste: ungültige raus, doppelte nach vorn, höchstens 10
{
  const e = { ags: '08111000', station: 'Hauptbahnhof', linie: '42', art: 'bus', hhmm: '07:40' };
  let L = MY.normList([e, { ...e, hhmm: '7:40' }, { ...e, ags: 'x' }, null, e]);
  L = MY.addEntry(L, { ...e, hhmm: '17:10' }); L = MY.addEntry(L, e);
  for (let i = 0; i < 12; i++) L = MY.addEntry(L, { ...e, hhmm: `06:${String(10 + i)}` });
  assert(MY.normList([e, { ...e, hhmm: '7:40' }, { ...e, ags: 'x' }, null, e]).length === 1 && L.length === 10 && L[0].hhmm === '06:21' && MY.removeEntry(L, 0)[0].hhmm === '06:20',
    'Meine Verbindungen: falsche Uhrzeit oder Gemeinde raus, doppelte einmal, höchstens 10 (neueste vorn), Entfernen');
}

// Uhrzeiten in Ortszeit, auch über die Zeitumstellung
{
  const now = Date.parse('2026-12-11T05:00:00Z'); // 6:00 Ortszeit
  assert(MY.hhmmOf(Date.parse('2026-12-11T06:40:00Z')) === '07:40' && MY.atOf('07:40', now) === Date.parse('2026-12-11T06:40:00Z') && MY.atOf('07:40', now, 1) === Date.parse('2026-12-12T06:40:00Z')
    && MY.atOf('07:40', Date.parse('2026-03-28T12:00:00Z'), 1) === Date.parse('2026-03-29T05:40:00Z'),
    'Uhrzeit hh:mm ↔ Zeitpunkt in Ortszeit (heute, morgen; Sommerzeit ab 29.3.)');
}

// Ampel live und morgen
{
  const now = Date.parse('2026-12-11T06:30:00Z'), at = now / 1000; // 7:30 Ortszeit
  const live = { at: now, names: ['Hauptbahnhof', 'Uni'], trips: [
    ['42', 'bus', 420, [48.7, 9.1, 600, 48.71, 9.11, 900], null, 'Uni', [0, 1], 'echtzeit'], // 7:40 ab Hbf, +7 min
    ['42', 'bus', 0, [48.7, 9.1, 3 * 3600, 48.71, 9.11, 3 * 3600 + 300], null, 'Uni', [0, 1], 'echtzeit'], // 10:30, außerhalb des Fensters
    ['U6', 'ubahn', 0, [48.7, 9.1, 660, 48.71, 9.11, 900], null, 'Uni', [0, 1], 'echtzeit']] };
  const city = { prognose: { next: [['2026-12-12', 7, 0.1, 0.01, 5000]], mean: { late: 0.1, skip: 0.01 } },
    lines: { rows: [['42', 'bus', 1000, 5, 300, 4, 0, 0, 0], ['U6', 'ubahn', 3000, 3, 30, 1, 0, 0, 0]] }, rows: [['a', 'Hauptbahnhof', 48.7, 9.1, 2000, 4, 400, 3, 0, 0, 0]] };
  const s42 = MY.status({ ags: '08111000', station: 'Hauptbahnhof', linie: '42', art: 'bus', hhmm: '07:45' }, live, city, now);
  const sU = MY.status({ ags: '08111000', station: 'Hauptbahnhof', linie: 'U6', art: 'ubahn', hhmm: '07:41' }, live, city, now);
  const sX = MY.status({ ags: '08111000', station: 'Hauptbahnhof', linie: '42', art: 'bus', hhmm: '12:00' }, live, city, now);
  assert(s42.live?.at === now + 600e3 && s42.live.delayMin === 7 && s42.live.amp === 'wackelt' && sU.live?.amp === 'ok' && sX.live === null
    && s42.tomorrow?.at === Date.parse('2026-12-12T06:45:00Z') && s42.tomorrow.p > sU.tomorrow.p && ['ok', 'knapp', 'wackelt'].includes(s42.tomorrow.amp) && at > 0,
    `Ampel: Bus 42 um 7:40 mit +7 min → wackelt, U6 pünktlich → ok, 12:00 ohne Abfahrt im Fenster; morgen Prognose je Fahrt (42 ${s42.tomorrow?.p} > U6 ${sU.tomorrow?.p})`);
}

console.log(`${oks} ok, ${fails} Fehler`);
if (fails) process.exitCode = 1;
