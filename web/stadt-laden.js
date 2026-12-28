// @ts-check
// Mobility Pulse — Ladepunkte in Meine Stadt (22.12.2026): Belegung jetzt je Leistungsklasse und Prognose der nächsten Stunden aus
// laden/lage.json (Sammler-Phase „laden“, lib/pulse-laden.js; Quelle OCPDB von MobiData BW, Echtzeit der Betreiber aus der Mobilithek).
// Nur Deutschland; ohne Ladepunkte mit Echtzeit im Ort bleibt der Kasten verborgen. Handbuch: handbuch/laden.md.
import { t, dateFmt } from './i18n.js';
import { ZONE } from './pulse-zone.js';
import { rate, fresh, upcoming, LADEN } from './pulse-laden.js';
import { outlookOf } from './pulse-laden-orte.js';

const ORDER = ['hpc', 'dc', 'ac'];
const hh = (/** @type {number} */ ms) => dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms));
let doc = /** @type {Promise<any>|null} */ (null);

/**
 * Kasten füllen (box ist zunächst verborgen). @param {any} ctx @param {HTMLElement} box @param {string} ags
 */
export async function ladenPanel(ctx, box, ags) {
  doc ||= ctx.getJson(`${ctx.CFG.DATA}laden/lage.json`, { timeout: 30000 }).then((/** @type {any} */ r) => (r?.ok ? r.json : null)).catch(() => null);
  const L = await doc; if (!L || !fresh(L.at, Date.now()) || ctx.state.scope !== ags || !box.isConnected) return;
  if (!document.getElementById('ld-css')) { const st = document.createElement('style'); st.id = 'ld-css'; st.textContent = LADEN_CSS; document.head.appendChild(st); }
  const g = L.g?.[ags]; if (!g || !ORDER.some(c => g[c]?.[0])) return;
  const f = ctx.fmt, pct = (/** @type {number|null} */ x) => (x == null ? '–' : `${f(Math.round(x * 100))} %`);
  const rows = ORDER.filter(c => g[c]?.[0]).map(c => {
    const [n, busy, broken, unk] = g[c], r = rate(g[c]), extra = [broken ? t('ld.broken', { n: f(broken) }) : '', unk ? t('ld.unknown', { n: f(unk) }) : ''].filter(Boolean).join(', ');
    const P = upcoming(outlookOf(L, ags, c), L.at, Date.now(), 6);
    const prog = P.some(x => x.rate != null) ? `<span class="ld-prog">${P.map(x => `<span>${hh(x.at)} <b>${pct(x.rate)}</b></span>`).join('')}</span>` : '';
    return `<li><span class="ld-k">${t(`ld.cls_${c}`)}</span><span>${t('ld.busy', { b: `<b>${f(busy)}</b>`, n: f(n) })}${r != null ? ` (${pct(r)})` : ''}${extra ? `, ${extra}` : ''}</span>${prog}</li>`;
  }).join('');
  const hasProg = ORDER.some(c => outlookOf(L, ags, c)?.some((/** @type {number|null} */ x) => x != null));
  const by = [...new Set((L.quellen || []).filter((/** @type {any} */ q) => q.lizenz === 'cc-by/4.0').map((/** @type {any} */ q) => q.von || q.name).filter(Boolean))].map(x => ctx.esc(x)).join(', ');
  const growing = L.stamm && L.stamm.quellenFertig < L.stamm.quellen ? ` ${t('ld.growing', { a: f(L.stamm.quellenFertig), b: f(L.stamm.quellen) })}` : '';
  // LD-3: wie weit die Prognose bisher daneben lag (deutschlandweit, ab 100 Vergleichen), daneben „wie jetzt“
  const hit = L.treffer?.['1'], hitTxt = hasProg && hit ? ` ${t('ld.hit', { a: f(Math.round(hit.mae * 100)), b: f(Math.round(hit.naiv * 100)) })}` : '';
  box.innerHTML = `<div class="panel-head"><div><h2>${t('ld.title')}</h2><div class="sub">${t('ld.sub', { time: hh(L.at) })}</div></div></div>
    <ul class="ld-list">${rows}</ul><p><a href="#laden">${t('ld.toView')}</a></p>
    <p class="muted small">${hasProg ? t('ld.progNote') : t('ld.progLater', { n: f(L.profilWochen || 0) })}${hitTxt} ${t('ld.how', { min: LADEN.minPoints })}${growing}</p>
    <p class="muted small">${t('ld.source')}${by ? ` ${t('ld.by', { by })}` : ''}</p>`;
  box.hidden = false;
}

export const LADEN_CSS = `.ld-list{list-style:none;margin:0;padding:0}.ld-list li{display:flex;flex-wrap:wrap;gap:var(--s1) var(--s3);align-items:baseline;padding:var(--s2) 0;border-bottom:1px solid var(--line)}.ld-list li:last-child{border-bottom:0}
.ld-k{flex:0 1 11rem;min-width:0;max-width:100%;color:var(--fg-2)}.ld-prog{flex:1 1 100%;display:flex;flex-wrap:wrap;gap:var(--s1) var(--s3);font-size:.8125rem;color:var(--fg-2)}`;
