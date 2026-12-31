'use strict';
const E=require('../evidence-v8.js');
const UA='AURA/8 (https://github.com/studiozes/AURA)';
async function request(url,asText=false){
 const r=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{'User-Agent':UA,Accept:asText?'text/plain, text/csv, */*':'application/json'}});
 if(!r.ok)throw Error('HTTP '+r.status);return asText?r.text():r.json();
}
async function scan(){
 const result={version:E.VERSION,sources:{metar:'error',radar:'error',irf:'error'},metar:[],radar:[],camera:null};
 const airports=E.airports.map(p=>p.id).join(',');
 const metar=async()=>{
  try{result.metar=E.metar(await request('https://aviationweather.gov/api/data/metar?ids='+airports+'&format=json'),Date.now());result.sources.metar=result.metar.length===E.airports.length?'ok':result.metar.length?'partial':'stale';}catch(e){console.log('METAR:',e.message);}
 };
 const irf=async()=>{
  try{const [csv,alert]=await Promise.all(['latest.csv','last_alert.txt'].map(f=>request('https://www.irf.se/alis/allsky/nowcast/'+f,true)));result.camera=E.camera(csv,alert,Date.now());result.sources.irf=E.fresh(result.camera.t,Date.now(),15*E.M)?'ok':'stale';}catch(e){console.log('IRF:',e.message);}
 };
 const radar=async()=>{
  // Small fixed set, no GPS transmission; max 4 parallel calls and rounded coordinates.
  let ok=0;
  for(let i=0;i<E.radarSites.length;i+=4){
   await Promise.all(E.radarSites.slice(i,i+4).map(async site=>{
    try{const r=await request('https://api.met.no/weatherapi/nowcast/2.0/complete?lat='+site.lat.toFixed(3)+'&lon='+site.lon.toFixed(3));ok++;const x=E.radar(r,site,Date.now());if(x)result.radar.push(x);}
    catch(e){console.log('MET radar '+site.id+':',e.message);}
   }));
  }
  result.sources.radar=result.radar.length===E.radarSites.length?'ok':result.radar.length?'partial':ok?'stale':'error';
 };
 await Promise.all([metar(),irf(),radar()]);
 console.log('Observations:',result.sources,'METAR:',result.metar.length,'radar:',result.radar.length,'IRF alert:',!!result.camera?.alert);
 return result;
}
if(require.main===module)scan().then(x=>console.log(JSON.stringify(x))).catch(e=>{console.error(e);process.exitCode=1;});
module.exports=scan;
