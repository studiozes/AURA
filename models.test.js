const test=require('node:test'),assert=require('node:assert/strict'),P=require('./models-v9.js'),C=require('./core-v7.1.js');
const now=Date.parse('2027-01-21T20:00:00Z'),time=t=>new Date(t).toISOString();
function grid(t=now-20*C.M){
 const coords=[];
 for(let lon=0;lon<360;lon++)for(let lat=35;lat<=90;lat++)coords.push([lon,lat,(lon*3+lat*7)%101]);
 return {'Observation Time':time(t),'Forecast Time':time(t+30*C.M),coordinates:coords};
}
test('lossless rectangular Europe raster retains exact NOAA coordinates, values and geometry',()=>{
 const raw=grid(),packed=P.encode(raw,C);assert.ok(packed);assert.equal(packed.hex.length,P.SIZE*2);
 const decoded=P.decode(packed,now,C),old=C.compactOval(raw);
 assert.deepEqual(decoded.coordinates,old.coordinates);
 for(const loc of [{lat:69.97,lon:23.27},{lat:67.93,lon:13.09},{lat:68.42,lon:27.42},{lat:51.6,lon:5.54}]){
  assert.deepEqual(C.oval(decoded,loc),C.oval(old,loc));
 }
});
test('rejects malformed, future and stale grid or incomplete data; never invents missing cells',()=>{
 const frame=P.encode(grid(),C);assert.equal(P.decode({...frame,hex:'a'+frame.hex},now,C),null);
 assert.equal(P.decode({...frame,hex:'ff'+frame.hex.slice(2)},now,C),null);
 assert.equal(P.decode({...frame,observed:now+5*C.M},now,C),null);
 assert.equal(P.decode(P.encode(grid(now-120*C.M),C),now,C),null);
 const incomplete=grid();incomplete.coordinates.splice(35,1);assert.equal(P.encode(incomplete,C),null);
});
test('keeps bounded, deduplicated time-valid current and future frames; failure preserves earlier valid models',()=>{
 const a=P.encode(grid(now-35*C.M),C),b=P.encode(grid(now-20*C.M),C);
 const cache=P.merge(P.merge(null,a,now,C),b,now,C);
 assert.equal(cache.frames.length,2);
 assert.equal(P.merge(cache,b,now,C).frames.length,2);
 assert.equal(P.merge(cache,null,now,C).frames.length,2);
 assert.equal(P.merge(cache,null,now+120*C.M,C).frames.length,0);
});
