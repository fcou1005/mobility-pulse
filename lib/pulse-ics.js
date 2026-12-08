// @ts-check
// Kalender-Export (1.12.2026): angekündigte Veranstaltungen, Spiele, Streiks eines Gebiets als iCalendar (RFC 5545) zum Abonnieren oder Importieren
// (Schichtplanung). Eingabe: Einträge aus lib/pulse-context.js eventList (beginn, endMs in ms, von/bis als Ortszeit, noTime 1/2 = ohne Uhrzeit).
// Zeiten in UTC (…Z), ganztägige Einträge als DATE; Zeilen nach 75 Oktetten gefaltet; Texte maskiert (\ ; , Zeilenumbruch).

const esc = (/** @type {any} */ s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const utc = (/** @type {number} */ ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const ymd = (/** @type {string} */ d) => d.slice(0, 10).replace(/-/g, '');
const nextDay = (/** @type {string} */ d) => new Date(Date.parse(`${d.slice(0, 10)}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
const ENC = new TextEncoder();
/** Zeile falten: höchstens 75 Oktette, Fortsetzung mit Leerzeichen (UTF-8 nicht mitten im Zeichen trennen) @param {string} line */
function fold(line) {
  const out = []; let cur = '', bytes = 0;
  for (const ch of line) { const b = ENC.encode(ch).length; if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; } cur += ch; bytes += b; }
  out.push(cur); return out.join('\r\n ');
}

/**
 * @param {any[]} events Einträge (eventList)
 * @param {{ name?: string, now?: number, place?: (e: any) => string }} [o]
 * @returns {string}
 */
export function icsCalendar(events, { name = 'Mobility Pulse', now = Date.now(), place = () => '' } = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mobility Pulse//Termine//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`];
  for (const e of events || []) {
    const allDay = e.noTime === 2 || String(e.von || '').length <= 10 || /T00:00$/.test(String(e.von)) && /T23:59$/.test(String(e.bis));
    const where = [e.ort, place(e)].filter(Boolean).join(', ');
    const desc = [e.kind || e.art || '', Number.isFinite(e.cap) ? `${e.cap} Plätze` : '', e.noTime === 1 ? 'Uhrzeit angenommen' : e.noTime === 3 ? 'Uhrzeit geschätzt (übliche Anfangszeit an diesem Ort)' : ''].filter(Boolean).join(' · ');
    L.push('BEGIN:VEVENT', `UID:${esc(String(e.id || `${e.von}-${e.titel}`).replace(/[^A-Za-z0-9._:-]/g, '_'))}@mobility-pulse`, `DTSTAMP:${utc(now)}`);
    if (allDay) L.push(`DTSTART;VALUE=DATE:${ymd(String(e.von))}`, `DTEND;VALUE=DATE:${ymd(nextDay(String(e.bis || e.von)))}`);
    else L.push(`DTSTART:${utc(e.beginn)}`, `DTEND:${utc(Number.isFinite(e.endMs) && e.endMs > e.beginn ? e.endMs : e.beginn + 2 * 3600e3)}`);
    L.push(`SUMMARY:${esc(e.titel || e.art)}`);
    if (where) L.push(`LOCATION:${esc(where)}`);
    if (desc) L.push(`DESCRIPTION:${esc(desc)}`);
    if (/^https?:\/\//.test(String(e.quelle || ''))) L.push(`URL:${String(e.quelle)}`);
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
