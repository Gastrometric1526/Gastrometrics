/* Standalone second-screen content: no app layout, no auth, no API requests,
   persistence, guest identifiers or other private fields. Fragment stays local. */
(function(){
  'use strict';
  const text={es:['Pantalla de servicio','Esperando el servicio','Servicio en curso','Servicio completado','Progreso del servicio'],en:['Service display','Waiting for service','Service in progress','Service completed','Service progress'],da:['Servicevisning','Venter på service','Service i gang','Service afsluttet','Serviceforløb'],fr:['Écran de service','En attente du service','Service en cours','Service terminé','Progression du service'],pt:['Ecrã de serviço','A aguardar serviço','Serviço em curso','Serviço concluído','Progresso do serviço'],zh:['服务显示屏','等待服务','服务进行中','服务已完成','服务进度']};
  const parts=location.hash.slice(1).split(':'); const key=parts[0],lang=text[parts[1]]?parts[1]:'en',labels=text[lang];
  document.documentElement.lang=lang; document.title='GastroMetrics · '+labels[0];
  const subtitle=document.getElementById('subtitle'),status=document.getElementById('status'),progress=document.getElementById('progress'),bar=document.getElementById('bar'),count=document.getElementById('count');
  subtitle.textContent=labels[0];progress.setAttribute('aria-label',labels[4]);
  let last=0;
  function clear(){status.textContent=labels[1];progress.hidden=true;count.hidden=true;bar.style.width='0%';progress.setAttribute('aria-valuenow','0');count.textContent='';}
  clear();
  if(!/^[a-f0-9-]{36}$/i.test(key)||typeof BroadcastChannel==='undefined') return;
  const channel=new BroadcastChannel('gm-service-public-'+key);
  function valid(p){return p&&typeof p==='object'&&Object.keys(p).sort().join(',')==='active,delivered,total'&&typeof p.active==='boolean'&&Number.isInteger(p.total)&&Number.isInteger(p.delivered)&&p.total>=0&&p.total<=100000&&p.delivered>=0&&p.delivered<=p.total;}
  channel.onmessage=({data})=>{if(!valid(data))return;last=Date.now();if(!data.active){clear();return}const pct=data.total?Math.round(data.delivered/data.total*100):0;status.textContent=data.total&&data.delivered===data.total?labels[3]:labels[2];progress.hidden=false;count.hidden=false;bar.style.width=pct+'%';progress.setAttribute('aria-valuenow',String(pct));count.textContent=String(pct)+'%';};
  channel.postMessage({request:true});
  const timer=setInterval(()=>{if(Date.now()-last>8000){clear();channel.postMessage({request:true});}},2000);
  window.addEventListener('pagehide',()=>{clearInterval(timer);channel.close();clear();},{once:true});
})();
