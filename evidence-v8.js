/* AURA v8: actual observations are a separate layer, never a calibrated probability. */
(function(root){
'use strict';
const M=60000, VERSION=1;
const airports=[
 ['ENBO','Bodø',67.269,14.365],['ENLK','Leknes',68.155,13.615],['ENSH','Svolvær',68.243,14.669],
 ['ENAN','Andenes',69.293,16.144],['ENTC','Tromsø',69.675,18.916],['ENAT','Alta',69.978,23.358],
 ['ENHV','Honningsvåg',71.009,25.983],['ENNA','Lakselv',70.068,24.973],['ESNQ','Kiruna',67.822,20.337],
 ['ESPA','Luleå',65.544,22.122],['EFIV','Ivalo',68.607,27.405],['EFRO','Rovaniemi',66.565,25.830],['EFKT','Kittilä',67.701,24.846]
].map(([id,name,lat,lon])=>({id,name,lat,lon}));
const radarSites=[...airports,
 {id:'SEN',name:'Senja',lat:69.423,lon:17.504},{id:'REI',name:'Reine',lat:67.932,lon:13.089},
 {id:'NCA',name:'Noordkaap',lat:71.171,lon:25.784},{id:'SAA',name:'Saariselkä',lat:68.421,lon:27.418},
 {id:'ABI',name:'Abisko',lat:68.35,lon:18.83},{id:'MIR',name:'Mo i Rana',lat:66.313,lon:14.143}];
const cameraSite={name:'Kiruna · IRF',lat:67.83,lon:20.42};
const fresh=(t,now,max)=>Number.isFinite(t)&&t<=now+M&&now-t<=max;
const number=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max?n:null;
const utc=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z?$/.test(s)?Date.parse(s.endsWith('Z')?s:s+'Z'):NaN;
const cloudCodes=['SKC','CLR','NSC','NCD','CAVOK','FEW','SCT','BKN','OVC','OVX','VV'];
function metar(raw,now){
 if(!Array.isArray(raw))throw Error('METAR-formaat');
 const records=new Map();
 for(const x of raw){
  if(!airports.some(p=>p.id===x?.icaoId))continue;
  const t=utc(x.reportTime);
  if(!fresh(t,now,80*M))continue;
  // API visibility uses statute miles. 6+ is at least ~9.7km, never exact.
  const vis=x.visib==='6+'?9.66:typeof x.visib==='number'?number(x.visib*1.609344,0,100):null;
  const cover=cloudCodes.includes(x.cover)?x.cover:null;
  const layers=Array.isArray(x.clouds)?x.clouds.flatMap(l=>cloudCodes.includes(l?.cover)?[{c:l.cover,b:number(l.base,0,60000)}]:[]).slice(0,5):[];
  if(!cover&&!layers.length&&vis===null)continue;
  const item={id:x.icaoId,t,cover,vis:vis===null?null:Math.round(vis*10)/10,layers};
  if(!records.has(item.id)||records.get(item.id).t<t)records.set(item.id,item);
 }
 return [...records.values()];
}
function radar(raw,site,now){
 const m=raw?.properties?.meta,r=raw?.properties?.timeseries;
 if(!m||!Array.isArray(r))throw Error('Radarformaat');
 if(m.radar_coverage!=='ok')return null;
 const issued=utc(m.updated_at);if(!fresh(issued,now,25*M))return null;
 const points=r.flatMap(x=>{const t=utc(x?.time),rate=number(x?.data?.instant?.details?.precipitation_rate,0,200);return Number.isFinite(t)&&rate!==null?[{t,rate}]:[];});
 const current=points.filter(p=>Math.abs(p.t-now)<=10*M).sort((a,b)=>Math.abs(a.t-now)-Math.abs(b.t-now))[0];
 if(!current)return null;
 const later=points.filter(p=>p.t>current.t&&p.t<=now+M*60).sort((a,b)=>a.t-b.t);
 // Require 3 consecutive 5-min dry estimates; no extrapolation outside coverage.
 const clear=later.find((p,i)=>p.rate<=.1&&later[i+1]?.rate<=.1&&later[i+2]?.rate<=.1&&later[i+1].t-p.t===5*M&&later[i+2].t-p.t===10*M);
 return {id:site.id,t:issued,valid:current.t,rate:current.rate,dry:clear?.t??null};
}
function camera(csv,alert,now){
 if(typeof csv!=='string'||!csv.includes('Swedish Institute of Space Physics')||!csv.includes('Kiruna')||!csv.includes('Strong'))throw Error('IRF-formaat');
 const rows=csv.split(/\r?\n/).flatMap(line=>{
  if(!/^\d{4}-\d\d-\d\d,\d\d:\d\d:\d\d,/.test(line))return [];
  const v=line.split(',');if(v.length<11)return [];
  const t=utc(v[0]+'T'+v[1]),a=v.slice(3,8).map(x=>x.trim()===''?NaN:Number(x));if(!Number.isFinite(t)||!a.every(x=>Number.isFinite(x)&&x>=0&&x<=100))return [];
  return [{t,diff:a[0],arc:a[1],strong:a[2],cloud:a[4]}];
 }).filter(r=>r.t<=now+M).sort((a,b)=>a.t-b.t);
 const last=rows.at(-1);if(!last)throw Error('Geen IRF-metingen');
 const at=utc(String(alert).trim());
 // IRF's own published level-6 alert; not our own colour classifier.
 const supporting=rows.find(r=>Math.abs(r.t-at)<=2*M&&(r.arc>0||r.strong>0||r.diff>0));
 return {t:last.t,cloud:last.cloud,alert:fresh(at,now,20*M)&&fresh(last.t,now,15*M)&&supporting?at:null};
}
function read(raw,now){
 const empty={sources:{metar:'error',radar:'error',irf:'error'},metar:[],radar:[],camera:null};
 if(raw?.version!==VERSION||typeof raw.sources!=='object'||!raw.sources)return empty;
 const states=['ok','partial','error','stale'];
 const sources=Object.fromEntries(Object.keys(empty.sources).map(k=>[k,states.includes(raw.sources[k])?raw.sources[k]:'error']));
 const obs=Array.isArray(raw.metar)?raw.metar.slice(0,airports.length).flatMap(x=>{
  if(!airports.some(p=>p.id===x?.id)||!fresh(x.t,now,80*M))return [];
  return [{id:x.id,t:x.t,cover:cloudCodes.includes(x.cover)?x.cover:null,vis:number(x.vis,0,100),layers:Array.isArray(x.layers)?x.layers.slice(0,5).flatMap(l=>cloudCodes.includes(l?.c)?[{c:l.c,b:number(l.b,0,60000)}]:[]):[]}];
 }):[];
 const rain=Array.isArray(raw.radar)?raw.radar.slice(0,radarSites.length).flatMap(x=>{
  if(!radarSites.some(p=>p.id===x?.id)||!fresh(x.t,now,25*M)||!Number.isFinite(x.valid)||Math.abs(x.valid-now)>15*M||number(x.rate,0,200)===null)return [];
  return [{id:x.id,t:x.t,valid:x.valid,rate:x.rate,dry:Number.isFinite(x.dry)&&x.dry>now&&x.dry<=now+60*M?x.dry:null}];
 }):[];
 const c=raw.camera,cam=c&&Number.isFinite(c.t)&&c.t<=now+M?{t:c.t,cloud:number(c.cloud,0,100),alert:fresh(c.alert,now,20*M)&&fresh(c.t,now,15*M)?c.alert:null}:null;
 return {sources,metar:obs,radar:rain,camera:cam};
}
function local(raw,loc,now,C){
 const candidates=(list,sites,maxAge,maxKm)=>list.flatMap(x=>{
  const p=sites.find(p=>p.id===x.id);if(!p||!fresh(x.t,now,maxAge))return [];
  const km=C.dist(loc.lat,loc.lon,p.lat,p.lon);return km<=maxKm?[{...x,name:p.name,km}]:[];
 }).sort((a,b)=>a.km-b.km||b.t-a.t);
 const airport=candidates(raw.metar,airports,65*M,35)[0]??null;
 const radar=candidates(raw.radar,radarSites,25*M,20).find(x=>Math.abs(x.valid-now)<=15*M)??null;
 const low=airport?.layers.some(l=>['BKN','OVC','OVX','VV'].includes(l.c)&&(l.b===null||l.b<=5000));
 // A low ceiling or poor visibility near the airport is limiting evidence, not the exact local sky.
 const airportLimits=!!airport&&airport.km<=20&&(low||['OVX','VV'].includes(airport.cover)||(airport.vis!==null&&airport.vis<3));
 const radarLimits=!!radar&&radar.rate>=.3;
 const km=C.dist(loc.lat,loc.lon,cameraSite.lat,cameraSite.lon);
 const cam=raw.camera, optical=cam&&fresh(cam.alert,now,20*M)&&fresh(cam.t,now,15*M)&&km<=250&&Math.abs(loc.lat-cameraSite.lat)<=2.5?{...cam,km,name:cameraSite.name}:null;
 return {airport,radar,airportLimits,radarLimits,optical};
}
function advice(base,view,e){
 if(view.reason==='daglicht')return null;
 const limiting=e.airportLimits||e.radarLimits;
 if(e.optical){
  const what='Recent camerasignaal in Kiruna ('+Math.round(e.optical.km)+' km hemelsbreed).';
  if(limiting||view.score!==null&&view.score<.28)return {title:'Kijk bij een opklaring',note:what+' Zicht is mogelijk beperkt.',kind:'optical'};
  if(view.score===null)return {title:'Controleer de hemel',note:what+' Lokaal zicht onbekend.',kind:'optical'};
  return {title:e.optical.km<=125&&view.score>=.4?'Ga nu kijken':'Kijk even buiten',note:what+' Kijk zelf bij vrij zicht.',kind:'optical'};
 }
 if(limiting&&['Ga nu kijken','Kijk even buiten','Sterk signaal · controleer de hemel'].includes(base.title)){
  return {title:'Controleer de hemel',note:(e.radarLimits?'Nabije neerslagradar':'Nabije luchthavenmeting')+' wijst op beperkt zicht. Kijk bij een heldere opening.',kind:'weather'};
 }
 return null;
}
const api={M,VERSION,airports,radarSites,cameraSite,metar,radar,camera,read,local,advice,fresh};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraEvidence=api;
})(typeof globalThis!=='undefined'?globalThis:this);
