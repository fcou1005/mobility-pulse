// @ts-check
// Mobility Pulse — Akku-Schwelle je Anbieter (11.12.2026, S-6 der Arbeitsliste, offen seit 16.11.): ab welchem Ladestand ein Anbieter Fahrzeuge
// im Feed sperrt (is_disabled), gelernt aus den Zählwerten statt fest 20 %. Je Anbieter Ladestand in 5-%-Stufen bis 50 %: Anteil gesperrter
// Fahrzeuge je Stufe. Schwelle = obere Grenze der höchsten Stufe, bis zu der jede Stufe (mit genug Fahrzeugen) überwiegend gesperrt ist.
// Anbieter, die leere Fahrzeuge ausblenden statt sperren, haben unten keine gesperrten – dort bleibt es bei der Untergrenze der Ausblendung
// (latest sources batteryFloor, lib/pulse-akku-learn.js floorOf). Autos zählen nicht (Tanken/Laden folgt anderen Regeln).

export const LOCK = Object.freeze({ step: 5, maxPct: 50, minBin: 8, share: 0.5, minN: 100 });

/**
 * Schwelle je Anbieter: { [Anbieter]: { pct, n (Fahrzeuge mit Ladestand), locked (gesperrt unter pct), bins: [[bis %, n, gesperrt]] } }; pct null,
 * wenn schon die unterste Stufe nicht überwiegend gesperrt ist. vehicles: [{ op | operator, bat | battery, dis | disabled, ty | type }].
 * @param {any[]} vehicles
 */
export function lockThresholds(vehicles) {
  const nb = LOCK.maxPct / LOCK.step, by = /** @type {Record<string, { n: number, b: number[][] }>} */ ({});
  for (const v of vehicles || []) {
    const op = v.op ?? v.operator, bat = v.bat ?? v.battery, ty = v.ty ?? v.type; if (!op || bat == null || !Number.isFinite(bat) || ty === 'car' || v.derived) continue;
    const e = (by[op] ??= { n: 0, b: Array.from({ length: nb }, () => [0, 0]) }); e.n++; if (bat >= LOCK.maxPct) continue;
    const i = Math.max(0, Math.min(nb - 1, Math.floor(bat / LOCK.step))); e.b[i][0]++; if (v.dis ?? v.disabled) e.b[i][1]++;
  }
  const out = /** @type {Record<string, any>} */ ({});
  for (const [op, e] of Object.entries(by)) {
    if (e.n < LOCK.minN) continue; let pct = null, locked = 0;
    for (let i = 0; i < nb; i++) { const [n, d] = e.b[i]; if (n < LOCK.minBin) { if (pct == null) continue; break; } if (d / n < LOCK.share) break; pct = (i + 1) * LOCK.step; locked += d; }
    out[op] = { pct, n: e.n, locked, bins: e.b.map(([n, d], i) => [(i + 1) * LOCK.step, n, d]) };
  }
  return out;
}
