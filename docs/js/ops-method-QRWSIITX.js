import{T as a,ra as d}from"./chunk-6M2WIPLW.js";import"./chunk-5PQZHWIS.js";import"./chunk-AUIH3XT3.js";import"./chunk-NSGLJFUS.js";import{B as u,C as s,a as l,b as h,d as O,t as r}from"./chunk-GPKTZKJC.js";import"./chunk-MDXZISWE.js";import"./chunk-TKBCNCLX.js";import"./chunk-VYJH7466.js";import"./chunk-5TKUL6FE.js";import"./chunk-GLY3FRYE.js";import"./chunk-7LR5FVEY.js";import"./chunk-UAF7U6XH.js";import{b as n}from"./chunk-QYKSJZPD.js";import"./chunk-TXECGKRF.js";import"./chunk-GFHBBVR3.js";import"./chunk-BC3LRRK3.js";import{c as e}from"./chunk-XNR5YBI3.js";function I(c){let m=l,p=o=>o<1?`1/${Math.round(1/o)}`:String(o),t=h;return`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,44ch),1fr));gap:0 var(--s5);margin-top:var(--s2)">
  <section><h3>${e("opsm.measuredDemandNetOutflow")}</h3><p>${e("opsm.perCell250MAndTimeOfDayBand",{prelimH:t.prelimH})}</p>
  <h3>${e("opsm.needFleetShortfall")}</h3><p>${e("opsm.needMax0NetOutflowHHorizon",{horizonH:t.horizonH,baseH:t.baseH,minPerSpot:t.minPerSpot,maxPerSpot:t.maxPerSpot,spotRadiusM:t.spotRadiusM})}</p>
  <h3>${e("opsm.deploySpotsMcda")}</h3><p>${e("opsm.factorsStandardisedTo0195th")}</p>
  <h3>${e("opsm.uncertaintyH")}</h3><p>${e("opsm.uncertaintyText",{z:r.z,draws:r.draws,minShare:r.minShare*100})}</p></section>
  <section><h3>${e("opsm.weightsAhp")}</h3><div class="tbl"><table><thead><tr><th>AHP</th>${m.criteria.map(o=>`<th class="n">${d[o]}</th>`).join("")}<th class="n">${e("opsm.weight")}</th></tr></thead><tbody>${m.criteria.map((o,i)=>`<tr><td>${d[o]}</td>${m.matrix[i].map($=>`<td class="n mono">${p($)}</td>`).join("")}<td class="n mono"><b>${m.weights[o].toFixed(3)}</b></td></tr>`).join("")}</tbody></table></div>
  <p class="small">${e("opsm.saatyScale1EquallyImportant3",{lambdaMax:a.fmt(m.lambdaMax,3),cr:a.fmt(m.cr,4)})}</p></section>
  <section><h3>${e("opsm.runs")}</h3><p>${e("opsm.rebalanceSurplusMeans",{minBatteryForMove:t.minBatteryForMove,v1:t.maxPickupM/1e3,swapThreshold:p(t.swapThreshold),swapRangeKm:p(t.swapRangeKm)})}</p>
  <p>${e("opsm.swapRangeRule",{share:Math.round(n.share*100),maxP95:n.maxP95Km,minN:n.minN,std:p(t.swapRangeKm)})}</p>
  <p>${e("opsm.bundlingByAreaOpenJob",{v0:t.maxRunMin/60})}</p>
  <p>${e("opsm.orderPerRunPrio",{levels:O.map((o,i)=>`${i} = \u03BB ${a.fmt(o,o%1?1:0)}`).join(", "),exactMax:u,osrmMax:c,detour:a.fmt(t.detour,2),speedKmh:t.speedKmh})}</p>
  <p>${e("opsm.prioValues",{energyW:a.fmt(s.energyW,1),idleW:a.fmt(s.idleW,1),idleRefH:s.idleRefH,longIdleH:s.longIdleH,longIdleBonus:a.fmt(s.longIdleBonus,1),needRef:s.needRef,emptyBonus:a.fmt(s.emptyBonus,1),fullStation:a.fmt(s.fullStation,1)})}</p></section>
  <section><h3>${e("opsm.limits")}</h3><p>${e("opsm.idleTimeCountsFromFirst")}</p></section>
  </div>`}export{I as methodBody};
