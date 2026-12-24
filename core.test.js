const test=require('node:test'),assert=require('node:assert/strict'),C=require('./core.js');
const now=Date.parse('2026-01-21T20:00:00Z'),loc={lat:69.65,lon:18.95};
test('missing values and UTC stay distinct',()=>{assert.equal(C.number(null),null);assert.equal(C.number(''),null);assert.equal(C.range(0,0,9),0);assert.equal(C.time('2026-01-21 20:00:00'),now);assert.equal(C.time('nonsense'),null);assert.equal(C.fresh(now-2*C.H,now,C.H),false);});
test('modern and legacy NOAA kp',()=>{assert.equal(C.kp([{time_tag:'2026-01-21 20:00:00',Kp:2.33}])[0].kp,2.33);assert.equal(C.kp([['time_tag','kp','observed'],['2026-01-21 20:00:00','0','predicted']])[0].kp,0);});
test('solar inactive and missing data excluded',()=>{assert.equal(C.solar([{active:false,time_tag:'2026-01-21 20:00:00',bz_gsm:3},{active:true,time_tag:'2026-01-21 19:59:00',bz_gsm:-6}], 'mag')[0].bz,-6);assert.equal(C.solar([{time_tag:'2026-01-21 20:00:00',bz_gsm:null}], 'mag').length,0);});
test('oval local zero and nearby activity retained',()=>{let v=C.oval({'Observation Time':'2026-01-21 19:30:00','Forecast Time':'2026-01-21 20:30:00',coordinates:[[19,70,0],[20,71,80],[190,70,100]]},loc);assert.equal(v.overhead,0);assert.ok(v.nearby>30&&v.nearby<80);assert.equal(C.oval({coordinates:[[180,0,90]]},loc),null);});
test('region rejects distant and stale station',()=>{const st={Station:'Local',Time:'2026-01-21 19:55:00','R-index':50,'Geographic latitude':69.5,'Geographic longitude':19,'Limit value lower':20,'Limit value higher':40};assert.equal(C.regional({data:{TRO:st}},loc,now).level,'Sterk');assert.equal(C.regional({data:{TRO:{...st,Time:'2026-01-21 18:55:00'}}},loc,now),null);assert.equal(C.regional({data:{TRO:{...st,'Geographic longitude':90}}},loc,now),null);});
test('darkness and cloud limit index; missing or stale space weather gives no score',()=>{let ov={observed:now,forecast:now,overhead:80,nearby:80};assert.equal(C.nowScore(ov,null,C.viewing(100,-30,10000,0),now).score,1);assert.equal(C.nowScore(ov,null,C.viewing(0,5,10000,0),now).score,1);assert.equal(C.nowScore(ov,null,C.viewing(null,-30,null,null),now).score,null);assert.equal(C.nowScore({...ov,observed:now-5*C.H},null,C.viewing(0,-30,10000,0),now).score,null);assert.ok(C.nowScore(ov,null,C.viewing(0,-30,10000,0),now).score===7);});
test('winter high-latitude sun is below horizon at local night',()=>{assert.ok(C.sunAltitude(now,loc.lat,loc.lon)<-15);assert.ok(C.sunAltitude(Date.parse('2026-06-21T12:00:00Z'),loc.lat,loc.lon)>35);});
test('best window never joins separate clear hours',()=>{const v=score=>({score});let rows=[{t:now,view:v(.9)},{t:now+C.H,view:v(.8)},{t:now+2*C.H,view:v(.1)},{t:now+3*C.H,view:v(.6)}];assert.equal(C.bestWindow(rows).end,now+2*C.H);});
test('27-day outlook text parses max Kp only',()=>{assert.equal(C.dailyOutlook('2026 Jan 21 135 12 4')[0].kp,4);});
test('future model cannot masquerade as current activity; distant station does not override',()=>{
 const ov={observed:now-20*C.M,forecast:now+40*C.M,overhead:90,nearby:90},view=C.viewing(0,-25,10000,0);
 assert.equal(C.nowScore(ov,null,view,now).score,null);
 assert.equal(C.nowScore(ov,{d:449,v:100,hi:40,lo:20},view,now).score,null);
 assert.ok(C.nextScore(ov,view,now).score>=8);
 assert.equal(C.nextScore({...ov,observed:now-4*C.H},view,now),null);
});
test('strong nearby regional disturbance triggers immediate viewing despite quiet model',()=>{
 const ov={observed:now,forecast:now,overhead:0,nearby:0};
 const a=C.nowScore(ov,{d:50,v:100,hi:40,lo:20},C.viewing(0,-25,10000,0),now);
 assert.ok(a.score>=7);assert.equal(a.title,'Ga nu kijken');assert.match(a.confidence,/tegen/);
});
test('trend needs temporal continuity, not repeated polling',()=>{
 const rows=[{t:now-16*C.M,bz:-3},{t:now-8*C.M,bz:-4},{t:now,bz:-5}];
 assert.equal(C.solarTrend(rows,now).label,'Aanhoudend zuid');
 assert.equal(C.solarTrend([rows[2],rows[2],rows[2]],now),null);
 assert.equal(C.solarTrend([rows[0],{t:now-1*C.M,bz:-3},rows[2]],now+20*C.M),null);
});
test('moon bounded; elevation falls with distance',()=>{
 const m=C.moon(now,loc.lat,loc.lon);assert.ok(m.alt>=-90&&m.alt<=90&&m.pct>=0&&m.pct<=100);
 assert.ok(C.elevation(100)>C.elevation(700));assert.ok(C.elevation(1000)<C.elevation(700));
});

test('regional strength cannot override daylight, thick cloud or old measurement',()=>{
 const st={d:50,v:100,hi:40,lo:20,t:now};
 assert.equal(C.nowScore(null,st,C.viewing(0,5,10000,0),now).title,'Te licht');
 assert.notEqual(C.nowScore(null,st,C.viewing(100,-30,10000,0),now).title,'Ga nu kijken');
 assert.equal(C.nowScore(null,{...st,t:now-20*C.M},C.viewing(0,-30,10000,0),now).score,null);
 assert.match(C.nowScore(null,st,C.viewing(null,-30,null,null),now).title,/Sterk signaal/);
});
test('retained model supplies current time separately from newer future model',()=>{
 const grid=(obs,target,v)=>({'Observation Time':new Date(obs).toISOString(),'Forecast Time':new Date(target).toISOString(),coordinates:[[19,70,v]]});
 const earlier=grid(now-40*C.M,now,80),later=grid(now-5*C.M,now+35*C.M,20);
 const a=C.selectOval(C.rememberOval([earlier],later,now),loc,now);
 assert.equal(a.current.overhead,80);assert.equal(a.next.overhead,20);
 assert.equal(C.selectOval([earlier],loc,now+40*C.M).current,null);
});
test('propagated data freshness, nullable values and pressure',()=>{
 const rows=[['time_tag','speed','density','temperature','bx','by','bz','bt','vx','vy','vz','propagated_time_tag']];
 for(let i=0;i<20;i++)rows.push([new Date(now-(20-i)*C.M).toISOString(),500,5,0,0,1,-5,6,null,null,null,new Date(now+(20+i)*C.M).toISOString()]);
 rows.push([new Date(now).toISOString(),-999,-999,0,0,0,-999,0,0,0,0,new Date(now+40*C.M).toISOString()]);
 const r=C.propagated(rows,now),d=C.solarDetails(r,now);
 assert.equal(r.length,20);assert.equal(d.avg,-5);assert.equal(d.trend.label,'Aanhoudend zuid');assert.ok(Math.abs(d.pressure-2.09075)<.00001);
 assert.equal(d.arrival,now+39*C.M);assert.equal(C.solarDetails(r,now+2*C.H).mag,undefined);
});
test('Hp30 uses completed half hours, excludes missing values and allows above 9',()=>{
 const r=C.hp30({datetime:[new Date(now-C.H).toISOString(),new Date(now-30*C.M).toISOString(),new Date(now).toISOString()],Hp30:[-1,10.33,4],status:['pre','pre','pre']},now);
 assert.equal(r.length,1);assert.equal(r[0].hp,10.33);
});
test('RX valid interval survives missing observed value and uses station distance',()=>{
 const raw={data:{KIL:{time:new Date(now-10*C.M).toISOString(),RX:{value:null},RXmin:{value:40},RXmax:{value:170}}}};
 const r=C.rx(raw,{id:'KIL',d:300},now);
 assert.equal(r.v,null);assert.equal(r.max,170);assert.equal(C.rx(raw,{id:'KIL',d:300},now+2*C.H),null);
});
test('night boundary follows local time and not UTC noon',()=>{
 assert.equal(C.nightKey(Date.parse('2027-01-21T11:30Z'),'Europe/Oslo'),'2027-01-21');
 assert.equal(C.nightKey(Date.parse('2027-01-21T10:30Z'),'Europe/Oslo'),'2027-01-20');
});
test('WMM dipole magnetic latitude is approximate and bounded',()=>{
 assert.ok(C.magneticLat(80.85,-72.76)>89);
 assert.ok(C.magneticLat(69.65,18.95)<69.65);
 assert.ok(Math.abs(C.magneticLat(0,0))<15);
});
const mkStation=(lat,lon,t,v)=>({'Geographic latitude':lat,'Geographic longitude':lon,'R-index':v,'Limit value lower':20,'Limit value higher':60,Time:new Date(t).toISOString()});
test('network chooses strong nearby signal rather than closer quiet station',()=>{
 const raw={data:{A:mkStation(69.65,18.95,now,1),B:mkStation(69.3,19.1,now,80)}};
 const n=C.regionalNetwork(raw,[],loc,now);
 assert.equal(n.local.id,'B');assert.equal(n.discord,true);
 const a=C.assess(null,n,C.viewing(0,-25,10000,0),now,loc);
 assert.equal(a.title,'Ga nu kijken');assert.match(a.confidence,/verschillen/);
});
test('remote regional stations encourage a quick visual check, not a local numeric score',()=>{
 const l={lat:67.93,lon:13.09},raw={data:{KIL:mkStation(69.05,20.79,now,95),MUO:mkStation(68.02,23.53,now,35)}};
 const n=C.regionalNetwork(raw,[],l,now);
 assert.equal(n.local,null);assert.ok(n.active>=1);assert.equal(n.corroborated,true);
 const a=C.assess(null,n,C.viewing(0,-25,10000,0),now,l);
 assert.equal(a.title,'Kijk even buiten');assert.equal(a.score,null);
 assert.equal(C.watchSignal(a,n,C.viewing(0,-25,10000,0),null,null,now).tier,1);
});
test('regional increase requires distinct temporally continuous samples, not repeated polling',()=>{
 const make=(t,v)=>({data:{A:mkStation(69.65,18.95,t,v)}});
 let h=C.mergeRegional([],make(now-10*C.M,10),now);
 h=C.mergeRegional(h,make(now-5*C.M,18),now);h=C.mergeRegional(h,make(now,35),now);
 const n=C.regionalNetwork(make(now,35),h,loc,now);
 assert.equal(n.increase,true);assert.equal(n.rising,1);
 const repeated=C.mergeRegional([],make(now,35),now);
 assert.equal(C.regionalNetwork(make(now,35),[...repeated,...repeated,...repeated],loc,now).increase,false);
 assert.equal(C.regionalNetwork(make(now-20*C.M,100),h,loc,now).stations.length,0);
});
test('ensemble requires adequate valid individual scenarios; ignores statistical aggregates',()=>{
 const hourly={time:[new Date(now).toISOString(),new Date(now+C.H).toISOString()],cloud_cover:[30,null],cloud_cover_mean:[50,10]};
 for(let i=1;i<=19;i++)hourly['cloud_cover_member'+String(i).padStart(2,'0')]=[i<15?20:95,i<5?20:null];
 const r=C.ensemble({hourly});
 assert.equal(r.length,1);assert.equal(r[0].n,20);assert.equal(r[0].clear,15);assert.equal(C.ensembleLabel(r[0]).label,'Veel heldere scenario’s');
 assert.equal(C.ensemble({hourly:{time:hourly.time,cloud_cover:[20,20]}}).length,0);
});
test('cloud scenario alternatives preserve uncertainty and cannot bypass darkness',()=>{
 const e={n:40,clear:20,median:50,low:10,high:90};
 const dark={t:now,sun:-25,ensemble:e,view:{score:.1}},day={...dark,t:now+C.H,sun:10};
 assert.equal(C.alternativeWindow([day,dark]),dark);
 assert.equal(C.alternativeWindow([day]),null);
 assert.equal(C.windowConfidence({start:now,end:now+C.H},[dark]).label,'Wolken onzeker');
});
test('watch never announces aurora on positive solar wind alone when cloudy or daytime',()=>{
 const solar={arrival:now+30*C.M,avg:-6,trend:{label:'Aanhoudend zuid'}},quiet={title:'Beperkte indicatie'};
 assert.equal(C.watchSignal(quiet,{},C.viewing(100,-25,10000,0),null,solar,now).tier,0);
 assert.equal(C.watchSignal(quiet,{},C.viewing(0,5,10000,0),null,solar,now).tier,0);
 assert.equal(C.watchSignal(quiet,{},C.viewing(0,-25,10000,0),null,solar,now).tier,1);
});
test('evaluation separates eye/camera, unknown and blocked sky observations',()=>{
 const obs=(kind,score,tier)=>({kind,snapshot:{score,tier}});
 const r=C.evaluateObservations([obs('Met het oog gezien',8,2),obs('Met het oog gezien',2,0),obs('Niet gezien, hemel helder',8,2),obs('Niet gezien, hemel helder',2,0),obs('Alleen met camera gezien',2,0),obs('Hemel onzichtbaar',8,2),obs('Met het oog gezien',null,1)]);
 assert.deepEqual(r,{hit:1,miss:1,falseAlert:1,quiet:1,excluded:3});
});
test('historical replay excludes future measurements and unobservable labels',()=>{
 const replay=require('./replay.js'),case1={t:now,loc:{lat:69.65,lon:18.95},regional:{data:{A:mkStation(69.65,18.95,now,1),B:mkStation(69.3,19.1,now,80)}},weather:{issued:now-C.H,cloud:0,vis:10000,precip:0},observed:'eye'};
 const future={...case1,regional:{data:{A:mkStation(69.65,18.95,now+5*C.M,100)}}};
 const r=replay([case1,future,{...case1,observed:'obscured'}]);
 assert.equal(r.v3.miss,1);assert.equal(r.v4.hit,1);assert.equal(r.v3.unknown,1);assert.equal(r.v4.unknown,1);assert.equal(r.excluded,1);
});
