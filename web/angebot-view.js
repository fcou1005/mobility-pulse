// Mobility Pulse — „Neu und abgezogen“ (1.01.2027): Anbieter-Wechsel der letzten 30 Tage aus angebot.json (Sammler, lib/pulse-angebot.js), in der
// Ansicht „Abdeckung“. Folgt Gebiet und Anbieter oben. Fehlt die Datei (anderes Land, vor dem ersten Lauf), bleibt die Fläche ausgeblendet.
import { t, numFmt, dateFmt } from './i18n.js';
import { groupItems } from './pulse-angebot.js';
import { ZONE } from './pulse-zone.js';

const DAYS = 30, SHOW = 12, PLACES = 8;
// Art → [Symbol, Statusklasse]; Farbe nie allein (Symbol + Text)
const MARK = { stadt: ['★', 'ok'], neu: ['+', 'ok'], weg: ['–', 'over'], still: ['!', 'near'], zurueck: ['↺', 'info'] };
const dayFmt = (d) => dateFmt({ day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
const S = new WeakMap(), CACHE = new Map();

function load(ctx) {
  const at = ctx.state?.latest?.at || '';
  const url = `${ctx.CFG.DATA}angebot.json${at ? `?t=${at}` : ''}`;
  if (!CACHE.has(url)) CACHE.set(url, Promise.resolve(ctx.getJson(url, { timeout: 60000 })).then((r) => (r?.ok ? r.json : null), () => null));
  return CACHE.get(url);
}

const CSS_TEXT = `
.ang-list{list-style:none;margin:var(--s2) 0;padding:0}
.ang-list li{padding:var(--s2) 0;border-bottom:1px solid var(--line)}
.ang-head{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center;font-size:.875rem}
.ang-head time{font-variant-numeric:tabular-nums;color:var(--fg-2)}
.ang-tag{display:inline-flex;align-items:center;gap:6px;font-weight:500}
.ang-tag i{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;font:700 .75rem/1 var(--sans);font-style:normal;color:var(--panel);background:var(--fg-2)}
.ang-tag.ok i{background:var(--ok)}.ang-tag.over i{background:var(--bad)}.ang-tag.near i{background:var(--warn)}.ang-tag.info i{background:var(--info)}
.ang-places{margin-top:2px;font-size:.875rem;line-height:1.9}
.ang-city{all:unset;cursor:pointer;display:inline-block;min-height:24px;text-decoration:underline;text-decoration-color:var(--line-2);text-underline-offset:2px}
.ang-city:hover{text-decoration-color:var(--accent)}.ang-city:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:3px}
`;
let cssDone = false;
const css = () => { if (cssDone || typeof document === 'undefined') return; cssDone = true; const e = document.createElement('style'); e.textContent = CSS_TEXT; document.head.appendChild(e); };

function draw(el, ctx, doc) {
  const s = S.get(el), esc = ctx.esc;
  // „heute“ ist der Stand der Datei, damit ein stehen gebliebener Sammler die Liste nicht leert
  const day = doc.at ? new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date(doc.at)) : today();
  const groups = groupItems(doc.items, { day, days: DAYS, scope: ctx.state?.scope || 'DE', op: ctx.state?.operator || 'all' });
  const places = (g) => {
    const key = `${g.day}|${g.t}|${g.op}`, all = s.open.has(key), list = all ? g.places : g.places.slice(0, PLACES);
    const btn = (p) => `<button type="button" class="ang-city" data-ags="${esc(p.ags)}">${esc(p.name)}</button>${p.n ? ` <span class="muted">(${numFmt(0).format(p.n)})</span>` : ''}`;
    return `${list.map(btn).join(', ')}${!all && g.places.length > PLACES ? ` <button type="button" class="chip" data-ang-all="${esc(key)}">${esc(t('cov.angMore', { n: numFmt(0).format(g.places.length - PLACES) }))}</button>` : ''}`;
  };
  const rows = (s.all ? groups : groups.slice(0, SHOW)).map((g) => `<li><div class="ang-head"><time datetime="${esc(g.day)}">${dayFmt(g.day)}</time><span class="ang-tag ${MARK[g.t]?.[1] || ''}"><i aria-hidden="true">${MARK[g.t]?.[0] || '?'}</i>${t(`cov.ang.${g.t}`)}</span><b>${esc(g.op)}</b></div><div class="ang-places">${places(g)}</div></li>`).join('');
  el.innerHTML = `<div class="panel-head"><div><h2>${t('cov.angTitle')}</h2><div class="sub">${t('cov.angSub', { d: dayFmt(doc.since) })}</div></div></div>
    ${groups.length ? `<ul class="ang-list">${rows}</ul>` : `<div class="empty">${t('cov.angNone')}</div>`}
    ${!s.all && groups.length > SHOW ? `<button type="button" class="more-rows" data-ang-rows>${esc(t('common.showAllMore', { n: numFmt(0).format(groups.length - SHOW) }))}</button>` : ''}
    <div class="muted small">${t('cov.angMethod')}</div>`;
}

/** Fläche zeichnen (Ansicht „Abdeckung“) */
export async function renderAngebot(el, ctx) {
  css();
  let s = S.get(el);
  if (!s) {
    s = { open: new Set(), all: false }; S.set(el, s);
    el.addEventListener('click', (e) => {
      const more = e.target.closest('button[data-ang-all]'), rows = e.target.closest('button[data-ang-rows]'), city = e.target.closest('button.ang-city[data-ags]');
      if (more) { s.open.add(more.dataset.angAll); draw(el, s.ctx, s.doc); }
      else if (rows) { s.all = true; draw(el, s.ctx, s.doc); }
      else if (city) s.ctx.setScope(city.dataset.ags);
    });
  }
  s.ctx = ctx;
  const tok = (s.tok = (s.tok || 0) + 1);
  const doc = await load(ctx);
  if (tok !== s.tok) return;
  el.hidden = !doc?.since;
  if (!doc?.since) return;
  s.doc = doc; draw(el, ctx, doc);
}
