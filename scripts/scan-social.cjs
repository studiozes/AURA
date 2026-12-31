'use strict';
const fs=require('node:fs'),S=require('../social-v8.js'),R=require('../route-v7.1.js');
const scanObservations=require('./scan-observations.cjs'),P=require('../models-v9.js'),C=require('../core-v7.1.js');
const out=process.argv[2]||'/tmp/social.json',previousPath=process.argv[3];
const legacy=[
 ['Tromsø',69.6492,18.9553],['Mo i Rana',66.313,14.143],['Reine',67.932,13.089],['Henningsvær',68.154,14.204],
 ['Svolvær',68.234,14.569],['Bergsbotn',69.42289027,17.50425859],['Saariselkä',68.4214,27.41776],
 ['Rovaniemi',66.503,25.73],['Stockholm',59.32531504,18.0603652],['Leknes',68.148,13.61],['Alta',69.969,23.272]
].map(([name,lat,lon],i)=>({name,lat,lon,tz:'Europe/Oslo',key:'social-'+i}));
async function request(url,asText=false){
 const r=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'AURA public aurora photo signal (studiozes/AURA)'}});
 if(!r.ok)throw Error('HTTP '+r.status);return asText?r.text():r.json();
}
async function main(){
 const observations=scanObservations();
 let previous=null;
 if(previousPath)try{previous=JSON.parse(fs.readFileSync(previousPath,'utf8')).models;}catch{}
 const modelTask=request('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json').then(x=>{
  const model=P.encode(x,C);if(!model)throw Error('Onverwacht OVATION-raster');return model;
 }).catch(e=>{console.log('OVATION:',e.message);return null;});
 let plan=R.fallback;
 try{plan=R.parse(await request('https://raw.githubusercontent.com/studiozes/nord/main/assets/plan-v7.js',true));}catch(e){console.log('NORD plan fallback:',e.message);}
 const catalog=R.locations(plan,legacy).places;
 const tasks=[...S.urls().map(url=>({source:'Mastodon',url,parse:S.posts})),{source:'Flickr',url:'https://www.flickr.com/services/feeds/photos_public.gne?tags=aurora,auroraborealis,northernlights,nordlys,revontulet,norrsken&tagmode=any&format=json&nojsoncallback=1',parse:S.flickr}];
 const results=await Promise.all(tasks.map(async task=>{try{return {source:task.source,posts:task.parse(await request(task.url),Date.now()),ok:true};}catch(e){console.log(task.source+': '+e.message);return {source:task.source,posts:[],ok:false};}}));
 const sources={};for(const source of ['Mastodon','Flickr']){const group=results.filter(r=>r.source===source),ok=group.filter(r=>r.ok);sources[source]=ok.length===group.length?'ok':ok.length?'partial':'error';}
 const evidence=await observations;
 const latest=await modelTask,models=P.merge(previous,latest,Date.now(),C);
 const snapshot={...S.publish(results.flatMap(r=>r.posts),catalog,Date.now(),sources),evidence,models};
 fs.writeFileSync(out,JSON.stringify(snapshot)+'\n');console.log('Sources:',sources,'matched reports:',snapshot.reports.length,'OVATION frames:',models.frames.length);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
