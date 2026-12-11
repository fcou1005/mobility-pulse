// @ts-check
// Mobility Pulse — Meine Verbindungen (11.12.2026, ÖPNV-8): gemerkte Pendelstrecken über der Suche im Reiter ÖPNV, Ampel live und für morgen.
// Gemerkt nur in diesem Browser (localStorage), nichts geht an einen Server. Logik in lib/pulse-oepnv-meine.js.
import * as MY from './pulse-oepnv-meine.js';
import { t, dateFmt } from './i18n.js';
import { ZONE } from './pulse-zone.js';

const KEY = 'pt-meine';
const read = () => { try { return MY.normList(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; } };
const write = (/** @type {any[]} */ list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };
const tm = (/** @type {number} */ ms) => dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms));

/** Knopf „merken“ für eine Abfahrt der Tafel @param {any} ctx @param {string} station @param {{ at: number, linie: string|null, art: string }} d */
export function saveBtn(ctx, station, d) {
  return `<button type="button" class="pt-save" data-pt-save="${ctx.esc(JSON.stringify({ station, linie: d.linie, art: d.art, hhmm: MY.hhmmOf(d.at) }))}" title="${ctx.esc(t('pt.myAddTip'))}" aria-label="${ctx.esc(t('pt.myAddTip'))}">☆</button>`;
}

/** Liste der gemerkten Verbindungen der Gemeinde ags @param {any} ctx @param {string} ags @param {any} live @param {any} city */
function listHtml(ctx, ags, live, city) {
  const all = read(), mine = all.map((e, i) => ({ e, i })).filter(x => x.e.ags === ags);
  if (!mine.length) return all.length ? `<p class="muted small">${t('pt.myOther', { n: ctx.fmt(all.length) })}</p>` : '';
  const now = Date.now(), pct = (/** @type {number|null} */ p) => (p == null ? '' : ` ${ctx.fmt(Math.round(p * 100))} %`);
  const ampel = (/** @type {string|null} */ a, /** @type {string} */ txt) => (a ? `<span class="pt-amp ${a}">${t(`pt.ans_${a}`)}</span>${txt}` : txt || '–');
  const rows = mine.map(({ e, i }) => {
    const s = MY.status(e, live, city, now), L = s.live, T = s.tomorrow;
    const liveTxt = L ? `${tm(L.at)}${L.delayMin != null ? ` ${L.delayMin >= 1 ? `+${ctx.fmt(L.delayMin)} min` : t('pt.onTime')}` : ` ${t('pt.planShort')}`}${L.delayMin == null || L.p != null ? pct(L.p) : ''}` : t('pt.myNoLive');
    return `<tr><td>${ctx.esc(e.hhmm)}</td><td>${ctx.esc(e.linie || t('pt.noLine'))}</td><td>${ctx.esc(e.station)}</td><td>${L ? ampel(L.amp, ` ${liveTxt}`) : liveTxt}</td><td>${T ? ampel(T.amp, pct(T.p)) : '–'}</td><td><button type="button" class="chip" data-pt-del="${i}" aria-label="${ctx.esc(t('pt.myDelTip', { l: e.linie || '', s: e.station, h: e.hhmm }))}">${t('pt.myDel')}</button></td></tr>`;
  }).join('');
  return `<h3>${t('pt.myTitle')}</h3><div class="tbl" tabindex="0" role="region" aria-label="${ctx.esc(t('pt.myTitle'))}"><table><thead><tr><th>${t('pt.colTime')}</th><th>${t('pt.colLine')}</th><th>${t('pt.colStation')}</th><th>${t('pt.myColLive')}</th><th>${t('pt.myColTomorrow')}</th><th><span class="vh">${t('pt.myDel')}</span></th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small">${t('pt.myNote', { w: MY.MEINE.windowMin })}</p>`;
}

/**
 * Kasten zeichnen und binden; gibt eine Funktion zum Neuzeichnen zurück (nach neuem Live-Stand oder neuem Eintrag).
 * @param {any} ctx @param {HTMLElement} el @param {() => any} liveOf @param {() => any} cityOf
 */
export function bindMeine(ctx, el, liveOf, cityOf) {
  const box = /** @type {HTMLElement|null} */ (el.querySelector('#pt-meine')); if (!box) return () => {};
  const draw = () => { box.innerHTML = listHtml(ctx, ctx.state.scope, liveOf(), cityOf()); };
  box.addEventListener('click', (ev) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-pt-del]')); if (!b) return;
    write(MY.removeEntry(read(), Number(b.dataset.ptDel))); draw();
  });
  el.addEventListener('click', (ev) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-pt-save]')); if (!b) return;
    let x = null; try { x = JSON.parse(b.dataset.ptSave || 'null'); } catch { x = null; }
    const ok = x && write(MY.addEntry(read(), { ...x, ags: ctx.state.scope }));
    b.textContent = ok ? '★' : '☆'; b.setAttribute('aria-pressed', ok ? 'true' : 'false'); if (!ok) b.title = t('pt.myStoreFail'); draw();
  });
  draw(); return draw;
}
