(function(root){
'use strict';
const timezones={no:'Europe/Oslo',se:'Europe/Stockholm',fi:'Europe/Helsinki',de:'Europe/Berlin',nl:'Europe/Amsterdam',dk:'Europe/Copenhagen'};
const normalize=name=>String(name??'').split(' · ')[0].trim().toLocaleLowerCase('nl-NL');
const validPoint=(lat,lon)=>typeof lat==='number'&&typeof lon==='number'&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
function validate(input){
 if(!input||!Array.isArray(input.rows)||input.rows.length<2||input.rows.length>120)throw Error('Ongeldige reisplanning');
 const rows=input.rows.map(r=>{
  if(!r||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||typeof r.place!=='string'||!r.place.trim()||!validPoint(r.lat,r.lon)||!timezones[r.country]||!Array.isArray(r.steps)||r.steps.length>50||r.steps.some(x=>typeof x!=='string'||x.length>120))throw Error('Ongeldige reisplaats');
  const from=typeof r.from==='string'?r.from:null;
  return {date:r.date,place:r.place,country:r.country,lat:r.lat,lon:r.lon,steps:r.steps,from,fromCountry:r.fromCountry,fromLat:r.fromLat,fromLon:r.fromLon,unplanned:r.unplanned===true};
 });
 return {rows,syncedAt:typeof input.syncedAt==='string'&&Number.isFinite(Date.parse(input.syncedAt))?input.syncedAt:null};
}
function parse(text){
 // The published NORD file is treated as data, never executed.
 const match=String(text).match(/window\.NORD_PLAN\s*=\s*(\[[\s\S]*?\]);/);
 if(!match)throw Error('Reisplanning ontbreekt');
 const sync=String(text).match(/window\.NORD_SYNC\s*=\s*(\{[^\n]*\});/);
 return validate({rows:JSON.parse(match[1]),syncedAt:sync?JSON.parse(sync[1]).syncedAt:null});
}
function locations(input,legacy){
 const {rows,syncedAt}=validate(input),known=new Map(legacy.map(p=>[normalize(p.name),p])),points=new Map(),output=[],seen=new Set(),missing=[];
 // Prefer shipped/cached city points when close to the matching plan point; preserve legacy weather cache keys.
 function record(name,lat,lon,country){
  if(typeof name!=='string'||!name.trim()||!validPoint(lat,lon)||!timezones[country])return;
  const old=known.get(normalize(name));
  const roughKm=old?Math.hypot((old.lat-lat)*111,(old.lon-lon)*111*Math.cos(lat*Math.PI/180)):Infinity;
  points.set(normalize(name),old&&roughKm<=5?{...old,name}:{name,lat,lon,tz:timezones[country],key:'route:'+normalize(name)+':'+lat.toFixed(3)+':'+lon.toFixed(3)});
 }
 for(const r of rows){
  if(r.unplanned)continue;
  record(r.place,r.lat,r.lon,r.country);record(r.from,r.fromLat,r.fromLon,r.fromCountry);
 }
 for(const r of rows){
  if(r.unplanned)continue;
  for(const name of [r.from,...r.steps,r.place]){
   if(!name||/^Nachtboot\b/i.test(name))continue;
   const n=normalize(name);if(seen.has(n))continue;seen.add(n);
   const p=points.get(n)||known.get(n);
   if(p)output.push({...p,name});else missing.push(name);
  }
 }
 if(!output.length)throw Error('Geen bruikbare reisplaatsen');
 return {places:output,missing,syncedAt};
}
const fallback={
  "rows": [
    {
      "date": "2027-01-21",
      "place": "Kiel",
      "country": "de",
      "lat": 54.3227085,
      "lon": 10.135555,
      "from": "Schijndel",
      "fromCountry": "nl",
      "fromLat": 51.6176954,
      "fromLon": 5.4362541,
      "steps": [
        "Schijndel",
        "Kiel",
        "Nachtboot Kiel – Göteborg"
      ]
    },
    {
      "date": "2027-01-22",
      "place": "Alvdal",
      "country": "no",
      "lat": 62.1312556322348,
      "lon": 10.568360020518753,
      "from": "Göteborg",
      "fromCountry": "se",
      "fromLat": 57.7072326,
      "fromLon": 11.9670171,
      "steps": [
        "Göteborg",
        "Alvdal"
      ]
    },
    {
      "date": "2027-01-23",
      "place": "Mo i Rana",
      "country": "no",
      "lat": 66.3110969,
      "lon": 14.1386991,
      "from": "Alvdal",
      "fromCountry": "no",
      "fromLat": 62.1312556322348,
      "fromLon": 10.568360020518753,
      "steps": [
        "Alvdal",
        "Mo i Rana"
      ]
    },
    {
      "date": "2027-01-24",
      "place": "Reine",
      "country": "no",
      "lat": 67.9324675,
      "lon": 13.0887684,
      "from": "Mo i Rana",
      "fromCountry": "no",
      "fromLat": 66.3110969,
      "fromLon": 14.1386991,
      "steps": [
        "Mo i Rana",
        "Bodø",
        "Reine"
      ]
    },
    {
      "date": "2027-01-25",
      "place": "Leknes",
      "country": "no",
      "lat": 68.1474646,
      "lon": 13.6115311,
      "from": "Reine",
      "fromCountry": "no",
      "fromLat": 67.9324675,
      "fromLon": 13.0887684,
      "steps": [
        "Reine",
        "Leknes"
      ]
    },
    {
      "date": "2027-01-26",
      "place": "Svolvær",
      "country": "no",
      "lat": 68.2321709,
      "lon": 14.5646019,
      "from": "Leknes",
      "fromCountry": "no",
      "fromLat": 68.1474646,
      "fromLon": 13.6115311,
      "steps": [
        "Leknes",
        "Henningsvær",
        "Svolvær"
      ]
    },
    {
      "date": "2027-01-27",
      "place": "Tromsø",
      "country": "no",
      "lat": 69.6516345,
      "lon": 18.9558585,
      "from": "Svolvær",
      "fromCountry": "no",
      "fromLat": 68.2321709,
      "fromLon": 14.5646019,
      "steps": [
        "Svolvær",
        "Bergsbotn",
        "Tromsø"
      ]
    },
    {
      "date": "2027-01-28",
      "place": "Honningsvåg",
      "country": "no",
      "lat": 70.9802638,
      "lon": 25.977841,
      "from": "Tromsø",
      "fromCountry": "no",
      "fromLat": 69.6516345,
      "fromLon": 18.9558585,
      "steps": [
        "Tromsø",
        "Alta",
        "Honningsvåg"
      ]
    },
    {
      "date": "2027-01-29",
      "place": "Lakselv",
      "country": "no",
      "lat": 70.0524983,
      "lon": 24.9606571,
      "from": "Honningsvåg",
      "fromCountry": "no",
      "fromLat": 70.9802638,
      "fromLon": 25.977841,
      "steps": [
        "Honningsvåg",
        "Noordkaap",
        "Lakselv"
      ]
    },
    {
      "date": "2027-01-30",
      "place": "Lakselv",
      "country": "no",
      "lat": 70.0524983,
      "lon": 24.9606571,
      "from": "Lakselv",
      "fromCountry": "no",
      "steps": [],
      "unplanned": true
    },
    {
      "date": "2027-01-31",
      "place": "Lakselv",
      "country": "no",
      "lat": 70.0524983,
      "lon": 24.9606571,
      "from": "Lakselv",
      "fromCountry": "no",
      "steps": [],
      "unplanned": true
    },
    {
      "date": "2027-02-01",
      "place": "Luleå",
      "country": "se",
      "lat": 65.5831187,
      "lon": 22.1459535,
      "from": "Lakselv",
      "fromCountry": "no",
      "fromLat": 70.0524983,
      "fromLon": 24.9606571,
      "steps": [
        "Lakselv",
        "Saariselkä",
        "Rovaniemi",
        "Luleå"
      ]
    },
    {
      "date": "2027-02-02",
      "place": "Gävle",
      "country": "se",
      "lat": 60.6750132,
      "lon": 17.1467019,
      "from": "Luleå",
      "fromCountry": "se",
      "fromLat": 65.5831187,
      "fromLon": 22.1459535,
      "steps": [
        "Luleå",
        "Gävle"
      ]
    },
    {
      "date": "2027-02-03",
      "place": "Göteborg",
      "country": "se",
      "lat": 57.7072326,
      "lon": 11.9670171,
      "from": "Gävle",
      "fromCountry": "se",
      "fromLat": 60.6750132,
      "fromLon": 17.1467019,
      "steps": [
        "Gävle",
        "Stockholm",
        "Göteborg",
        "Nachtboot Göteborg – Kiel"
      ]
    },
    {
      "date": "2027-02-04",
      "place": "Schijndel",
      "country": "nl",
      "lat": 51.6176954,
      "lon": 5.4362541,
      "from": "Kiel",
      "fromCountry": "de",
      "fromLat": 54.3227085,
      "fromLon": 10.135555,
      "steps": [
        "Kiel",
        "Schijndel"
      ]
    }
  ],
  "syncedAt": "2026-12-30T12:55:09.663720+00:00"
};
const api={parse,validate,locations,fallback};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraRoute=api;
})(globalThis);
