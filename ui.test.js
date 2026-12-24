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
function start(saved){
 const nodes=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new MockElement()]));
 const hero=new MockElement(),storage=new Map(saved?[['aura-data-v3',JSON.stringify(saved)]]:[]);
 class Clock extends Date{static now(){return now;}}
 const dom={getElementById:id=>nodes[id],createElement:()=>new MockElement(),querySelector:()=>hero,documentElement:new MockElement(),hidden:false,addEventListener(){}};
 vm.runInNewContext(code,{AuraCore:C,document:dom,Date:Clock,navigator:{onLine:false},Intl,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{addEventListener(){}},setInterval(){},AbortController,URL,URLSearchParams});
 return {nodes,hero,storage};
}
test('offline first launch renders without source data and never invents activity score',()=>{
 const {nodes}=start();assert.match(nodes.status.textContent,/Offline/);assert.equal(nodes.score.textContent,'–');assert.equal(nodes.place.children.length,18);
});
test('offline retained weather and active nearby station produce immediate viewing advice; log stays local',()=>{
 const stamp=new Date(now-C.M).toISOString();
 const saved={data:{regional:{data:{TRO:{Station:'Tromsø',Time:stamp,'Geographic latitude':69.65,'Geographic longitude':18.95,'R-index':99,'Limit value lower':20,'Limit value higher':40}}}},meta:{regional:{fetched:now-C.M}},weather:{0:{fetched:now-C.M,rows:[{t:now,cloud:0,low:0,mid:0,high:0,vis:10000,precip:0}]}}};
 const {nodes,hero,storage}=start(saved);assert.equal(nodes.headline.textContent,'Ga nu kijken');assert.equal(hero.dataset.action,'now');assert.ok(nodes.score.textContent>=7);
 nodes.observe.value='Met het oog gezien';nodes.observe.events.change();assert.equal(JSON.parse(storage.get('aura-data-v3')).observations[0].kind,'Met het oog gezien');
});
