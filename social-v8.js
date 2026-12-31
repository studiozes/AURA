/* Public social signals are explicitly unverified and never enter the aurora index. */
(function(root){
'use strict';
const M=60000, MAX_AGE=90*M, INTERVAL=5*M;
const GROUPS=[['aurora','northernlights','auroraborealis','nordlys'],['norrsken','revontulet','noorderlicht','polarlys']];
const SCOPED=[['nordlys','lofoten','tromso','alta','senja','finnmark','nordland','nordkapp','vesteralen'],['aurora','lofoten','tromso','abisko','kiruna','lapland','inari','saariselka','rovaniemi'],['norrsken','abisko','kiruna','norrbotten','lappland'],['revontulet','lappi','inari','ivalo','levi','kilpisjarvi','rovaniemi']];
// Fixed place dictionary, separate from the travel dropdown.
const extraPlaces=[
 ['Narvik',68.44,17.43],['Andenes',69.31,16.12],['Sortland',68.70,15.42],['Leknes',68.15,13.61],
 ['Laupstad',68.39,14.74],['Skibotn',69.39,20.27],['Lyngseidet',69.58,20.22],['Setermoen',68.86,18.35],
 ['Bergsbotn',69.42,17.50],['Finnsnes',69.23,17.98],['Honningsvåg',70.98,25.97],['Lakselv',70.05,24.97],
 ['Hammerfest',70.66,23.68],['Vardø',70.37,31.11],['Kiruna',67.85,20.23],['Abisko',68.35,18.83],
 ['Gällivare',67.13,20.66],['Jokkmokk',66.61,19.82],['Porjus',66.96,19.82],['Luleå',65.58,22.15],
 ['Kilpisjärvi',69.05,20.78],['Muonio',67.96,23.68],['Kevo',69.76,27.01],['Utsjoki',69.91,27.03],
 ['Inari',68.91,27.03],['Ivalo',68.66,27.54],['Saariselkä',68.42,27.42],['Sodankylä',67.42,26.39],
 ['Levi',67.80,24.80],['Kittilä',67.65,24.91],['Rovaniemi',66.50,25.73],['Äkäslompolo',67.60,24.15]
].map(([name,lat,lon])=>({name,lat,lon}));
const regions=[
 ['Lofoten',67.5,68.6,12.0,15.5,['lofoten']],['Vesterålen',68.5,69.35,14.5,16.4,['vesterålen']],
 ['Senja',69.05,69.65,16.75,18.25,['senja']],['Troms',68.4,70.3,17,22.6,['troms']],
 ['Finnmark',69.0,71.3,21.5,31.2,['finnmark']],['Nordland',65.0,69.0,11.0,17.5,['nordland']],
 ['Norrbotten',65.0,69.1,17.5,24.2,['norrbotten','swedish lapland']],
 ['Lapland',65.5,70.1,18.1,30.2,['lapland','lappland','lappi','finnish lapland']]
].map(([name,s,n,w,e,terms])=>({name,s,n,w,e,terms}));
const normalize=s=>String(s??'').toLowerCase().replace(/ø/g,'o').replace(/æ/g,'ae').replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const contains=(text,word)=>(' '+text+' ').includes(' '+normalize(word)+' ');
const aliases={tromso:['Tromsø','Tromso','Tromsö'],noordkaap:['Noordkaap','Nordkapp','North Cape'],henningsvaer:['Henningsvær','Henningsvaer'],svolvaer:['Svolvær','Svolvaer'],goteborg:['Göteborg','Gothenburg'],moirana:['Mo i Rana','Moirana']};
const ambiguous=new Set(['alta','reine','kiel','rana','stockholm','a','levi','inari','kevo']);
const localContext=/\b(norway|norge|norwegen|noorwegen|finnmark|lofoten|nordland|troms|nordkapp|sweden|sverige|schweden|zweden|finland|suomi|lapland|lappland|germany|deutschland|duitsland|schleswig)\b/;
const aurora=/\b(aurora(?: borealis)?|auroraborealis|northern lights|northernlights|nordlys|polarlys|revontulet|norrsken|noorderlicht|polarlicht|nordlicht)\b/;
const oldOrForecast=/\b(forecast|predicted|prediction|expected|warning|watch issued|alert|possible tonight|chance of|yesterday|last night|last week|last year|throwback|archive|archief|gisteren|vorige nacht|i gar|igar|i natt til|igarkvall|igår|eilen|viime yona|viime viikolla|arkiv|booking|book now|tour package|stock photo)\b/;
const negative=/\b(no aurora|no northern lights|not aurora|not the aurora|geen noorderlicht|ingen nordlys|kein nordlicht)\b/;
function urls(){
 const feed=(first,rest,required)=>{const p=new URLSearchParams({only_media:'true',limit:'25'});rest.forEach(t=>p.append('any[]',t));if(required)p.append('all[]',required);return 'https://mastodon.social/api/v1/timelines/tag/'+first+'?'+p;};
 return [...GROUPS.map(([first,...rest])=>feed(first,rest)),...SCOPED.map(([required,first,...rest])=>feed(first,rest,required))];
}
function plain(s){return String(s??'').replace(/<[^>]*>/g,' ').replace(/&(?:amp|nbsp|lt|gt|quot|#39);/gi,' ').slice(0,4000);}
function safeLink(s){try{const u=new URL(String(s));return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')&&u.pathname!=='/'?u.href:null;}catch{return null;}}
function posts(raw,now){
 if(!Array.isArray(raw))throw Error('Onverwacht sociaal bronformaat');
 return raw.flatMap(p=>{
  const t=Date.parse(p?.created_at),url=safeLink(p?.url||p?.uri);
  if(!url||!Number.isFinite(t)||t>now+M||now-t>MAX_AGE||p.visibility!=='public'||p.reblog||p.account?.bot||p.sensitive||p.spoiler_text)return [];
  const photos=Array.isArray(p.media_attachments)?p.media_attachments.filter(x=>x.type==='image'):[];if(!photos.length)return [];
  const text=normalize([plain(p.content),...photos.map(x=>plain(x.description)),...(Array.isArray(p.tags)?p.tags.map(x=>x.name):[])].join(' '));
  if(!aurora.test(text)||oldOrForecast.test(text)||negative.test(text))return [];
  return [{url,t,text,source:'Mastodon'}];
 });
}
function flickr(raw,now){
 if(!Array.isArray(raw?.items))throw Error('Onverwacht Flickr-formaat');
 return raw.items.flatMap(p=>{
  const t=Date.parse(p?.published),taken=Date.parse(p?.date_taken),url=safeLink(p?.link);
  if(!url||new URL(url).hostname!=='www.flickr.com'||!p.media?.m||!Number.isFinite(t)||!Number.isFinite(taken)||t>now+M||taken>now+M||now-t>MAX_AGE||now-taken>MAX_AGE)return [];
  const text=normalize([plain(p.title),plain(p.description),plain(p.tags)].join(' '));
  if(!aurora.test(text)||oldOrForecast.test(text)||negative.test(text)||/\b(timelapse|cosplay|illustration|ai generated)\b/.test(text))return [];
  return [{url,t,text,source:'Flickr'}];
 });
}
function placeAliases(name){const n=normalize(name).replace(/ /g,'');return [name.split(' · ')[0],...(aliases[n]||[])].filter(x=>normalize(x).length>=3);}
function matches(post,p){
 if(Array.isArray(post.places))return post.places.some(n=>normalize(n)===normalize(p.name));
 return placeAliases(p.name).some(a=>contains(post.text,a)&&(!ambiguous.has(normalize(a))||localContext.test(post.text)));
}
function nearby(location,places,distance){
 if(!location)return [];
 const all=[...places,...extraPlaces,...(location.name==='Mijn locatie'?[]:[location])], seen=new Set();
 return all.flatMap(p=>{
  if(!p?.name||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return [];
  const km=distance(location.lat,location.lon,p.lat,p.lon),key=normalize(p.name);
  if(km>125||!Number.isFinite(km)||seen.has(key))return [];
  seen.add(key);return [{p,km}];
 }).sort((a,b)=>a.km-b.km);
}
function relevant(list,location,places,distance,now){
 const local=nearby(location,places,distance),seen=new Set();
 return list.filter(p=>p.t<=now+M&&now-p.t<=MAX_AGE).sort((a,b)=>b.t-a.t).flatMap(post=>{
  if(seen.has(post.url))return [];const found=local.find(x=>matches(post,x.p));
  const region=!found&&(!post.places||!post.places.length)&&regions.find(r=>Array.isArray(post.regions)&&post.regions.includes(r.name)&&location.lat>=r.s&&location.lat<=r.n&&location.lon>=r.w&&location.lon<=r.e);
  if(!found&&!region)return [];
  seen.add(post.url);return [{url:post.url,t:post.t,source:post.source,place:found?found.p.name:region.name,km:found?Math.round(found.km):null,regional:!found}];
 }).slice(0,3);
}
function xSearch(location,places,distance){
 const p=nearby(location,places,distance)[0]?.p;if(!p)return null;
 const names=[...new Set(placeAliases(p.name).filter(s=>!/[()"\\]/.test(s)))];if(!names.length)return null;
 const q='(#northernlights OR #auroraborealis OR #nordlys OR #noorderlicht OR aurora OR norrsken OR revontulet) ('+names.map(n=>'"'+n+'"').join(' OR ')+') has:images -is:retweet';
 return 'https://x.com/search?'+new URLSearchParams({q,src:'typed_query',f:'live'});
}
function publish(list,catalog,scannedAt,sources){
 const seen=new Set(),reports=[];
 for(const p of list.sort((a,b)=>b.t-a.t)){
  if(seen.has(p.url)||scannedAt-p.t>MAX_AGE)continue;
  const places=[...new Set([...catalog,...extraPlaces].filter(x=>matches(p,x)).map(x=>x.name))];
  const area=regions.filter(r=>r.terms.some(term=>contains(p.text,term))).map(r=>r.name);
  if(places.length||area.length){seen.add(p.url);reports.push({url:p.url,t:p.t,source:p.source,places,...(area.length?{regions:area}:{})});}
 }
 return {version:1,scannedAt,sources,reports:reports.slice(0,30)};
}
function readSnapshot(raw,now){
 if(raw?.version!==1||!Number.isFinite(raw.scannedAt)||raw.scannedAt>now+5*M||!Array.isArray(raw.reports)||!raw.sources||typeof raw.sources!=='object')throw Error('Onverwacht fotomeldingenbestand');
 const sources=Object.fromEntries(['Mastodon','Flickr'].map(k=>[k,['ok','partial','error'].includes(raw.sources[k])?raw.sources[k]:'error']));
 const reports=raw.reports.slice(0,30).flatMap(p=>{const url=safeLink(p?.url);
  if(!url||!['Mastodon','Flickr'].includes(p.source)||!Number.isFinite(p.t)||p.t>now+M||now-p.t>MAX_AGE||!Array.isArray(p.places))return [];
  const places=p.places.filter(n=>typeof n==='string'&&n.length<=120).slice(0,20);
  const area=Array.isArray(p.regions)?p.regions.filter(n=>regions.some(r=>r.name===n)):[];
  return places.length||area.length?[{url,t:p.t,source:p.source,places,regions:area}]:[];
 });
 return {scannedAt:raw.scannedAt,sources,reports};
}
const api={M,MAX_AGE,INTERVAL,extraPlaces,regions,urls,posts,flickr,relevant,publish,readSnapshot,xSearch};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraSocial=api;
})(typeof globalThis!=='undefined'?globalThis:this);
