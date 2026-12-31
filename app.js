(() => {
'use strict';
const status=document.getElementById('status'),headline=document.getElementById('headline'),button=document.getElementById('refresh');
if(status)status.textContent='Nieuwe AURA-versie laden…';
if(headline)headline.textContent='AURA wordt bijgewerkt';
if(button)button.addEventListener('click',()=>window.location.reload());
let reloaded=false;
function reloadOnce(){
 if(reloaded||!navigator.onLine)return;
 try{const key='aura-update-v7.1',before=Number(sessionStorage.getItem(key))||0;
  if(Date.now()-before<15000)return;
  sessionStorage.setItem(key,String(Date.now()));
 }catch{return;}
 reloaded=true;window.location.reload();
}
if('serviceWorker' in navigator&&navigator.onLine){
 navigator.serviceWorker.addEventListener('controllerchange',reloadOnce,{once:true});
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async reg=>{
  await reg.update().catch(()=>{});
  const worker=reg.installing;
  if(worker)worker.addEventListener('statechange',()=>{if(worker.state==='activated')reloadOnce();});
  setTimeout(reloadOnce,2500);
 }).catch(()=>{if(status)status.textContent='Ververs AURA zodra je online bent.';});
}else if(status)status.textContent='Ververs AURA zodra je online bent.';
})();
