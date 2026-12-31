/* Lossless northern-European part of NOAA's one-degree OVATION grid.
 * Coordinates are implicit; source timestamps and 0–100 values remain unchanged. */
(function(root){
'use strict';
const M=60000, VERSION=1, LONS=[...Array.from({length:71},(_,i)=>i),...Array.from({length:30},(_,i)=>i-30)], HEIGHT=56, SIZE=LONS.length*HEIGHT;
const dates=(m,C)=>{const observed=C.time(m?.observed),forecast=C.time(m?.forecast);return observed!==null&&forecast!==null&&forecast>=observed-5*M&&forecast<=observed+120*M?{observed,forecast}:null;};
function encode(raw,C){
 const crop=C.compactOval(raw),d=dates({observed:crop?.['Observation Time'],forecast:crop?.['Forecast Time']},C);
 if(!crop||!d||crop.coordinates.length!==SIZE)return null;
 const cells=new Map();
 for(const [lon,lat,v] of crop.coordinates){
  if(!Number.isInteger(lon)||!Number.isInteger(lat)||!Number.isInteger(v)||v<0||v>100)return null;
  cells.set(lon+','+lat,v);
 }
 let hex='';
 for(const lon of LONS)for(let lat=35;lat<=90;lat++){const v=cells.get(lon+','+lat);if(v===undefined)return null;hex+=v.toString(16).padStart(2,'0');}
 return {observed:d.observed,forecast:d.forecast,hex};
}
function valid(m,now,C){
 const d=dates(m,C);
 if(!d||!Number.isFinite(m.observed)||!Number.isFinite(m.forecast)||d.observed>now+M||now-d.observed>100*M||d.forecast<now-15*M||typeof m.hex!=='string'||m.hex.length!==SIZE*2||!/^[0-9a-f]+$/.test(m.hex))return false;
 for(let i=0;i<m.hex.length;i+=2)if(parseInt(m.hex.slice(i,i+2),16)>100)return false;
 return true;
}
function decode(m,now,C){
 if(!valid(m,now,C))return null;
 const coordinates=[];let i=0;
 for(const lon of LONS)for(let lat=35;lat<=90;lat++){coordinates.push([lon,lat,parseInt(m.hex.slice(i,i+2),16)]);i+=2;}
 return {'Observation Time':new Date(m.observed).toISOString(),'Forecast Time':new Date(m.forecast).toISOString(),coordinates};
}
function read(raw,now,C){
 if(raw?.version!==VERSION||!Array.isArray(raw.frames))return [];
 return raw.frames.slice(0,8).filter(x=>valid(x,now,C));
}
function merge(previous,latest,now,C){
 const unique=new Map([...read(previous,now,C),...(valid(latest,now,C)?[latest]:[])].map(m=>[m.observed+'@'+m.forecast,m]));
 return {version:VERSION,frames:[...unique.values()].sort((a,b)=>a.observed-b.observed).slice(-8)};
}
const api={VERSION,SIZE,encode,decode,read,merge};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraModels=api;
})(typeof globalThis!=='undefined'?globalThis:this);
