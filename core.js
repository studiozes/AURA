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
function regional(raw,loc,now) {
 const data=raw?.data;
 if(!data||typeof data!=='object') return null;
 return Object.entries(data).map(([id,r])=>{
 if(!r||typeof r!=='object')return null;
 const lat=range(r['Geographic latitude'],-90,90),lon=range(r['Geographic longitude'],-180,360),v=number(r['R-index']),t=time(r.Time),lo=number(r['Limit value lower']),hi=number(r['Limit value higher']);
 if(lat===null||lon===null||v===null||v<0||lo===null||hi===null||lo<=0||hi<=lo||!fresh(t,now,30*M))return null;
 const d=dist(loc.lat,loc.lon,lat,lon);
 return d<=450&&Math.abs(loc.lat-lat)<=3?{id,name:r.Station||id,d,t,v,lo,hi,level:v>=hi?'Sterk':v>=lo?'Actief':'Rustig'}:null;
 }).filter(Boolean).sort((a,b)=>a.d-b.d)[0]??null;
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
function nowScore(ov,local,view,now){
 if(view.reason==='daglicht')return {score:1,title:'Te licht',note:'Wacht op de duisternis.',confidence:'Zonshoogte'};
 if(view.score===null)return {score:null,title:'Zicht onbekend',note:'Actuele lokale weergegevens ontbreken.',confidence:'Onvoldoende gegevens'};
 const usable=ovalFresh(ov,now)&&Math.abs(ov.forecast-now)<=15*M;
 const near=local&&local.d<=200?local:null;
 if(!usable&&!near)return {score:null,title:'Actuele activiteit onbekend',note:'Bekijk de verwachting voor het komende uur. Kijk zelf ook naar de hemel.',confidence:'Geen actuele lokale indicatie'};
 const model=usable?Math.max(ov.overhead,ov.nearby)/100:null;
 const localSignal=near?(near.v>=near.hi?.8:near.v>=near.lo?.48:.12)*(1-.45*near.d/200):null;
 let signal=model===null?localSignal:localSignal===null?model:.7*model+.3*localSignal;
 const divergent=model!==null&&localSignal!==null&&Math.abs(model-localSignal)>.45;
 const cap=model===null?6:localSignal===null?7:divergent?6:9;
 const score=clamp(Math.round(1+8*signal*view.score),1,cap);
 return {score,title:view.score<.2?'Zoek een heldere plek':score>=7?'Kijk nu buiten':score>=5?'Kijk regelmatig':score>=3?'Houd het in de gaten':'Beperkte indicatie',note:divergent?'Het model en regionale meting verschillen. Kijk zelf naar de hemel.':view.score<.35?'Bewolking of zicht beperkt de waarneming.':'Lokale indicatie; ook bij lage activiteit kan plotseling aurora verschijnen.',confidence:divergent?'Signalen spreken elkaar tegen':model===null?'Regionale meting, geen zichtmelding':localSignal===null?'Modelindicatie':'Model en regionale meting'};
}
function nextScore(ov,view,now){
 if(!ovalFresh(ov,now))return null;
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
 const t=time(r.time),v=number(r.RX?.value),min=number(r.RXmin?.value??r.RXmin),max=number(r.RXmax?.value??r.RXmax);
 if(!fresh(t,now,75*M)||v===null||v<0)return null;
 return {t,v,min,max,id:local.id,d:local.d,level:r.RX?.['activity level']??null};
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
 const close=()=>{if(run.length){const mean=run.reduce((s,x)=>s+x.view.score,0)/run.length;const merit=mean+Math.min(run.length,4)*.04;if(!best||merit>best.merit)best={start:run[0].t,end:run.at(-1).t+H,mean,merit};}run=[];};
 for(const r of rows){if(r.view.score!==null&&r.view.score>=.4){if(run.length&&r.t-run.at(-1).t!==H)close();run.push(r);}else close();}
 close();return best;
}
function dailyOutlook(raw) {
 return String(raw??'').split(/\r?\n/).flatMap(line=>{
 const m=line.match(/^\s*(\d{4})\s+([A-Za-z]{3})\s+(\d{1,2})\s+\d+\s+\d+\s+(\d+(?:\.\d+)?)\s*$/);
 if(!m)return [];const t=Date.parse(m[1]+' '+m[2]+' '+m[3]+' UTC'),k=range(m[4],0,9);return Number.isFinite(t)&&k!==null?[{t,kp:k}]:[];
 });
}
const api={H,M,number,range,time,fresh,kp,solar,dist,bearing,elevation,compactOval,oval,ovalFresh,regional,sunAltitude,weather,viewing,nowScore,nextScore,mergeSolar,solarTrend,rx,moon,bestWindow,dailyOutlook};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraCore=api;
})(globalThis);
