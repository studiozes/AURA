/* One user-facing decision. Model index remains a separate diagnostic, not a probability.
 * Weather can limit advice; positive corroboration never weakens a stronger valid signal. */
(function(root){
'use strict';
function decide({base,view,measured={},network={},loc={},online=true}){
 const result=(action,title,note,reason,assessed=true)=>({...base,action,title,note,reason,assessed,alert:['now','check','regular'].includes(action),tier:action==='now'?2:['check','regular'].includes(action)?1:0});
 if(view.reason==='daglicht')return result('daylight','Te licht','','daylight',false);
 const active=base.title==='Ga nu kijken',strong=base.title.includes('Sterk signaal')||network.local?.level==='Sterk';
 const alertBase=active||strong||['Kijk even buiten','Kijk regelmatig','Wees alert · controleer de hemel','Zoek een heldere opening'].includes(base.title);
 const limited=measured.airportLimits||measured.radarLimits, blocked=view.score!==null&&view.score<.28;
 const cam=measured.optical, cameraNote=cam?'Recent camerasignaal in Kiruna ('+Math.round(cam.km)+' km hemelsbreed). ':'';
 let decision;
 const measuredReason=measured.radarLimits?'Nabije radar meldt neerslag.': 'Nabije luchthaven meldt beperkt zicht.';
 if((cam||alertBase)&&(limited||blocked)){
  const note=cameraNote+(limited?measuredReason:'Bewolking beperkt mogelijk het zicht.');
  decision=result(blocked?'clearing':'check',blocked?'Kijk bij een opklaring':'Controleer de hemel',note+' Kijk bij vrij zicht.',cam?'optical-weather':'weather');
 }else if(cam){
  if(view.score===null)decision=result('check','Controleer de hemel',cameraNote+'Lokaal zicht onbekend.','optical');
  else if(active||(cam.km<=125&&view.score>=.4))decision=result('now','Ga nu kijken',cameraNote+'Kijk bij vrij zicht.','optical');
  else decision=result('check','Kijk even buiten',cameraNote+'Kijk bij vrij zicht.','optical');
 }else if(active){
  const conflict=network.discord||base.confidence==='Signalen spreken elkaar tegen';
  decision=result('now','Ga nu kijken',conflict?'Signalen verschillen. Kijk bij een heldere opening.':network.local?.level==='Sterk'?'Sterk magnetisch signaal. Kijk bij vrij zicht.':'Activiteit en verwacht zicht zijn gunstig.','activity');
 }else if(strong||base.title==='Wees alert · controleer de hemel'){
  decision=result('check','Controleer de hemel','Regionaal sterk signaal. Controleer of de hemel vrij is.','activity');
 }else if(base.title==='Kijk regelmatig'){
  decision=result('regular','Kijk regelmatig','Activiteit mogelijk. Benut heldere momenten.','activity');
 }else if(base.title==='Kijk even buiten'){
  decision=result('check','Kijk even buiten',base.confidence==='Regionaal vroegsignaal'?'Activiteit in de regio. Kijk bij vrij zicht.':'Kijk bij helder zicht. Ook bij lage activiteit kan aurora verschijnen.','activity');
 }else if(base.title==='Activiteit onbekend'||base.title==='Zicht onbekend'){
  decision=result('unknown',base.title,limited?measuredReason+' Actuele activiteit onbekend.':loc.lat>=65&&view.score>=.4?'Kijk regelmatig bij vrij zicht. Actuele activiteit onbekend.':base.note,'unknown',false);
 }else if(blocked||base.title.startsWith('Zoek een heldere')){
  decision=result('clearing','Kijk bij een opklaring','Bewolking beperkt mogelijk het zicht.','weather',Number.isFinite(base.score));
 }else{
  decision=result('quiet','Beperkte indicatie','Een rustig signaal sluit noorderlicht niet uit.','activity',Number.isFinite(base.score));
 }
 if(!online&&decision.action==='now'){
  return {...decision,action:'check',tier:1,title:'Kijk even buiten',note:'Laatste metingen waren gunstig. Geen live gegevens; controleer zelf de hemel.'};
 }
 return decision;
}
function evaluate(logs){
 const out={hit:0,miss:0,falseAlert:0,quiet:0,excluded:0};
 for(const r of logs||[]){
  const s=r.snapshot,pos=r.kind==='Met het oog gezien',neg=r.kind==='Niet gezien, hemel helder';
  if(!s||!(pos||neg)||!Number.isFinite(s.sun)||s.sun>-6){out.excluded++;continue;}
  // Keep old observation semantics for older snapshots; recover v8's camera-only decisions.
  const legacy=s.version!==5;
  const assessed=legacy?(Number.isFinite(s.score)||s.tier>=1&&s.stations?.length>0||!!s.evidence?.optical):s.assessed===true;
  if(!assessed){out.excluded++;continue;}
  const alert=legacy?(s.evidence?.optical?['Ga nu kijken','Kijk even buiten','Controleer de hemel','Kijk regelmatig'].includes(s.advice):s.tier>=1):s.alert===true;
  if(pos)out[alert?'hit':'miss']++;else out[alert?'falseAlert':'quiet']++;
 }
 return out;
}
function windowLabel(window,now,end,horizon,later,fmt,H){
 if(!window)return null;
 if(window.start<=now&&end>=horizon&&!later)return 'Ook de komende uren';
 const roundedEnd=Math.round(end/H)*H;
 if(window.start<=now&&!later)return roundedEnd<=now?'Nu':'Nu tot ca. '+fmt(roundedEnd);
 const start=Math.round(window.start/H)*H;
 if(start>=roundedEnd)return 'Rond '+fmt(start);
 return fmt(start)+' – '+(end!==roundedEnd?'ca. ':'')+fmt(roundedEnd);
}
const api={decide,evaluate,windowLabel};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AuraDecision=api;
})(typeof globalThis!=='undefined'?globalThis:this);
