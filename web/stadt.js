// Mobility Pulse — Stadt-Paket (Sprint 5): Stadt-Startseite (S5.7), Datenauflagen-Check (S5.1), Ausschreibungs-Radar (S5.3), Einbetten (S5.4).
// Eigenständig: renderStadt / renderAuflagen / renderTenders(el, ctx), ctx = rpCtx() (state, CFG, getJson, esc, fmt, muniName, setScope).
// Daten: latest.json (Bestand je Gemeinde), reference.json (amtliche Obergrenzen, main), auflagen/verfuegbarkeit-<Jahr>.json (Jahresbuch),
// auflagen/alarme.json (Alarme), idle.json (Standzeiten), pricing.json (Tarife), data/ausschreibungen.json (main, von Hand gepflegt).
import * as R from './pulse-report.js';
import * as AU from './pulse-auflagen.js';
import { KIND_DE, FEED_KINDS } from './pulse-alarme.js';
import { t, dateFmt, lang } from './i18n.js';
import { clearAnswer, putAnswer } from './answer.js';
import { ZONE, LAND } from './pulse-zone.js';
import { smallBars } from './bars-small.js';
import { vehicleCoverage } from './pulse-lizenz.js';
import { spark, availDays, sinceHtml } from './stadt-week.js';

const TZ = ZONE, DAY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
const cache = new Map();
const load = (ctx, url) => { if (!cache.has(url)) cache.set(url, ctx.getJson(url, { timeout: 30000 }).then(r => (r?.ok ? r.json : null)).catch(() => null)); return cache.get(url); };
const stamp = (ms) => (ms ? dateFmt({ dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(new Date(ms)) : '–');
const dayTxt = (d) => (d ? dateFmt({ dateStyle: 'medium', timeZone: TZ }).format(new Date(`${d}T12:00:00Z`)) : '–');
// Kennzahl-Kacheln: kurzes Datum, sonst bricht „31.12.2026“ auf dem Handy mitten in der Zahl um
const dayShort = (d) => (d ? dateFmt({ day: '2-digit', month: '2-digit', year: '2-digit', timeZone: TZ }).format(new Date(`${d}T12:00:00Z`)) : '–');
const pct = (ctx, x, d = 0) => (x == null || !Number.isFinite(x) ? '–' : `${ctx.fmt(x * 100, d)} %`);
const LVL = { ok: ['✓', 'ok'], near: ['!', 'warn'], bad: ['✕', 'bad'], over: ['✕', 'bad'], unknown: ['?', ''] };
const lvlChip = (lvl, label) => `<span class="sd-lvl ${LVL[lvl]?.[1] || ''}"><i aria-hidden="true">${LVL[lvl]?.[0] || '–'}</i>${label}</span>`;
const yearNow = () => +DAY.format(new Date()).slice(0, 4);
const ledgerOf = async (ctx) => (await load(ctx, `${ctx.CFG.DATA}auflagen/verfuegbarkeit-${yearNow()}.json`)) || (await load(ctx, `${ctx.CFG.DATA}auflagen/verfuegbarkeit-${yearNow() - 1}.json`));
let cssDone = false;
function css() {
  if (cssDone || typeof document === 'undefined') return; cssDone = true;
  const s = document.createElement('style'); s.textContent = `
.sd-lvl{display:inline-flex;gap:6px;align-items:center;font-weight:600}.sd-lvl i{display:inline-grid;place-items:center;width:1.3em;height:1.3em;border-radius:50%;font-style:normal;font-size:.75rem;color:var(--panel);background:var(--muted)}
.sd-lvl.ok i{background:var(--ok)}.sd-lvl.warn i{background:var(--warn)}.sd-lvl.bad i{background:var(--bad)}
.sd-since{margin:var(--s3) 0 0}.sd-spark{display:block;margin-top:4px;max-width:100%}
.sd-brief{margin:0;padding-left:1.1rem;display:grid;gap:var(--s1)}.sd-links{display:flex;flex-wrap:wrap;gap:var(--s2);margin:var(--s3) 0 0}.sd-alarms{list-style:none;margin:0;padding:0;display:grid;gap:var(--s2)}
.sd-alarms li{display:grid;grid-template-columns:auto minmax(0,1fr);overflow-wrap:anywhere;gap:2px var(--s3);padding:var(--s2) 0;border-bottom:1px solid var(--line)}.sd-alarms .k{grid-row:span 2}.sd-alarms small{color:var(--muted)}
.sd-feeds{display:flex;flex-wrap:wrap;gap:var(--s2)}.sd-feedlbl{align-self:center}.sd-code{width:100%;font:.75rem/1.4 var(--mono);padding:var(--s2);border:1px solid var(--line-2);border-radius:var(--r-sm);background:var(--panel-2);color:var(--fg)}
.sd-cal{display:grid;gap:var(--s4)}.sd-cal>*{min-width:0}.sd-cal h3{margin:0 0 var(--s2);font-size:.875rem}
@media print{body.sd-printing .app>:not(main),body.sd-printing .topbar,body.sd-printing .filters,body.sd-printing #notice,body.sd-printing .view:not(.active),body.sd-printing .sd-noprint,body.sd-printing .toc{display:none!important}}`;
  document.head.appendChild(s);
}
const pickCity = (el, ctx, key) => {
  const munis = Object.entries(ctx.state.latest?.municipalities || {}).filter(([, m]) => m.available).sort((a, b) => b[1].available - a[1].available).slice(0, 12);
  el.innerHTML = `<div class="empty"><b>${t(key)}</b>${munis.map(([ags, m]) => `<button type="button" class="chip" data-ags="${ctx.esc(ags)}">${ctx.esc(m.name || ags)}</button>`).join(' ')}</div>`;
  el.querySelectorAll('button[data-ags]').forEach(b => b.addEventListener('click', () => ctx.setScope?.(b.dataset.ags)));
};

// ---------- S5.7 Stadt-Startseite: Antwort zuerst – Bestand gegen Obergrenze, Feed-Verfügbarkeit, Standzeiten über 72 h, offene Alarme ----------
export async function renderStadt(el, ctx) {
  if (!el) return; css();
  const ags = ctx.state.scope && ctx.state.scope !== 'DE' ? ctx.state.scope : null;
  if (!ags) { clearAnswer(el); pickCity(el, ctx, 'sd.pick'); return; }
  const name = ctx.muniName?.(ags) || ags, latest = ctx.state.latest;
  el.innerHTML = `<div class="muted small">${t('sd.loading')}</div>`;
  const [ref, ledger, alarms, idle, pricing, feeds, weekDoc, wk] = await Promise.all([load(ctx, `${ctx.CFG.MAIN}reference.json`), ledgerOf(ctx), load(ctx, `${ctx.CFG.DATA}auflagen/alarme.json`), load(ctx, `${ctx.CFG.DATA}idle.json`), load(ctx, `${ctx.CFG.DATA}pricing.json`), load(ctx, `${ctx.CFG.DATA}feeds/index.json`), load(ctx, `${ctx.CFG.DATA}auflagen/wochenbericht.json`), load(ctx, `${ctx.CFG.DATA}history/week.json`)]);
  if (ctx.state.scope !== ags) return;
  // Bestand gegen amtliche Obergrenze (E-Scooter, wie der Bericht)
  const cap = ref ? (R.capsCheck(ref, latest?.groups || {}, { ags }) || []).find(c => c.ags === ags) : null;
  const scooters = Object.entries(latest?.groups || {}).filter(([k]) => k.startsWith(`${ags}|`) && k.endsWith('|scooter')).reduce((a, [, g]) => a + (g.total || 0), 0);
  // Feed-Verfügbarkeit im Kalenderjahr: schwächster Anbieter
  const rows = AU.obligations(latest, ledger, { ags, pricing }), withAvail = rows.filter(r => r.avail != null).sort((a, b) => a.avail - b.avail), worst = withAvail[0] || null;
  // Standzeiten über 72 h (idle.json, Klasse „> 72 h“)
  let idleN = 0, idleAll = 0; for (const [k, v] of Object.entries(idle?.groups || {})) if (k.startsWith(`${ags}|`)) { idleN += v[5] || 0; idleAll += v[v.length - 1] || 0; }
  const week = Date.now() - 7 * 864e5, open = (alarms?.items || []).filter(x => x.ags === ags && x.at >= week);
  const capLvl = cap ? (cap.status === 'over' ? 'bad' : cap.status === 'near' ? 'warn' : 'ok') : '';
  // C5: Verlauf neben jeder Kennzahl (Bestand und Standzeiten aus week.json, Verfügbarkeit aus dem Jahresbuch)
  const we = wk?.ags?.[ags], days = wk?.days || [];
  const curves = [we ? spark(we.n, (v) => ctx.fmt(v), ctx.esc) : '', worst ? spark(availDays(ledger, worst.sources, days), (v) => pct(ctx, v, 1), ctx.esc) : '',
    we ? spark(days.map((_, i) => (we.a?.[i] ? we.w[i] / we.a[i] : null)), (v) => pct(ctx, v), ctx.esc) : ''];
  putAnswer(el, { id: 'stadt', note: sinceHtml({ week: wk, alarms, ags, now: Date.now() }, (v) => ctx.fmt(v)), // C7
    // AH-1: ohne E-Scooter kein „0 E-Scooter“
    sentence: t(cap ? 'ans.stadt' : scooters ? 'ans.stadtNoCap' : 'ans.stadtNone', { name: ctx.esc(name), n: `<strong>${ctx.fmt(cap?.total ?? scooters)}</strong>`, limit: cap ? ctx.fmt(cap.limit) : '', alarms: ctx.fmt(open.length) }),
    kpis: [
      { label: t('sd.kCap'), value: cap ? pct(ctx, cap.total / cap.limit) : ctx.fmt(scooters), n: cap ? cap.total : scooters, cmp: cap ? t('sd.kCapCmp', { n: ctx.fmt(cap.total), limit: ctx.fmt(cap.limit) }) : t('sd.noCap'), tone: capLvl },
      { label: t('sd.kAvail'), value: worst ? pct(ctx, worst.avail, 1) : '–', cmp: worst ? t('sd.kAvailCmp', { op: worst.op, target: pct(ctx, AU.AVAIL_TARGET) }) : t('sd.noLedger'), tone: worst ? (worst.level === 'ok' ? 'ok' : worst.level === 'near' ? 'warn' : 'bad') : '' },
      { label: t('sd.kIdle'), value: idleAll ? pct(ctx, idleN / idleAll) : '–', cmp: t('sd.kIdleCmp', { n: ctx.fmt(idleN), all: ctx.fmt(idleAll) }), tone: idleAll && idleN / idleAll > 0.2 ? 'warn' : '' },
    ].map((k, i) => ({ ...k, cmpHtml: curves[i] })),
    how: t('sd.how', { target: pct(ctx, AU.AVAIL_TARGET) }), asOf: stamp(latest?.at) });
  // Für Berichte nutzbar (12.12.2026, S-4): Anteil der Fahrzeuge mit kommerziell nutzbarer Quelle, größter Rest (Lizenz-Assistent in „Quellen“)
  const lv = latest?.municipalities ? vehicleCoverage(latest.sources || [], latest.municipalities, 'kommerziell', { ags }) : null, lr = lv?.byOp.find(x => x.urteil !== 'ok');
  const licLine = lv?.total ? `<p class="muted small">${t(lr ? 'sd.licLine' : 'sd.licLineAll', { p: pct(ctx, lv.ok / lv.total), op: ctx.esc(lr?.operator || ''), v: t(lr?.urteil === 'nein' ? 'sd.licNo' : 'sd.licAsk'), n: ctx.fmt(lr?.n || 0) })}</p>` : '';
  const feed = (k) => `${ctx.CFG.DATA}feeds/${ags}${k ? `-${k}` : ''}.xml`;
  // Runde AJ: Art in der Sprache der Seite; Titel und Text schreibt der Sammler deutsch (wie die Feeds) – in anderen Sprachen als Deutsch ausgezeichnet
  const en = lang() !== 'de', deAttr = en ? ' lang="de"' : '', kindName = (/** @type {string} */ k) => (en ? t(`sd.kind_${k}`) : '') || KIND_DE[k] || k;
  const alarmList = open.length ? `<ul class="sd-alarms">${open.slice(0, 10).map(x => `<li><span class="k">${lvlChip(x.level === 'bad' ? 'bad' : x.level === 'warn' ? 'near' : 'ok', ctx.esc(kindName(x.kind)))}</span><b${deAttr}>${ctx.esc(x.title)}</b><small>${stamp(x.at)}: <span${deAttr}>${ctx.esc(x.text)}</span></small></li>`).join('')}</ul>`
    : `<div class="empty"><b>${t('sd.noAlarms')}</b>${t('sd.noAlarmsHint')}</div>`;
  const embed = `<iframe src="${ctx.esc(new URL('.', location.href).href)}?embed=1&amp;scope=${ags}#stadt" title="Mobility Pulse – ${ctx.esc(name)}" width="100%" height="560" loading="lazy" style="border:0"></iframe>`;
  // F32: Tagesbriefing des Sammlers (heute ab 6 Uhr, auflagen/alarme.json briefings; Text deutsch wie die Feeds)
  // Runde AJ: englischer Text (textEn, seit auflagen 1.13), sonst der deutsche mit lang="de" und Hinweis
  const br = alarms?.briefings?.[ags], brOk = br && alarms?.briefingDay === new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(new Date()), brEn = en && br?.textEn, brDe = en && !brEn ? deAttr : '';
  const brief = brOk ? `<div class="panel c12" id="sd-briefing"><div class="panel-head"><div><h2>${t('sd.briefTitle')}</h2><div class="sub">${t(brDe ? 'sd.briefSubDe' : 'sd.briefSub', { time: stamp(br.at) })}</div></div></div><ul class="sd-brief"${brDe}>${String(brEn || br.text).split('\n').map(l => `<li>${ctx.esc(l)}</li>`).join('')}</ul></div>` : '';
  // Wochenbericht vom Montag (7.12.2026, auflagen/wochenbericht.json, lib/pulse-weekly.js): bis zum nächsten Montag sichtbar
  const wb = weekDoc?.gemeinden?.[ags], wbOk = wb && Date.now() - (weekDoc.at || 0) < 7 * 864e5;
  // Verlauf der Kalenderwochen (8.12.2026, verlauf: [Woche, KW, Montag, Fahrten, je Fahrzeug]): Säulen ab zwei vollständigen Wochen
  const wv = weekDoc?.verlauf?.[ags] || [], dm = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
  const chart = wv.length >= 2 ? `<div class="sd-week-chart"><p class="muted small">${t('sd.weekChart', { n: ctx.fmt(wv.length) })}</p>${smallBars({ labels: wv.map((/** @type {any[]} */ r) => `KW ${r[1]}`), heads: wv.map((/** @type {any[]} */ r) => t('sd.weekHead', { kw: r[1], from: dm(r[2]) })), values: wv.map((/** @type {any[]} */ r) => r[3]), fmt: (v) => ctx.fmt(v), label: t('sd.weekChart', { n: ctx.fmt(wv.length) }), colHead: t('sd.weekCol'), col: t('sd.weekTrips') })}</div>` : '';
  const wbEn = en && wb?.textEn, wbDe = en && !wbEn ? deAttr : '';
  const weekly = wbOk ? `<div class="panel c12" id="sd-weekly"><div class="panel-head"><div><h2${wbDe}>${ctx.esc(wbEn ? wb.titleEn || wb.title : wb.title)}</h2><div class="sub">${t(wbDe ? 'sd.weekSubDe' : 'sd.weekSub', { time: stamp(weekDoc.at) })}</div></div></div><ul class="sd-brief"${wbDe}>${String(wbEn || wb.text).split('\n').map(l => `<li>${ctx.esc(l)}</li>`).join('')}</ul>${chart}</div>` : '';
  // I6 (Nacht 6): Quellen im Ort, die gerade nichts liefern, mit Namen und Grund (Portal gestört, keine Antwort, veralteter Stand)
  const miss = (latest?.sources || []).filter((/** @type {any} */ x) => (x.municipalities || []).includes(ags) && !x.candidate && (x.status === 'error' || x.status === 'stale'));
  const why = (/** @type {any} */ x) => (x.errors?.[0] === 'Manifest ausgefallen' ? t('sd.missPortal') : x.status === 'stale' ? t('sd.missStale') : t('sd.missErr'));
  const missOps = [...new Map(miss.map((/** @type {any} */ x) => [`${x.operator || x.name}|${why(x)}`, x])).values()];
  const missing = miss.length ? `<div class="note warn c12 sd-missing">${t(miss.length === 1 ? 'sd.missLead1' : 'sd.missLead', { n: ctx.fmt(miss.length) })} ${missOps.slice(0, 6).map((/** @type {any} */ x) => `<b>${ctx.esc(x.operator || x.name)}</b> (${why(x)})`).join(', ')}${missOps.length > 6 ? ', …' : ''}. ${t('sd.missTail')}</div>` : '';
  el.innerHTML = `<div class="grid">${missing}<div class="panel c12 sd-meine" id="sd-meine" hidden></div>${brief}${weekly}
    <div class="panel c8"><div class="panel-head"><div><h2>${t('sd.alarmsTitle')}</h2><div class="sub">${t('sd.alarmsSub')}</div></div></div>${alarmList}
      <div class="sd-links"><a class="chip" href="#bericht">${t('sd.toReport')}</a><a class="chip" href="#auflagen">${t('sd.toAuflagen')}</a><a class="chip" href="#ausschreibungen">${t('sd.toTenders')}</a></div>${licLine}</div>
    <div class="panel c4 sd-noprint"><div class="panel-head"><div><h2>${t('sd.feedsTitle')}</h2><div class="sub">${t('sd.feedsSub')}</div></div></div>
      ${(feeds?.municipalities || []).includes(ags) ? `<div class="sd-feeds"><a class="chip" href="${ctx.esc(feed(null))}" type="application/atom+xml">${t('sd.feedAll')}</a>${[...FEED_KINDS, 'briefing', ...(weekDoc?.gemeinden?.[ags] || weekDoc?.archiv?.[ags] ? ['woche'] : [])].map(k => `<a class="chip" href="${ctx.esc(feed(k))}" type="application/atom+xml">${ctx.esc(t(`sd.kind_${k}`))}</a>`).join('')}${feeds?.operators?.[ags]?.length ? `<span class="muted sd-feedlbl">${t('sd.feedOps')}</span>` : ''}${(feeds?.operators?.[ags] || []).map((/** @type {string[]} */ [op, slug]) => `<a class="chip" href="${ctx.esc(feed(`op-${slug}`))}" type="application/atom+xml" title="${ctx.esc(t('sd.feedOpTip', { op }))}">${ctx.esc(op)}</a>`).join('')}</div>`
        : `<div class="empty"><b>${t('sd.noFeed')}</b>${t('sd.noFeedHint')}</div>`}
      <h3 style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('sd.embedTitle')}</h3><textarea class="sd-code" rows="4" readonly aria-label="${t('sd.embedTitle')}">${ctx.esc(embed)}</textarea></div>
    <div class="panel c12" id="sd-laden" hidden></div>
  </div>`;
  // Ladepunkte (22.12.2026, nur Deutschland): Belegung jetzt und Prognose, Modul erst hier nachladen
  const lb = /** @type {HTMLElement|null} */ (el.querySelector('#sd-laden'));
  if (LAND === 'DE' && lb) import('./stadt-laden.js').then(m => m.ladenPanel(ctx, lb, ags)).catch(() => {});
  // E4 (Nacht 5): gemerkte Verbindungen der Gemeinde (Reiter ÖPNV), Modul nur dann nachladen
  let mine = false; try { mine = (localStorage.getItem('pt-meine') || '').includes(`"${ags}"`); } catch { mine = false; }
  const mb = /** @type {HTMLElement|null} */ (el.querySelector('#sd-meine'));
  if (mine && mb) Promise.all([import('./oepnv-meine.js'), import('./oepnv-live.js')]).then(([m, l]) => m.stadtCard(ctx, mb, ags, l.loadLive)).catch(() => {});
}

// ---------- S5.1 Datenauflagen-Check: je Anbieter Feed, Datenalter, Verfügbarkeit im Kalenderjahr (Ampel gegen 96 %), Zonen, Preise, Lizenz, GBFS ----------
export async function renderAuflagen(el, ctx) {
  if (!el) return; css();
  const ags = ctx.state.scope && ctx.state.scope !== 'DE' ? ctx.state.scope : null;
  if (!ags) { clearAnswer(el); pickCity(el, ctx, 'aufl.pick'); return; }
  const name = ctx.muniName?.(ags) || ags;
  const [ledger, pricing, weekDoc] = await Promise.all([ledgerOf(ctx), load(ctx, `${ctx.CFG.DATA}pricing.json`), load(ctx, `${ctx.CFG.DATA}auflagen/wochenbericht.json`)]);
  if (ctx.state.scope !== ags) return;
  const rows = AU.obligations(ctx.state.latest, ledger, { ags, pricing }), month = DAY.format(new Date()).slice(0, 7);
  const ok = rows.filter(r => r.level === 'ok').length, judged = rows.filter(r => r.level !== 'unknown').length, worst = rows.filter(r => r.avail != null).sort((a, b) => a.avail - b.avail)[0];
  const from = rows.map(r => r.from).filter(Boolean).sort()[0] || null;
  putAnswer(el, { id: 'auflagen',
    // AH-1: ein Anbieter statt „1 von 1 Anbietern“
    sentence: t(judged === 1 ? (ok ? 'ans.auflagenOneOk' : 'ans.auflagenOneBad') : 'ans.auflagen', { name: `<b>${ctx.esc(name)}</b>`, ok: `<strong>${ctx.fmt(ok)}</strong>`, n: ctx.fmt(judged), target: pct(ctx, AU.AVAIL_TARGET), year: ledger?.year ?? yearNow() }),
    kpis: [
      { label: t('aufl.kOk'), value: t('ans.ofN', { a: ctx.fmt(ok), b: ctx.fmt(judged) }), n: ok, cmp: t('aufl.kOkCmp', { target: pct(ctx, AU.AVAIL_TARGET) }), tone: judged && ok === judged ? 'ok' : judged ? 'warn' : '' },
      { label: t('aufl.kWorst'), value: worst ? pct(ctx, worst.avail, 1) : '–', cmp: worst ? worst.op : t('sd.noLedger'), tone: worst ? (worst.level === 'ok' ? 'ok' : worst.level === 'near' ? 'warn' : 'bad') : '' },
      { label: t('aufl.kFeeds'), value: t('ans.ofN', { a: ctx.fmt(rows.filter(r => r.feed).length), b: ctx.fmt(rows.length) }), n: rows.filter(r => r.feed).length, cmp: t('aufl.kFeedsCmp') },
    ],
    how: t('aufl.how', { target: pct(ctx, AU.AVAIL_TARGET), from: dayTxt(from) }), asOf: stamp(ledger?.at || ctx.state.latest?.at) });
  const yes = (b) => (b ? `<span class="sd-lvl ok"><i aria-hidden="true">✓</i>${t('aufl.yes')}</span>` : `<span class="sd-lvl bad"><i aria-hidden="true">✕</i>${t('aufl.no')}</span>`);
  const age = (ms) => (ms == null ? '–' : ms < 3600e3 ? t('aufl.min', { n: ctx.fmt(Math.round(ms / 60e3)) }) : t('aufl.h', { n: ctx.fmt(ms / 3600e3, 1) }));
  // letzte Wochen (11.12.2026, wochenbericht.json verlaufFeeds): Anteil verfügbarer Läufe je Kalenderwoche, unter 95 % fett
  const vf = (weekDoc?.verlaufFeeds?.[ags] || []).slice(-4), wk = (/** @type {string} */ op) => { const xs = vf.map((/** @type {any[]} */ e) => [e[1], (e[3] || []).find((/** @type {any[]} */ f) => f[0] === op)]).filter((/** @type {any[]} */ x) => x[1]);
    // Ursache (11.12.2026, Runde M): Stunden aus, davon nicht erreichbar (4. Wert) bzw. veraltet oder eingefroren
    const tip = (/** @type {any[]} */ x) => { const [, , h, e] = x[1]; return t(!(h > 0) ? 'aufl.weekTip0' : e == null ? 'aufl.weekTipH' : e >= h ? 'aufl.weekTipE' : !(e > 0) ? 'aufl.weekTipS' : 'aufl.weekTip', { kw: x[0], p: pct(ctx, x[1][1], 1), h: ctx.fmt(h || 0), e: ctx.fmt(e ?? 0), s: ctx.fmt(Math.max(0, (h || 0) - (e ?? 0))) }); };
    return xs.length ? `<div class="sub-line" title="${ctx.esc(xs.map(tip).join(' · '))}">${t('aufl.weeks', { list: xs.map((/** @type {any[]} */ x) => (x[1][1] < 0.95 ? `<b>${ctx.fmt(Math.floor(x[1][1] * 100))}</b>` : ctx.fmt(Math.floor(x[1][1] * 100)))).join(' · ') })}</div>` : ''; };
  const body = rows.map(r => { const m = r.sources.map(id => AU.monthAvailability(ledger, id, month)).filter(Boolean).reduce((a, x) => ({ runs: a.runs + x.runs, ok: a.ok + x.ok }), { runs: 0, ok: 0 });
    return `<tr><td><b>${ctx.esc(r.op)}</b><div class="sub-line mono">${r.sources.map(ctx.esc).join(', ')}</div></td><td>${yes(r.feed)}</td><td class="n">${age(r.ageMs)}</td>
      <td class="n">${r.avail == null ? '–' : lvlChip(r.level, pct(ctx, r.avail, 1))}<div class="sub-line">${t('aufl.runs', { n: ctx.fmt(r.runs) })}</div></td><td class="n">${m.runs ? pct(ctx, m.ok / m.runs, 1) : '–'}${wk(r.op)}</td>
      <td>${yes(r.zones)}</td><td>${yes(r.prices)}</td><td>${ctx.esc(r.license || '–')}</td><td>${ctx.esc(r.version ? `${(r.api || 'gbfs').toUpperCase()} ${r.version}` : (r.api || '–').toUpperCase())}</td></tr>`; }).join('');
  el.innerHTML = `<div class="panel-head"><div><h2>${t('aufl.title', { name: ctx.esc(name) })}</h2><div class="sub">${t('aufl.sub', { year: ledger?.year ?? yearNow(), from: dayTxt(from) })}</div></div>
    <div class="sd-noprint"><button type="button" data-sd-print>${t('aufl.print', { month: dateFmt({ month: 'long', year: 'numeric', timeZone: TZ }).format(new Date()) })}</button></div></div>
    ${rows.length ? `<div class="tbl sd-auf" tabindex="0" role="region" aria-label="${t('aufl.title', { name: ctx.esc(name) })}"><table><thead><tr><th>${t('aufl.colOp')}</th><th>${t('aufl.colFeed')}</th><th class="n">${t('aufl.colAge')}</th><th class="n">${t('aufl.colYear', { year: ledger?.year ?? yearNow() })}</th><th class="n">${t('aufl.colMonth')}</th><th>${t('aufl.colZones')}</th><th>${t('aufl.colPrices')}</th><th>${t('aufl.colLicense')}</th><th>${t('aufl.colVersion')}</th></tr></thead><tbody>${body}</tbody></table></div>`
      : `<div class="empty"><b>${t('aufl.none')}</b><a href="#coverage">${t('aufl.toCoverage')}</a></div>`}
    <p class="note small" style="margin-top:var(--s3)">${t('aufl.note', { target: pct(ctx, AU.AVAIL_TARGET) })}</p>`;
  el.querySelector('[data-sd-print]')?.addEventListener('click', () => { document.body.classList.add('sd-printing'); const end = () => { document.body.classList.remove('sd-printing'); window.removeEventListener('afterprint', end); }; window.addEventListener('afterprint', end); window.print(); setTimeout(end, 60e3); });
}

// ---------- S5.3 Ausschreibungs-Radar: Verfahren, Fristen, Obergrenzen, Gebühren je Stadt mit Quelle (data/ausschreibungen.json) ----------
export async function renderTenders(el, ctx) {
  if (!el) return; css();
  const doc = await load(ctx, `${ctx.CFG.MAIN}ausschreibungen.json`);
  const list = (doc?.verfahren || []).slice().sort((a, b) => String(a.frist || '9999').localeCompare(String(b.frist || '9999')));
  const today = DAY.format(new Date()), next = list.filter(x => x.frist && x.frist >= today), past = list.filter(x => !x.frist || x.frist < today);
  putAnswer(el, { id: 'ausschreibungen',
    sentence: next.length ? t('ans.tenders', { n: `<strong>${ctx.fmt(next.length)}</strong>`, first: `<b>${ctx.esc(next[0].stadt)}</b>`, date: dayTxt(next[0].frist) }) : t('ans.tendersNone', { n: ctx.fmt(list.length) }),
    kpis: [
      { label: t('aus.kOpen'), value: ctx.fmt(next.length), n: next.length, cmp: t('aus.kOpenCmp', { n: ctx.fmt(list.length) }) },
      { label: t('aus.kNext'), value: next.length ? dayShort(next[0].frist) : '–', cmp: next.length ? next[0].stadt : t('aus.noNext') },
      { label: t('aus.kChecked'), value: doc?.stand ? dayShort(doc.stand) : '–', cmp: t('aus.kCheckedCmp', { n: ctx.fmt(list.length) }) },
    ],
    how: t('aus.how'), asOf: doc?.stand ? dayTxt(doc.stand) : '' });
  // Runde AJ: englische Felder (…En in data/ausschreibungen.json), sonst der deutsche Text
  const L = (/** @type {any} */ x, /** @type {string} */ k) => (lang() !== 'de' && x[`${k}En`]) || x[k];
  const row = (x, open) => `<tr class="${open ? 'open' : ''}"><td><b>${ctx.esc(x.stadt)}</b>${x.ags ? `<div class="sub-line mono">${ctx.esc(x.ags)}</div>` : ''}</td><td>${ctx.esc(L(x, 'verfahren') || '–')}</td><td class="n">${x.frist ? dayTxt(x.frist) : '–'}${x.fristArt ? `<div class="sub-line">${ctx.esc(L(x, 'fristArt'))}</div>` : ''}</td>
    <td class="n">${x.obergrenze != null ? ctx.fmt(x.obergrenze) : '–'}${x.jeAnbieter != null ? `<div class="sub-line">${t('aus.perOp', { n: ctx.fmt(x.jeAnbieter) })}</div>` : ''}</td><td class="n">${x.anbieter != null ? ctx.fmt(x.anbieter) : '–'}</td><td>${ctx.esc(L(x, 'gebuehren') || '–')}</td>
    <td>${/^https:\/\//.test(x.quelle_url || '') ? `<a href="${ctx.esc(x.quelle_url)}" target="_blank" rel="noopener">${ctx.esc(x.quelle || t('aus.source'))}</a>` : ctx.esc(x.quelle || '–')}<div class="sub-line">${t('aus.checked', { d: dayTxt(x.geprueft) })}${x.hinweis ? `. ${ctx.esc(L(x, 'hinweis'))}` : ''}</div></td></tr>`;
  const head = `<thead><tr><th>${t('aus.colCity')}</th><th>${t('aus.colProc')}</th><th class="n">${t('aus.colDeadline')}</th><th class="n">${t('aus.colCap')}</th><th class="n">${t('aus.colOps')}</th><th>${t('aus.colFees')}</th><th>${t('aus.colSource')}</th></tr></thead>`;
  const byMonth = new Map(); for (const x of next) { const m = x.frist.slice(0, 7); if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(x); }
  el.innerHTML = `<div class="panel-head"><div><h2>${t('aus.title')}</h2><div class="sub">${t('aus.sub')}</div></div></div>
    ${list.length ? `<div class="sd-cal">${[...byMonth].map(([m, xs]) => `<section><h3>${dateFmt({ month: 'long', year: 'numeric', timeZone: TZ }).format(new Date(`${m}-15T12:00:00Z`))}</h3><div class="tbl sd-tenders" tabindex="0" role="region" aria-label="${t('aus.title')}"><table>${head}<tbody>${xs.map(x => row(x, true)).join('')}</tbody></table></div></section>`).join('')}
      ${past.length ? `<section><h3>${t('aus.past')}</h3><div class="tbl sd-tenders" tabindex="0" role="region" aria-label="${t('aus.past')}"><table>${head}<tbody>${past.map(x => row(x, false)).join('')}</tbody></table></div></section>` : ''}</div>`
      : `<div class="empty"><b>${t('aus.none')}</b>${t('aus.noneHint')} <a href="https://github.com/fcou1005/mobility-pulse/blob/main/data/ausschreibungen.json">data/ausschreibungen.json</a></div>`}
    <p class="note small" style="margin-top:var(--s3)">${t('aus.note')}</p>`;
}
