const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const C=require('./core.js');
const html=fs.readFileSync(__dirname+'/index.html','utf8'),code=fs.readFileSync(__dirname+'/app.js','utf8');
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
 const context={AuraCore:C,document:dom,Date:Clock,navigator:{onLine:!!opts.online},fetch:opts.fetch,Intl,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{addEventListener(){}},setInterval(){},setTimeout,clearTimeout,AbortController,URL,URLSearchParams};
 const browserLocation=Object.freeze({href:'https://aura.studiozes.nl/'});Object.defineProperty(context,'location',{value:browserLocation,configurable:false,writable:false});
 vm.runInNewContext(code,context);assert.equal(context.location,browserLocation);
 return {nodes,hero,storage};
}
test('offline first launch renders without source data and never invents activity score',()=>{
 const {nodes}=start();assert.match(nodes.status.textContent,/Offline/);assert.equal(nodes.score.textContent,'–');assert.equal(nodes.place.children.length,18);
});
test('offline retained weather and active nearby station produce immediate viewing advice; log stays local',()=>{
 const stamp=new Date(now-C.M).toISOString();
 const saved={data:{regional:{data:{TRO:{Station:'Tromsø',Time:stamp,'Geographic latitude':69.65,'Geographic longitude':18.95,'R-index':99,'Limit value lower':20,'Limit value higher':40}}}},meta:{regional:{fetched:now-C.M}},weather:{0:{fetched:now-C.M,rows:[{t:now,cloud:0,low:0,mid:0,high:0,vis:10000,precip:0}]}}};
 const {nodes,hero,storage}=start(saved,{place:0});assert.equal(nodes.headline.textContent,'Ga nu kijken');assert.equal(hero.dataset.action,'now');assert.ok(nodes.score.textContent>=7);
 nodes.observe.value='Met het oog gezien';nodes.observe.events.change();assert.equal(JSON.parse(storage.get('aura-data-v4')).observations[0].kind,'Met het oog gezien');
});
test('migrated local observation records source snapshot and foreground controls render offline',()=>{
 const {nodes,storage}=start();
 assert.equal(nodes.watchToggle.textContent,'Start kijkwacht');
 assert.match(nodes.ensembleStatus.textContent,/Nog geen/);
 assert.equal(nodes.loadEnsemble.disabled,true);
 nodes.observe.value='Hemel onzichtbaar';nodes.observe.events.change();
 const saved=JSON.parse(storage.get('aura-data-v4'));
 assert.equal(saved.observations[0].snapshot.version,4);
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
 await nodes.watchToggle.events.click();assert.equal(nodes.watchToggle.textContent,'Stop kijkwacht');
 assert.equal(JSON.parse(storage.get('aura-data-v4')).snapshots.length,1);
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
 assert.equal(first.place.children.find(o=>o.value===first.place.value).textContent,'Alta');
 assert.equal(start(undefined,{place:0}).nodes.place.value,'0');
 assert.equal(start(undefined,{place:99}).nodes.place.value,first.place.value);
});
test('morning shows upcoming night and never last night’s clearer hours',()=>{
 const morning=Date.parse('2026-12-31T05:00:00Z');
 const rows=Array.from({length:36},(_,i)=>({t:morning+i*C.H,cloud:i<3||i>=12&&i<15?0:100,vis:10000,precip:0}));
 const recent={weather:{8:{fetched:morning-C.M,rows}}};
 const planned=start(recent,{now:morning}).nodes;
 assert.equal(planned.window.textContent,'18:00 – 21:00');
 assert.match(planned.nightDate.textContent,/31 dec.*1 jan/);
 const earlyOnly={weather:{8:{fetched:morning-C.M,rows:rows.slice(0,3)}}};
 assert.equal(start(earlyOnly,{now:morning}).nodes.window.textContent,'Onbekend');
});

test('main view hides advanced controls and an uninformative daylight or unavailable index',()=>{
 const detail=html.indexOf('id="understanding"');
 for(const id of ['watchToggle','theme','confidence','timeline','sources','observe','pack','compare','lowData']){
  assert.ok(html.indexOf('id="'+id+'"')>detail,id+' is only available in details');
 }
 const morning=Date.parse('2026-12-31T10:00:00Z');
 const day=start(undefined,{now:morning}).nodes;
 assert.equal(day.headline.textContent,'Te licht');
 assert.equal(day.indexLine.hidden,true);
 assert.equal(day.advice.textContent,'');
 assert.equal(start().nodes.indexLine.hidden,true);
});
