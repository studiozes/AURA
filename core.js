/* AURA: observational and forecast helpers, independent of the UI. */
(function(root) {
'use strict';
const H = 3600000, M = 60000, rad = Math.PI/180;
const number = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
const range = (v, min, max) => {const n = number(v); return n !== null && n >= min && n <= max ? n : null;};
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
function time(v) {
  if(typeof v === 'number') return Number.isFinite(v) ? v : null;
  if(typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim().replace(' ','T');
  const t = Date.parse(/(?:Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : s+'Z');
  return Number.isFinite(t) ? t : null;
}
function fresh(t, now, max) {return Number.isFinite(t) && t <= now+10*M && now-t <= max;}
function records(raw) {
 if(!Array.isArray(raw)) return [];
 if(!Array.isArray(raw[0])) return raw.filter(x=>x && typeof x==='object');
 return raw.slice(1).map(row=>Object.fromEntries(raw[0].map((k,i)=>[k,row[i]])));
}
function kp(raw) {
 return records(raw).map(r=>({t:time(r.time_tag),kp:range(r.kp??r.Kp,0,9),kind:String(r.observed??'').toLowerCase()})).filter(r=>r.t!==null&&r.kp!==null).sort((a,b)=>a.t-b.t);
}
function solar(raw,kind) {
 const rows=records(raw).filter(r=>r.active===undefined||r.active===true||r.active===1||String(r.active).toLowerCase()==='true'||String(r.active)==='1');
 return rows.map(r=>({t:time(r.time_tag),source:r.source||null,bz:range(r.bz_gsm,-300,300),bt:range(r.bt,0,300),speed:range(r.proton_speed??r.speed,100,3000),density:range(r.proton_density??r.density,0,1000)}))
 .filter(r=>r.t!==null&&(kind==='mag'?r.bz!==null:r.speed!==null)).sort((a,b)=>a.t-b.t);
}
function dist(lat,lon,b,c) {
 const h=Math.sin((b-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(b*rad)*Math.sin((c-lon)*rad/2)**2;
 return 6371*2*Math.asin(Math.sqrt(clamp(h,0,1)));
}
function bearing(lat,lon,b,c){
 const d=(c-lon)*rad, a=lat*rad, z=b*rad;
 return (Math.atan2(Math.sin(d)*Math.cos(z),Math.cos(a)*Math.sin(z)-Math.sin(a)*Math.cos(z)*Math.cos(d))/rad+360)%360;
}
function elevation(d,h=110){const q=d/6371;return Math.atan2((6371+h)*Math.cos(q)-6371,(6371+h)*Math.sin(q))/rad;}
function compactOval(raw){
 if(!Array.isArray(raw?.coordinates)||raw.coordinates.length<100)return null;
 const coordinates=raw.coordinates.flatMap(r=>{
 if(!Array.isArray(r)||r.length<3)return [];
 const lon=range(r[0],-180,360),lat=range(r[1],-90,90),v=range(r[2],0,100);
 if(lon===null||lat===null||v===null)return [];
 const l=(lon+540)%360-180;
 return lat>=35&&l>=-30&&l<=70?[[l,lat,v]]:[];
 });
 return coordinates.length>100?{coordinates,'Observation Time':raw['Observation Time'],'Forecast Time':raw['Forecast Time']}:null;
}
function oval(raw,loc) {
 if(!raw?.coordinates?.length)return null;
 let nearest=Infinity,overhead=null,strongest=0,nearbyDistance=null,direction=null,angle=null;
 for(const r of raw.coordinates){
 if(!Array.isArray(r))continue;
 const lon=range(r[0],-180,360),lat=range(r[1],-90,90),v=range(r[2],0,100);
 if(lon===null||lat===null||v===null)continue;
 const d=dist(loc.lat,loc.lon,lat,lon);
 if(d<nearest){nearest=d;overhead=v;}
 const e=elevation(d);
 if(d<=850&&e>=3){const weighted=v*Math.min(1,Math.max(0,(e-2)/35));if(weighted>strongest){strongest=weighted;nearbyDistance=d;direction=bearing(loc.lat,loc.lon,lat,lon);angle=e;}}
 }
 if(nearest>150||overhead===null)return null;
 return {overhead,nearby:Math.round(strongest),nearbyDistance,direction,angle,forecast:time(raw['Forecast Time']),observed:time(raw['Observation Time'])};
}
function ovalFresh(ov,now){return !!(ov&&fresh(ov.observed,now,100*M)&&Number.isFinite(ov.forecast)&&ov.forecast>=now-15*M&&ov.forecast<=now+120*M&&ov.forecast>=ov.observed-5*M);}
// Centered dipole WMM2025 (NOAA NCEI). Approximation, not AACGM.
function magneticLat(lat,lon){return 90-dist(lat,lon,80.85,-72.76)/6371/rad;}
function stationSamples(raw){
 return Object.entries(raw?.data||{}).flatMap(([id,r])=>{
 if(!r||typeof r!=='object')return [];
 const lat=range(r['Geographic latitude'],-90,90),lon=range(r['Geographic longitude'],-180,360);
 if(lat===null||lon===null)return [];
 return [{id,name:r.Station||id,lat,lon,t:time(r.Time),v:number(r['R-index']),lo:number(r['Limit value lower']),hi:number(r['Limit value higher'])}];
 });
}
function stations(raw,loc) {
 return stationSamples(raw).map(r=>({...r,d:dist(loc.lat,loc.lon,r.lat,r.lon),delta:Math.abs(magneticLat(loc.lat,loc.lon)-magneticLat(r.lat,r.lon))})).filter(r=>r.d<=450&&r.delta<=3).sort((a,b)=>a.d-b.d);
}
function regional(raw,loc,now) {
 return stations(raw,loc).filter(r=>r.v!==null&&r.v>=0&&r.lo>0&&r.hi>r.lo&&fresh(r.t,now,30*M)).map(r=>({...r,level:r.v>=r.hi?'Sterk':r.v>=r.lo?'Actief':'Rustig'}))[0]??null;
}
function mergeRegional(history,raw,now){
 const by=new Map();
 for(const r of [...(history||[]),...stationSamples(raw)]){
  if(r.v!==null&&r.v>=0&&r.lo>0&&r.hi>r.lo&&fresh(r.t,now,90*M))by.set(r.id+'@'+r.t,r);
 }
 return [...by.values()].sort((a,b)=>a.t-b.t).slice(-600);
}
function regionalNetwork(raw,history,loc,now){
 const mlat=magneticLat(loc.lat,loc.lon);
 const stations=stationSamples(raw).map(r=>({...r,d:dist(loc.lat,loc.lon,r.lat,r.lon),delta:Math.abs(mlat-magneticLat(r.lat,r.lon))}))
 .filter(r=>r.v!==null&&r.v>=0&&r.lo>0&&r.hi>r.lo&&fresh(r.t,now,15*M)&&r.t<=now+M&&r.d<=650&&r.delta<=3)
 .map(r=>{
  const series=[...new Map((history||[]).filter(x=>x.id===r.id&&x.t<=r.t&&x.t>=r.t-30*M&&x.lo>0&&x.hi>0&&Number.isFinite(x.v)).map(x=>[x.t,x])).values()].sort((a,b)=>a.t-b.t);
  const recent=series.slice(-5),start=recent[0],end=recent.at(-1),ratio=r.v/r.lo;
  const rising=recent.length>=3&&end.t===r.t&&end.t-start.t>=10*M&&recent.every((x,i)=>!i||x.t-recent[i-1].t<=10*M)&&ratio>=1&&ratio-start.v/start.lo>=.6&&ratio>=1.5*start.v/start.lo;
  return {...r,ratio,rising,level:r.v>=r.hi?'Sterk':r.v>=r.lo?'Actief':'Rustig',local:r.d<=200&&r.delta<=2.5};
 }).sort((a,b)=>a.d+70*a.delta-b.d-70*b.delta);
 const close=stations.filter(r=>r.local),active=stations.filter(r=>r.v>=r.lo),strong=stations.filter(r=>r.v>=r.hi),rising=stations.filter(r=>r.rising);
 // Prefer a strong nearby station over a closer quiet one. Remote stations never create a local score.
 const local=close.find(r=>r.level==='Sterk')||close.find(r=>r.level==='Actief')||close[0]||null;
 const corroborated=active.length>=2&&strong.length>=1;
 const increase=rising.some(r=>r.local)||rising.length>=2;
 return {stations,local,mlat,active:active.length,strong:strong.length,rising:rising.length,corroborated,remoteStrong:strong.some(r=>!r.local&&r.d<=450&&r.delta<=1.5),increase,discord:close.some(r=>r.level==='Sterk')&&close.some(r=>r.level==='Rustig')};
}
function assess(ov,network,view,now,loc){
 const local=network?.local||null, context=network?.stations?.[0]||null;
 const result=nowScore(ov,local||(context?{...context,d:Math.max(201,context.d)}:null),view,now,loc);
 if(result.title==='Ga nu kijken'&&network?.discord)return {...result,confidence:'Regionale stations verschillen',note:'Een nabij station is sterk actief. Andere stations zijn rustig; controleer de hemel direct.'};
 const remote=(network?.corroborated||network?.remoteStrong)&&local?.level!=='Sterk',rapid=network?.increase;
 if(view.reason!=='daglicht'&&(remote||rapid)&&result.title!=='Ga nu kijken'){
  const note=rapid?'Meerdere of nabije magnetische metingen nemen snel toe.':network?.corroborated?'Meerdere regionale stations zijn actief; geen lokale zichtbevestiging.':'Een station op vergelijkbare magnetische breedte is sterk actief; geen lokale zichtbevestiging.';
  if(view.score===null)return {...result,score:null,title:'Wees alert · controleer de hemel',note,confidence:'Regionaal signaal'};
  if(view.score>=.28)return {...result,title:'Kijk even buiten',note:note+' Kijk bij een heldere opening.',confidence:'Regionaal vroegsignaal'};
  return {...result,title:'Zoek een heldere opening',note:note+' Bewolking beperkt het zicht.',confidence:'Regionaal vroegsignaal'};
 }
 return result;
}
function ensemble(raw){
 const h=raw?.hourly;if(!Array.isArray(h?.time))return [];
 // A single model: control member + numbered perturbed members. Never count means as members.
 const keys=Object.keys(h).filter(k=>/^cloud_cover(?:_member\d+)?$/.test(k)&&Array.isArray(h[k]));
 if(keys.length<10)return [];
 const quantile=(a,p)=>a[Math.round((a.length-1)*p)];
 return h.time.flatMap((v,i)=>{
 const t=time(v),values=keys.map(k=>range(h[k][i],0,100)).filter(x=>x!==null).sort((a,b)=>a-b);
 if(t===null||values.length<10||values.length<keys.length*.7)return [];
 return [{t,n:values.length,clear:values.filter(x=>x<=35).length,median:quantile(values,.5),low:quantile(values,.1),high:quantile(values,.9)}];
 });
}
function ensembleLabel(e){
 if(!e||!e.n)return null;
 const share=e.clear/e.n;
 return {share,label:share>=.75?'Veel heldere scenario’s':share>=.25?'Wolken onzeker':'Weinig heldere scenario’s'};
}
function windowConfidence(window,rows){
 if(!window)return null;
 const relevant=rows.filter(r=>r.t>=window.start&&r.t<window.end&&r.ensemble);
 if(!relevant.length)return null;
 const share=relevant.reduce((a,r)=>a+r.ensemble.clear/r.ensemble.n,0)/relevant.length;
 const full=relevant.length===Math.round((window.end-window.start)/H);
 return {share,label:!full?'Deels bekend':share>=.75?'Veel heldere scenario’s':share>=.25?'Wolken onzeker':'Weinig heldere scenario’s'};
}
function alternativeWindow(rows){
 const valid=rows.filter(r=>r.sun<=-6&&r.ensemble&&r.ensemble.clear/r.ensemble.n>=.35&&r.view.score!==null&&r.view.score<.4);
 return valid.sort((a,b)=>b.ensemble.clear/b.ensemble.n-a.ensemble.clear/a.ensemble.n||a.t-b.t)[0]??null;
}
function watchSignal(assessment,network,view,upcoming,solar,now){
 if(view.reason==='daglicht')return {tier:0,title:'Wacht op duisternis',note:'Controleer de nachtverwachting.'};
 if(assessment.title==='Ga nu kijken')return {tier:2,title:'Ga nu kijken',note:assessment.note};
 if(assessment.title==='Sterk signaal · controleer de hemel'||assessment.title==='Kijk even buiten'&&(network?.corroborated||network?.remoteStrong||network?.increase)||network?.local?.level==='Sterk')return {tier:1,title:'Wees alert',note:assessment.note};
 if(view.score!==null&&view.score>=.28&&upcoming?.score>=6)return {tier:1,title:'Kansrijk modelvenster',note:'Modelindicatie voor het aangegeven tijdstip, geen zichtmelding.'};
 if(solar?.arrival>now&&solar.avg!==null&&solar.avg<=-4&&solar.trend?.label==='Aanhoudend zuid'&&view.score!==null&&view.score>=.28)return {tier:1,title:'Mogelijk gunstige zonnewind',note:'Aanhoudend zuidwaartse Bz; geen voorspeld aanvangstijdstip.'};
 return {tier:0,title:'Volg de ontwikkeling',note:'Een rustig signaal sluit noorderlicht niet uit.'};
}
function evaluateObservations(logs){
 const result={hit:0,miss:0,falseAlert:0,quiet:0,excluded:0};
 for(const r of logs||[]){
  const pos=r.kind==='Met het oog gezien',neg=r.kind==='Niet gezien, hemel helder';
  const assessed=Number.isFinite(r.snapshot?.score)||r.snapshot?.tier>=1&&r.snapshot?.stations?.length>0;
  if(!assessed||r.snapshot?.sun>-6||(!pos&&!neg)){result.excluded++;continue;}
  const alert=r.snapshot.tier>=1;
  if(pos)result[alert?'hit':'miss']++;else result[alert?'falseAlert':'quiet']++;
 }
 return result;
}
function rememberOval(history,raw,now){
 const models=[...(history||[]),raw].filter(r=>r?.coordinates?.length&&fresh(time(r['Observation Time']),now,100*M)&&Number.isFinite(time(r['Forecast Time'])));
 const unique=new Map(models.map(r=>[time(r['Forecast Time']),r]));
 return [...unique.values()].sort((a,b)=>time(a['Forecast Time'])-time(b['Forecast Time'])).slice(-8);
}
function selectOval(history,loc,now){
 const models=(history||[]).map(r=>oval(r,loc)).filter(r=>ovalFresh(r,now));
 return {current:models.filter(r=>Math.abs(r.forecast-now)<=15*M).sort((a,b)=>Math.abs(a.forecast-now)-Math.abs(b.forecast-now))[0]??null,
 next:models.filter(r=>r.forecast>now+5*M).sort((a,b)=>b.observed-a.observed||b.forecast-a.forecast)[0]??null};
}
// Low-precision solar altitude, sufficient for twilight categories.
function sunAltitude(t,lat,lon) {
 const d=t/86400000-10957.5, g=(357.529+0.98560028*d)*rad, q=280.459+0.98564736*d,
 L=(q+1.915*Math.sin(g)+0.020*Math.sin(2*g))*rad, e=(23.439-0.00000036*d)*rad,
 ra=Math.atan2(Math.cos(e)*Math.sin(L),Math.cos(L)),dec=Math.asin(Math.sin(e)*Math.sin(L)),
 h=(280.46061837+360.98564736629*d+lon)*rad-ra;
 return Math.asin(Math.sin(lat*rad)*Math.sin(dec)+Math.cos(lat*rad)*Math.cos(dec)*Math.cos(h))/rad;
}
function weather(raw) {
 const a=raw?.hourly;if(!Array.isArray(a?.time))return [];
 return a.time.map((t,i)=>({t:time(t),cloud:range(a.cloud_cover?.[i],0,100),low:range(a.cloud_cover_low?.[i],0,100),high:range(a.cloud_cover_high?.[i],0,100),mid:range(a.cloud_cover_mid?.[i],0,100),precip:range(a.precipitation?.[i],0,1000),vis:range(a.visibility?.[i],0,1000000)})).filter(r=>r.t!==null);
}
function viewing(cloud,sun,vis,precip) {
 if(sun>-6)return {score:0,label:'Te licht',reason:'daglicht'};
 if(cloud===null)return {score:null,label:'Onbekend',reason:'geen wolkendata'};
 const dark=sun<=-12?1:0.6+(Math.abs(sun)-6)/15;
 let score=(1-cloud/100)**0.8*dark;
 if(vis!==null&&vis<5000)score*=Math.max(.15,vis/5000);
 if(precip!==null&&precip>0.3)score*=0.75;
 return {score,label:score>=.7?'Goed':score>=.4?'Redelijk':score>=.15?'Beperkt':'Slecht',reason:'kijkomstandigheden'};
}
// A station detects magnetic disturbance, not visible aurora. Distance limits its use.
function nowScore(ov,local,view,now,loc){
 if(view.reason==='daglicht')return {score:1,title:'Te licht',note:'Wacht op de duisternis.',confidence:'Zonshoogte'};
 const usable=ovalFresh(ov,now)&&Math.abs(ov.forecast-now)<=15*M;
 const near=local&&local.d<=200&&(local.t===undefined||fresh(local.t,now,15*M))?local:null;
 const model=usable?Math.max(ov.overhead,ov.nearby)/100:null;
 const strong=near&&near.v>=near.hi, active=near&&near.v>=near.lo;
 const divergent=model!==null&&near&&((strong&&model<.25)||(!active&&model>.65));
 const confidence=divergent?'Signalen spreken elkaar tegen':near&&usable?'Model en regionale meting':near?'Regionale meting, geen zichtmelding':usable?'Modelindicatie':'Geen actuele lokale indicatie';
 if(view.score===null)return {score:null,title:strong?'Sterk signaal · controleer de hemel':'Zicht onbekend',note:strong?'Regionale verstoring is sterk. Kijk direct of er een heldere opening is.':'Actueel lokaal weer ontbreekt. Controleer zelf de hemel.',confidence};
 if(strong&&view.score>=.28)return {score:view.score>=.7?8:view.score>=.45?7:6,title:'Ga nu kijken',note:(divergent?'Regionale meting sterk, model rustig. ':'Sterke regionale magnetische verstoring. ')+'Ook bij lage Kp: kijk met het oog als er heldere hemel is.',confidence};
 if(!usable&&!near)return {score:null,title:'Activiteit onbekend',note:local&&local.v>=local.lo?'Een verder gelegen station is actief. Kijk even bij helder zicht; niet lokaal bevestigd.':loc?.lat>=65&&view.score>=.4?'Je bent in het hoge noorden. Kijk bij heldere hemel regelmatig zelf; live activiteit ontbreekt.':'Controleer de hemel en korte verwachting; live activiteit ontbreekt.',confidence};
 const localSignal=near?(active?.55:.12):null;
 const signal=model===null?localSignal:localSignal===null?model:Math.max(model,.7*model+.3*localSignal);
 const score=clamp(Math.round(1+8*signal*view.score),1,model===null?6:near?9:7);
 return {score,title:view.score<.2?'Zoek een heldere plek':score>=7?'Ga nu kijken':score>=5||active?'Kijk regelmatig':score>=3||loc?.lat>=65&&view.score>=.4?'Kijk even buiten':'Beperkte indicatie',note:divergent?'Model en regionale meting verschillen. Kijk zelf.':view.score<.35?'Bewolking of zicht beperkt de waarneming.':'Ook bij lage activiteit kan plotseling aurora verschijnen.',confidence};
}
function nextScore(ov,view,now){
 if(!ovalFresh(ov,now)||ov.forecast<=now+5*M)return null;
 const signal=Math.max(ov.overhead,ov.nearby);
 return {signal,t:ov.forecast,score:view.score===null?null:clamp(Math.round(1+8*signal/100*view.score),1,8),label:signal>=55?'Sterke modelindicatie':signal>=25?'Verhoogde modelindicatie':signal>=8?'Lichte modelindicatie':'Lage modelindicatie'};
}
function mergeSolar(old,raw,kind,now){
 const by=new Map((old||[]).filter(r=>r.t>=now-3*H).map(r=>[r.t,r]));
 for(const r of solar(raw,kind))if(r.t>=now-3*H&&r.t<=now+5*M)by.set(r.t,r);
 return [...by.values()].sort((a,b)=>a.t-b.t).slice(-180);
}
function solarTrend(rows,now){
 const recent=(rows||[]).filter(r=>r.t>=now-35*M&&r.t<=now+5*M&&Number.isFinite(r.bz));
 if(recent.length<3||recent.at(-1).t-recent[0].t<10*M||!fresh(recent.at(-1).t,now,15*M)||recent.some((r,i)=>i&&r.t-recent[i-1].t>15*M))return null;
 const south=recent.filter(r=>r.bz<0).length/recent.length;
 return {label:south>=.8?'Aanhoudend zuid':south<=.2?'Aanhoudend noord':'Wisselend',n:recent.length,minutes:Math.round((recent.at(-1).t-recent[0].t)/M)};
}
function rx(raw,local,now){
 if(!local)return null;
 const r=raw?.data?.[local.id];if(!r)return null;
 const t=time(r.time),v=range(r.RX?.value,0,100000),min=range(r.RXmin?.value??r.RXmin,0,100000),max=range(r.RXmax?.value??r.RXmax,0,100000);
 if(!fresh(t,now,60*M)||min===null||max===null||min>max)return null;
 return {t,v,min,max,id:local.id,d:local.d,level:r.RX?.['activity level']??null};
}
function propagated(raw,now){
 return records(raw).map(r=>({t:time(r.time_tag),arrival:time(r.propagated_time_tag),bz:range(r.bz,-300,300),by:range(r.by,-300,300),bt:range(r.bt,0,300),speed:range(r.speed,100,3000),density:range(r.density,0,1000)}))
 .filter(r=>r.t!==null&&r.arrival!==null&&r.arrival>=r.t&&r.arrival<=r.t+2*H&&fresh(r.t,now,90*M)&&(r.bz!==null||r.speed!==null)).sort((a,b)=>a.t-b.t);
}
function solarDetails(rows,now){
 const recent=[...new Map((rows||[]).filter(r=>fresh(r.t,now,30*M)).map(r=>[r.t,r])).values()].sort((a,b)=>a.t-b.t);
 const mag=recent.filter(r=>r.bz!==null&&Number.isFinite(r.bz)).at(-1),wind=recent.filter(r=>Number.isFinite(r.speed)).at(-1);
 const interval=recent.filter(r=>r.t>=now-20*M&&Number.isFinite(r.bz));
 const trend=solarTrend(recent,now);
 const avg=interval.length>=5&&interval.at(-1).t-interval[0].t>=10*M&&fresh(interval.at(-1).t,now,15*M)&&interval.every((r,i)=>!i||r.t-interval[i-1].t<=5*M)?interval.reduce((s,r)=>s+r.bz,0)/interval.length:null;
 const p=recent.filter(r=>Number.isFinite(r.speed)&&Number.isFinite(r.density)).at(-1);
 const arrival=mag&&fresh(mag.t,now,15*M)&&mag.arrival>now&&mag.arrival<=now+2*H?mag.arrival:null;
 return {mag,wind,trend,avg,arrival,pressure:p?1.6726e-6*p.density*p.speed**2:null,density:p?.density??null};
}
function hp30(raw,now){
 if(!Array.isArray(raw?.datetime)||!Array.isArray(raw?.Hp30))return [];
 return raw.datetime.map((v,i)=>({t:time(v),hp:range(raw.Hp30[i],0,30),status:String(raw.status?.[i]??'')})).filter(r=>r.t!==null&&r.hp!==null&&r.t+30*M<=now&&fresh(r.t,now,3*H)).sort((a,b)=>a.t-b.t);
}
function nightKey(t,tz,upcoming=false){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(t);
 const f=Object.fromEntries(parts.map(p=>[p.type,p.value]));
 return new Date(Date.UTC(+f.year,+f.month-1,+f.day-(!upcoming&&+f.hour<12?1:0))).toISOString().slice(0,10);
}
// Low precision astronomical moon position, for orientation only.
function moon(t,lat,lon){
 const d=t/86400000-10956, N=(125.1228-.0529538083*d)*rad,i=5.1454*rad,w=(318.0634+.1643573223*d)*rad,M=(115.3654+13.0649929509*d)*rad,e=.0549;
 const E=M+e*Math.sin(M)*(1+e*Math.cos(M)),v=Math.atan2(Math.sqrt(1-e*e)*Math.sin(E),Math.cos(E)-e);
 const x=Math.cos(N)*Math.cos(v+w)-Math.sin(N)*Math.sin(v+w)*Math.cos(i),y=Math.sin(N)*Math.cos(v+w)+Math.cos(N)*Math.sin(v+w)*Math.cos(i),z=Math.sin(v+w)*Math.sin(i);
 const ob=23.4393*rad,ra=Math.atan2(y*Math.cos(ob)-z*Math.sin(ob),x),dec=Math.asin(y*Math.sin(ob)+z*Math.cos(ob)),h=(280.46061837+360.98564736629*(t/86400000-10957.5)+lon)*rad-ra;
 const alt=Math.asin(Math.sin(lat*rad)*Math.sin(dec)+Math.cos(lat*rad)*Math.cos(dec)*Math.cos(h))/rad;
 const sunL=(280.460+0.9856474*(t/86400000-10957.5))*rad;
 const pct=Math.round(50*(1-Math.cos(Math.atan2(y,x)-sunL)));
 return {alt,pct};
}
function bestWindow(rows) {
 let best=null,run=[];
 const close=()=>{if(run.length){const mean=run.reduce((s,x)=>s+x.view.score,0)/run.length;const ens=run.filter(r=>r.ensemble);const agreement=ens.length===run.length?ens.reduce((sum,r)=>sum+r.ensemble.clear/r.ensemble.n,0)/ens.length:null;const merit=mean+Math.min(run.length,4)*.04+(agreement===null?0:.18*(agreement-.5));if(!best||merit>best.merit)best={start:run[0].t,end:run.at(-1).t+H,mean,merit};}run=[];};
 for(const r of rows){if(r.view.score!==null&&r.view.score>=.4){if(run.length&&r.t-run.at(-1).t!==H)close();run.push(r);}else close();}
 close();return best;
}
function dailyOutlook(raw) {
 return String(raw??'').split(/\r?\n/).flatMap(line=>{
 const m=line.match(/^\s*(\d{4})\s+([A-Za-z]{3})\s+(\d{1,2})\s+\d+\s+\d+\s+(\d+(?:\.\d+)?)\s*$/);
 if(!m)return [];const t=Date.parse(m[1]+' '+m[2]+' '+m[3]+' UTC'),k=range(m[4],0,9);return Number.isFinite(t)&&k!==null?[{t,kp:k}]:[];
 });
}
const api={H,M,number,range,time,fresh,kp,solar,dist,bearing,elevation,compactOval,oval,ovalFresh,regional,stations,magneticLat,mergeRegional,regionalNetwork,assess,ensemble,ensembleLabel,windowConfidence,alternativeWindow,watchSignal,evaluateObservations,rememberOval,selectOval,sunAltitude,weather,viewing,nowScore,nextScore,mergeSolar,solarTrend,solarDetails,propagated,hp30,nightKey,rx,moon,bestWindow,dailyOutlook};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraCore=api;
})(globalThis);
