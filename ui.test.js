const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const C=require('./core-v7.1.js'),R=require('./route-v7.1.js'),S=require('./social-v8.js'),E=require('./evidence-v8.js'),P=require('./models-v9.js'),D=require('./decision-v9.js');
const html=fs.readFileSync(__dirname+'/index.html','utf8'),code=fs.readFileSync(__dirname+'/app-v9.js','utf8');
const now=Date.parse('2027-01-21T20:00:00Z');
class MockElement {
 constructor(){this.textContent='';this.value='';this.checked=false;this.children=[];this.dataset={};this.style={setProperty(){}};this.events={};}
 append(...nodes){this.children.push(...nodes);}
 prepend(...nodes){this.children.unshift(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(name,fn){this.events[name]=fn;}
 setAttribute(){}
 get options(){return this.children;}
}
function start(saved,opts={}){
 const nodes=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new MockElement()]));
 const hero=new MockElement(),storage=new Map(saved?[['aura-data-v3',JSON.stringify(saved)]]:[]);
 if(opts.place!==undefined)storage.set('aura-place',String(opts.place));
 class Clock extends Date{static now(){return opts.now??now;}}
 const dom={getElementById:id=>nodes[id],createElement:()=>new MockElement(),querySelector:()=>hero,documentElement:new MockElement(),hidden:false,addEventListener(){}};
 const context={AuraCore:C,AuraRoute:R,AuraSocial:S,AuraEvidence:E,AuraModels:P,AuraDecision:D,document:dom,Date:Clock,navigator:{onLine:!!opts.online,connection:opts.connection},fetch:opts.fetch,Intl,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{addEventListener(){}},setInterval(){},setTimeout,clearTimeout,AbortController,URL,URLSearchParams};
 const browserLocation=Object.freeze({href:'https://aura.studiozes.nl/'});Object.defineProperty(context,'location',{value:browserLocation,configurable:false,writable:false});
 vm.runInNewContext(code,context);assert.equal(context.location,browserLocation);
 return {nodes,hero,storage};
}
test('offline first launch renders without source data and never invents activity score',()=>{
 const {nodes}=start();assert.match(nodes.status.textContent,/Offline/);assert.equal(nodes.score.textContent,'–');assert.ok(nodes.place.children.length>=18);assert.ok(nodes.place.children.some(o=>o.textContent==='Lakselv'));
});
test('offline retained weather and active nearby station produce immediate viewing advice; log stays local',()=>{
 const stamp=new Date(now-C.M).toISOString();
 const saved={data:{regional:{data:{TRO:{Station:'Tromsø',Time:stamp,'Geographic latitude':69.65,'Geographic longitude':18.95,'R-index':99,'Limit value lower':20,'Limit value higher':40}}}},meta:{regional:{fetched:now-C.M}},weather:{0:{fetched:now-C.M,rows:[{t:now,cloud:0,low:0,mid:0,high:0,vis:10000,precip:0}]}}};
 const {nodes,hero,storage}=start(saved,{place:0});assert.equal(nodes.headline.textContent,'Kijk even buiten');assert.equal(hero.dataset.action,'check');assert.ok(nodes.score.textContent>=7);
 nodes.observe.value='Met het oog gezien';nodes.observe.events.change();assert.equal(JSON.parse(storage.get('aura-data-v4')).observations[0].kind,'Met het oog gezien');
});
test('migrated local observation records source snapshot offline',()=>{
 const {nodes,storage}=start();
 assert.match(nodes.ensembleStatus.textContent,/Nog geen/);
 nodes.observe.value='Hemel onzichtbaar';nodes.observe.events.change();
 const saved=JSON.parse(storage.get('aura-data-v4'));
 assert.equal(saved.observations[0].snapshot.version,5);
 assert.equal(saved.observations[0].snapshot.score,null);
 assert.equal(storage.has('aura-data-v3'),false);
});

test('online UI processes live-shaped FMI and ensemble fixtures, source failure stays non-blocking',async()=>{
 const hour=Array.from({length:48},(_,i)=>new Date(now+i*C.H).toISOString());
 const weather={hourly:{time:hour,cloud_cover:hour.map(()=>25),cloud_cover_low:hour.map(()=>10),visibility:hour.map(()=>12000),precipitation:hour.map(()=>0)}};
 const ensemble={hourly:{time:hour,cloud_cover:hour.map(()=>20)}};
 for(let i=1;i<=19;i++)ensemble.hourly['cloud_cover_member'+String(i).padStart(2,'0')]=hour.map(()=>i<15?20:95);
 const regional={data:{TRO:{Station:'Tromsø',Time:new Date(now-C.M).toISOString(),'Geographic latitude':69.65,'Geographic longitude':18.95,'R-index':99,'Limit value lower':20,'Limit value higher':40}}};
 const fetch=async url=>{
  const body=url.includes('ensemble-api')?ensemble:url.includes('api.open-meteo')?weather:url.includes('r_index_latest')?regional:null;
  return {ok:body!==null,status:503,json:async()=>body,text:async()=>''};
 };
 const {nodes,storage}=start(undefined,{online:true,fetch,place:0});
 for(let i=0;i<30&&nodes.refresh.disabled;i++)await new Promise(r=>setImmediate(r));
 assert.equal(nodes.refresh.disabled,false);
 assert.equal(nodes.headline.textContent,'Ga nu kijken');
 assert.match(nodes.ensembleNow.textContent,/15 van 20/);
 assert.match(nodes.ensembleStatus.textContent,/Opgehaald/);
 assert.equal(nodes.timeline.children.length,12);
 const saved=JSON.parse(storage.get('aura-data-v4'));assert.equal(saved.ensembleCache['0'].rows[0].clear,15);
 assert.equal(JSON.parse(storage.get('aura-data-v4')).snapshots.length,0);
});

test('KISS dashboard keeps technical details collapsed and honestly distinguishes unknown data',()=>{
 const {nodes}=start();
 assert.match(html,/<details class="panel depth" id="understanding">/);
 assert.ok(html.indexOf('id="timeline"')>html.indexOf('id="understanding"'));
 assert.ok(html.indexOf('id="sources"')>html.indexOf('id="understanding"'));
 assert.equal(nodes.score.textContent,'–');
 assert.equal(nodes.window.textContent,'Onbekend');
 assert.match(nodes.momentSignal.textContent,/onzeker/);
 assert.equal(nodes.placeAlternative.textContent,'');
});
test('weather-only alternative requires recent comparable weather at the same time and limited local visibility',()=>{
 const forecast=(cloud,age)=>({fetched:now-age,rows:[{t:now,cloud,vis:10000,precip:0}]});
 const saved={weather:{5:forecast(95,C.M),6:forecast(0,C.M)}};
 const a=start(saved,{place:5}).nodes;
 assert.match(a.placeAlternative.textContent,/Henningsvær/);
 assert.match(a.placeAlternative.textContent,/Alleen weer vergeleken/);
 assert.equal(a.score.textContent,'–');
 assert.equal(start({weather:{5:forecast(95,C.M),6:forecast(0,4*C.H)}},{place:5}).nodes.placeAlternative.textContent,'');
 assert.equal(start({weather:{5:forecast(0,C.M),6:forecast(0,C.M)}},{place:5}).nodes.placeAlternative.textContent,'');
});

test('Alta is the default when no explicit place is saved; saved locations are preserved',()=>{
 const first=start().nodes;
 assert.equal(first.place.children.find(o=>o.value===first.place.value).textContent,'Alta');assert.equal(first.placeName.textContent,'Alta');
 assert.equal(start(undefined,{place:0}).nodes.place.value,'0');
 assert.equal(start(undefined,{place:99}).nodes.place.value,first.place.value);
});
test('immediate outlook prioritizes the next six hours over a later clearer night',()=>{
 const morning=Date.parse('2026-12-31T05:00:00Z');
 const rows=Array.from({length:36},(_,i)=>({t:morning+i*C.H,cloud:i<3||i>=12&&i<15?0:100,vis:10000,precip:0}));
 const recent={weather:{8:{fetched:morning-C.M,rows}}};
 const planned=start(recent,{now:morning}).nodes;
 assert.equal(planned.periodTitle.textContent,'Komende 6 uur');
 assert.equal(planned.window.textContent,'Nu tot ca. 09:00');
 const earlyOnly={weather:{8:{fetched:morning-C.M,rows:rows.slice(0,3)}}};
 assert.equal(start(earlyOnly,{now:morning}).nodes.window.textContent,'Nu tot ca. 09:00');
});

test('main view hides advanced controls and an uninformative daylight or unavailable index',()=>{
 const detail=html.indexOf('id="understanding"');
 for(const id of ['watchToggle','theme','pack','heavy','compare','loadEnsemble','lowData']){
  assert.ok(!html.includes('id="'+id+'"'),id+' has no control anymore');
 }
 for(const id of ['score','confidence','timeline','sources','observe']){
  assert.ok(html.indexOf('id="'+id+'"')>detail,id+' is only available in details');
 }
 const morning=Date.parse('2026-12-31T10:00:00Z');
 const day=start(undefined,{now:morning}).nodes;
 assert.equal(day.headline.textContent,'Te licht');
 assert.equal(day.score.textContent,'–');assert.equal(day.whereRow.hidden,true);
 assert.equal(day.advice.textContent,'');
 assert.equal(start().nodes.whereRow.hidden,true);
});

test('Polarsteps plan is parsed as data; known route locations survive offline and unlocated transfers are excluded',()=>{
 const fixture='window.NORD_PLAN = '+JSON.stringify(R.fallback.rows)+';\nwindow.NORD_SYNC = '+JSON.stringify({syncedAt:R.fallback.syncedAt})+';';
 assert.equal(R.parse(fixture).rows.length,R.fallback.rows.length);
 assert.throws(()=>R.parse('alert(1)'));
 const selected=start().nodes.place.children.map(o=>o.textContent);
 for(const name of ['Kiel','Göteborg','Reine','Leknes','Henningsvær','Bergsbotn','Tromsø','Alta','Noordkaap','Lakselv','Saariselkä','Rovaniemi','Stockholm','Schijndel'])assert.ok(selected.includes(name),name);
 assert.ok(!selected.some(n=>n.startsWith('Nachtboot')));
});
test('when there is no darkness within six hours, preview the coming night instead',()=>{
 const first=start().nodes;const schijndel=first.place.children.find(o=>o.textContent==='Schijndel');
 // A clear summer daytime example, with darkness well beyond six hours.
 const summer=Date.parse('2027-06-21T09:00:00Z');
 const summerWeather={weather:{[schijndel.value]:{fetched:summer-C.M,rows:Array.from({length:42},(_,i)=>({t:summer+i*C.H,cloud:0,vis:10000,precip:0}))}}};
 const summerView=start(summerWeather,{place:schijndel.value,now:summer}).nodes;
 assert.equal(summerView.periodTitle.textContent,'Komende nacht');
 assert.notEqual(summerView.window.textContent,'Onbekend');
});

test('successful route sync uses the new published NORD plan and retains the current choice',async()=>{
 const fresh=R.fallback.rows.slice(0,2).concat([{date:'2027-01-23',place:'Bodø',country:'no',lat:67.28,lon:14.405,steps:['Mo i Rana','Bodø']}]);
 const remote='window.NORD_PLAN = '+JSON.stringify(fresh)+';\nwindow.NORD_SYNC = {"syncedAt":"2027-01-21T19:00:00Z"};';
 const fetch=async url=>{
  if(url.includes('raw.githubusercontent.com'))return {ok:true,text:async()=>remote};
  return {ok:false,status:503};
 };
 const {nodes,storage}=start(undefined,{online:true,fetch});
 for(let i=0;i<50&&nodes.refresh.disabled;i++)await new Promise(r=>setImmediate(r));
 assert.equal(nodes.refresh.disabled,false);
 assert.equal(nodes.place.value,'8'); // Alta retains the active choice even if the latest plan removes it.
 const labels=nodes.place.children.map(o=>o.textContent);
 assert.ok(labels.includes('Bodø')&&labels.includes('Alta'));
 assert.ok(!labels.includes('Lakselv'));
 assert.ok(storage.has('aura-route-v1'));
});

test('native place selector has a synchronized visual label and legacy loader does not crash on stale pages',()=>{
 const {nodes}=start();nodes.place.value='0';nodes.place.events.change();
 assert.equal(nodes.placeName.textContent,'Tromsø');
 assert.match(html,/<select id="place"><\/select>/);
 assert.match(html,/<div class="placeDisplay" aria-hidden="true">/);
 const legacyCode=fs.readFileSync(__dirname+'/app.js','utf8');
 const old={status:new MockElement(),headline:new MockElement(),refresh:new MockElement()};
 vm.runInNewContext(legacyCode,{document:{getElementById:id=>old[id]},navigator:{onLine:false},window:{location:{reload(){}}}});
 assert.match(old.status.textContent,/online/);
 assert.equal(typeof old.refresh.events.click,'function');
});

test('social signals stay hidden with no data; X search is in the collapsed detail',()=>{
 const {nodes}=start();assert.equal(nodes.socialRow.hidden,true);
 assert.match(nodes.socialStatus.textContent,/Offline/);
 assert.ok(html.indexOf('id="socialX"')>html.indexOf('id="understanding"'));
 assert.equal(new URL(nodes.socialX.href).hostname,'x.com');
});
test('matching recent social photo appears as an unverified separate signal, never alters index',async()=>{
 const fetch=async url=>{
  if(url.includes('aura-social-cache/social.json'))return {ok:true,json:async()=>({version:1,scannedAt:now,sources:{Mastodon:'ok',Flickr:'ok'},reports:[{url:'https://mastodon.social/@example/123',t:now-8*C.M,source:'Mastodon',places:['Tromsø']}]})};
  return {ok:false,status:503};
 };
 const {nodes}=start(undefined,{online:true,fetch,place:0});
 for(let i=0;i<60&&nodes.socialRow.hidden!==false;i++)await new Promise(r=>setImmediate(r));
 assert.equal(nodes.socialRow.hidden,false);assert.equal(nodes.socialLatest.textContent,'Tromsø · 8 min geleden');assert.equal(nodes.score.textContent,'–');
 assert.equal(nodes.socialReports.children.length,1);
 nodes.place.value='8';nodes.place.events.change();assert.equal(nodes.socialRow.hidden,true);
});
test('live IRF signal in the region can prompt a visual check without inventing a numeric index',async()=>{
 const sample={version:1,scannedAt:now,sources:{Mastodon:'error',Flickr:'error'},reports:[],evidence:{version:1,sources:{irf:'ok'},camera:{t:now-C.M,alert:now-2*C.M,cloud:0}}};
 const saved={weather:{0:{fetched:now-C.M,rows:[{t:now,cloud:0,vis:10000,precip:0}]}}};
 const fetch=async url=>url.includes('aura-social-cache/social.json')?{ok:true,json:async()=>sample}:{ok:false,status:503};
 const {nodes}=start(saved,{online:true,fetch,place:0});
 for(let i=0;i<60&&!nodes.advice.textContent.includes('Kiruna');i++)await new Promise(r=>setImmediate(r));
 assert.equal(nodes.headline.textContent,'Kijk even buiten');
 assert.match(nodes.advice.textContent,/Kiruna/);assert.equal(nodes.score.textContent,'–');
 assert.equal(nodes.socialRow.hidden,true);
});
test('three primary details groups, existing technical content and controls retained without tiny hour targets',()=>{
 const headings=[...html.matchAll(/<details class="detailGroup"><summary>([^<]+)<\/summary>/g)].map(x=>x[1]);
 assert.deepEqual(headings,['Verwachting','Waarnemingen','Bronnen']);
 const css=fs.readFileSync(__dirname+'/style-v9.css','utf8');
 assert.match(css,/\.hour\s*\{[^}]*min-width: 44px/);
 assert.match(html,/id="longOutlook"/);
});
test('ordinary startup with compact OVATION frame never requests full NOAA raster or long range outlooks',async()=>{
 const coords=[];for(let lon=0;lon<360;lon++)for(let lat=35;lat<=90;lat++)coords.push([lon,lat,20]);
 const t=new Date(now-C.M*40).toISOString(),f=new Date(now+C.M*5).toISOString(),model=P.encode({'Observation Time':t,'Forecast Time':f,coordinates:coords},C);
 const snapshot={version:1,scannedAt:now,sources:{Mastodon:'ok',Flickr:'ok'},reports:[],models:{version:1,frames:[model]}};
 const hour=Array.from({length:48},(_,i)=>new Date(now+i*C.H).toISOString());
 const weather={hourly:{time:hour,cloud_cover:hour.map(()=>0),visibility:hour.map(()=>10000),precipitation:hour.map(()=>0)}};
 const calls=[],fetch=async url=>{
  calls.push(url);const body=url.includes('social.json')?snapshot:url.includes('api.open-meteo')?weather:null;
  return {ok:body!==null,status:503,json:async()=>body,text:async()=>''};
 };
 const {nodes,storage}=start(undefined,{online:true,fetch,place:0});
 for(let i=0;i<80&&nodes.refresh.disabled;i++)await new Promise(r=>setImmediate(r));
 assert.equal(nodes.refresh.disabled,false);
 assert.equal(calls.some(u=>u.includes('ovation_aurora_latest.json')),false);
 assert.equal(calls.some(u=>u.includes('27-day-outlook')||u.includes('45-day-forecast')),false);
 assert.ok(JSON.parse(storage.get('aura-data-v4')).ovalHistory.length>0);
});
test('weak connection obtains compact and essential feeds without requesting optional large data',async()=>{
 const calls=[],hour=Array.from({length:48},(_,i)=>new Date(now+i*C.H).toISOString());
 const weather={hourly:{time:hour,cloud_cover:hour.map(()=>0),visibility:hour.map(()=>10000),precipitation:hour.map(()=>0)}};
 const snapshot={version:1,scannedAt:now,sources:{Mastodon:'ok',Flickr:'ok'},reports:[]};
 const fetch=async url=>{
  calls.push(url);const body=url.includes('social.json')?snapshot:url.includes('api.open-meteo')?weather:null;
  return {ok:body!==null,status:503,json:async()=>body,text:async()=>''};
 };
 const {nodes}=start(undefined,{online:true,fetch,place:0,connection:{saveData:true,effectiveType:'2g'}});
 for(let i=0;i<80&&nodes.refresh.disabled;i++)await new Promise(r=>setImmediate(r));
 assert.equal(nodes.refresh.disabled,false);
 assert.ok(calls.some(u=>u.includes('social.json')));
 assert.ok(calls.some(u=>u.includes('r_index_latest')));
 assert.ok(!calls.some(u=>u.includes('ovation_aurora_latest.json')||u.includes('ensemble-api')||u.includes('ecmwf_ifs025')));
});
test('cached scientific optical evidence is usable briefly offline and expires rather than mimicking live data',()=>{
 const saved={weather:{0:{fetched:now-C.M,rows:[{t:now,cloud:0,vis:10000,precip:0}]}},evidenceAt:now-C.M,evidence:{version:1,sources:{irf:'ok'},camera:{t:now-C.M,alert:now-C.M,cloud:0}}};
 const fresh=start(saved,{place:0}).nodes;assert.equal(fresh.headline.textContent,'Kijk even buiten');assert.match(fresh.status.textContent,/Offline/);
 const expired=start(saved,{place:0,now:now+30*C.M}).nodes;assert.doesNotMatch(expired.advice.textContent,/Kiruna/);
});
