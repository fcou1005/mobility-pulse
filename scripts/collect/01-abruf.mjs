// Sammler, Phase „abruf“ (S3.9: aus scripts/collect.mjs geschnitten; Ablauf und Zeitmessung in scripts/collect.mjs).
// ctx trägt, was Phasen voneinander brauchen; let-Werte stehen nur in ctx, Konstanten und Funktionen werden hier ausgepackt.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as C from '../../lib/pulse-core.js';
import * as CBQ from '../../lib/pulse-cb-quota.js';
import { gzipSync, gunzipSync } from 'node:zlib';
import { liste, sichtbareQuellen } from '../../lib/pulse-anzeige.js';

export async function run(ctx) {
  const { TRACK_DIR, catalog, expandSource, fetchJson, log, now, pool, prevSources, setupMobidrom } = ctx;
  // ---------- Abruf ----------
  // Anbieter-Schalter (24.12.2026, lib/pulse-anzeige.js): ausgeblendete Anbieter gar nicht erst abrufen
  const hide = liste(process.env.AUSBLENDEN), active = sichtbareQuellen(catalog.sources.filter(s => !s.disabled), hide);
  await setupMobidrom(active);
  const expanded = sichtbareQuellen((await pool(active, expandSource, 6)).flat(), hide);
  if (hide.length) log(`Ausgeblendet: ${hide.join(', ')}`);
  log(`Quellen: ${active.length} → ${expanded.length} Systeme`);
  // CityBikes-Kopien (Status duplicate im vorigen Lauf) nur alle CB_RECHECK_MS neu abrufen: api.citybik.es antwortet ab etwa 50 Abrufen je Lauf
  // mit 429 (07.11.2026: 17 von 68 Netzen), darunter Netze ohne andere Quelle; Kopien zählen ohnehin nicht. Status und Verweis bleiben aus dem vorigen Lauf,
  // solange das Original im vorigen Lauf lieferte (fällt es aus, wird die Kopie wieder abgerufen und kann zählen).
  // 2.12.2026: 12 statt 2 Stunden – die Kopien kosten sonst ein Sechstel des Stundenkontingents (lib/pulse-cb-quota.js), ohne zu zählen
  const CB_RECHECK_MS = 12 * 3600e3;
  // Netze mit veraltetem Stand an der Quelle (status stale, z. B. Call a Bike bei CityBikes) nur alle CBQ.staleReuseMs neu abrufen (2 h, seit über 30 Tagen eingefroren 24 h); die Zeit des letzten
  // guten Abrufs bleibt dafür CB_KEEP_MS im Zwischenstand (ohne Daten)
  const CB_KEEP_MS = 24 * 3600e3; let cbLastAt = 0; // cbLastAt: letzter echter CityBikes-Abruf (Abstand CB_GAP_MS)
  // CityBikes (9.11.2026: weiter 12 Netze je Lauf mit HTTP 429, sprintrad in 288 von 625 Läufen): Abrufe nacheinander mit Abstand CB_GAP_MS statt
  // im Pulk; scheitert ein Netz (429, 5xx, Zeitüberschreitung), gilt der letzte gute Abruf bis CB_CACHE_MS weiter (privat in TRACK_DIR, nicht
  // veröffentlicht). Die Frische kommt aus den Zeitstempeln der Stationen: ein 20 Min. alter Stand gilt als verzögert, zählt aber.
  const CB_GAP_MS = process.env.CB_GAP_MS != null ? +process.env.CB_GAP_MS : 1200, CB_CACHE_MS = 45 * 60e3;
  const cbCacheFile = TRACK_DIR ? path.join(TRACK_DIR, 'citybikes-cache.json.gz') : null;
  const cbCache = await (async () => { if (!cbCacheFile || !existsSync(cbCacheFile)) return {}; try { return JSON.parse(gunzipSync(await readFile(cbCacheFile)).toString('utf8')); } catch { return {}; } })();
  const fetchSource = async (src) => {
    try {
      if (src._probe) return { src, sys: null, probe: src._probe };
      const p = src.api === 'citybikes' ? prevSources.get(src.id) : null, dupOk = p?.status === 'duplicate' && p.duplicateOf && ['live', 'delayed'].includes(prevSources.get(p.duplicateOf)?.status);
      if (dupOk && p.dupCheckedAt && now - p.dupCheckedAt < CB_RECHECK_MS) return { src, sys: null, reuse: p };
      if (p?.status === 'stale' && cbCache[src.id]?.at && now - cbCache[src.id].at < CBQ.staleReuseMs(p)) return { src, sys: null, reuse: p }; // seit > 30 Tagen eingefroren: 1× am Tag
      if (src.api === 'citybikes') {
        // unverändert beim letzten Abruf: diesen Lauf aus dem Zwischenstand (jeden zweiten Lauf, lib/pulse-cb-quota.js skipUnchanged)
        const c0 = cbCache[src.id];
        if (CBQ.skipUnchanged(c0, p, now)) { const sys = await C.readCityBikesNetwork(src, async () => ({ ok: true, status: 200, json: c0.json }), { now }); c0.skippedAt = now; return { src, sys: Object.assign(sys, { cbUnchangedAt: c0.at }) }; }
        let cachedAt = null, lastStatus = null, quotaSkip = false;
        const fj = async (u) => {
          // Abstand nur vor echten Abrufen (6.12.2026: vorher auch vor Kopien und veralteten Netzen ohne Abruf, DE 47 × 1,2 s)
          if (CB_GAP_MS > 0 && cbLastAt) { const w = CB_GAP_MS - (Date.now() - cbLastAt); if (w > 0) await new Promise(res => setTimeout(res, w)); }
          const r = await fetchJson(u); cbLastAt = Date.now(); lastStatus = r.status; quotaSkip ||= !!r.quotaSkip;
          if (r.ok && r.json?.network) { const fp = CBQ.cbFingerprint(r.json), c = cbCache[src.id]; cbCache[src.id] = { at: now, json: r.json, fp, same: fp && c?.fp === fp ? (c.same || 0) + 1 : 0 }; return r; }
          const c = cbCache[src.id]; if (c?.json && now - c.at <= CB_CACHE_MS && !(r.status === 404 || r.status === 410)) { cachedAt = c.at; return { ok: true, status: 200, json: c.json }; }
          return r;
        };
        const sys = await C.readCityBikesNetwork(src, fj, { now });
        // Kopie, deren Nachprüfung scheitert (429, 5xx): bleibt Kopie, nächste Prüfung in CB_RECHECK_MS (sonst Status Fehler, Abruf in jedem Lauf und vorn in der Reihe)
        if (dupOk && cachedAt == null && ![200, 404, 410].includes(lastStatus ?? 0)) return { src, sys: null, reuse: { ...p, dupCheckedAt: now } };
        if (cachedAt != null) Object.assign(sys, { cbCachedAt: cachedAt, cbFailStatus: lastStatus });
        if (quotaSkip) sys.cbQuotaSkip = true;
        return { src, sys };
      }
      // leerer Hauptfeed mit Ersatz auf anderem Host: Ersatz zählt (C.readGbfsWithFallback → sources[].viaAlt, Hinweis in der Feed-Prüfung)
      const sys = await C.readGbfsWithFallback(src, fetchJson, { now });
      return { src, sys };
    } catch (e) { return { src, sys: null, error: e.message }; }
  };
  const results = new Array(expanded.length);
  ctx.results = results;
  {
    // CityBikes in der Reihenfolge des letzten guten Abrufs (ohne Stand zuerst): bei 429 am Ende der Reihe (Italien 28.11.2026: 36 von 126 Netzen)
    // trifft es im nächsten Lauf andere Netze, der Zwischenstand (CB_CACHE_MS) deckt die übrigen
    const ix = expanded.map((s, i) => i), cbIx = ix.filter(i => expanded[i].api === 'citybikes').sort((a, b) => (cbCache[expanded[a].id]?.at ?? 0) - (cbCache[expanded[b].id]?.at ?? 0)), mainIx = ix.filter(i => expanded[i].api !== 'citybikes');
    await Promise.all([
      pool(mainIx, async (i) => { results[i] = await fetchSource(expanded[i]); }),
      pool(cbIx, async (i) => { results[i] = await fetchSource(expanded[i]); }, 1),
    ]);
    if (cbCacheFile) { for (const [id, c] of Object.entries(cbCache)) { if (now - c.at > CB_KEEP_MS) delete cbCache[id]; else if (now - c.at > CB_CACHE_MS) delete c.json; } await writeFile(cbCacheFile, gzipSync(JSON.stringify(cbCache))).catch(e => log(`CityBikes-Zwischenstand: ${e.message}`)); }
    const cbN = cbIx.length, cbHit = results.filter(r => r?.sys?.cbCachedAt != null).length, cb429 = results.filter(r => r?.src?.api === 'citybikes' && (r.sys?.cbFailStatus === 429 || r.sys?.httpStatus === 429)).length;
    const cbSkip = results.filter(r => r?.sys?.cbQuotaSkip).length, cbReuse = results.filter(r => r?.src?.api === 'citybikes' && r.reuse).length, cbSame = results.filter(r => r?.sys?.cbUnchangedAt != null).length, q = CBQ.readQuota();
    if (cbN) log(`CityBikes: ${cbN} Netze nacheinander (Abstand ${CB_GAP_MS} ms), ${cbReuse} ohne Abruf (Kopie/veraltet), ${cbSame} unverändert aus dem Zwischenstand, ${cb429} mit HTTP 429 (davon ${cbSkip} wegen Kontingent nicht abgerufen), ${cbHit} aus dem letzten guten Abruf${q ? `; Kontingent noch ${q.remaining}${q.limit ? ` von ${q.limit}` : ''}, Reset in ${Math.max(0, Math.round((q.resetAt - Date.now()) / 60e3))} Min.` : ''}`);
  }
}
