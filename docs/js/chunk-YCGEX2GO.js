import{j as p,k as h}from"./chunk-OG4TVTWV.js";var w=Object.freeze(["intern","oeffentlich","kommerziell"]),k=/^(CC0-1\.0|dl-de\/zero-2-0)$/;function $(i,l){return i.uses?i.uses.includes(l)?"ok":i.k==="ungeklaert"||!i.uses.length?"fragen":"nein":i.k==="ja"?"ok":i.k==="nein"?l==="kommerziell"?"nein":"ok":"fragen"}function y(i,l){let a=new Map;for(let e of i||[]){let n=h(e.licenseId||e.license,e.licenseUrl,e.url),r=$(n,l),c=p(e.licenseId||e.license,e.licenseUrl),s=!e.licenseId&&!e.license&&!e.licenseUrl&&/MobiData/.test(n.why)?"dl-de/by-2-0":c.id||(e.licenseUrl||e.license?String(e.licenseUrl||e.license).replace(/^https?:\/\/(www\.)?/i,"").replace(/\/$/,""):null),d=e.operator||e.name||e.id,g=`${r}|${d}|${s}`,m=a.get(g)||{urteil:r,operator:d,licence:s,url:c.url||n.src||null,why:n.why,n:0,attr:e.attribution||d,nc:n.k==="nein",sa:/^CC-BY-SA-|^ODbL-1\.0$/.test(s||""),feeds:[]};m.n++,e.url&&!m.feeds.includes(e.url)&&m.feeds.length<40&&m.feeds.push(e.url),a.set(g,m)}let t=[...a.values()].sort((e,n)=>n.n-e.n||String(e.operator).localeCompare(String(n.operator),"de")),u=t.filter(e=>e.urteil==="ok"),f=new Map;for(let e of u)k.test(e.licence||"")||f.set(`${e.attr}|${e.licence}`,`${e.attr}${e.licence?` (${e.licence})`:""}`);return{purpose:l,groups:t,attribution:[...f.values()].sort((e,n)=>e.localeCompare(n,"de")),shareAlike:l!=="intern"&&u.some(e=>e.sa),nc:u.some(e=>e.nc),count:{ok:u.reduce((e,n)=>e+n.n,0),nein:t.filter(e=>e.urteil==="nein").reduce((e,n)=>e+n.n,0),fragen:t.filter(e=>e.urteil==="fragen").reduce((e,n)=>e+n.n,0)}}}var b={ok:2,fragen:1,nein:0};function S(i,l,a,{ags:t=null}={}){let u=new Map;for(let n of i||[]){if(!n.operator||["duplicate","retired"].includes(n.status))continue;let r=$(h(n.licenseId||n.license,n.licenseUrl,n.url),a);for(let c of n.municipalities||[]){if(t&&c!==t)continue;let o=u.get(c)||new Map,s=o.get(n.operator);(s==null||b[r]>b[s])&&o.set(n.operator,r),u.set(c,o)}}let f={ok:0,fragen:0,nein:0,total:0},e=new Map;for(let[n,r]of Object.entries(l||{}))if(!(t&&n!==t))for(let[c,o]of Object.entries(r?.operators||{})){let s=o?.total||0;if(!s)continue;let d=u.get(n)?.get(c)||"fragen";f[d]+=s,f.total+=s;let g=`${c}|${d}`;e.set(g,(e.get(g)||0)+s)}return{...f,byOp:[...e].map(([n,r])=>({operator:n.split("|")[0],urteil:n.split("|")[1],n:r})).sort((n,r)=>r.n-n.n)}}function B({operator:i,feeds:l,why:a="",purpose:t,lang:u="de",site:f="https://fcou1005.github.io/mobility-pulse/"}){let e=l.filter(o=>!/citybik\.es|mobidata-bw\.de|mobilitaetsdaten\.nrw|mobidrom/i.test(o)),n=e.length?e:l,r=n.slice(0,5).map(o=>`- ${o}`).join(`
`)+(n.length>5?`
- \u2026 (${n.length-5} more)`:"");if(u==="en"){let o={intern:"internal, non-commercial analysis",oeffentlich:"non-commercial publication of aggregated figures (per municipality and day, no vehicle IDs)",kommerziell:"commercial use of aggregated figures (e.g. reports for cities and operators; per municipality and day, no vehicle IDs)"}[t]||t;return`Subject: Licence for your public GBFS feed (${i})

Hello,

I analyse publicly reachable GBFS feeds of shared mobility operators (Mobility Pulse, ${f}). Your feed${n.length>1?"s":""}
${r}
${a==="ohne Angabe"||!a?"state no licence":"refer to your own terms"}. I would like to use the data for: ${o}.

May I use the data for this purpose, and under which licence (for example CC BY 4.0 or ODbL)? I will gladly credit you as the source.

Kind regards
[Name]`}let c={intern:"interne, nicht kommerzielle Auswertung",oeffentlich:"nicht kommerzielle Ver\xF6ffentlichung zusammengefasster Zahlen (je Gemeinde und Tag, ohne Fahrzeugkennungen)",kommerziell:"kommerzielle Nutzung zusammengefasster Zahlen (z. B. Berichte f\xFCr St\xE4dte und Betreiber; je Gemeinde und Tag, ohne Fahrzeugkennungen)"}[t]||t;return`Betreff: Lizenz f\xFCr Ihren \xF6ffentlichen GBFS-Feed (${i})

Guten Tag,

ich werte die \xF6ffentlich erreichbaren GBFS-Feeds von Sharing-Anbietern aus (Mobility Pulse, ${f}). Ihr${n.length>1?"e Feeds":" Feed"}
${r}
${a==="ohne Angabe"||!a?`nenn${n.length>1?"en":"t"} keine Lizenz`:`verweis${n.length>1?"en":"t"} auf eigene Bedingungen`}. Ich m\xF6chte die Daten f\xFCr folgenden Zweck nutzen: ${c}.

Darf ich die Daten daf\xFCr verwenden, und unter welcher Lizenz (zum Beispiel CC BY 4.0 oder Datenlizenz Deutschland \u2013 Namensnennung 2.0)? Gern nenne ich Sie als Quelle.

Mit freundlichen Gr\xFC\xDFen
[Name]`}export{w as a,y as b,S as c,B as d};
