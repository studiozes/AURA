/* AURA v4 replay. Use time-aligned input records, never later measurements.
 * node replay.js observations.json
 * Each case: {t:ISO time,loc:{lat,lon,tz},regional:<raw FMI JSON>,history:[<raw FMI JSON>],
 *    oval:<summary from C.oval>,weather:{issued:ISO time,cloud,vis,precip},observed:"eye"|"none"|"camera"|"obscured"}
 * Input is explicitly supplied by the researcher. No scraping, no synthetic success claims. */
'use strict';
const fs=require('node:fs'),C=require('./core.js'),E=require('./evidence-v8.js'),D=require('./decision-v9.js');
function replay(cases){
 const result={total:0,excluded:0,v3:{hit:0,miss:0,unseenWithAdvice:0,quiet:0,unknown:0},v4:{hit:0,miss:0,unseenWithAdvice:0,quiet:0,unknown:0},v8:{hit:0,miss:0,unseenWithAdvice:0,quiet:0,unknown:0},v9:{hit:0,miss:0,unseenWithAdvice:0,quiet:0,unknown:0},evidenceCases:0};
 const add=(out,alert,known,actual)=>{
  if(!known&&!alert){out.unknown++;return;}
  if(actual==='eye')out[alert?'hit':'miss']++;else out[alert?'unseenWithAdvice':'quiet']++;
 };
 for(const c of cases||[]){
  result.total++;
  const t=C.time(c.t),loc=c.loc,actual=c.observed,w=c.weather;
  if(t===null||!loc||!Number.isFinite(loc.lat)||!Number.isFinite(loc.lon)||Math.abs(loc.lat)>90||Math.abs(loc.lon)>180||!['eye','none'].includes(actual)||!w||C.time(w.issued)===null||C.time(w.issued)>t){result.excluded++;continue;}
  const sun=C.sunAltitude(t,loc.lat,loc.lon),view=C.viewing(C.range(w.cloud,0,100),sun,C.range(w.vis,0,1000000),C.range(w.precip,0,1000));
  if(sun>-6||view.score===null){result.excluded++;continue;}
  let history=[];
  for(const raw of c.history||[])history=C.mergeRegional(history,raw,t).filter(r=>r.t<=t);
  const regional=c.regional||{},raw={...regional,data:Object.fromEntries(Object.entries(regional.data||{}).filter(([,r])=>Number.isFinite(C.time(r?.Time))&&C.time(r.Time)<=t))};
  history=C.mergeRegional(history,raw,t).filter(r=>r.t<=t);
  const oval=c.oval?.observed<=t?c.oval:null;
  // v3 used nearest station within 450 km / 3° geographical latitude.
  const baseline=Object.entries(raw.data||{}).map(([id,r])=>({id,t:C.time(r.Time),v:C.number(r['R-index']),lo:C.number(r['Limit value lower']),hi:C.number(r['Limit value higher']),lat:C.range(r['Geographic latitude'],-90,90),lon:C.range(r['Geographic longitude'],-180,360)})).filter(r=>r.lat!==null&&r.lon!==null&&r.v!==null&&r.v>=0&&r.lo>0&&r.hi>r.lo&&C.fresh(r.t,t,30*C.M)).map(r=>({...r,d:C.dist(loc.lat,loc.lon,r.lat,r.lon)})).filter(r=>r.d<=450&&Math.abs(loc.lat-r.lat)<=3).sort((a,b)=>a.d-b.d)[0]||null;
  const a3=C.nowScore(oval,baseline,view,t,loc);
  const network=C.regionalNetwork(raw,history,loc,t),a4=C.assess(oval,network,view,t,loc);
  const alert3=a3.title==='Ga nu kijken'||a3.title==='Kijk regelmatig';
  const alert4=C.watchSignal(a4,network,view,null,null,t).tier>=1||a4.title==='Kijk regelmatig';
  add(result.v3,alert3,a3.score!==null,actual);add(result.v4,alert4,a4.score!==null,actual);
  // Only observations already published at the decision time. No lookup of later camera alerts.
  const snapshot=c.snapshot,issued=C.time(snapshot?.scannedAt);
  const input=issued!==null&&issued<=t&&t-issued<=40*C.M?snapshot.evidence:null;
  const m=E.read(input,t);
  m.metar=m.metar.filter(x=>x.t<=t);m.radar=m.radar.filter(x=>x.t<=t);
  if(m.camera&&(m.camera.t>t||m.camera.alert>t))m.camera=null;
  const local=E.local(m,loc,t,C),advice=E.advice(a4,view,local);
  if(local.optical||local.airport||local.radar)result.evidenceCases++;
  // Immediate action versus conditional or unknown. A notification of clouds is not a detection.
  const alert8=advice?['Ga nu kijken','Kijk even buiten','Controleer de hemel'].includes(advice.title):alert4;
  add(result.v8,alert8,a4.score!==null||!!local.optical,actual);
  const a9=D.decide({base:a4,view,measured:local,network,loc,online:true});
  add(result.v9,a9.alert,a9.assessed,actual);
 }
 return result;
}
if(require.main===module){
 if(!process.argv[2]){console.error('Gebruik: node replay.js waarnemingen.json');process.exitCode=2;}
 else{const entries=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));if(!Array.isArray(entries))throw Error('Verwacht een array van tijdgebonden gevallen');console.log(JSON.stringify(replay(entries),null,2));}
}
module.exports=replay;
