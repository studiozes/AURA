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
function oval(raw,loc) {
 if(!raw?.coordinates?.length) return null;
 let nearest=Infinity, overhead=null, strongest=0, nearbyDistance=null, valid=0;
 for(const row of raw.coordinates) {
  if(!Array.isArray(row)) continue;
  const [lon,lat,v]=row.map(number);
  if(lon===null||lat===null||v===null||Math.abs(lat)>90||v<0||v>100) continue;
  const d=dist(loc.lat,loc.lon,lat,lon);
  if(d<nearest) {nearest=d;overhead=v;}
  if(d<=450) {valid++;const weighted=v*(1-0.65*d/450);if(weighted>strongest){strongest=weighted;nearbyDistance=d;}}
 }
 if(!valid||nearest>150||overhead===null) return null;
 return {overhead,nearby:Math.round(strongest),nearbyDistance,forecast:time(raw['Forecast Time']),observed:time(raw['Observation Time'])};
}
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
function nowScore(ov, local, view, now) {
 if(view.score===0&&view.reason==='daglicht')return {score:1,title:'Te licht',note:'Wacht op de schemering of nacht.',confidence:'Daglichtberekening'};
 if(view.score===null)return {score:null,title:'Wolkendata ontbreekt',note:'Geen betrouwbare lokale inschatting.',confidence:'Onvoldoende'};
 const ovalUsable=ov&&fresh(ov.observed,now,120*M)&&Number.isFinite(ov.forecast)&&ov.forecast>=now-30*M&&ov.forecast<=now+120*M;
 if(!ovalUsable&&!local)return {score:null,title:'Activiteit onbekend',note:'Actuele regionale gegevens ontbreken.',confidence:'Onvoldoende'};
 let activity=ovalUsable?Math.max(ov.overhead,ov.nearby)/100:null;
 if(local){const localSignal=local.v>=local.hi?.75:local.v>=local.lo?.48:.12;activity=activity===null?localSignal:Math.max(activity,localSignal);}
 const score=clamp(Math.round(1+9*Math.sqrt(activity)*view.score),1,10);
 return {score,title:score>=8?'Ga naar buiten':score>=6?'Kijk regelmatig':score>=4?'Houd het in de gaten':view.score<.2?'Zoek een heldere plek':'Beperkte kans',note:view.score<.35?'Bewolking of zicht beperkt de waarneming.':score>=6?'Kijk op een donkere plek met vrij zicht.':'Noorderlicht kan onverwacht ontstaan.',confidence:ovalUsable&&local?'Twee lokale signalen':ovalUsable?'Modelindicatie':'Regionaal meetstation'};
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
const api={H,M,number,range,time,fresh,kp,solar,dist,oval,regional,sunAltitude,weather,viewing,nowScore,bestWindow,dailyOutlook};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraCore=api;
})(globalThis);
