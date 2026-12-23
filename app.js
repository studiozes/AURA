'use strict';
const C=AuraCore, $=id=>document.getElementById(id);
const places=[
 ['Tromsø',69.6492,18.9553,'Europe/Oslo'],['Alvdal',62.107,10.63,'Europe/Oslo'],['Trondheim',63.43,10.395,'Europe/Oslo'],['Mo i Rana',66.313,14.143,'Europe/Oslo'],['Bodø',67.28,14.405,'Europe/Oslo'],['Reine · Lofoten',67.932,13.089,'Europe/Oslo'],['Henningsvær · Lofoten',68.154,14.204,'Europe/Oslo'],['Svolvær · Lofoten',68.234,14.569,'Europe/Oslo'],['Alta',69.969,23.272,'Europe/Oslo'],['Honningsvåg',70.982,25.97,'Europe/Oslo'],['Noordkaap',71.171,25.784,'Europe/Oslo'],['Kiruna',67.855,20.225,'Europe/Stockholm'],['Abisko',68.35,18.83,'Europe/Stockholm'],['Luleå',65.584,22.154,'Europe/Stockholm'],['Umeå',63.826,20.259,'Europe/Stockholm'],['Gävle',60.675,17.142,'Europe/Stockholm'],['Rovaniemi',66.503,25.73,'Europe/Helsinki'],['Veghel',51.617,5.544,'Europe/Amsterdam']
].map(([name,lat,lon,tz])=>({name,lat,lon,tz}));
const noaa='https://services.swpc.noaa.gov/';
const feeds={
 oval:{name:'NOAA · OVATION',url:noaa+'json/ovation_aurora_latest.json',interval:5*C.M},
 kp:{name:'NOAA · Kp meting',url:noaa+'products/noaa-planetary-k-index.json',interval:10*C.M},
 forecast:{name:'NOAA · Kp verwachting',url:noaa+'products/noaa-planetary-k-index-forecast.json',interval:30*C.M},
 mag:{name:'NOAA · magneetveld',url:noaa+'products/summary/solar-wind-mag-field.json',interval:2*C.M},
 wind:{name:'NOAA · zonnewind',url:noaa+'products/summary/solar-wind-speed.json',interval:2*C.M},
 regional:{name:'FMI · R-index',url:'https://space.fmi.fi/MIRACLE/RWC/data/r_index_latest_en.json',interval:5*C.M},
 outlook:{name:'NOAA · 27 dagen',url:noaa+'text/27-day-outlook.txt',interval:6*C.H,text:true}
};
const data={},meta={};let ovalCache={};let location=places[0],weatherData=null,weatherMeta={},generation=0,refreshing=false,gpsLoc=null,weatherController=null;
function pref(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v);}catch{}}
function fmt(t,options={hour:'2-digit',minute:'2-digit',hourCycle:'h23'}){if(!Number.isFinite(t))return '–';try{return new Intl.DateTimeFormat('nl-NL',{timeZone:location.tz||'UTC',...options}).format(t);}catch{return new Intl.DateTimeFormat('nl-NL',{timeZone:'UTC',...options}).format(t);}}
function stamp(t){return fmt(t,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});}
function age(t){return Number.isFinite(t)?Math.max(0,Math.round((Date.now()-t)/C.M))+' min geleden':'tijd onbekend';}
function num(v,d=0){return Number.isFinite(v)?v.toLocaleString('nl-NL',{minimumFractionDigits:d,maximumFractionDigits:d}):'–';}
function set(id,v){$(id).textContent=v;}
function el(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;}
function row(container,a,b,cls='dataRow'){const n=el('div',undefined,cls);n.append(el('span',a),el('span',b));container.append(n);}
function sourceTime(key,now){
 const raw=data[key];
 if(key==='oval')return C.time(raw?.['Observation Time']);
 if(key==='kp')return C.kp(raw).at(-1)?.t;
 if(key==='forecast')return C.kp(raw).filter(r=>r.kind!=='predicted'&&r.t<=now+3*C.H).at(-1)?.t;
 if(key==='mag'||key==='wind')return C.solar(raw,key).at(-1)?.t;
 if(key==='regional'){return C.regional(raw,location,now)?.t;}
 return null;
}
async function request(url,asText,controller){
 const abort=controller||new AbortController(),timer=setTimeout(()=>abort.abort(),18000);
 try{const res=await fetch(url,{signal:abort.signal,cache:'no-store'});if(!res.ok)throw Error('HTTP '+res.status);return asText?await res.text():await res.json();}finally{clearTimeout(timer);}
}
function valid(key,d){
 if(key==='oval')return Array.isArray(d?.coordinates)&&d.coordinates.length>100&&C.time(d['Observation Time'])!==null;
 if(key==='kp'||key==='forecast')return C.kp(d).length>0;
 if(key==='mag'||key==='wind')return C.solar(d,key).length>0;
 if(key==='regional')return d?.data&&typeof d.data==='object'&&Object.keys(d.data).length>0;
 if(key==='outlook')return C.dailyOutlook(d).length>0;
 return false;
}
async function fetchFeed(key,force){
 const f=feeds[key],last=meta[key]?.attempt;
 if(!force&&last&&Date.now()-last<f.interval)return;
 meta[key]={...meta[key],attempt:Date.now(),state:'loading'};
 try{const d=await request(f.url,f.text);if(!valid(key,d))throw Error('Onverwacht gegevensformaat');data[key]=d;meta[key]={attempt:meta[key].attempt,fetched:Date.now(),state:'ok'};}
 catch(e){meta[key]={...meta[key],state:'error',error:e.message};}
}
async function fetchWeather(force){
 const gen=generation;
 if(!force&&weatherMeta.attempt&&Date.now()-weatherMeta.attempt<15*C.M)return;
 weatherController?.abort();const ctrl=new AbortController();weatherController=ctrl;
 weatherMeta={...weatherMeta,state:'loading',attempt:Date.now()};
 const p=new URLSearchParams({latitude:String(location.lat),longitude:String(location.lon),hourly:'cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,precipitation',forecast_days:'6',timezone:'GMT'});
 try{
  const raw=await request('https://api.open-meteo.com/v1/forecast?'+p,false,ctrl);
  const rows=C.weather(raw);if(!rows.length)throw Error('Onverwacht weerformaat');
  if(gen!==generation)return;
  weatherData=rows;weatherMeta={attempt:weatherMeta.attempt,fetched:Date.now(),state:'ok'};
 }catch(e){if(gen===generation)weatherMeta={...weatherMeta,state:'error',error:e.message};}
}
async function refresh(force=false){
 if(refreshing)return;
 refreshing=true;$('refresh').disabled=true;render();
 // Individual providers are isolated. Slow or blocked sources never hide other results.
 await Promise.allSettled([...Object.keys(feeds).map(async k=>{await fetchFeed(k,force);render();}),fetchWeather(force).then(render)]);
 refreshing=false;$('refresh').disabled=false;render();
}
function choose(next){
 if(!next)return;
 location=next;generation++;weatherData=null;weatherMeta={};weatherController?.abort();
 set('locmeta',num(location.lat,2)+'° N · '+num(location.lon,2)+'° O · '+location.tz.split('/').at(-1));
 render();fetchWeather(true).then(render);
}
function getRows(now, weatherFresh, forecastFresh){
 const first=Math.floor(now/C.H)*C.H;
 const map=new Map((weatherFresh?weatherData:[]).map(r=>[r.t,r]));
 const kps=forecastFresh?C.kp(data.forecast):[];
 return Array.from({length:120},(_,i)=>{
 const t=first+i*C.H,w=map.get(t),sun=C.sunAltitude(t+C.H/2,location.lat,location.lon), view=C.viewing(w?.cloud??null,sun,w?.vis??null,w?.precip??null);
 const k=kps.findLast(r=>r.t<=t&&t-r.t<3*C.H);
 return {t,w,sun,view,k};
 });
}
function render(){
 const now=Date.now(),weatherFresh=!!weatherData&&C.fresh(weatherMeta.fetched,now,3*C.H),
 // Do not display retained forecasts as fresh when a newer fetch failed for hours.
 forecastFresh=C.fresh(meta.forecast?.fetched,now,12*C.H),outlookFresh=C.fresh(meta.outlook?.fetched,now,36*C.H);
 const rows=getRows(now,weatherFresh,forecastFresh),hour=rows[0],next24=rows.slice(0,24);
 const nowSun=C.sunAltitude(now,location.lat,location.lon),w=hour.w,view=C.viewing(w?.cloud??null,nowSun,w?.vis??null,w?.precip??null);
 // Use OVATION within its stated near-term model window only.
 if(ovalCache.raw!==data.oval||ovalCache.loc!==location){ovalCache={raw:data.oval,loc:location,value:C.oval(data.oval,location)};}
 const ov=ovalCache.value,ovFresh=ov&&C.fresh(ov.observed,now,120*C.M)&&Number.isFinite(ov.forecast)&&ov.forecast>=now-30*C.M&&ov.forecast<=now+120*C.M;
 const local=C.regional(data.regional,location,now);
 const kp=C.kp(data.kp).filter(r=>r.t<=now+10*C.M&&C.fresh(r.t,now,6*C.H)).at(-1);
 const latestMag=C.solar(data.mag,'mag').at(-1),latestWind=C.solar(data.wind,'wind').at(-1);
 const mag=C.fresh(latestMag?.t,now,25*C.M)?latestMag:null,wind=C.fresh(latestWind?.t,now,25*C.M)?latestWind:null;
 const assessment=C.nowScore(ov,local,view,now),s=assessment.score;
 set('headline',assessment.title);set('advice',assessment.note);set('confidence',assessment.confidence);set('score',s??'–');
 $('ring').style.setProperty('--angle',36*(s??0)+'deg');$('ring').style.setProperty('--ring',s>=6?'var(--green)':s>=4?'var(--amber)':'var(--poor)');
 const signal=ovFresh?Math.max(ov.overhead,ov.nearby):null;
 set('activity',signal!==null?(signal>=60?'Sterk':signal>=30?'Actief':signal>=10?'Licht':'Laag'):local?.level??'–');
 set('activityNote',ovFresh?'OVATION · '+fmt(ov.forecast):local?'FMI · '+local.id:kp?'Kp '+num(kp.kp,1)+' · globaal':'Geen actuele bron');
 set('cloud',w?.cloud!=null?num(w.cloud)+'%':'–');set('cloudNote',w?.cloud!=null?(w.cloud<25?'Overwegend helder':w.cloud<65?'Deels bewolkt':'Veel bewolking'):'Geen weerdata');
 set('trend',mag?(mag.bz<=-5?'Gunstig':mag.bz<0?'Zuidwaarts':mag.bz>0?'Noordwaarts':'Neutraal'):'–');
 set('trendNote',(mag?'Bz '+num(mag.bz,1)+' nT':'Bz –')+(wind?' · '+num(wind.speed)+' km/s':''));
 const window=C.bestWindow(next24);
 set('window',window?fmt(Math.max(now,window.start))+' – '+fmt(window.end):'Geen duidelijk venster');
 set('windowBadge',window?window.mean>=.7?'Goed zicht':'Redelijk zicht':'–');
 set('windowNote',window?fmt(window.start,{weekday:'long',day:'numeric',month:'short'})+' · '+Math.round((window.end-Math.max(window.start,now))/C.M/60*10)/10+' uur · activiteit onzeker':weatherFresh?'Geen voldoende helder en donker tijdvak in de komende 24 uur.':'Weerdata ontbreekt.');
 const timeline=$('timeline');timeline.replaceChildren();
 for(const r of next24.filter((_,i)=>i%2===0)){
  const score=r.view.score,cls=score===null||score===0?'light':score>=.7?'good':score>=.4?'fair':'poor';
  const n=el('div',undefined,'hour');n.setAttribute('aria-label',fmt(r.t)+': '+r.view.label+(r.w?.cloud!=null?', '+r.w.cloud+' procent bewolking':''));
  n.title=fmt(r.t)+' · '+r.view.label+(r.w?.cloud!=null?' · '+r.w.cloud+'% bewolking':'');
  const bar=el('div',undefined,'bar'),fill=el('div',undefined,'fill '+cls);fill.style.setProperty('--height',score===null?'12%':Math.max(8,score*100)+'%');bar.append(fill);n.append(bar,el('span',fmt(r.t,{hour:'2-digit',hourCycle:'h23'})));timeline.append(n);
 }
 const days=$('days');days.replaceChildren();let header=el('div',undefined,'day');header.append(el('span','Dag / nacht'),el('span','Beste zicht'),el('span','Kp max*'));days.append(header);
 const groups=new Map();
 for(const r of rows){const key=fmt(r.t,{weekday:'short',day:'numeric',month:'short'});if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 for(const [name,items] of [...groups].slice(0,5)){
  const dark=items.filter(r=>r.sun<=-6&&r.view.score!==null),best=dark.sort((a,b)=>b.view.score-a.view.score)[0];
  const k=items.map(r=>r.k?.kp).filter(Number.isFinite),n=el('div',undefined,'day');
  n.append(el('b',name),el('span',best?best.view.label+ ' · '+fmt(best.t,{hour:'2-digit',hourCycle:'h23'})+'u':'–'),el('span',k.length?num(Math.max(...k),1):'–'));days.append(n);
 }
 const caption=el('p','* Maximum van beschikbare 3-uurswaarden voor die lokale dag.','fine');days.append(caption);
 const outlook=$('outlook');outlook.replaceChildren();const arr=outlookFresh?C.dailyOutlook(data.outlook).filter(r=>r.t>=Math.floor(now/86400000)*86400000):[];
 if(arr.length){const grid=el('div',undefined,'outlookGrid');for(const r of arr){const n=el('div');n.append(el('span',new Intl.DateTimeFormat('nl-NL',{day:'numeric',month:'short',timeZone:'UTC'}).format(r.t)),el('strong',num(r.kp)));grid.append(n);}outlook.append(grid);}else outlook.append(el('p','Geen actuele 27-daagse verwachting.','small'));
 const ms=$('measurements');ms.replaceChildren();
 row(ms,'Aurora-ovaal model',ovFresh?'boven locatie '+ov.overhead+' / 100 · omgeving '+ov.nearby+' / 100':'Niet actueel / ontbreekt');
 row(ms,'Model geldig rond',ovFresh?stamp(ov.forecast):'–');
 row(ms,'FMI · R-index',local?local.name+' · '+Math.round(local.d)+' km · '+num(local.v,1):'Geen actueel station binnen 450 km');
 row(ms,'Kp globaal',kp?num(kp.kp,1)+' · '+stamp(kp.t):'–');
 row(ms,'Bz / Bt',mag?num(mag.bz,1)+' / '+num(mag.bt,1)+' nT · '+age(mag.t):'–');
 row(ms,'Zonnewindsnelheid',wind?num(wind.speed)+' km/s · '+age(wind.t):'–');
 row(ms,'Indicatieve reistijd zonnewind',wind?'~ '+Math.round(1500000/wind.speed/60)+' min vanaf L1':'–');
 row(ms,'Zonshoogte',num(nowSun,1)+'° · '+(nowSun<=-12?'Donker':nowSun<=-6?'Schemering':'Te licht'));
 row(ms,'Lage / middel / hoge wolken',w?[w.low,w.mid,w.high].map(v=>v===null?'–':num(v)+'%').join(' / '):'–');
 row(ms,'Meteorologisch zicht',w?.vis!=null?num(w.vis/1000,1)+' km':'–');row(ms,'Neerslag',w?.precip!=null?num(w.precip,1)+' mm/uur':'–');
 const sources=$('sources');sources.replaceChildren();
 for(const [key,f] of Object.entries(feeds)){
  const m=meta[key],t=sourceTime(key,now);let st=!m?'Nog niet opgehaald':m.state==='loading'?'Ophalen…':m.state==='error'?'Niet bereikbaar'+(m.fetched?' · vorige data':''):'Opgehaald '+fmt(m.fetched);
  if(Number.isFinite(t))st+=' · data '+stamp(t);
  row(sources,f.name,st,'sourceRow');
 }
 row(sources,'Open-Meteo · weer',weatherMeta.state==='loading'?'Ophalen…':weatherMeta.state==='error'?'Niet bereikbaar'+(weatherData?' · vorige data':''):weatherMeta.fetched?'Opgehaald '+fmt(weatherMeta.fetched):'Nog niet opgehaald','sourceRow');
 const current=Object.values(meta).filter(x=>x.state==='ok').length+(weatherMeta.state==='ok'?1:0),total=Object.keys(feeds).length+1;
 set('status',(!navigator.onLine?'Offline · geen nieuwe data':refreshing?'Bronnen ophalen…':current+'/'+total+' bronnen bereikt')+' · '+fmt(now)+' lokaal');
 if(!weatherFresh&&navigator.onLine&&weatherMeta.state==='error')set('status',current+'/'+total+' bronnen bereikt · weergegevens ontbreken');
}
places.forEach((p,i)=>{const o=el('option',p.name);o.value=String(i);$('place').append(o);});
const saved=Number(pref('aura-place'));if(Number.isInteger(saved)&&places[saved]){$('place').value=String(saved);location=places[saved];}
set('locmeta',num(location.lat,2)+'° N · '+num(location.lon,2)+'° O · '+location.tz.split('/').at(-1));
$('place').addEventListener('change',()=>{const v=$('place').value;if(v==='gps')choose(gpsLoc);else{pref('aura-place',v);choose(places[Number(v)]);}});
$('gps').addEventListener('click',()=>{
 if(!navigator.geolocation){set('status','GPS is niet beschikbaar op dit apparaat.');return;}
 $('gps').disabled=true;set('status','Locatie bepalen…');
 navigator.geolocation.getCurrentPosition(p=>{
  const {latitude:lat,longitude:lon}=p.coords;gpsLoc={name:'Mijn locatie',lat,lon,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'};
  if(![...$('place').options].some(o=>o.value==='gps')){const o=el('option','Mijn locatie');o.value='gps';$('place').append(o);}
  $('place').value='gps';$('gps').disabled=false;choose(gpsLoc);
 },()=>{$('gps').disabled=false;set('status','Locatie niet beschikbaar. Kies handmatig een plaats.');},{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
});
const themed=pref('aura-theme');if(['dark','light'].includes(themed))document.documentElement.dataset.theme=themed;
$('theme').addEventListener('click',()=>{const current=document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');const next=current==='dark'?'light':'dark';document.documentElement.dataset.theme=next;pref('aura-theme',next);});
$('refresh').addEventListener('click',()=>refresh(true));
window.addEventListener('online',()=>refresh(true));window.addEventListener('offline',render);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();refresh();}});
setInterval(()=>{if(!document.hidden){render();refresh();}},2*C.M);
render();refresh();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
