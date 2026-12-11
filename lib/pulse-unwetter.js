// @ts-check
// Mobility Pulse — Unwetter-Einsammeln (11.12.2026, S-7 der Arbeitsliste): DWD-Warnungen (Bright Sky /alerts je 0,5°-Wetterzelle, Phase
// kalender-wetter) für die nächsten aheadH Stunden, die abgestellte Fahrzeuge gefährden: Sturm ab Sturmböen, Glätte und Glatteis, Schnee ab
// „markant“, Gewitter ab „unwetterartig“. Je Gemeinde mit Flotte: Art, Text, Beginn, Ende, Stufe → ops-input/index.json (Disposition: „vorher
// einsammeln“) und Alarm „Unwetter“ (lib/pulse-alarme.js, einmal je Warnung). Gefährdete Lagen (Ufer, Brücken, Hänge) kennt die Rechnung nicht.

export const UNW = Object.freeze({ aheadH: 12, sev: /** @type {Record<string, number>} */ ({ minor: 1, moderate: 2, severe: 3, extreme: 4 }) });
export const UNW_FIELDS = Object.freeze(['art', 'text', 'beginn', 'ende', 'stufe']);

/** Art einer Warnung ('wind' | 'eis' | 'schnee' | 'gewitter') oder null, wenn sie Fahrzeuge nicht gefährdet @param {any} a Bright-Sky-Alert */
export function stormKind(a) {
  const t = `${a?.event_de ?? a?.event ?? ''}`.toUpperCase(), s = UNW.sev[a?.severity] || 0, c = +a?.event_code || 0;
  if (/ORKAN|STURM/.test(t) || (c >= 52 && c <= 59)) return 'wind';
  if (/GLATTEIS|GLÄTTE|EISREGEN/.test(t) || [84, 85, 87].includes(c)) return 'eis';
  if (/SCHNEE/.test(t) && s >= 2) return 'schnee';
  if (/GEWITTER/.test(t) && s >= 3) return 'gewitter';
  return null;
}

/**
 * Warnungen je Gemeinde: Map AGS → [[Art, Text, Beginn ms, Ende ms, Stufe]] (nur status actual, überlappend mit [now, now + aheadH], nach Beginn).
 * @param {Record<string, any[]>} alerts { Wetterzelle: [Alert] } @param {Record<string, string>} agsCell { AGS: Wetterzelle } @param {number} now
 */
export function stormByAgs(alerts, agsCell, now, aheadH = UNW.aheadH) {
  /** @type {Map<string, any[][]>} */ const byCell = new Map();
  for (const [cell, list] of Object.entries(alerts || {})) for (const a of list || []) {
    if (a?.status && a.status !== 'actual') continue; const k = stormKind(a); if (!k) continue;
    const on = Date.parse(a.onset ?? a.effective), off = a.expires ? Date.parse(a.expires) : on + 6 * 3600e3;
    if (!Number.isFinite(on) || off <= now || on > now + aheadH * 3600e3) continue;
    let l = byCell.get(cell); if (!l) byCell.set(cell, l = []); if (!l.some(x => x[0] === k && x[2] === on)) l.push([k, String(a.event_de ?? a.event ?? '').slice(0, 60), on, off, UNW.sev[a.severity] || 0]);
  }
  const out = new Map(); for (const [ags, c] of Object.entries(agsCell || {})) { const l = byCell.get(c); if (l?.length) out.set(ags, [...l].sort((a, b) => a[2] - b[2])); }
  return out;
}
