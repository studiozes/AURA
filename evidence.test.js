const test=require('node:test'),assert=require('node:assert/strict'),E=require('./evidence-v8.js'),C=require('./core-v7.1.js');
const now=Date.parse('2027-01-21T20:00:00Z'),time=t=>new Date(t).toISOString(),T={lat:69.97,lon:23.27},K={lat:67.85,lon:20.23};
const metar=(patch={})=>({icaoId:'ENAT',reportTime:time(now-E.M),cover:'BKN',visib:1.5,clouds:[{cover:'BKN',base:500}],...patch});
const pack=(patch={})=>E.read({version:1,sources:{metar:'ok',radar:'ok',irf:'ok'},...patch},now);
const view=C.viewing(0,-20,10000,0),base={title:'Ga nu kijken',score:8};
test('METAR normalizes statute miles, low ceiling and observed location without claiming clear sky',()=>{
 const rows=E.metar([metar(),metar({icaoId:'ENLK',cover:'CAVOK',visib:'6+',clouds:[]})],now);
 assert.equal(rows[0].vis,2.4);assert.equal(rows[1].vis,9.7);
 const near=E.local(pack({metar:rows}),T,now,C);assert.equal(near.airportLimits,true);
 assert.equal(E.advice(base,view,near).title,'Controleer de hemel');
 const far=E.local(pack({metar:rows}),{lat:70.5,lon:23.3},now,C);assert.equal(far.airport,null);
 const clear=E.local(pack({metar:rows}),{lat:68.15,lon:13.6},now,C);assert.equal(clear.airportLimits,false);
 assert.equal(E.advice({title:'Activiteit onbekend'},view,clear),null);
});
test('airport data missing/stale/future rejected; stale location never affects advice',()=>{
 const older=E.metar([metar({reportTime:time(now-66*E.M)})],now);assert.equal(E.local(pack({metar:older}),T,now,C).airport,null);
 assert.equal(E.metar([metar({reportTime:time(now+10*E.M)})],now).length,0);
 assert.equal(E.metar([metar({icaoId:'UNKN'})],now).length,0);
 assert.equal(E.local(pack({metar:[{id:'ENAT',t:now,vis:null,cover:null,layers:[]}]}),T,now,C).airportLimits,false);
});
const radarFixture=(coverage='ok',rate=1)=>({properties:{meta:{updated_at:time(now-E.M),radar_coverage:coverage},timeseries:[rate,0,0,0,0].map((rate,i)=>({time:time(now+i*5*E.M),data:{instant:{details:{precipitation_rate:rate}}}}))}});
test('radar needs valid coverage and timestamp; three contiguous estimates for dry window',()=>{
 const site=E.airports.find(p=>p.id==='ENAT'),r=E.radar(radarFixture(),site,now);
 assert.equal(r.dry,now+5*E.M);assert.equal(r.rate,1);
 assert.equal(E.radar(radarFixture('no coverage'),site,now),null);
 const e=E.local(pack({radar:[r]}),T,now,C);assert.equal(e.radarLimits,true);assert.match(E.advice(base,view,e).note,/radar/);
 assert.equal(E.local(pack({radar:[r]}),T,now+30*E.M,C).radar,null);
 const broken=radarFixture();broken.properties.timeseries.splice(2,2);assert.equal(E.radar(broken,site,now).dry,null);
});
const csv=(t,a='5.0')=>'Source of Data Swedish Institute of Space Physics\nStation Name Kiruna\nDATE,TIME,DOY,Diff,Arc,Strong,void,cloud,<L>,L^3,et\n'+time(t).slice(0,10)+','+time(t).slice(11,19)+',21,1.0,2.0,'+a+',10.0,0.0,7.0,2.0,0.05\n';
test('IRF uses only recent source-owned alert with supporting timestamp; no own detection from pixels',()=>{
 const t=now-2*E.M,c=E.camera(csv(t),time(t).slice(0,-5),now);
 assert.equal(c.alert,t);assert.equal(E.camera(csv(t),time(now-30*E.M),now).alert,null);
 assert.equal(E.camera(csv(now-30*E.M),time(t),now).alert,null);
 assert.equal(E.camera(csv(t),time(now+5*E.M),now).alert,null);
 assert.equal(E.camera(csv(t),time(t-5*E.M),now).alert,null);
 const e=E.local(pack({camera:c}),K,now,C);
 assert.ok(e.optical);assert.equal(E.advice({title:'Activiteit onbekend'},view,e).title,'Ga nu kijken');
 assert.equal(E.advice(base,C.viewing(0,0,10000,0),e),null);
 assert.equal(E.advice(base,C.viewing(100,-20,10000,0),e).title,'Kijk bij een opklaring');
 assert.equal(E.advice(base,C.viewing(null,-20,null,null),e).title,'Controleer de hemel');
 assert.equal(E.local(pack({camera:c}),{lat:64,lon:20},now,C).optical,null);
 assert.equal(E.local(pack({camera:c}),K,now+21*E.M,C).optical,null);
});
test('snapshot rejects unknown fields, invalid ranges, blocked radar and invalid camera time',()=>{
 const e=E.read({version:1,sources:{metar:'ok',radar:'ok',irf:'ok'},camera:{t:now+50*E.M,alert:now},metar:[{id:'ENAT',t:now,vis:-9,cover:'fake',layers:[]}],radar:[{id:'ENAT',t:now,valid:now,rate:-1}]},now);
 assert.equal(e.camera,null);assert.equal(e.radar.length,0);assert.equal(e.metar[0].vis,null);assert.equal(e.metar[0].cover,null);
 assert.equal(E.read(null,now).sources.irf,'error');
});
test('replay compares v8 with earlier model without using snapshots issued later',()=>{
 const replay=require('./replay.js'),t=now-2*E.M,case1={t:now,loc:K,weather:{issued:now-E.M,cloud:0,vis:10000,precip:0},observed:'eye',snapshot:{scannedAt:now-E.M,evidence:{version:1,sources:{irf:'ok'},camera:{t,alert:t}}}};
 const x=replay([case1,{...case1,snapshot:{...case1.snapshot,scannedAt:now+E.M}}]);
 assert.equal(x.evidenceCases,1);assert.equal(x.v8.hit,1);assert.equal(x.v8.unknown,1);assert.equal(x.v4.hit,0);
});
