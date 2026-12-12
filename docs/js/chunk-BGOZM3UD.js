import{j as h,k as p}from"./chunk-ULF5VWCM.js";var y=Object.freeze(["intern","oeffentlich","kommerziell"]),k=/^(CC0-1\.0|dl-de\/zero-2-0)$/;function b(r,l){return r.uses?r.uses.includes(l)?"ok":r.k==="ungeklaert"||!r.uses.length?"fragen":"nein":r.k==="ja"?"ok":r.k==="nein"?l==="kommerziell"?"nein":"ok":"fragen"}function v(r,l){let s=new Map;for(let e of r||[]){let n=p(e.licenseId||e.license,e.licenseUrl,e.url),o=b(n,l),d=h(e.licenseId||e.license,e.licenseUrl),u=!e.licenseId&&!e.license&&!e.licenseUrl&&/MobiData/.test(n.why)?"dl-de/by-2-0":d.id||(e.licenseUrl||e.license?String(e.licenseUrl||e.license).replace(/^https?:\/\/(www\.)?/i,"").replace(/\/$/,""):null),f=e.operator||e.name||e.id,m=`${o}|${f}|${u}`,g=s.get(m)||{urteil:o,operator:f,licence:u,url:d.url||n.src||null,why:n.why,n:0,attr:e.attribution||f,nc:n.k==="nein",sa:/^CC-BY-SA-|^ODbL-1\.0$/.test(u||""),feeds:[]};g.n++,e.url&&!g.feeds.includes(e.url)&&g.feeds.length<40&&g.feeds.push(e.url),s.set(m,g)}let i=[...s.values()].sort((e,n)=>n.n-e.n||String(e.operator).localeCompare(String(n.operator),"de")),t=i.filter(e=>e.urteil==="ok"),c=new Map;for(let e of t)k.test(e.licence||"")||c.set(`${e.attr}|${e.licence}`,`${e.attr}${e.licence?` (${e.licence})`:""}`);return{purpose:l,groups:i,attribution:[...c.values()].sort((e,n)=>e.localeCompare(n,"de")),shareAlike:l!=="intern"&&t.some(e=>e.sa),nc:t.some(e=>e.nc),count:{ok:t.reduce((e,n)=>e+n.n,0),nein:i.filter(e=>e.urteil==="nein").reduce((e,n)=>e+n.n,0),fragen:i.filter(e=>e.urteil==="fragen").reduce((e,n)=>e+n.n,0)}}}var $={ok:2,fragen:1,nein:0};function z(r,l,{ags:s=null}={}){let i=new Map;for(let t of r||[]){if(!t.operator||["duplicate","retired"].includes(t.status))continue;let c=b(p(t.licenseId||t.license,t.licenseUrl,t.url),l);for(let e of t.municipalities||[]){if(s&&e!==s)continue;let n=i.get(e)||new Map,o=n.get(t.operator);(o==null||$[c]>$[o])&&n.set(t.operator,c),i.set(e,n)}}return i}function x(r,l,s,{ags:i=null}={}){let t=z(r,s,{ags:i}),c={ok:0,fragen:0,nein:0,total:0},e=new Map;for(let[n,o]of Object.entries(l||{}))if(!(i&&n!==i))for(let[d,a]of Object.entries(o?.operators||{})){let u=a?.total||0;if(!u)continue;let f=t.get(n)?.get(d)||"fragen";c[f]+=u,c.total+=u;let m=`${d}|${f}`;e.set(m,(e.get(m)||0)+u)}return{...c,byOp:[...e].map(([n,o])=>({operator:n.split("|")[0],urteil:n.split("|")[1],n:o})).sort((n,o)=>o.n-n.n)}}function A({operator:r,feeds:l,why:s="",purpose:i,lang:t="de",site:c="https://fcou1005.github.io/mobility-pulse/"}){let e=l.filter(a=>!/citybik\.es|mobidata-bw\.de|mobilitaetsdaten\.nrw|mobidrom/i.test(a)),n=e.length?e:l,o=n.slice(0,5).map(a=>`- ${a}`).join(`
`)+(n.length>5?`
- \u2026 (${n.length-5} more)`:"");if(t==="en"){let a={intern:"internal, non-commercial analysis",oeffentlich:"non-commercial publication of aggregated figures (per municipality and day, no vehicle IDs)",kommerziell:"commercial use of aggregated figures (e.g. reports for cities and operators; per municipality and day, no vehicle IDs)"}[i]||i;return`Subject: Licence for your public GBFS feed (${r})

Hello,

I analyse publicly reachable GBFS feeds of shared mobility operators (Mobility Pulse, ${c}). Your feed${n.length>1?"s":""}
${o}
${s==="ohne Angabe"||!s?"state no licence":"refer to your own terms"}. I would like to use the data for: ${a}.

May I use the data for this purpose, and under which licence (for example CC BY 4.0 or ODbL)? I will gladly credit you as the source.

Kind regards
[Name]`}let d={intern:"interne, nicht kommerzielle Auswertung",oeffentlich:"nicht kommerzielle Ver\xF6ffentlichung zusammengefasster Zahlen (je Gemeinde und Tag, ohne Fahrzeugkennungen)",kommerziell:"kommerzielle Nutzung zusammengefasster Zahlen (z. B. Berichte f\xFCr St\xE4dte und Betreiber; je Gemeinde und Tag, ohne Fahrzeugkennungen)"}[i]||i;return`Betreff: Lizenz f\xFCr Ihren \xF6ffentlichen GBFS-Feed (${r})

Guten Tag,

ich werte die \xF6ffentlich erreichbaren GBFS-Feeds von Sharing-Anbietern aus (Mobility Pulse, ${c}). Ihr${n.length>1?"e Feeds":" Feed"}
${o}
${s==="ohne Angabe"||!s?`nenn${n.length>1?"en":"t"} keine Lizenz`:`verweis${n.length>1?"en":"t"} auf eigene Bedingungen`}. Ich m\xF6chte die Daten f\xFCr folgenden Zweck nutzen: ${d}.

Darf ich die Daten daf\xFCr verwenden, und unter welcher Lizenz (zum Beispiel CC BY 4.0 oder Datenlizenz Deutschland \u2013 Namensnennung 2.0)? Gern nenne ich Sie als Quelle.

Mit freundlichen Gr\xFC\xDFen
[Name]`}var S=Object.freeze({stable:3,keepDays:60,maxAgs:10,maxLog:500});export{y as a,v as b,x as c,A as d};
