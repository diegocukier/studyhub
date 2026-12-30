// Guarda o app no aparelho para abrir sem internet e mostra os avisos que chegam.
const V='studyhub-19',ARQ=['/','/manifest.webmanifest','/icone-180.png','/icone-192.png',...[400,500,600,700].map(w=>`/fontes/ss-${w}.woff2`),...[600,700,800].map(w=>`/fontes/sc-${w}.woff2`)];
addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(ARQ)).then(()=>skipWaiting()))});
addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim()))});
addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
  const k=e.request.mode==='navigate'?'/':u.pathname;
  e.respondWith(caches.open(V).then(async c=>{
    const novo=fetch(k,{cache:'no-cache'}).then(r=>{if(r.ok)c.put(k,r.clone());return r});
    const tem=await c.match(k);
    if(!tem)return novo;
    e.waitUntil(novo.catch(()=>{}));
    // a página vem da internet quando ela responde logo; senão, abre a guardada
    if(k==='/')return Promise.race([novo.then(r=>r.ok?r:tem).catch(()=>tem),new Promise(o=>setTimeout(o,1500,tem))]);
    return tem}))});
addEventListener('push',e=>{
  let n={};try{n=e.data.json().notification||{}}catch(x){}
  e.waitUntil(registration.showNotification(n.title||'StudyHub',{body:n.body||'',tag:n.tag,icon:'/icone-192.png',data:{url:n.navigate||'/'}}))});
addEventListener('notificationclick',e=>{
  e.notification.close();const url=new URL(e.notification.data?.url||'/',location.origin);
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async l=>{
    const c=l[0];if(!c)return clients.openWindow(url.href);
    c.postMessage({hash:url.hash});return c.focus()}))});
