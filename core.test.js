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
test('strong regional disturbance does not erase quiet model',()=>{
 const ov={observed:now,forecast:now,overhead:0,nearby:0};
 const a=C.nowScore(ov,{d:50,v:100,hi:40,lo:20},C.viewing(0,-25,10000,0),now);
 assert.ok(a.score<=4);assert.match(a.confidence,/tegen/);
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
