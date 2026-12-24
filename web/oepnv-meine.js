// @ts-check
// Mobility Pulse — Meine Verbindungen (11.12.2026, ÖPNV-8): gemerkte Pendelstrecken über der Suche im Reiter ÖPNV, Ampel live und für morgen.
// Gemerkt nur in diesem Browser (localStorage), nichts geht an einen Server. Logik in lib/pulse-oepnv-meine.js.
import * as MY from './pulse-oepnv-meine.js';
import { t, dateFmt } from './i18n.js';
import { ZONE } from './pulse-zone.js';

const KEY = 'pt-meine';
const read = () => { try { return MY.normList(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; } };
const write = (/** @type {any[]} */ list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };
// Ampel (wie im Reiter ÖPNV) und Zeilenliste; in Meine Stadt fehlt das CSS des Reiters
const CSS = `.pt-amp{font-weight:600;white-space:nowrap}.pt-amp::before{content:'●';margin-right:4px}.pt-amp.ok::before{content:'✓';color:var(--ok)}.pt-amp.knapp::before{content:'!';color:var(--warn)}.pt-amp.wackelt::before{content:'✕';color:var(--bad)}
.pt-mine{list-style:none;margin:0 0 var(--s2);padding:0}.pt-mine li{display:flex;flex-wrap:wrap;align-items:center;gap:var(--s1) var(--s3);padding:var(--s2) 0;border-bottom:1px solid var(--line)}.pt-mine li:last-child{border-bottom:0}.pt-mine .pt-mine-l{flex:1 1 12rem}.pt-mine .chip{margin-left:auto}`;
const css = () => { if (typeof document === 'undefined' || document.getElementById('pt-mine-css')) return; const s = document.createElement('style'); s.id = 'pt-mine-css'; s.textContent = CSS; document.head.appendChild(s); };
const narrow = () => typeof matchMedia === 'function' && matchMedia('(max-width: 40rem)').matches;
/** gemerkte Verbindungen der Gemeinde (Meine Stadt lädt dieses Modul nur, wenn es welche gibt) @param {string} ags */
export const hasMine = (ags) => read().some(e => e.ags === ags);
const tm = (/** @type {number} */ ms) => dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms));

/** Knopf „merken“ für eine Abfahrt der Tafel @param {any} ctx @param {string} station @param {{ at: number, linie: string|null, art: string }} d */
export function saveBtn(ctx, station, d) {
  return `<button type="button" class="pt-save" data-pt-save="${ctx.esc(JSON.stringify({ station, linie: d.linie, art: d.art, hhmm: MY.hhmmOf(d.at) }))}" title="${ctx.esc(t('pt.myAddTip'))}" aria-label="${ctx.esc(t('pt.myAddTip'))}">☆</button>`;
}

/** Liste der gemerkten Verbindungen der Gemeinde ags @param {any} ctx @param {string} ags @param {any} live @param {any} city */
function listHtml(ctx, ags, live, city, compact = narrow()) {
  const all = read(), mine = all.map((e, i) => ({ e, i })).filter(x => x.e.ags === ags);
  if (!mine.length) return all.length ? `<p class="muted small">${t('pt.myOther', { n: ctx.fmt(all.length) })}</p>` : '';
  const now = Date.now(), pct = (/** @type {number|null} */ p) => (p == null ? '' : ` ${ctx.fmt(Math.round(p * 100))} %`);
  const ampel = (/** @type {string|null} */ a, /** @type {string} */ txt) => (a ? `<span class="pt-amp ${a}">${t(`pt.ans_${a}`)}</span>${txt}` : txt || '–');
  const liveOf = (/** @type {any} */ L) => (L ? `${tm(L.at)}${L.delayMin != null ? ` ${L.delayMin >= 1 ? `+${ctx.fmt(L.delayMin)} min` : t('pt.onTime')}` : ` ${t('pt.planShort')}`}${L.delayMin == null || L.p != null ? pct(L.p) : ''}` : t('pt.myNoLive'));
  const del = (/** @type {any} */ e, /** @type {number} */ i) => `<button type="button" class="chip" data-pt-del="${i}" aria-label="${ctx.esc(t('pt.myDelTip', { l: e.linie || '', s: e.station, h: e.hhmm }))}">${t('pt.myDel')}</button>`;
  // E4 (Nacht 5): am Handy eine Zeile je Verbindung statt der sechsspaltigen Tabelle, ganz oben im Reiter
  if (compact) return `<h3>${t('pt.myTitle')}</h3><ul class="pt-mine">${mine.map(({ e, i }) => { const s = MY.status(e, live, city, now), L = s.live, T = s.tomorrow;
    return `<li><span class="pt-mine-l"><b>${ctx.esc(e.hhmm)}</b> ${ctx.esc(e.linie || t('pt.noLine'))} ${t('pt.myFrom', { s: ctx.esc(e.station) })}</span><span>${L ? ampel(L.amp, ` ${liveOf(L)}`) : liveOf(L)}${T ? `<span class="muted"> ${t('pt.myTomorrowShort')}${T.amp ? ` ${t(`pt.ans_${T.amp}`)}` : ''}${pct(T.p)}</span>` : ''}</span>${del(e, i)}</li>`; }).join('')}</ul>
    <p class="muted small">${t('pt.myNote', { w: MY.MEINE.windowMin })}</p>`;
  const rows = mine.map(({ e, i }) => {
    const s = MY.status(e, live, city, now), L = s.live, T = s.tomorrow;
    const liveTxt = liveOf(L);
    return `<tr><td>${ctx.esc(e.hhmm)}</td><td>${ctx.esc(e.linie || t('pt.noLine'))}</td><td>${ctx.esc(e.station)}</td><td>${L ? ampel(L.amp, ` ${liveTxt}`) : liveTxt}</td><td>${T ? ampel(T.amp, pct(T.p)) : '–'}</td><td>${del(e, i)}</td></tr>`;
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
  // N-12: Push-Einrichtung nur mit ?push=1 (Betreiber); offen bleibt offen, auch wenn der Live-Stand neu zeichnet
  let push = /** @type {typeof import('./oepnv-push.js')|null} */ (null), open = false;
  css(); const draw = () => {
    const was = box.querySelector('details.pt-push'); if (was) open = /** @type {HTMLDetailsElement} */ (was).open;
    const all = push ? read() : [];
    box.innerHTML = listHtml(ctx, ctx.state.scope, liveOf(), cityOf()) + (push && all.length ? push.pushHtml(ctx, all) : '');
    const now = box.querySelector('details.pt-push'); if (now) /** @type {HTMLDetailsElement} */ (now).open = open;
  };
  if (new URLSearchParams(location.search).get('push') === '1') import('./oepnv-push.js').then((m) => { push = m; draw(); }).catch(() => {});
  box.addEventListener('click', (ev) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('[data-pt-copy]')); if (b) push?.copy(b);
  });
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

/**
 * E4 (Nacht 5): Karte „Meine Verbindungen“ oben in Meine Stadt, nur mit gemerkten Verbindungen der Gemeinde; Live-Datei wie im Reiter ÖPNV
 * (ohne Stadtdatei: Ampel nach gemeldeter Verspätung, ohne Prognose für morgen). Löschen bleibt im Reiter ÖPNV.
 * @param {any} ctx @param {HTMLElement} box @param {string} ags @param {(ctx: any, D: string, ags: string) => Promise<any>} loadLive
 */
export async function stadtCard(ctx, box, ags, loadLive) {
  if (!hasMine(ags)) { box.hidden = true; return; } css();
  const live = await loadLive(ctx, ctx.CFG.DATA, ags); if (ctx.state.scope !== ags || !box.isConnected) return;
  const html = listHtml(ctx, ags, live, null, true).replace(/<button[^>]*data-pt-del[^>]*>[^<]*<\/button>/g, '').replace('<h3>', '<h2>').replace('</h3>', '</h2>');
  box.innerHTML = `${html}<p class="small"><a class="chip" href="#oepnv">${t('pt.myToTab')}</a></p>`; box.hidden = false;
}
