(() => {
'use strict';
const C=AuraCore, R=AuraRoute, S=AuraSocial, E=AuraEvidence, P=AuraModels, D=AuraDecision, $=id=>document.getElementById(id);
const legacyPlaces=[
 ['Tromsø',69.6492,18.9553,'Europe/Oslo'],['Alvdal',62.107,10.63,'Europe/Oslo'],['Trondheim',63.43,10.395,'Europe/Oslo'],['Mo i Rana',66.313,14.143,'Europe/Oslo'],['Bodø',67.28,14.405,'Europe/Oslo'],['Reine · Lofoten',67.932,13.089,'Europe/Oslo'],['Henningsvær · Lofoten',68.154,14.204,'Europe/Oslo'],['Svolvær · Lofoten',68.234,14.569,'Europe/Oslo'],['Alta',69.969,23.272,'Europe/Oslo'],['Honningsvåg',70.982,25.97,'Europe/Oslo'],['Noordkaap',71.171,25.784,'Europe/Oslo'],['Kiruna',67.855,20.225,'Europe/Stockholm'],['Abisko',68.35,18.83,'Europe/Stockholm'],['Luleå',65.584,22.154,'Europe/Stockholm'],['Umeå',63.826,20.259,'Europe/Stockholm'],['Gävle',60.675,17.142,'Europe/Stockholm'],['Rovaniemi',66.503,25.73,'Europe/Helsinki'],['Veghel',51.617,5.544,'Europe/Amsterdam'],
 // Named intermediate Polarsteps locations for which the NORD plan does not publish coordinates.
 ['Bergsbotn',69.42289027,17.50425859,'Europe/Oslo'],['Saariselkä',68.4214,27.41776,'Europe/Helsinki'],['Stockholm',59.32531504,18.0603652,'Europe/Stockholm']
].map(([name,lat,lon,tz],i)=>({name,lat,lon,tz,key:String(i)}));
let route=R.locations(R.fallback,legacyPlaces),places=route.places,routeFetched=0,routeAttempt=0;
const noaa='https://services.swpc.noaa.gov/';
const feeds={
 propagated:{name:'NOAA · zonnewind 1 uur',url:noaa+'products/geospace/propagated-solar-wind-1-hour.json',interval:3*C.M},
 hp30:{name:'GFZ · Hp30',url:()=>{const end=Date.now();return 'https://kp.gfz.de/app/json/?'+new URLSearchParams({start:new Date(end-6*C.H).toISOString().slice(0,19)+'Z',end:new Date(end).toISOString().slice(0,19)+'Z',index:'Hp30'});},interval:15*C.M},
 oval:{name:'NOAA · OVATION',url:noaa+'json/ovation_aurora_latest.json',interval:12*C.M,heavy:true},
 kp:{name:'NOAA · Kp meting',url:noaa+'products/noaa-planetary-k-index.json',interval:10*C.M},
 forecast:{name:'NOAA · Kp verwachting',url:noaa+'products/noaa-planetary-k-index-forecast.json',interval:30*C.M},
 mag:{name:'NOAA · magneetveld',url:noaa+'products/summary/solar-wind-mag-field.json',interval:3*C.M},
 wind:{name:'NOAA · zonnewind',url:noaa+'products/summary/solar-wind-speed.json',interval:3*C.M},
 regional:{name:'FMI · R-index',url:'https://space.fmi.fi/MIRACLE/RWC/data/r_index_latest_en.json',interval:5*C.M},
 rx:{name:'FMI · RX (volgend uur)',url:'https://space.fmi.fi/MIRACLE/RWC/data/RX_latest_en.json',interval:10*C.M},
 outlook45:{name:'NOAA · 45 dagen (Ap)',url:noaa+'json/45-day-forecast.json',interval:12*C.H},
 outlook:{name:'NOAA · 27 dagen',url:noaa+'text/27-day-outlook.txt',interval:6*C.H,text:true}
};
const defaultPlace=()=>places.find(p=>p.name==='Alta')||places[0];
const data={},meta={},weatherCache={},ensembleCache={};let ovalCache={},location=defaultPlace(),weatherData=null,weatherMeta={},generation=0,refreshing=false,gpsLoc=null,weatherController=null,storageOK=true,slowUntil=0,packing=false,packNote='',packAttempt=0,compareData=null,compareLoading=false,compareNote='',compareAttempt=0,solarHistory={mag:[],wind:[]},ovalHistory=[],observations=[],regionalHistory=[],ensembleData=null,ensembleMeta={},ensembleController=null,lastSnapshot=null,snapshots=[];
let evidence=E.read(null,Date.now()),evidenceAt=0,lastModelSnapshot=0,fastSamples=0,socialPosts=[],socialAttempt=0,socialFetched=0,socialLoading=false,socialPartial=false,socialFailed=false,socialSourceNote='';
function pref(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch{storageOK=false;}}
function hydrate(){try{const saved=JSON.parse(pref('aura-data-v4')||pref('aura-data-v3')||pref('aura-data-v2')||'{}');Object.assign(data,saved.data||{});Object.assign(meta,saved.meta||{});Object.assign(weatherCache,saved.weather||{});solarHistory=saved.solarHistory||solarHistory;ovalHistory=C.rememberOval(saved.ovalHistory,data.oval,Date.now());observations=saved.observations||[];regionalHistory=C.mergeRegional(saved.regionalHistory,data.regional,Date.now());Object.assign(ensembleCache,saved.ensembleCache||{});snapshots=saved.snapshots||[];evidenceAt=Number(saved.evidenceAt)||0;evidence=E.read(saved.evidence,Date.now());for(const m of Object.values(meta))m.state='stored';}catch{storageOK=false;}}
function persist(){try{const clean=Object.fromEntries(Object.entries(meta).filter(([,m])=>m.fetched).map(([k,m])=>[k,{fetched:m.fetched,...(m.via?{via:m.via}:{})}]));localStorage.setItem('aura-data-v4',JSON.stringify({data,meta:clean,weather:weatherCache,solarHistory,ovalHistory,observations,regionalHistory,ensembleCache,snapshots,evidence:{...evidence,version:E.VERSION},evidenceAt}));localStorage.removeItem('aura-data-v3');localStorage.removeItem('aura-data-v2');storageOK=true;}catch{storageOK=false;}}
function placeKey(p){return p===gpsLoc?null:p?.key??null;}
function reduced(){const c=navigator.connection;return !!(c?.saveData||['slow-2g','2g','3g'].includes(c?.effectiveType)||Date.now()<slowUntil);}
function usableConnection(){return navigator.onLine&&!reduced()&&fastSamples>=2;}
function loadLocal(){const id=placeKey(location),old=id!==null?weatherCache[id]:null;weatherData=old?.rows??null;weatherMeta=old?{fetched:old.fetched,state:'stored'}:{};const e=id!==null?ensembleCache[id]:null;ensembleData=e?.rows??null;ensembleMeta=e?{fetched:e.fetched,state:'stored'}:{};}
function fmt(t,options={hour:'2-digit',minute:'2-digit',hourCycle:'h23'}){if(!Number.isFinite(t))return '–';try{return new Intl.DateTimeFormat('nl-NL',{timeZone:location.tz||'UTC',...options}).format(t);}catch{return new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',...options}).format(t);}}
function stamp(t){return fmt(t,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});}
function age(t){return Number.isFinite(t)?Math.max(0,Math.round((Date.now()-t)/C.M))+' min geleden':'tijd onbekend';}
function num(v,d=0){return Number.isFinite(v)?v.toLocaleString('nl-NL',{minimumFractionDigits:d,maximumFractionDigits:d}):'–';}
function set(id,v){const n=$(id),text=String(v??'');if(n.textContent!==text)n.textContent=text;}
function el(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;}
function row(container,a,b,cls='dataRow'){const n=el('div',undefined,cls);n.append(el('span',a),el('span',b));container.append(n);}
function sourceTime(key,now){
 const raw=data[key];
 if(key==='propagated')return C.propagated(raw,now).at(-1)?.t;
 if(key==='hp30')return C.hp30(raw,now).at(-1)?.t;
 if(key==='oval')return C.time(raw?.['Observation Time']);
 if(key==='kp')return C.kp(raw).at(-1)?.t;
 if(key==='forecast')return C.kp(raw).filter(r=>r.kind!=='predicted'&&r.t<=now+3*C.H).at(-1)?.t;
 if(key==='mag'||key==='wind')return C.solar(raw,key).at(-1)?.t;
 if(key==='regional'){return C.regionalNetwork(raw,regionalHistory,location,now).stations[0]?.t;}
 if(key==='rx')return C.stations(data.regional,location).map(x=>C.rx(raw,x,now)).find(Boolean)?.t;
 if(key==='outlook45')return C.time(raw?.issued);
 return null;
}
async function request(url,asText,controller){
 const start=Date.now(),abort=controller||new AbortController(),timer=setTimeout(()=>abort.abort(),reduced()?8000:12000);
 try{const res=await fetch(url,{signal:abort.signal,cache:'no-cache'});if(!res.ok)throw Error('HTTP '+res.status);const body=asText?await res.text():await res.json();const elapsed=Date.now()-start;
  if(elapsed>3000){slowUntil=Date.now()+10*C.M;fastSamples=0;}else fastSamples=Math.min(4,fastSamples+1);
  return body;
 }catch(e){if(e.name==='AbortError'&&Date.now()-start>=7000){slowUntil=Date.now()+10*C.M;fastSamples=0;}throw e;}finally{clearTimeout(timer);}
}
function valid(key,d){
 if(key==='propagated')return C.propagated(d,Date.now()).length>0;
 if(key==='hp30')return C.hp30(d,Date.now()).length>0;
 if(key==='oval')return Array.isArray(d?.coordinates)&&d.coordinates.length>100&&C.time(d['Observation Time'])!==null;
 if(key==='kp'||key==='forecast')return C.kp(d).length>0;
 if(key==='mag'||key==='wind')return C.solar(d,key).length>0;
 if(key==='rx'||key==='regional')return d?.data&&typeof d.data==='object'&&Object.keys(d.data).length>0;
 if(key==='outlook45')return Array.isArray(d?.data)&&d.data.length>0;
 if(key==='outlook')return C.dailyOutlook(d).length>0;
 return false;
}
async function fetchFeed(key,force=false,allowHeavy=false){
 const f=feeds[key],m=meta[key]||{},now=Date.now();
 if(!navigator.onLine||m.state==='loading'||(f.heavy&&!usableConnection()&&!allowHeavy))return;
 const wait=m.state==='error'?Math.min(60*C.M,Math.max(f.interval,2*C.M)*2**Math.min(m.failures??1,4)):f.interval;
 if(!force&&((m.attempt&&now-m.attempt<wait)||(m.fetched&&now-m.fetched<f.interval)))return;
 meta[key]={...m,attempt:now,state:'loading'};
 try{let d=await request(typeof f.url==='function'?f.url():f.url,f.text);if(!valid(key,d))throw Error('Onverwacht gegevensformaat');
 if(key==='oval'){d=C.compactOval(d);if(!d)throw Error('Modelgebied ontbreekt');ovalHistory=C.rememberOval(ovalHistory,d,Date.now());}
 if(key==='regional')regionalHistory=C.mergeRegional(regionalHistory,d,Date.now());
 if(key==='mag'||key==='wind')solarHistory[key]=C.mergeSolar(solarHistory[key],d,key,Date.now());
 if(key!=='oval'||!data.oval||C.time(d['Observation Time'])>=C.time(data.oval['Observation Time'])){data[key]=d;meta[key]={attempt:now,fetched:Date.now(),state:'ok',failures:0,...(key==='oval'?{via:'NOAA direct'}:{})};}persist();}
 catch(e){if(e.name==='AbortError')slowUntil=Date.now()+15*C.M;meta[key]={...meta[key],state:'error',failures:(m.failures??0)+1,error:e.message};}
}
const weatherUrl=p=>'https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:p.map(x=>x.lat).join(','),longitude:p.map(x=>x.lon).join(','),hourly:'cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,precipitation',forecast_days:'6',timezone:'GMT'});
async function fetchWeather(force){
 const gen=generation,m=weatherMeta,now=Date.now();
 if(!navigator.onLine||m.state==='loading'||(!force&&(now-(m.attempt??0)<(m.state==='error'?Math.min(60*C.M,5*C.M*2**Math.min(m.failures??1,4)):30*C.M)||now-(m.fetched??0)<30*C.M)))return;
 weatherController?.abort();const ctrl=new AbortController();weatherController=ctrl;const key=placeKey(location);
 weatherMeta={...m,state:'loading',attempt:now};
 try{const raw=await request(weatherUrl([location]),false,ctrl),rows=C.weather(raw);if(!rows.length)throw Error('Onverwacht weerformaat');if(gen!==generation)return;
 weatherData=rows;weatherMeta={attempt:now,fetched:Date.now(),state:'ok'};
 if(key!==null){weatherCache[key]={rows,fetched:weatherMeta.fetched};persist();}}
 catch(e){if(gen===generation){if(e.name==='AbortError')slowUntil=Date.now()+15*C.M;weatherMeta={...weatherMeta,state:'error',failures:(m.failures??0)+1,error:e.message};}}
}
// A single modest-size global ensemble. Only current place, every six hours, never auto-fetch with data saving.
async function fetchEnsemble(force=false){
 const gen=generation,m=ensembleMeta,now=Date.now(),key=placeKey(location);
 if(!navigator.onLine||m.state==='loading'||(!force&&(reduced()||now-(m.fetched??0)<6*C.H||now-(m.attempt??0)<(m.state==='error'?60*C.M:6*C.H))))return;
 ensembleController?.abort();const ctrl=new AbortController();ensembleController=ctrl;
 ensembleMeta={...m,attempt:now,state:'loading'};render();
 try{
  const p=new URLSearchParams({latitude:String(location.lat),longitude:String(location.lon),hourly:'cloud_cover',models:'dwd_icon_global_eps',forecast_days:'2',timezone:'GMT'});
  const rows=C.ensemble(await request('https://ensemble-api.open-meteo.com/v1/ensemble?'+p,false,ctrl));
  if(!rows.length)throw Error('Geen bruikbare scenario’s');
  if(gen!==generation)return;
  ensembleData=rows;ensembleMeta={attempt:now,fetched:Date.now(),state:'ok'};
  if(key!==null){ensembleCache[key]={rows,fetched:ensembleMeta.fetched};persist();}
 }catch(e){if(gen===generation){ensembleMeta={...ensembleMeta,state:'error',error:e.message};if(e.name==='AbortError')slowUntil=Date.now()+15*C.M;}}
 finally{if(gen===generation)render();}
}
async function fetchSocial(force=false){
 const now=Date.now();
 if(socialLoading||!navigator.onLine||document.hidden||now-socialAttempt<(force?C.M:S.INTERVAL))return;
 socialAttempt=now;socialLoading=true;renderSocial(now);
 try{
  const raw=await request('https://raw.githubusercontent.com/studiozes/AURA/aura-social-cache/social.json',false),result=S.readSnapshot(raw,Date.now());
  if(result.scannedAt>=evidenceAt){evidence=E.read(raw.evidence,Date.now());evidenceAt=result.scannedAt;}
  // Source time, never download time, determines model validity.
  const frames=result.scannedAt>lastModelSnapshot?P.read(raw.models,Date.now(),C):[];
  lastModelSnapshot=Math.max(lastModelSnapshot,result.scannedAt);
  const expanded=frames.filter(x=>!ovalHistory.some(m=>C.time(m['Observation Time'])===x.observed&&C.time(m['Forecast Time'])===x.forecast)).map(x=>P.decode(x,Date.now(),C)).filter(Boolean);
  for(const frame of expanded)ovalHistory=C.rememberOval(ovalHistory,frame,Date.now());
  const latest=ovalHistory.at(-1);
  if(frames.length&&latest&&(!data.oval||C.time(latest['Observation Time'])>=C.time(data.oval['Observation Time']))){
   data.oval=latest;meta.oval={fetched:Date.now(),attempt:Date.now(),state:'ok',via:'GitHub · regionaal raster'};
  }
  persist();
  if(result.scannedAt>=socialFetched){socialPosts=result.reports;socialFetched=result.scannedAt;}
  const failed=Object.values(result.sources).every(v=>v==='error');
  socialFailed=failed;socialPartial=Object.values(result.sources).some(v=>v!=='ok');
  socialSourceNote=Object.entries(result.sources).map(([k,v])=>k+': '+(v==='ok'?'gescand':v==='partial'?'gedeeltelijk':'niet bereikbaar')).join(' · ');
 }catch{socialFailed=true;}
 socialLoading=false;render();
}
function renderSocial(now){
 const reports=S.relevant(socialPosts,location,places,C.dist,now),report=reports[0];
 const latest=$('socialLatest'),main=$('socialRow'),links=$('socialReports'),x=$('socialX');
 // Never put a stale report on the main screen; links for recent in-session results stay in depth.
 main.hidden=!report||now-socialFetched>40*C.M||!navigator.onLine||socialFailed;
 if(report){set('socialHeading',report.regional?'Fotomelding in de regio':'Fotomelding in de buurt');latest.textContent=report.place+' · '+age(report.t);latest.href=report.url;set('socialNote',report.source+' · '+(report.regional?'regiomelding, exacte plaats onbekend.':'foto en locatie niet geverifieerd.'));}
 else {latest.textContent='';latest.removeAttribute?.('href');}
 links.replaceChildren();
 for(const r of reports){const a=el('a',r.place+' · '+age(r.t)+' · '+r.source+' ↗');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';links.append(a);}
 const xUrl=S.xSearch(location,places,C.dist);x.hidden=!xUrl;if(xUrl)x.href=xUrl;else x.removeAttribute?.('href');
 const state=!navigator.onLine?'Offline · geen nieuwe meldingen':socialLoading?'Openbare meldingen ophalen…':socialFailed?'Bron niet bereikbaar':socialFetched?(now-socialFetched>40*C.M?'Scan verouderd · ':socialPartial?'Gedeeltelijk gescand · ':'Gecontroleerd · ')+age(socialFetched):'Nog niet opgehaald';
 set('socialStatus',state+(socialSourceNote?' · '+socialSourceNote:'')+(reports.length?' · '+reports.length+' recente mogelijke fotomelding'+(reports.length===1?'':'en'):socialFetched&&!socialFailed&&!socialLoading?' · geen passende recente fotomelding':''));
}
async function refresh(force=false){
 if(refreshing||!navigator.onLine)return;refreshing=true;$('refresh').disabled=true;render();
 const run=k=>fetchFeed(k,force).then(render);
 try{
  // Essential data first. The compact snapshot is independent of third-party browser CORS.
  await Promise.allSettled([fetchSocial(force),run('propagated'),run('regional'),fetchWeather(force).then(render)]);
  const solar=C.solarDetails(C.propagated(data.propagated,Date.now()),Date.now());
  if(!solar.mag||!solar.wind)await Promise.allSettled([!solar.mag?run('mag'):null,!solar.wind?run('wind'):null]);
  if(navigator.onLine&&!document.hidden){
   const secondary=[run('rx'),run('kp'),run('hp30'),run('forecast')];
   if(usableConnection()){
    const validModel=ovalHistory.some(m=>C.ovalFresh({observed:C.time(m['Observation Time']),forecast:C.time(m['Forecast Time'])},Date.now()));
    // Direct full grid is a fallback, not routine traffic; never start on a slow link.
    if(!validModel)secondary.push(run('oval'));
    secondary.push(fetchEnsemble(false));
   }
   await Promise.allSettled(secondary);
  }
  if(navigator.onLine&&!document.hidden&&!reduced()){const optional=[fetchRoute()];if(usableConnection())optional.push(compareWeather(),packRoute());await Promise.allSettled(optional);}
 }finally{refreshing=false;$('refresh').disabled=false;render();}
}
function populatePlaces(){
 const current=placeKey(location)??'gps';
 const options=[...places];
 if(location!==gpsLoc&&!options.some(p=>placeKey(p)===current))options.push(location);
 $('place').replaceChildren();
 for(const p of options){const o=el('option',p.name);o.value=placeKey(p);$('place').append(o);}
 if(gpsLoc){const o=el('option','Mijn locatie');o.value='gps';$('place').append(o);}
 $('place').value=current;set('placeName',location.name);
}
async function fetchRoute(){
 const now=Date.now();
 if(!navigator.onLine||reduced()||now-routeFetched<6*C.H||now-routeAttempt<30*C.M)return;
 routeAttempt=now;
 try{
  const fresh=R.parse(await request('https://raw.githubusercontent.com/studiozes/nord/main/assets/plan-v7.js',true));
  const next=R.locations(fresh,legacyPlaces);route=next;places=next.places;routeFetched=Date.now();
  pref('aura-route-v1',JSON.stringify({plan:fresh,fetched:routeFetched}));
  populatePlaces();render();
 }catch(e){if(e.name==='AbortError')slowUntil=Date.now()+15*C.M;}
}
// Download recent weather for the nearest few route places automatically, only on a usable connection.
async function packRoute(){
 const now=Date.now();
 if(packing||!navigator.onLine||reduced()||now-packAttempt<90*C.M)return;
 const targets=places.filter(p=>placeKey(p)!==placeKey(location)&&!C.fresh(weatherCache[placeKey(p)]?.fetched,now,3*C.H)).map(p=>({p,d:C.dist(location.lat,location.lon,p.lat,p.lon)})).filter(x=>x.d<=300).sort((a,b)=>a.d-b.d).slice(0,4).map(x=>x.p);
 if(!targets.length)return;
 packAttempt=now;packing=true;
 try{
  const raw=await request(weatherUrl(targets),false),array=Array.isArray(raw)?raw:[raw];
  if(array.length!==targets.length)throw Error('Onverwacht formaat');
  array.forEach((v,j)=>{const rows=C.weather(v);if(rows.length)weatherCache[placeKey(targets[j])]={rows,fetched:Date.now()};});
  persist();packNote='Routeweer automatisch bijgewerkt.';
 }catch(e){if(e.name==='AbortError')slowUntil=Date.now()+15*C.M;}
 finally{packing=false;render();}
}
async function compareWeather(){
 const now=Date.now();
 if(compareLoading||!navigator.onLine||reduced()||C.fresh(compareData?.fetched,now,3*C.H)||now-compareAttempt<30*C.M)return;
 const gen=generation;compareAttempt=now;compareLoading=true;compareNote='Model ophalen…';render();
 try{const p=new URLSearchParams({latitude:String(location.lat),longitude:String(location.lon),hourly:'cloud_cover',models:'ecmwf_ifs025',forecast_days:'3',timezone:'GMT'});const rows=C.weather(await request('https://api.open-meteo.com/v1/forecast?'+p,false));if(!rows.some(r=>r.cloud!==null))throw Error('Geen wolkendata');if(gen===generation){compareData={rows,fetched:Date.now()};compareNote='';}}
 catch(e){if(gen===generation)compareNote='Tweede model niet bereikbaar.';if(e.name==='AbortError')slowUntil=Date.now()+15*C.M;}
 finally{compareLoading=false;render();}
}
function choose(next){
 if(!next)return;location=next;set('placeName',location.name);generation++;compareData=null;compareNote='';compareAttempt=0;packAttempt=0;weatherController?.abort();ensembleController?.abort();loadLocal();
 set('locmeta',num(location.lat,2)+'° N · '+num(location.lon,2)+'° O · '+location.tz.split('/').at(-1));render();fetchWeather(false).then(render);if(usableConnection())fetchEnsemble(false);refresh();
}
function getRows(now, weatherFresh, forecastFresh){
 const first=Math.floor(now/C.H)*C.H;
 const map=new Map((weatherFresh?weatherData:[]).map(r=>[r.t,r]));
 const ensembleMap=new Map((C.fresh(ensembleMeta.fetched,now,12*C.H)?ensembleData||[]:[]).map(r=>[r.t,r]));
 const kps=forecastFresh?C.kp(data.forecast):[];
 return Array.from({length:120},(_,i)=>{
 const t=first+i*C.H,w=map.get(t),sun=C.sunAltitude(t+C.H/2,location.lat,location.lon), view=C.viewing(w?.cloud??null,sun,w?.vis??null,w?.precip??null);
 const k=kps.findLast(r=>r.t<=t&&t-r.t<3*C.H);
 return {t,w,sun,view,k,ensemble:ensembleMap.get(t)};
 });
}
function render(){
 const now=Date.now(),weatherFresh=!!weatherData&&C.fresh(weatherMeta.fetched,now,3*C.H),weatherPlanning=!!weatherData&&C.fresh(weatherMeta.fetched,now,24*C.H),
 // Do not display retained forecasts as fresh when a newer fetch failed for hours.
 forecastFresh=C.fresh(meta.forecast?.fetched,now,12*C.H),outlookFresh=C.fresh(meta.outlook?.fetched,now,36*C.H);
 const rows=getRows(now,weatherPlanning,forecastFresh),hour=rows[0],next24=rows.slice(0,24);
 const nowSun=C.sunAltitude(now,location.lat,location.lon),w=weatherFresh?hour.w:null,view=C.viewing(w?.cloud??null,nowSun,w?.vis??null,w?.precip??null);
 // Use OVATION within its stated near-term model window only.
 if(ovalCache.history!==ovalHistory||ovalCache.loc!==location){ovalCache={history:ovalHistory,loc:location,models:ovalHistory.map(r=>C.oval(r,location)).filter(Boolean)};}
 const models=ovalCache.models.filter(r=>C.ovalFresh(r,now));
 const current=models.filter(r=>Math.abs(r.forecast-now)<=15*C.M).sort((a,b)=>Math.abs(a.forecast-now)-Math.abs(b.forecast-now))[0]??null;
 const ov=models.filter(r=>r.forecast>now+5*C.M).sort((a,b)=>b.observed-a.observed||b.forecast-a.forecast)[0]??null;
 const network=C.regionalNetwork(data.regional,regionalHistory,location,now),ovFresh=!!ov,local=network.local||network.stations[0]||null,rx=C.stations(data.regional,location).map(x=>C.rx(data.rx,x,now)).find(Boolean);
 const kp=C.kp(data.kp).filter(r=>r.t<=now+10*C.M&&C.fresh(r.t,now,6*C.H)).at(-1),hp=C.hp30(data.hp30,now).at(-1);
 const latestMag=C.solar(data.mag,'mag').at(-1),latestWind=C.solar(data.wind,'wind').at(-1);
 const solar=C.solarDetails(C.propagated(data.propagated,now),now);
 const mag=solar.mag||(C.fresh(latestMag?.t,now,25*C.M)?latestMag:null),wind=solar.wind||(C.fresh(latestWind?.t,now,25*C.M)?latestWind:null),trend=solar.trend||C.solarTrend(solarHistory.mag,now);
 const base=C.assess(current,network,view,now,location),s=base.score;
 const measured=E.local(evidence,location,now,C);
 const assessment=D.decide({base,view,measured,network,loc:location,online:navigator.onLine});
 document.querySelector('.hero').dataset.action=assessment.action;set('headline',assessment.title);
 let plainAdvice=assessment.note;
 const secondModelDiff=(t,cloud)=>{const other=C.fresh(compareData?.fetched,now,3*C.H)?compareData.rows.find(r=>r.t===t)?.cloud:null;return Number.isFinite(cloud)&&Number.isFinite(other)&&Math.abs(cloud-other)>=35;};
 const cloudUncertain=view.reason!=='daglicht'&&((hour.ensemble&&hour.ensemble.clear/hour.ensemble.n>=.25&&hour.ensemble.clear/hour.ensemble.n<.75)||secondModelDiff(hour.t,w?.cloud));
 if(cloudUncertain&&!/bewolking|wolken/i.test(plainAdvice))plainAdvice+=' Bewolking onzeker.';
 set('advice',plainAdvice);set('whyDetail',assessment.note);
 set('confidence',({optical:'Regionaal camerasignaal','optical-weather':'Camerasignaal · zicht beperkt',weather:'Gemeten of verwacht weer',unknown:'Onvoldoende actuele informatie',daylight:'Zonshoogte',activity:base.confidence}[assessment.reason]||base.confidence)+(cloudUncertain?' · wolken onzeker':''));
 set('score',view.reason==='daglicht'?'–':s??'–');$('indexLine').hidden=view.reason==='daglicht'||!Number.isFinite(s);
 const tw=ovFresh&&weatherFresh?weatherData.find(r=>r.t===Math.floor(ov.forecast/C.H)*C.H):null;
 const tv=ovFresh?C.viewing(tw?.cloud??null,C.sunAltitude(ov.forecast,location.lat,location.lon),tw?.vis??null,tw?.precip??null):{score:null};
 const next=C.nextScore(ov,tv,now);const watch=C.watchSignal(assessment,network,view,next,solar,now);
 set('nextTitle',next?next.label:'Model niet actueel');
 set('nextScore',tv.reason==='daglicht'?'–':next?.score??'–');$('nextScoreWrap').hidden=tv.reason==='daglicht'||next?.score==null;
 const direction=ovFresh&&ov.nearbyDistance>70&&ov.angle>=3?['N','NO','O','ZO','Z','ZW','W','NW'][Math.round(ov.direction/45)%8]:null;
 set('nextNote',next?fmt(next.t)+' lokaal · '+(tv.label||'zicht onbekend')+(direction?' · indicatief richting '+direction:'')+'. Geen waarneming.':rx?'FMI geeft een regionale verwachting van de magnetische variatie; lokaal ovaal ontbreekt.':'Wacht op nieuwe modeldata; geen actuele voorspelling.');
 const signal=current?Math.max(current.overhead,current.nearby):null;
 const currDirection=current&&signal>=8&&current.nearbyDistance>70&&current.angle>=3?['N','NO','O','ZO','Z','ZW','W','NW'][Math.round(current.direction/45)%8]:null;
 set('eyeHint',view.reason==='daglicht'?'':measured.optical?'IRF-camera detecteerde activiteit in de regio; zicht met het oog op jouw locatie is niet bevestigd.':network.local?.level==='Sterk'&&view.score>=.28?'Oogwaarneming mogelijk bij heldere hemel.':signal!==null&&signal>=8&&view.score>=.28?'Een camera kan ook zwakker licht zichtbaar maken.':'Geen optische bevestiging.');
 const directionNames={N:'noorden',NO:'noordoosten',O:'oosten',ZO:'zuidoosten',Z:'zuiden',ZW:'zuidwesten',W:'westen',NW:'noordwesten'};
 const showDirection=!measured.optical&&view.reason!=='daglicht'&&currDirection,showOverhead=!measured.optical&&view.reason!=='daglicht'&&current&&current.overhead>=25;
 set('whereTitle',showDirection?'Kijk richting het '+directionNames[currDirection]:showOverhead?'Kijk ook boven je':'Donkere plek met vrij zicht');
 set('lookDirection',showDirection?'Modelrichting, circa '+num(current.angle)+'° boven de horizon.':showOverhead?'Modelindicatie boven je locatie.':'');
 set('activity',network.local?network.local.level:network.strong?'Regio sterk':network.active?'Regio actief':signal!==null?(signal>=55?'Sterk':signal>=25?'Verhoogd':signal>=8?'Licht':'Laag'):local?'Regio rustig':'–');
 set('activityNote',network.stations.length?network.stations.length+' station(s) · '+network.active+' actief · '+(network.local?num(network.local.d)+' km':num(network.stations[0].d)+' km verderop'):current?'Model · '+fmt(current.forecast):hp?'Hp30 '+num(hp.hp,1)+' · globaal':kp?'Kp '+num(kp.kp,1)+' · globaal':'Geen actuele bron');
 set('cloud',view.label);set('cloudNote',w?.cloud!=null?num(w.cloud)+'% wolken'+(w.low!=null?' · laag '+num(w.low)+'%':''):'Geen actueel weer');
 set('trend',network.increase?'Stijgend':network.rising?'Lokaal wisselend':trend?trend.label:mag?(mag.bz<0?'Zuidwaarts':mag.bz>0?'Noordwaarts':'Neutraal'):'–');
 set('trendNote',(network.increase?network.rising+' stijgende FMI-station(s) · ':'')+(mag?'Bz '+num(mag.bz,1)+' nT':'Bz –')+(wind?' · '+num(wind.speed)+' km/s':''));
 const ensembleHint=C.ensembleLabel(hour.ensemble);
 set('ensembleNow',ensembleHint?hour.ensemble.clear+' van '+hour.ensemble.n+' scenario’s ≤35% wolken':'Geen actuele wolkenscenario’s');
 const sample={version:5,t:now,place:location===gpsLoc?'GPS (coördinaten niet bewaard)':location.name,score:Number.isFinite(s)?s:null,tier:assessment.tier,action:assessment.action,alert:assessment.alert,assessed:assessment.assessed,advice:assessment.title,evidence:{optical:measured.optical?{t:measured.optical.alert,km:Math.round(measured.optical.km)}:null,metar:measured.airport?{id:measured.airport.id,t:measured.airport.t,limited:measured.airportLimits}:null,radar:measured.radar?{id:measured.radar.id,t:measured.radar.t,rate:measured.radar.rate}:null},sun:Math.round(nowSun*10)/10,cloud:w?.cloud??null,low:w?.low??null,visibility:w?.vis??null,model:current?{t:current.forecast,observed:current.observed,overhead:current.overhead,nearby:current.nearby}:null,weatherFetched:weatherMeta.fetched??null,stations:network.stations.map(r=>({id:r.id,t:r.t,d:Math.round(r.d),v:r.v,lo:r.lo,hi:r.hi,rising:r.rising})),ensemble:hour.ensemble??null,bz:mag?.bz??null};
 lastSnapshot=sample;

 // Six hours are the decision horizon; show the next night only when no darkness is expected within it.
 const horizon=now+6*C.H,soon=rows.filter(r=>r.t<horizon),soonDark=soon.filter(r=>r.sun<=-6);
 const tonight=C.nightKey(now,location.tz,true),nightRows=rows.filter(r=>C.nightKey(r.t,location.tz)===tonight);
 const later=!soonDark.length;
 const period=later?nightRows:soon,darkHours=period.filter(r=>r.sun<=-6),nightWeather=darkHours.some(r=>r.w?.cloud!=null);
 const window=C.bestWindow(period),windowCert=C.windowConfidence(window,period),alternate=C.alternativeWindow(period);
 set('periodTitle',later?'Komende nacht':'Komende 6 uur');
 set('windowBadge',window?windowCert?windowCert.label:window.mean>=.7?'Goed zicht':'Redelijk zicht':'–');
 set('alternate',alternate?'Mogelijke opklaring rond '+stamp(alternate.t)+' · '+alternate.ensemble.clear+' / '+alternate.ensemble.n+' heldere scenario’s; hoofdmodel bewolkt.':'');
 const end=window?Math.min(window.end,later?Infinity:horizon):null;
 set('window',window?D.windowLabel(window,now,end,horizon,later,fmt,C.H):alternate?'Mogelijk rond '+fmt(alternate.t):!darkHours.length?'Nog te licht':nightWeather?'Geen duidelijk kijkmoment':'Onbekend');
 const uncertain=(!!windowCert&&(windowCert.share<.75||windowCert.label==='Deels bekend'))||!!window&&period.some(r=>r.t>=window.start&&r.t<window.end&&secondModelDiff(r.t,r.w?.cloud));
 set('windowNote',window?(uncertain?'Beste zicht verwacht · bewolking onzeker':'Beste zicht verwacht')+(!weatherFresh?' · oudere weerdata':'')+'.':alternate?'Mogelijke opklaring, onzeker.':!darkHours.length?'Geen voldoende duisternis.':nightWeather?'Bewolking beperkt het zicht.':'Geen bruikbare weerverwachting.');
 const shortSignal=next&&next.t<horizon&&tv.reason!=='daglicht'?'Rond '+fmt(next.t)+': '+next.label.toLowerCase()+(tv.score===null?', zicht onbekend':tv.score<.4?', beperkt zicht':'')+'.':'Activiteit nog onzeker.';
 set('momentSignal',watch.title==='Mogelijk gunstige zonnewind'?'Gunstig vroegsignaal; het tijdstip is onzeker.':shortSignal);
 const ens=$('ensembleRows');ens.replaceChildren();

 set('ensembleStatus',ensembleMeta.state==='loading'?'Scenario’s ophalen…':ensembleMeta.state==='error'?'Niet bereikbaar'+(ensembleData?' · eerdere scenario’s bewaard':''):C.fresh(ensembleMeta.fetched,now,12*C.H)?'Opgehaald '+stamp(ensembleMeta.fetched)+' · DWD ICON-EPS wereldwijd':'Nog geen bruikbare scenario’s');
 if(C.fresh(ensembleMeta.fetched,now,12*C.H)){for(const r of next24.filter(r=>r.sun<=-6&&r.ensemble).slice(0,12)){const e=r.ensemble;row(ens,fmt(r.t),e.clear+' / '+e.n+' helder · '+e.low+'–'+e.high+'% wolken (10–90%)');}}
 const comparison=$('comparison');comparison.replaceChildren();
 if(compareNote)comparison.append(el('p',compareNote,'fine'));
 if(compareData&&C.fresh(compareData.fetched,now,3*C.H)&&weatherFresh){let diffs=[];for(const r of next24.filter(r=>r.sun<=-6&&r.w?.cloud!=null)){const alt=compareData.rows.find(x=>x.t===r.t);if(alt?.cloud!=null){const diff=Math.abs(alt.cloud-r.w.cloud);diffs.push(diff);if(r.t%(3*C.H)===0)row(comparison,stamp(r.t),num(r.w.cloud)+'% / '+num(alt.cloud)+'%');}}if(diffs.length)comparison.prepend(el('p',diffs.some(d=>d>=35)?'Groot verschil op minstens één donker uur; voorspelling extra onzeker.':'Geen groot verschil op de vergeleken donkere uren.','fine'));else comparison.append(el('p','Geen overlappende donkere uren.','fine'));}
 const timeline=$('timeline');timeline.replaceChildren();
 for(const r of next24.slice(0,12)){
  const score=r.view.score,cls=score===null||score===0?'light':score>=.7?'good':score>=.4?'fair':'poor';
  const n=el('button',undefined,'hour');n.type='button';n.setAttribute('aria-label',fmt(r.t)+': '+r.view.label+(r.w?.cloud!=null?', '+r.w.cloud+' procent bewolking':''));
  n.title=fmt(r.t)+' · '+r.view.label+(r.w?.cloud!=null?' · '+r.w.cloud+'% bewolking':'');n.addEventListener('click',()=>set('hourDetail',n.title+(r.ensemble?' · '+r.ensemble.clear+'/'+r.ensemble.n+' scenario’s ≤35% wolken':'')+(r.k?' · globale Kp '+num(r.k.kp,1):'')+' · zon '+num(r.sun,1)+'°'));
  const bar=el('div',undefined,'bar'),fill=el('div',undefined,'fill '+cls);fill.style.setProperty('--height',score===null?'12%':Math.max(8,score*100)+'%');bar.append(fill);n.append(bar,el('span',fmt(r.t,{hour:'2-digit',hourCycle:'h23'})));timeline.append(n);
 }
 const days=$('days');days.replaceChildren();let header=el('div',undefined,'day');header.append(el('span','Nacht vanaf'),el('span','Beste zicht'),el('span','Kp max*'));days.append(header);
 const groups=new Map();
 for(const r of rows){const key=C.nightKey(r.t,location.tz);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 for(const [name,items] of [...groups].slice(0,5)){
  const dark=items.filter(r=>r.sun<=-6&&r.view.score!==null),best=dark.sort((a,b)=>b.view.score-a.view.score)[0];
  const k=items.filter(r=>r.sun<=-6).map(r=>r.k?.kp).filter(Number.isFinite),n=el('div',undefined,'day');
  n.append(el('b',new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'}).format(new Date(name+'T12:00:00Z'))),el('span',best?best.view.label+ ' · '+fmt(best.t,{hour:'2-digit',hourCycle:'h23'})+'u':'–'),el('span',k.length?num(Math.max(...k),1):'–'));days.append(n);
 }
 const caption=el('p','* Maximum van beschikbare 3-uurswaarden tijdens duisternis. Nacht loopt van lokale middag tot volgende middag.','fine');days.append(caption);
 const outlook=$('outlook');outlook.replaceChildren();const arr=outlookFresh?C.dailyOutlook(data.outlook).filter(r=>r.t>=Math.floor(now/86400000)*86400000):[];
 if(arr.length){const grid=el('div',undefined,'outlookGrid');for(const r of arr){const n=el('div');n.append(el('span',new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',timeZone:'UTC'}).format(r.t)),el('strong',num(r.kp)));grid.append(n);}outlook.append(grid);}else outlook.append(el('p','Geen actuele 27-daagse verwachting.','small'));
 const out45=$('outlook45');out45.replaceChildren();const a45=C.fresh(meta.outlook45?.fetched,now,36*C.H)?data.outlook45?.data?.filter(r=>String(r.metric).toLowerCase()==='ap'&&C.time(r.time)>=Math.floor(now/86400000)*86400000):null;
 if(a45?.length){out45.append(el('p','45 dagen · globale Ap-index (geen Kp of kijkkans)','fine'));const grid=el('div',undefined,'outlookGrid');for(const r of a45){const n=el('div');n.append(el('span',new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',timeZone:'UTC'}).format(C.time(r.time))),el('strong',num(C.number(r.value))));grid.append(n);}out45.append(grid);}
 const ms=$('measurements');ms.replaceChildren();
 row(ms,'Aurora-ovaal nu',current?'boven locatie '+current.overhead+' / 100 · omgeving '+current.nearby+' / 100 · '+fmt(current.forecast):'Geen model voor dit tijdstip');
 row(ms,'Aurora-ovaal verwachting',ovFresh?'boven locatie '+ov.overhead+' / 100 · omgeving '+ov.nearby+' / 100':'Niet actueel / ontbreekt');
 row(ms,'Richting / hoogte indicatief',direction?direction+' · '+num(ov.angle)+'° · bij ~110 km hoogte':'–');
 row(ms,'Model geldig rond',ovFresh?stamp(ov.forecast):'–');
 row(ms,'Magnetische breedte',num(network.mlat,1)+'° · WMM2025 dipool, benadering');
 row(ms,'FMI · regionale ontwikkeling',network.stations.length?network.active+' actief · '+network.strong+' sterk · '+network.rising+' stijgend':'Geen recente relevante stations');
 for(const r of network.stations.slice(0,6))row(ms,r.name+' · '+Math.round(r.d)+' km',r.level+' · R '+num(r.v,1)+' · '+age(r.t)+(r.rising?' · stijgend':'')+(r.local?' · nabij':' · context'));
 row(ms,'FMI · RX volgend uur',rx?rx.id+' · '+num(rx.min,0)+'–'+num(rx.max,0)+' nT · 90%-interval van RX · '+Math.round(rx.d)+' km · '+stamp(rx.t):'Geen bruikbare regionale verwachting');
 row(ms,'Hp30 globaal (GFZ)',hp?num(hp.hp,1)+' · '+fmt(hp.t)+'–'+fmt(hp.t+30*C.M)+' · '+(hp.status||'voorlopig'):'–');
 row(ms,'Kp globaal',kp?num(kp.kp,1)+' · '+stamp(kp.t):'–');
 row(ms,'Bz / Bt',mag?num(mag.bz,1)+' / '+num(mag.bt,1)+' nT · '+age(mag.t):'–');
 row(ms,'Bz-trend',trend?trend.label+' · '+trend.minutes+' min · '+trend.n+' metingen':'Nog onvoldoende aaneengesloten metingen');
 row(ms,'Zonnewindsnelheid',wind?num(wind.speed)+' km/s · '+age(wind.t):'–');
 row(ms,'Bz gemiddeld (20 min)',solar.avg!==null?num(solar.avg,1)+' nT':'Onvoldoende continue metingen');
 row(ms,'Zonnewinddichtheid / protonendruk',solar.pressure!==null?num(solar.density,1)+' cm⁻³ · '+num(solar.pressure,2)+' nPa':'–');
 row(ms,'Verwachte passage modelgrens',solar.arrival?fmt(solar.arrival)+' · NOAA, geen starttijd aurora':'–');
 row(ms,'Zonshoogte',num(nowSun,1)+'° · '+(nowSun<=-12?'Donker':nowSun<=-6?'Schemering':'Te licht'));
 const moon=C.moon(now,location.lat,location.lon);row(ms,'Maan (benadering)',moon.pct+'% verlicht · '+(moon.alt>0?'boven':'onder')+' horizon');
 row(ms,'Lage / middel / hoge wolken',w?[w.low,w.mid,w.high].map(v=>v===null?'–':num(v)+'%').join(' / '):'–');
 const obs=$('observedSources');obs.replaceChildren();
 const a=measured.airport,r=measured.radar,c=evidence.camera;
 const clouds={SKC:'vrij',CLR:'vrij gemeld',NSC:'geen significante wolken',NCD:'geen wolken gedetecteerd',CAVOK:'geen significante lage bewolking',FEW:'weinig',SCT:'verspreid',BKN:'veel',OVC:'gesloten',OVX:'hemel afgedekt',VV:'hemel afgedekt'};
 row(obs,'Luchthavenmeting (METAR)',a?a.name+' · '+Math.round(a.km)+' km · '+age(a.t):'Geen recente meting binnen 35 km');
 if(a){row(obs,'Gemelde bewolking',clouds[a.cover]||'Onbekend');row(obs,'Wolkenlagen',a.layers.length?a.layers.map(l=>(clouds[l.c]||l.c)+(l.b!==null?' op '+Math.round(l.b*.3048)+' m':'')).join(' · '):'Geen lagen gemeld; hoge wolken niet uitgesloten');row(obs,'Gemeten zicht',a.vis!==null?(a.vis>=9.6?'≥ ':'')+num(a.vis,1)+' km':'Onbekend');}
 row(obs,'MET Norway · neerslagradar',r?r.name+' · '+Math.round(r.km)+' km · '+age(r.t):'Geen recente radardata binnen 20 km');
 if(r)row(obs,'Neerslag nu',num(r.rate,1)+' mm/uur'+(r.rate>=.3&&r.dry?' · mogelijk droog vanaf '+fmt(r.dry):''));
 row(obs,'IRF Kiruna · camera',measured.optical?'Recent sterk camerasignaal · '+age(measured.optical.alert)+' · '+Math.round(measured.optical.km)+' km':c?E.fresh(c.t,now,15*C.M)?'Geen recente sterke alarmmelding in deze regio':'Laatste meting '+stamp(c.t)+' · niet actueel':'Niet beschikbaar');
 const states={ok:'opgehaald',partial:'gedeeltelijk',error:'niet bereikbaar',stale:'niet actueel'};
 row(obs,'Bronstatus',(evidenceAt?(Date.now()-evidenceAt>40*C.M?'Scan verouderd · ':'Scan ')+age(evidenceAt)+' · ':'')+Object.entries(evidence.sources).map(([k,v])=>({metar:'METAR',radar:'Radar',irf:'IRF'}[k])+': '+states[v]).join(' · '));
 row(ms,'Meteorologisch zicht',w?.vis!=null?num(w.vis/1000,1)+' km':'–');row(ms,'Neerslag',w?.precip!=null?num(w.precip,1)+' mm/uur':'–');
 const sources=$('sources');sources.replaceChildren();
 for(const [key,f] of Object.entries(feeds)){
  const m=meta[key],t=sourceTime(key,now);let st=!m?'Nog niet opgehaald':m.state==='loading'?'Ophalen…':m.state==='error'?'Niet bereikbaar'+(m.fetched?' · vorige data':''):'Opgehaald '+fmt(m.fetched);
  if(m?.state==='stored')st='Opgeslagen '+stamp(m.fetched);if(key==='oval'&&m?.via)st+=' · '+m.via;if(Number.isFinite(t))st+=' · data '+stamp(t);else if(m?.fetched&&m.state!=='loading'&&['regional','rx','hp30','propagated'].includes(key))st+=' · geen actuele bruikbare data';
  row(sources,f.name,st,'sourceRow');
 }
 row(sources,'Open-Meteo · DWD ICON-EPS',ensembleMeta.state==='loading'?'Ophalen…':ensembleMeta.state==='error'?'Niet bereikbaar':C.fresh(ensembleMeta.fetched,now,12*C.H)?'Opgehaald '+stamp(ensembleMeta.fetched):'Niet actueel / ontbreekt','sourceRow');
 row(sources,'Open-Meteo · weer',weatherMeta.state==='loading'?'Ophalen…':weatherMeta.state==='error'?'Niet bereikbaar'+(weatherData?' · vorige data':''):weatherMeta.fetched?(weatherMeta.state==='stored'?'Opgeslagen ':'Opgehaald ')+stamp(weatherMeta.fetched):'Nog niet opgehaald','sourceRow');
 const limited=reduced();
 const activityTimes=[...network.stations.map(r=>r.t),current?.observed,ov?.observed,measured.optical?.alert].filter(Number.isFinite);
 const shortAge=t=>{const minutes=Math.max(0,Math.round((now-t)/C.M));return minutes===0?'zojuist':minutes+' min geleden';};
 const activityAge=activityTimes.length?'Activiteit '+shortAge(Math.max(...activityTimes)):'Geen actuele activiteit';
 const weatherAge=weatherFresh?'weer '+shortAge(weatherMeta.fetched):weatherPlanning?'ouder weer':'geen actueel weer';
 set('status',(!navigator.onLine?(activityTimes.length||weatherPlanning?'Offline · opgeslagen gegevens · ':'Offline · geen actuele gegevens · '):limited?'Beperkte verbinding · ':refreshing?'Ophalen… · ':'')+activityAge+' · '+weatherAge);
 const near=$('nearby');near.replaceChildren();
 const candidates=places.filter(p=>p!==location).map(p=>({p,d:C.dist(location.lat,location.lon,p.lat,p.lon)})).filter(x=>x.d<=300).map(x=>{
 const stored=weatherCache[placeKey(x.p)],usable=C.fresh(stored?.fetched,now,24*C.H);
 const r=usable?stored.rows.filter(r=>r.t>=Math.floor(now/C.H)*C.H&&r.t<now+6*C.H).map(r=>({...r,view:C.viewing(r.cloud,C.sunAltitude(Math.max(now,r.t)+C.H/2,x.p.lat,x.p.lon),r.vis,r.precip)})).sort((a,b)=>(b.view.score??-1)-(a.view.score??-1)||a.t-b.t)[0]:null;
 return {...x,r,stored};
 }).sort((a,b)=>(b.r?.view.score??-1)-(a.r?.view.score??-1)||a.d-b.d).slice(0,4);
 for(const {p,d,r,stored} of candidates){const n=el('button',undefined,'nearPlace');n.type='button';
 const timeAt=new Intl.DateTimeFormat('nl-NL',{timeZone:p.tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 n.append(el('span',p.name+' · '+Math.round(d)+' km hemelsbreed'),el('span',r&&r.view.score!==null?r.view.label+' · '+timeAt.format(r.t)+' · '+age(stored.fetched):'Geen bruikbaar opgeslagen weer'));n.addEventListener('click',()=>{$('place').value=placeKey(p);pref('aura-place',placeKey(p));choose(p);});near.append(n);}
 // A possible alternative is a weather comparison, never a promise of activity or a driving recommendation.
 const localHours=new Map(next24.slice(0,6).map(r=>[r.t,r.view.score]));
 const clearer=weatherFresh&&view.reason!=='daglicht'&&view.score!==null&&view.score<.4?candidates.filter(x=>x.d<=100&&C.fresh(x.stored?.fetched,now,3*C.H)&&x.r?.view.score>=.7&&localHours.get(x.r.t)!=null&&localHours.get(x.r.t)<.4):[];
 const alternative=clearer[0];
 set('placeAlternative',alternative?'Mogelijk beter zicht: '+alternative.p.name+' · '+Math.round(alternative.d)+' km hemelsbreed rond '+new Intl.DateTimeFormat('nl-NL',{timeZone:alternative.p.tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(alternative.r.t)+'. Alleen weer vergeleken.':'');
 $('whereRow').hidden=!showDirection&&!showOverhead&&!alternative;
 if(!candidates.length)near.append(el('p','Geen vaste routeplaats binnen 300 km.','fine'));
 const storedCount=Object.values(weatherCache).filter(x=>C.fresh(x.fetched,now,24*C.H)).length;
 set('routeInfo','Polarsteps via NORD · '+(route.syncedAt?'gesynchroniseerd '+stamp(Date.parse(route.syncedAt)):'opgeslagen reisplan')+(route.missing.length?' · zonder coördinaten: '+route.missing.join(', '):'')+'.');
 set('offlineInfo',(packNote?packNote+' · ':'')+(storageOK?storedCount+' plaatsen met opgeslagen weer (max. 24 uur bruikbaar).':'Opslag niet beschikbaar; offline data niet verzekerd.')+' '+(limited?'Grote modeldownload gepauzeerd. ':'')+'Bij geen internet veroudert de actuele activiteit; open AURA eerst online.');
 renderSocial(now);
 const logs=$('obsList');logs.replaceChildren();
 for(const x of observations.slice(-3).reverse())row(logs,x.kind+' · '+x.place,stamp(x.t),'sourceRow');
 const validation=D.evaluate(observations);
 set('validation',validation.hit+validation.miss+validation.falseAlert+validation.quiet?'Eigen steekproef: '+validation.hit+' oogwaarnemingen met waarschuwing · '+validation.miss+' zonder · '+validation.falseAlert+' waarschuwingen zonder waarneming. '+validation.excluded+' niet beoordeelbaar. Geen gekalibreerde statistiek.':'Nog geen vergelijkbare oogwaarnemingen met actuele score.');
 $('exportObs').disabled=!observations.length&&!snapshots.length;


}
hydrate();
try{const savedRoute=JSON.parse(pref('aura-route-v1')||'null');if(savedRoute?.plan){route=R.locations(savedRoute.plan,legacyPlaces);places=route.places;routeFetched=Number(savedRoute.fetched)||0;}}catch{}
const savedPlace=pref('aura-place');
location=places.find(p=>placeKey(p)===savedPlace)||defaultPlace();
populatePlaces();loadLocal();set('locmeta',num(location.lat,2)+'° N · '+num(location.lon,2)+'° O · '+location.tz.split('/').at(-1));
$('place').addEventListener('change',()=>{const v=$('place').value;if(v==='gps'){$('gps').click();}else{const p=places.find(x=>placeKey(x)===v);if(p){pref('aura-place',v);choose(p);}}});
$('gps').addEventListener('click',()=>{
 if(!navigator.geolocation){set('status','GPS is niet beschikbaar op dit apparaat.');return;}
 $('gps').disabled=true;set('status','Locatie bepalen…');
 navigator.geolocation.getCurrentPosition(p=>{
  const {latitude:lat,longitude:lon}=p.coords;gpsLoc={name:'Mijn locatie',lat,lon,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'};
  $('gps').disabled=false;choose(gpsLoc);populatePlaces();
 },()=>{$('gps').disabled=false;populatePlaces();set('status','Locatie niet beschikbaar. Kies handmatig een plaats.');},{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
});
$('refresh').addEventListener('click',()=>refresh(true));
window.addEventListener('online',()=>{render();refresh();});window.addEventListener('offline',render);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();refresh();}});
setInterval(()=>{if(!document.hidden){render();refresh();}},2*C.M);
$('observe').addEventListener('change',()=>{const kind=$('observe').value;if(!kind)return;observations.push({t:Date.now(),place:location===gpsLoc?'GPS (coördinaten niet bewaard)':location.name,kind,score:$('score').textContent,advice:$('headline').textContent,snapshot:lastSnapshot&&Date.now()-lastSnapshot.t<5*C.M?lastSnapshot:null});observations=observations.slice(-250);$('observe').value='';persist();render();});
$('exportObs').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:5,observations,snapshots,validation:D.evaluate(observations)},null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='aura-waarnemingen.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$('longOutlook').addEventListener('toggle',()=>{if($('longOutlook').open&&navigator.onLine){void fetchFeed('outlook').then(render);void fetchFeed('outlook45').then(render);}});
render();refresh();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
})();
