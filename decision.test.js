const test=require('node:test'),assert=require('node:assert/strict'),D=require('./decision-v9.js'),C=require('./core-v7.1.js');
const active={title:'Ga nu kijken',score:8,note:'',confidence:'Regionale meting'},clear=C.viewing(0,-20,10000,0);
const unknown={title:'Activiteit onbekend',score:null,note:'Geen gegevens',confidence:'Onbekend'};
const decide=(base=active,view=clear,measured={},online=true)=>D.decide({base,view,measured,loc:{lat:69.65},online});
test('positive regional confirmation cannot weaken a stronger local action or change model index',()=>{
 const a=decide(active,clear,{optical:{km:200}});assert.equal(a.action,'now');assert.equal(a.score,8);
});
test('camera-only event creates a real look action but never invents a model index',()=>{
 const a=decide(unknown,clear,{optical:{km:100}});assert.equal(a.action,'now');assert.equal(a.score,null);assert.equal(a.assessed,true);
 const b=decide(unknown,clear,{optical:{km:220}});assert.equal(b.action,'check');
});
test('daylight is dominant; cloud conflict avoids false certainty; camera alone cannot prove local clear sky',()=>{
 assert.equal(decide(active,C.viewing(0,0,10000,0),{optical:{km:100}}).action,'daylight');
 assert.equal(decide(active,clear,{airportLimits:true}).title,'Controleer de hemel');
 assert.equal(decide(active,C.viewing(100,-20,10000,0),{optical:{km:100}}).action,'clearing');
 assert.equal(decide(unknown,C.viewing(null,-20,null,null),{optical:{km:100}}).title,'Controleer de hemel');
 assert.equal(decide(unknown,clear,{radarLimits:true}).action,'unknown');
});
test('offline positive advice explicitly qualified and becomes a visual check; no live claim',()=>{
 const a=decide(active,clear,{},false);assert.equal(a.action,'check');assert.match(a.note,/Geen live/);assert.equal(a.alert,true);
});
test('observation evaluation uses same visible decision and recognizes camera-only advice',()=>{
 const a=decide(unknown,clear,{optical:{km:110}}),s={...a,version:5,sun:-20};
 const old={version:4,sun:-20,score:null,tier:2,evidence:{optical:{km:10}},advice:'Ga nu kijken'};
 const out=D.evaluate([{kind:'Met het oog gezien',snapshot:s},{kind:'Met het oog gezien',snapshot:old},{kind:'Hemel onzichtbaar',snapshot:s}],C);
 assert.equal(out.hit,2);assert.equal(out.excluded,1);
});
test('time labels avoid minute precision caused by truncation of the six-hour horizon',()=>{
 const now=Date.parse('2027-01-21T11:54:00Z'),start=Date.parse('2027-01-21T15:00:00Z'),end=now+6*C.H;
 const fmt=t=>new Date(t).toISOString().slice(11,16);
 assert.equal(D.windowLabel({start},now,end,end,false,fmt,C.H),'15:00 – ca. 18:00');
 assert.equal(D.windowLabel({start:now-C.M},now,end,end,false,fmt,C.H),'Ook de komende uren');
});
