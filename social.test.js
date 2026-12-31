const test=require('node:test'),assert=require('node:assert/strict'),S=require('./social-v8.js'),C=require('./core-v7.1.js');
const now=Date.parse('2027-01-21T20:00:00Z'),T={name:'Tromsø',lat:69.65,lon:18.96},A={name:'Alta',lat:69.97,lon:23.27},P=[T,A];
const raw=(patch={})=>({url:'https://mastodon.social/@example/123',created_at:new Date(now-8*S.M).toISOString(),visibility:'public',content:'<p>Aurora in Tromsø tonight!</p>',media_attachments:[{type:'image'}],...patch});
const spot=(items,loc=T,t=now)=>S.relevant(S.posts(items,t),loc,P,C.dist,t);
test('recent photo post matches selected city, not a distant route city',()=>{
 const r=spot([raw()]);assert.equal(r.length,1);assert.equal(r[0].place,'Tromsø');assert.equal(r[0].km,0);assert.equal(spot([raw()],A).length,0);
});
test('hashtags and names with alternate spelling are included',()=>{
 assert.equal(spot([raw({content:'<p>Beautiful sky</p>',tags:[{name:'Tromso'},{name:'northernlights'}]})]).length,1);
});
test('GPS matching is only to nearby named places, no unknown GPS location claims',()=>{
 assert.equal(spot([raw()],{name:'Mijn locatie',lat:69.7,lon:19}).length,1);
 assert.equal(spot([raw()],{name:'Mijn locatie',lat:65,lon:20}).length,0);
});
test('reject old / future / reshared / forecast / sensitive / negative / no photo / nonpublic posts',()=>{
 for(const patch of [
  {created_at:new Date(now-91*S.M).toISOString()},{created_at:new Date(now+5*S.M).toISOString()},
  {reblog:{}},{account:{bot:true}},{sensitive:true},{spoiler_text:'CW'},{content:'Aurora forecast in Tromsø'},
  {content:'Aurora in Tromsø last night'},{content:'No aurora in Tromsø'},{media_attachments:[{type:'video'}]},
  {visibility:'unlisted'},{content:'Aurora in Tromsø',url:'javascript:alert(1)'},{content:'Aurora in Tromsø, picture from last year'}
 ])assert.equal(spot([raw(patch)]).length,0,JSON.stringify(patch));
});
test('location match is exact, ambiguous Alta requires region context',()=>{
 assert.equal(spot([raw({content:'Aurora in Tromsøsundet'})]).length,0);
 assert.equal(spot([raw({content:'Aurora in Alta'})],A).length,0);
 assert.equal(spot([raw({content:'Aurora in Alta, Norway'})],A).length,1);
});
test('dedupe and time expiry after valid fetch',()=>{
 const p=S.posts([raw(),raw()],now);
 assert.equal(S.relevant(p,T,P,C.dist,now).length,1);
 assert.equal(S.relevant(p,T,P,C.dist,now+90*S.M).length,0);
});
test('public feed URLs are fixed hashtags only; X link uses selected place and photo filter',()=>{
 assert.equal(S.urls().length,6);
 for(const u of S.urls()){let p=new URL(u);assert.equal(p.hostname,'mastodon.social');assert.equal(p.searchParams.get('only_media'),'true');assert.ok(p.searchParams.getAll('any[]').length>=3);}
 const q=new URL(S.xSearch(T,P,C.dist)).searchParams.get('q');assert.match(q,/Tromsø/);assert.match(q,/has:images/);assert.match(q,/#northernlights/);
 assert.equal(S.xSearch({name:'Mijn locatie',lat:0,lon:0},P,C.dist),null);
});
test('Flickr requires a recent published and taken time, excludes old photos',()=>{
 const photo={title:'Aurora Tromsø',link:'https://www.flickr.com/photos/example/123/',published:new Date(now-8*S.M).toISOString(),date_taken:new Date(now-10*S.M).toISOString(),tags:'aurora tromso',media:{m:'https://live.staticflickr.com/example.jpg'}};
 assert.equal(S.flickr({items:[photo]},now).length,1);
 assert.equal(S.flickr({items:[{...photo,date_taken:new Date(now-4*3600000).toISOString()}]},now).length,0);
});
test('published snapshot includes only matched coarse place, links, source and timestamps; client rejects invalid input',()=>{
 const snapshot=S.publish(S.posts([raw(),raw({content:'aurora in a different country'})],now),P,now,{Mastodon:'ok',Flickr:'error'});
 assert.equal(snapshot.reports.length,1);assert.deepEqual(Object.keys(snapshot.reports[0]).sort(),['places','source','t','url']);
 assert.deepEqual(snapshot.reports[0].places,['Tromsø']);assert.ok(!JSON.stringify(snapshot).includes('tonight'));
 const clean=S.readSnapshot(snapshot,now);assert.equal(S.relevant(clean.reports,T,P,C.dist,now).length,1);
 assert.throws(()=>S.readSnapshot({version:1,reports:[]},now));
 assert.equal(S.readSnapshot({...snapshot,reports:[{...snapshot.reports[0],url:'javascript:alert(1)'}]},now).reports.length,0);
});
test('regional terms work without pretending to know distance; distant exact location overrides broad region',()=>{
 const regional=S.publish(S.posts([raw({content:'Aurora over Lofoten tonight'})],now),P,now,{Mastodon:'ok',Flickr:'ok'});
 assert.equal(regional.reports[0].places.length,0);assert.deepEqual(regional.reports[0].regions,['Lofoten']);
 const L={name:'Reine',lat:67.932,lon:13.089};
 const r=S.relevant(S.readSnapshot(regional,now).reports,L,P,C.dist,now)[0];assert.equal(r.regional,true);assert.equal(r.km,null);
 assert.equal(S.relevant(S.readSnapshot(regional,now).reports,T,P,C.dist,now).length,0);
 const distant=S.publish(S.posts([raw({content:'Aurora Kiruna tonight, Lofoten trip next week'})],now),P,now,{Mastodon:'ok',Flickr:'ok'});
 assert.equal(S.relevant(S.readSnapshot(distant,now).reports,L,P,C.dist,now).length,0);
});
test('recognizes independent regional spotting locations not on the route',()=>{
 const reports=S.publish(S.posts([raw({content:'Aurora in Kilpisjärvi, Lapland'})],now),P,now,{Mastodon:'ok',Flickr:'ok'});
 const r=S.relevant(S.readSnapshot(reports,now).reports,{name:'Mijn locatie',lat:69.05,lon:20.78},P,C.dist,now);
 assert.equal(r[0].place,'Kilpisjärvi');assert.equal(r[0].regional,false);
});
