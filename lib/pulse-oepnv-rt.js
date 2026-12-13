// Echtzeit-Abdeckung je Gemeinde (12.12.2026, Q-2). Die Pünktlichkeit zählt nur Halte mit Echtzeit; wie viel des Verkehrs das ist, zeigt der Anteil
// der laufenden Fahrten mit Echtzeit an allen laufenden Fahrten (mit Echtzeit + nur nach Fahrplan), summiert über die Läufe eines Tages. Gezählt wird
// nur in Läufen mit geladenem Fahrplan (sonst gäbe es keine Fahrten „nach Fahrplan“ und der Anteil läge falsch bei 100 %).

export const RT = Object.freeze({ keepDays: 8, minN: 200, thin: 0.5 });

/**
 * Fahrten eines Laufs in den Zustand (S[ags] = [[Tag, mit Echtzeit, nur Fahrplan]], die letzten keepDays Tage).
 * @param {Record<string, any[][]>} S @param {string} ags @param {string} day @param {number} rt @param {number} plan
 */
export function rtAdd(S, ags, day, rt, plan) {
  if (!(rt + plan > 0)) return;
  const l = (S[ags] ||= []); let r = l.find(x => x[0] === day);
  if (!r) { l.push(r = [day, 0, 0]); l.sort((a, b) => (a[0] < b[0] ? -1 : 1)); while (l.length > RT.keepDays) l.shift(); }
  r[1] += rt; r[2] += plan;
}

/**
 * Anteil mit Echtzeit über die Tage von…bis (einschließlich); null unter minN gezählten Fahrten.
 * @param {any[][]|null|undefined} l @param {string} von @param {string} bis
 */
export function rtShare(l, von, bis) {
  let a = 0, b = 0; for (const r of l || []) if (r[0] >= von && r[0] <= bis) { a += r[1]; b += r[2]; }
  return a + b >= RT.minN ? Math.round((a / (a + b)) * 1000) / 1000 : null;
}

/**
 * Feld echtzeit der Gemeinde-Datei: { anteil (alle gemerkten Tage), tage: [[Tag, Anteil, gezählte Fahrten]], duenn (anteil unter thin) } oder null.
 * @param {any[][]|null|undefined} l
 */
export function rtDoc(l) {
  if (!l?.length) return null;
  const anteil = rtShare(l, l[0][0], l[l.length - 1][0]); if (anteil == null) return null;
  return { anteil, duenn: anteil < RT.thin, tage: l.map(r => [r[0], r[1] + r[2] ? Math.round((r[1] / (r[1] + r[2])) * 1000) / 1000 : null, r[1] + r[2]]) };
}

// ---------- Fahrplan-Abdeckung (13.12.2026, V-2) ----------
// Umgekehrt zur Echtzeit-Abdeckung: welcher Anteil der Echtzeit-Fahrten ist im veröffentlichten Fahrplan bekannt (Linie und Zeiten, abfCollector.cover, je Lauf gezählt).
// Meldet ein Verbund den neuen Fahrplan zu spät (Hamburg, Dresden am 13.12.), fehlen seine Fahrten im Fahrplan, die Fahrzeuge fahren aber weiter: der Anteil
// fällt auf wenige Prozent. Dann sind alles aus dem Fahrplan Gerechnete (Tafel, Prognose je Fahrt, Taktlücken, Fahrplanwechsel) für die Stadt unvollständig.
// Bewertet werden die letzten recentDays Tage, damit eine Nachlieferung schnell wirkt. Zustand wie rtAdd: S[ags] = [[Tag, bekannt, unbekannt]].
export const PLANCOV = Object.freeze({ recentDays: 2, minN: 200, gap: 0.5, weak: 0.85 });
/**
 * Feld fahrplan der Gemeinde-Datei: { anteil (letzte recentDays Tage), luecke (anteil unter gap), schwach (unter weak), tage } oder null unter minN Fahrten.
 * @param {any[][]|null|undefined} l @param {string} today
 */
export function planDoc(l, today) {
  if (!l?.length) return null; const from = new Date(Date.parse(`${today}T12:00:00Z`) - (PLANCOV.recentDays - 1) * 864e5).toISOString().slice(0, 10);
  let a = 0, b = 0; for (const r of l) if (r[0] >= from && r[0] <= today) { a += r[1]; b += r[2]; }
  if (a + b < PLANCOV.minN) return null; const anteil = Math.round((a / (a + b)) * 1000) / 1000;
  return { anteil, luecke: anteil < PLANCOV.gap, schwach: anteil < PLANCOV.weak, tage: l.map(r => [r[0], r[1] + r[2] ? Math.round((r[1] / (r[1] + r[2])) * 1000) / 1000 : null, r[1] + r[2]]) };
}

// ---------- Echtzeit gegen Vorwoche (13.12.2026, V-2b) ----------
// Fehlt ein Verbund in Fahrplan und Echtzeit zugleich (gtfs.de am 13.12.: HVV, VVO), sieht die Fahrplan-Abdeckung nichts – seine Fahrten fehlen auch im
// Strom. Sichtbar ist das nur am Rückgang: Echtzeit-Halte heute bis zur letzten vollen Stunde gegen dieselben Stunden desselben Wochentags der Vorwoche
// (ptN der Tagesdateien). luecke unter gap (Feiertage liegen meist bei 40–70 %, ein fehlender Verbund bei wenigen Prozent).
export const RTDROP = Object.freeze({ minPrev: 1000, gap: 0.3 });
/**
 * Feld rueckgang der Gemeinde-Datei: { anteil, heute, vorwoche, bis (letzte gezählte Stunde), luecke } oder null unter minPrev Halten in der Vorwoche.
 * @param {number[]|null|undefined} nToday @param {number[]|null|undefined} nPrev @param {number} hLast
 */
export function rtDrop(nToday, nPrev, hLast) {
  if (!nPrev || hLast < 0) return null; let a = 0, b = 0; for (let h = 0; h <= hLast; h++) { a += nToday?.[h] || 0; b += nPrev[h] || 0; }
  if (b < RTDROP.minPrev) return null; const anteil = Math.round((a / b) * 1000) / 1000;
  return { anteil, heute: a, vorwoche: b, bis: hLast, luecke: anteil < RTDROP.gap };
}

// ---------- ÖPNV-Datenlage (14.12.2026, W-3) ----------
/**
 * Zeilen [AGS, Art ('fahrplan' | 'echtzeit'), Anteil, seit] für index.json → datenlage, nach Anteil aufsteigend. S merkt je „AGS|Art“ { seit, last };
 * eine Lücke, die einen Lauf lang nicht erkannt wird (frühe Stunden unter RTDROP.minPrev), behält ihren Beginn, solange sie höchstens keepDays fehlt.
 * @param {Record<string, { seit: string, last: string }>} S @param {Map<string, any>} planOf @param {Map<string, any>} dropOf @param {string} today
 */
export const GAPROWS = Object.freeze({ keepDays: 2 });
export function gapRows(S, planOf, dropOf, today) {
  /** @type {any[][]} */ const rows = [];
  for (const [g, d] of planOf) if (d?.luecke) rows.push([g, 'fahrplan', d.anteil]);
  for (const [g, d] of dropOf) if (d?.luecke) rows.push([g, 'echtzeit', d.anteil]);
  const seen = new Set(), cut = new Date(Date.parse(`${today}T12:00:00Z`) - GAPROWS.keepDays * 864e5).toISOString().slice(0, 10);
  for (const r of rows) { const k = `${r[0]}|${r[1]}`; seen.add(k); const o = (S[k] ||= { seit: today, last: today }); o.last = today; r.push(o.seit); }
  for (const k of Object.keys(S)) if (!seen.has(k) && !(S[k]?.last >= cut)) delete S[k];
  return rows.sort((a, b) => a[2] - b[2] || (a[0] < b[0] ? -1 : 1));
}
