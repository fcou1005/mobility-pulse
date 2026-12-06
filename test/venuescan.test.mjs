// Veranstaltungs-Scanner (lib/pulse-venue-scan.js): Orte je Land, Programmseite finden, schema.org/ICS/<time> lesen, fremde Orte aussortieren
import * as VS from '../lib/pulse-venue-scan.js';
import { htmlTree } from '../lib/pulse-context.js';
const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };

const now = Date.parse('2026-12-06T12:00:00Z'), today = '2026-12-06';
// Orte: Deutschland wie bisher, Länder mit Staat und Landessprache
const qNL = VS.venueQuery('NL'), qDE = VS.venueQuery('DE');
assert(/wd:Q55\b/.test(qNL) && /lang\(\?l0\)="nl"/.test(qNL) && /COALESCE\(\?l0, \?l1, \?l2\)/.test(qNL) && /wd:Q183\b/.test(qDE) && !/COALESCE/.test(qDE) && /wd:Q17\b/.test(VS.venueQuery('JP')) && /"ja"/.test(VS.venueQuery('JP')),
  'Wikidata: Orte des Lands (P17) mit Namen in der Landessprache, dann Englisch, Deutsch; Deutschland unverändert');
assert(Object.keys(VS.VENUE_QID).every(cc => cc === 'DE' || VS.VENUE_LANGS[cc]), 'je Land mit Staat auch Sprachen für den Ortsnamen');

// Programm-Unterseiten: Pfad vor Linktext, flache vor tiefen Pfaden, fremde Seiten, Presse und Dateien nicht
const home = htmlTree(`<a href="/nl/agenda">Agenda</a><a href="/nieuws/agenda-2025">Nieuws</a><a href="https://tickets.other.com/events">Tickets</a><a href="/programme.pdf">PDF</a>
  <a href="/a/b/c/events/x-123">Event X</a><a href="/whats-on">What's on</a><a href="/over-ons">Over ons</a><a href="webcal://x.example/cal.ics">Kalender</a><a href="/イベント">イベント</a>`);
const links = VS.agendaLinks(home, 'https://www.x.example/');
assert(links[0] === 'https://www.x.example/nl/agenda' && links.includes('https://www.x.example/whats-on') && !links.some(u => /nieuws|other\.com|pdf|over-ons/.test(u)) && links.indexOf('https://www.x.example/a/b/c/events/x-123') > links.indexOf('https://www.x.example/whats-on') && links.some(u => /%E3%82%A4|イベント/.test(decodeURI(u))),
  `Programmseiten erkannt (Niederländisch, Englisch, Japanisch), Presse, fremde Hosts und Dateien nicht: ${links.join(' ')}`);
assert(VS.calLinks(home, 'https://www.x.example/')[0] === 'https://x.example/cal.ics', 'ICS-Kalender über webcal:-Link (als https)');

// <time datetime>-Karten: künftige Tage mit Namen aus der Überschrift; Vergangenes (Nachrichten) nicht
const cards = `<ul><li><time datetime="2026-12-12T20:00">12 dec</time><h3>Concert A</h3><a href="/e/a">Tickets</a></li>
  <li><time datetime="2026-12-20">20 déc</time><a href="/e/b">Spectacle B</a></li><li><time datetime="2026-11-30">30 nov</time><h3>Nieuws</h3></li></ul>`;
const te = VS.timeEvents(htmlTree(cards), 'https://v.example/agenda', { today, maxDay: '2027-12-06' });
assert(te.length === 2 && te[0].name === 'Concert A' && te[0].start === '2026-12-12T20:00' && te[0].url === 'https://v.example/e/a' && te[1].name === 'Spectacle B' && te[1].start === '2026-12-20',
  '<time>-Karten: Name aus Überschrift oder Link (nicht „Tickets“), vergangene Einträge entfallen');
assert(VS.pageItems(cards, 'https://v.example/agenda', { today, stadium: true }).items.length === 0 && VS.pageItems(cards, 'https://v.example/agenda', { today }).how === 'zeit',
  'Stadien: keine <time>-Karten (Vereinsseiten führen Auswärtsspiele), sonst schon');
const ldS = `<script type="application/ld+json">${JSON.stringify([{ '@type': 'SportsEvent', name: 'Spiel ohne Ort', startDate: '2026-12-12T15:30' }, { '@type': 'MusicEvent', name: 'Konzert im Stadion', startDate: '2026-12-13T19:00' }])}</script>`;
assert(VS.pageItems(ldS, 'https://s.example/', { today, stadium: true }).items.map(e => e.name).join() === 'Konzert im Stadion' && VS.pageItems(ldS, 'https://s.example/', { today }).items.length === 2,
  'Stadien: schema.org-Spiele ohne Ortsangabe entfallen (Auswärtsspiel nicht erkennbar), Konzerte bleiben');

// Zeilen: Zeitzone aus der Angabe, sonst Ortszeit; fremde bekannte Orte (Auswärtsspiel) entfallen, unbekannte Säle bleiben
const venues = [{ id: 'Q1', name: 'Johan Cruijff ArenA', cap: 55000, web: 'https://a.example/', ags: 'A', types: 'Fußballstadion' }, { id: 'Q2', name: 'Philips Stadion', cap: 35000, web: 'https://p.example/', ags: 'B' }, { id: 'Q3', name: 'Ziggo Dome', cap: 17000, web: 'https://z.example/', ags: 'A', types: 'Mehrzweckhalle' }];
const ix = VS.placeIndex(venues);
assert(VS.placeOk('Johan Cruyff Arena', venues[0], ix) && !VS.placeOk('Philips Stadion Eindhoven', venues[0], ix) && VS.placeOk('Main Hall', venues[2], ix) && VS.placeOk('', venues[2], ix),
  'Ortsprüfung: eigener Ort (andere Schreibweise), fremder bekannter Ort nein, unbekannter Saal und ohne Angabe ja');
const rows = VS.autoRows([{ name: 'Show', start: '2026-12-12T20:00:00+01:00', place: 'Ziggo Dome', url: 'https://z.example/s', type: 'MusicEvent' }, { name: 'Ohne Zeit', start: '2026-12-13', place: '' },
  { name: 'UTC', start: '2026-12-14T19:00Z', place: '' }, { name: 'Alt', start: '2026-12-01T20:00', place: '' }, { name: 'Show', start: '2026-12-12T20:00:00+01:00', place: '' }], venues[2], 'auto:Q3', { now, ix });
assert(rows.length === 3 && rows[0][2] === Date.parse('2026-12-12T19:00:00Z') && rows[0][4] === 'Music' && rows[0][0].startsWith('auto:Q3|') && rows[1][7] === 2 && rows[2][2] === Date.parse('2026-12-14T19:00:00Z') && rows[2][6] === 'https://z.example/',
  'Zeilen: Zeitzone der Angabe, ganztägig ohne Uhrzeit, UTC aus ICS, Vergangenes und Doppel entfallen, ohne Link die Seite des Orts');

// Reihenfolge: nie gelesene zuerst, dann die ältesten; Orte mit Kalender, ohne Webseite oder außerhalb der Gemeinden mit Daten nicht
const state = { Q1: { at: now - 30 * 3600e3, n: 4 }, Q3: { at: now - 2 * 3600e3, n: 5 } };
const due = VS.dueVenues([...venues, { id: 'Q9', name: 'Ohne Web', cap: 9000, ags: 'A' }], state, { now, munis: new Map([['A', {}]]), skip: new Set(['Q7']) });
assert(due.map(v => v.id).join() === 'Q1', `fällig: Q1 (gelesen vor 30 h), Q3 erst nach ${VS.SCAN.refreshH} h, Q2 ohne Daten-Gemeinde, Q9 ohne Webseite (${due.map(v => v.id)})`);
assert(VS.dueVenues(venues, { Q3: { at: now - 2 * 86400e3, n: 0 } }, { now, munis: new Map([['A', {}]]) }).map(v => v.id).join() === 'Q1', `ohne Termine erst nach ${VS.SCAN.retryEmptyDays} Tagen wieder`);

// Ablauf: Startseite ohne Termine → Link „Agenda“ → schema.org; beim nächsten Mal direkt die gemerkte Seite; robots.txt und Zeitbudget
const pages = {
  'https://z.example/': '<html><a href="/agenda">Agenda</a><a href="/blocked/events">Events</a></html>',
  'https://z.example/agenda': `<script type="application/ld+json">${JSON.stringify([{ '@type': 'Event', name: 'Konzert', startDate: '2026-12-12T20:00', location: { name: 'Ziggo Dome' } }, { '@type': 'SportsEvent', name: 'Auswärts', startDate: '2026-12-13T14:30', location: { name: 'Philips Stadion' } }])}</script>`,
};
const seen = [], io = (left = 1e4) => ({ now, ix, left: () => left, allowed: async (u) => !/blocked/.test(u), fetchText: async (u) => { seen.push(u); return pages[u] != null ? { ok: true, status: 200, text: pages[u] } : { ok: false, status: 404 }; } });
const r1 = await VS.scanVenue(venues[2], null, io());
assert(r1.rows.length === 1 && r1.rows[0][1] === 'Konzert' && r1.state.url === 'https://z.example/agenda' && r1.state.how === 'ld' && r1.state.n === 1 && r1.state.foundAt === now && seen.join() === 'https://z.example/,https://z.example/agenda',
  'Scanner: Startseite, dann Programmseite mit schema.org-Event; Auswärtsspiel entfällt, gesperrte Seite nicht abgerufen');
seen.length = 0; const r2 = await VS.scanVenue(venues[2], r1.state, io());
assert(r2.rows.length === 1 && seen.join() === 'https://z.example/agenda' && r2.state.foundAt === now, 'Scanner: gemerkte Programmseite direkt (ein Abruf)');
seen.length = 0; const r3 = await VS.scanVenue(venues[2], null, io(0));
assert(!r3.rows.length && r3.state.n === 0 && /Zeit/.test(r3.state.err) && !seen.length, 'Scanner: ohne Zeitbudget kein Abruf, Stand mit Grund');
const r4 = await VS.scanVenue({ ...venues[2], web: 'https://none.example/' }, null, io());
assert(!r4.rows.length && /HTTP 404/.test(r4.state.err) && !r4.read, `Scanner: Startseite nicht erreichbar → Grund im Stand, alte Termine bleiben (${r4.state.err})`);
pages['https://e.example/'] = '<html>Willkommen</html>'; const r5 = await VS.scanVenue({ ...venues[2], web: 'https://e.example/' }, { at: now - 86400e3, url: 'https://e.example/x', how: 'ld', n: 3, foundAt: now - 86400e3 }, io());
assert(r5.read && !r5.rows.length && r5.state.n === 0, 'Scanner: Seite gelesen, keine Termine mehr → read (frühere Termine des Orts fallen weg)');

// 6.12.2026 abends (erster Lauf): Vereinskalender (Wankdorf) mit Auswärtsspielen ohne Ort, Google-Kalender „private-…“, HTML-Entitäten im Namen
const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Servette - YB\r\nDTSTART:20261220T143000Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Konzert &amp; Show\r\nLOCATION:Stadion Wankdorf\r\nDTSTART:20261221T190000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
assert(VS.icsItems(ics, today, true).map(e => e.name).join() === 'Konzert & Show' && VS.icsItems(ics, today).length === 2, 'Stadion: Kalendertermine nur mit Ort (Auswärtsspiele ohne Ort entfallen), Entitäten aufgelöst');
assert(VS.calLinks(htmlTree('<a href="https://www.google.com/calendar/ical/x%40group.calendar.google.com/private-8f93/basic.ics">Kalender</a><a href="/public.ics">ICS</a>'), 'https://v.example/').join() === 'https://v.example/public.ics', 'geheime Kalender-Adressen (private-…) werden nicht gelesen');
assert(VS.pageItems(`<script type="application/ld+json">${JSON.stringify({ '@type': 'Event', name: 'Karol G &#8211; Tropitour', startDate: '2026-12-20' })}</script>`, 'https://v.example/', { today }).items[0]?.name === 'Karol G – Tropitour', 'schema.org-Namen: HTML-Entitäten aufgelöst');

// Datum als Text (lib/pulse-venue-dates.js): Liste mit Karten, viele Sprachen; einzelnes Datum im Fließtext zählt nicht
const txt = `<ul><li><a href="/e/1"><span>sáb 12 dic</span><h3>Rosalía</h3><span>21:00</span></a></li><li><a href="/e/2">14 de diciembre de 2026 · Concierto de Navidad</a></li>
  <li><a href="/e/3"><h3>Vetusta Morla</h3>9 ene 2027</a></li></ul>`;
const pt = VS.pageItems(txt, 'https://v.example/agenda', { today });
assert(pt.how === 'text' && pt.items.map(e => `${e.name}@${e.start}`).join('|') === 'Rosalía@2026-12-12T21:00|Concierto de Navidad@2026-12-14|Vetusta Morla@2027-01-09' && !VS.pageItems(txt, 'https://v.example/', { today, stadium: true }).items.length,
  `Datum als Text: Spanisch mit und ohne Jahr, Uhrzeit, Name aus Überschrift oder Linktext; nicht bei Stadien (${pt.items.map(e => `${e.name}@${e.start}`).join('|')})`);
const ampm = VS.pageItems('<ul><li><a href="/1"><h3>Andra</h3>Sat 12 Dec · 5:30pm</a></li><li><a href="/2"><h3>Ren</h3>14 Dec 8pm</a></li><li><a href="/3"><h3>Heilung</h3>15 Dec 7.30 p.m.</a></li></ul>', 'https://o.example/', { today }).items.map(e => e.start).join();
assert(ampm === '2026-12-12T17:30,2026-12-14T20:00,2026-12-15T19:30', `Uhrzeit mit am/pm: 5:30pm → 17:30, 8pm → 20:00, 7.30 p.m. → 19:30, „15 Dec 7.30“ ist der 15. (${ampm})`);
assert(!VS.pageItems('<p>Eröffnet am 12. Dezember 1990. Nächstes Konzert am 20. Dezember: <a href="/x">mehr</a></p>', 'https://v.example/', { today }).items.length, 'Datum im Fließtext ohne Liste: keine Termine');
// Workflow: Kandidaten (Sammler fand nichts, nicht robots.txt), abwechselnd je Land; Zeilen im Länderlauf, eigene Scanner-Termine haben Vorrang
const docs = { DE: { venues: [{ id: 'A1', name: 'Halle A', cap: 9000, web: 'https://a.example/' }, { id: 'A2', name: 'Halle B', cap: 12000, web: 'https://b.example/' }, { id: 'A3', name: 'Halle C', cap: 8000, web: 'https://c.example/' }, { id: 'A4', name: 'Halle D', cap: 8000, web: 'https://d.example/' }], auto: { A1: { n: 0, err: 'Programmseite ohne lesbare Termine' }, A2: { n: 0, err: 'keine Programmseite gefunden' }, A3: { n: 2 }, A4: { n: 0, err: 'robots.txt' } } },
  NL: { venues: [{ id: 'B1', name: 'Hal', cap: 9000, web: 'https://h.example/' }], auto: { B1: { n: 0 } } } };
const cands = VS.wfCandidates(docs, { DE: { venues: { A2: { at: now - 86400e3 } } } });
assert(cands.map(x => `${x.cc}:${x.v.id}`).join() === 'DE:A1,NL:B1,DE:A2', `Kandidaten: nie dargestellte zuerst, abwechselnd je Land, ohne Treffer des Sammlers und ohne robots.txt (${cands.map(x => `${x.cc}:${x.v.id}`)})`);
const wr = VS.wfRows({ A1: { url: 'https://a.example/programm', items: [{ name: 'Show', start: '2026-12-12T20:00' }] }, A3: { items: [{ name: 'Doppelt', start: '2026-12-12T20:00' }] } }, docs.DE.venues, docs.DE.auto, { now });
assert(wr.length === 1 && wr[0][0].startsWith('wf:A1|') && wr[0][6] === 'https://a.example/programm' && wr[0][2] === Date.parse('2026-12-12T19:00:00Z'), 'Workflow-Zeilen: Ortszeit im Länderlauf umgerechnet, Link auf die gelesene Programmseite, Orte mit eigenen Scanner-Terminen nicht doppelt');
