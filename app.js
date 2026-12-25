{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const mn=()=>Math.floor(Date.now()/6e4),p2=n=>String(n).padStart(2,'0');
const dur=n=>{n=Math.max(0,Math.round(n));return n<60?n+' min':Math.floor(n/60)+' h'+(n%60?' '+p2(n%60):'')};
const dit=n=>{n=Math.max(0,Math.round(n));const h=Math.floor(n/60),m=n%60;return[h?h+(h>1?' heures':' heure'):'',m||!h?m+(m>1?' minutes':' minute'):''].filter(Boolean).join(' ')};
const D=t=>new Date(t*6e4),hh=t=>D(t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
const jj=t=>D(t).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});
const quand=t=>(D(t).toDateString()===new Date().toDateString()?'':D(t).toLocaleDateString('fr-FR',{weekday:'short',day:'numeric'})+' ')+hh(t);
const iso=t=>{const d=D(t);return`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`},isoT=t=>iso(t)+'T'+p2(D(t).getHours())+':'+p2(D(t).getMinutes());
const eur=n=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR'}),uid=()=>crypto.randomUUID();
const NOM={C:'Conduite',T:'Autre travail',D:'Disponibilité',P:'Pause',F:'Fin de journée',B:'Reprise'};
const ESSAI=/claude/.test(location.hostname)||!!window.claude; // version hébergée sur claude.ai : pas de réseau ni de GPS
const MODELES={semi:{h:4,l:2.55,L:16.5,p:44,e:11.5},porteur:{h:3.8,l:2.55,L:10,p:19,e:11.5},petit:{h:3.5,l:2.5,L:8,p:12,e:8}};
const BAREMES=[{date:'2026-01-01',nom:'Avenant 81',repas:16.36,casse:8.87,gd1:52.31,gd2:68.67},{date:'2026-12-01',nom:'Avenant 83',repas:16.85,casse:9.14,gd1:53.88,gd2:70.73}];
const neuf=()=>({v:1,u:0,profil:{nom:'',...MODELES.semi,moy:70,adr:false,amp:720,cat:3360},ev:[],trajet:{de:'Poitiers',a:'Toulouse',charge:0,decharge:0},last:null,warn:30,voix:true,ext:false,auto:false,duo:false,frais:{},depenses:[],baremes:BAREMES,rendu:{},zones:[],avis:{},rappels:[]});

/* ---------- Données ---------- */
const CLE='baroudeur';let S=neuf(),dbDoc=null,dbPret=false,undo=null;
// Une sauvegarde importée ou synchronisée est relue champ par champ : rien d'inattendu n'entre dans l'état.
function propre(x){
  const n=neuf(),o=x&&typeof x==='object'?x:{},num=(v,a,b,d)=>typeof v==='number'&&v>=a&&v<=b?v:d,txt=(v,l=60)=>typeof v==='string'?v.slice(0,l):'';
  const arr=v=>Array.isArray(v)?v.slice(0,5000):[],obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?Object.entries(v).slice(0,2000):[],date=v=>/^\d{4}-\d\d-\d\d$/.test(v);
  const p=o.profil||{},P=n.profil;
  n.u=num(o.u,0,9e15,0);
  n.profil={nom:txt(p.nom,40),h:num(p.h,1.5,5,P.h),l:num(p.l,1.5,4,P.l),L:num(p.L,4,26,P.L),p:num(p.p,3.5,60,P.p),e:num(p.e,1,13,P.e),moy:num(p.moy,30,90,P.moy),adr:!!p.adr,amp:[720,780,840,900].includes(p.amp)?p.amp:720,cat:[3360,3120,2880].includes(p.cat)?p.cat:3360};
  n.ev=arr(o.ev).filter(e=>e&&Number.isFinite(e.t)&&/^[CTDPFB]$/.test(e.k)).map(e=>({id:txt(e.id)||uid(),t:Math.floor(e.t),k:e.k,...(e.k==='B'?{start:num(e.start,0,9e9,e.t),drive:num(e.drive,0,600,0),cont:num(e.cont,0,270,0),service:num(e.service,0,1500,0),before:num(e.before,0,3360,0)}:{})}));
  const t=o.trajet||{};if(o.trajet)n.trajet={de:txt(t.de,120),a:txt(t.a,120),charge:num(t.charge,0,600,0),decharge:num(t.decharge,0,600,0)};
  n.last=num(o.last,0,56,null);n.warn=[30,45,60].includes(o.warn)?o.warn:30;n.voix=o.voix!==false;for(const k of['ext','auto','duo'])n[k]=!!o[k];
  for(const[k,v]of obj(o.frais))if(date(k)&&v){n.frais[k]={};for(const q of['midi','soir','casse','dec'])if(typeof v[q]==='boolean')n.frais[k][q]=v[q]}
  n.depenses=arr(o.depenses).filter(d=>d&&date(d.d)).map(d=>({id:txt(d.id)||uid(),d:d.d,l:txt(d.l),m:num(d.m,0,1e5,0)}));
  const b=arr(o.baremes).filter(b=>b&&date(b.date)).map(b=>({date:b.date,nom:txt(b.nom),repas:num(b.repas,0,999,0),casse:num(b.casse,0,999,0),gd1:num(b.gd1,0,999,0),gd2:num(b.gd2,0,999,0)}));if(b.length)n.baremes=b;
  for(const[k,v]of obj(o.rendu))if(/^\d+$/.test(k)&&v)n.rendu[k]=true;
  n.zones=arr(o.zones).filter(z=>z&&Math.abs(z.lat)<=90&&Math.abs(z.lon)<=180).map(z=>({id:txt(z.id)||uid(),lat:+z.lat,lon:+z.lon,l:txt(z.l)}));
  for(const[k,v]of obj(o.avis))if(/^(node|way|relation)\/\d+$/.test(k)&&v)n.avis[k]={n:num(v.n,0,5,0),txt:txt(v.txt,200)};
  n.rappels=arr(o.rappels).filter(r=>r&&date(r.d)).map(r=>({id:txt(r.id)||uid(),d:r.d,l:txt(r.l)}));
  return n;
}
const local=()=>{try{localStorage.setItem(CLE,JSON.stringify(S));return true}catch{return false}};
let minuteur;
function garder(){S.u=Date.now();const lim=mn()-60*1440;S.ev=S.ev.filter(e=>e.t>lim);local();clearTimeout(minuteur);if(dbPret)minuteur=setTimeout(()=>dbDoc.set({json:JSON.stringify(S)}).catch(()=>toast('Sauvegarde en ligne impossible pour le moment. Tes données restent sur cet appareil.')),800)}
try{const x=localStorage.getItem(CLE);if(x)S=propre(JSON.parse(x))}catch{}
const PREMIER=!S.u;
function changer(f,msg){const a=JSON.stringify(S);f();garder();if(msg)toast(msg,()=>{S=propre(JSON.parse(a));garder();remplir();tout()});tout()}
let tt;function toast(m,annuler){const e=$('toast');e.textContent='';e.append(Object.assign(document.createElement('span'),{textContent:m}));if(annuler){const b=Object.assign(document.createElement('button'),{textContent:'Annuler'});b.onclick=()=>{e.hidden=true;annuler()};e.append(b)}e.hidden=false;clearTimeout(tt);tt=setTimeout(()=>e.hidden=true,annuler?8000:5000)}

/* ---------- Champs liés à l'état ---------- */
const lire_=(c)=>c.split('.').reduce((o,k)=>o?.[k],S);
function remplir(){document.querySelectorAll('[data-s]').forEach(e=>{const v=lire_(e.dataset.s);e.type==='checkbox'?e.checked=!!v:e.value=v??''})}
document.querySelectorAll('[data-s]').forEach(e=>e.addEventListener(e.matches('select,[type=checkbox]')?'change':'input',()=>{
  let v=e.type==='checkbox'?e.checked:e.value;if(e.type==='number'||/amp|cat|warn/.test(e.dataset.s)){if(e.value===''){if(e.dataset.s!=='last')return;v=null}else{if(!e.checkValidity())return;v=+e.value}}
  const c=e.dataset.s.split('.'),k=c.pop();c.reduce((o,q)=>o[q],S)[k]=v;garder();if(e.dataset.s==='duo'||e.dataset.s.startsWith('profil')||e.matches('select,[type=checkbox]'))tick();if(e.dataset.s==='auto')v?suivre():arreterSuivi()}));

/* ---------- Voix et sons ---------- */
let tts=null,parle=false,son;
async function dire(m){parle=true;try{
  if(tts){try{await tts.speak(m,{language:'fr'});return}catch{}}
  if('speechSynthesis'in window)await new Promise(r=>{const u=new SpeechSynthesisUtterance(m);u.lang='fr-FR';const v=speechSynthesis.getVoices().find(v=>v.lang.startsWith('fr'));if(v)u.voice=v;u.onend=u.onerror=r;speechSynthesis.cancel();speechSynthesis.speak(u);setTimeout(r,20000)});
}finally{setTimeout(()=>parle=false,400)}}
function bip(){try{son??=new AudioContext();son.resume();[0,.25,.5].forEach(d=>{const o=son.createOscillator(),g=son.createGain();o.frequency.value=880;g.gain.value=.25;o.connect(g).connect(son.destination);o.start(son.currentTime+d);o.stop(son.currentTime+d+.15)})}catch{}navigator.vibrate?.([300,120,300])}
let fa;function alerter(m,urgent=true){const e=$('alerte');e.textContent=m;e.hidden=false;clearTimeout(fa);fa=setTimeout(()=>e.hidden=true,45000);if(urgent)bip();if(S.voix)dire(m)}
$('alerte').onclick=()=>$('alerte').hidden=true;

/* ---------- Compteurs ---------- */
const lundi=()=>lundiDe(mn());
const etat=(now=mn(),ev=S.ev)=>lire(ev,now,lundiDe(now),S.duo);
function regles(e){const last=S.last!=null?S.last*60:e.prev;return{cap:e.c.drive>540||(S.ext&&e.tens<2)?600:540,amp:S.duo?1080:S.profil.amp,svc:720,sem:Math.min(3360-e.c.week,5400-last-e.c.week)}}
const POURQUOI={pause:'la pause de 45 minutes',jour:'la limite de conduite du jour',semaine:'la limite de conduite de la semaine',six:'la pause après 6 heures de travail',service:'la limite de 12 heures de service',nuit:'la limite de 10 heures avec travail de nuit',amplitude:"la fin de l'amplitude"};
function prochaine(e,now){const l=limites(e.c,now,regles(e));return(e.k==='C'?l:l.filter(x=>!x.d)).reduce((a,b)=>b.n<a.n?b:a)}
function activite(k,t=mn()){if(etat().k===k)return;changer(()=>{S.ev=S.ev.filter(e=>!(e.t===t&&e.k!=='B'));S.ev.push({id:uid(),t,k})});veille();if(k==='F'&&drive)toast('Journée finie. Tu peux envoyer le relevé dans Drive depuis le carnet.')}
$('activites').onclick=e=>{const k=e.target.dataset.k;if(k){bipMuet();activite(k)}};
const bipMuet=()=>{try{son??=new AudioContext();son.resume()}catch{}}; // le son doit être débloqué par un appui
let verrou;async function veille(){try{if(document.visibilityState==='visible'&&etat().k==='C'&&(!verrou||verrou.released))verrou=await navigator.wakeLock?.request('screen')}catch{}}
document.addEventListener('visibilitychange',veille);

const faits=new Set();
function alertes(e,now){
  if(!e.k)return;
  if(e.k==='C'||e.k==='T'||e.k==='D'){
    const x=prochaine(e,now),cle=e.id+x.q,seuils=[0,5,15,S.warn];
    const i=seuils.findIndex(s=>x.n<=s);if(i<0||faits.has(cle+seuils[i]))return;
    seuils.slice(i).forEach(s=>faits.add(cle+s));
    alerter(x.n<=0?`Arrête-toi. Tu as atteint ${POURQUOI[x.q]}.`:e.k==='C'?`Attention, il te reste ${dit(x.n)} de conduite avant ${POURQUOI[x.q]}. ${x.n>5?'Commence à trouver un parking pour te garer.':'Gare-toi dès que possible.'}`:`Attention, il te reste ${dit(x.n)} avant ${POURQUOI[x.q]}.`);
  }else if(e.c.start!=null){
    const n=now-e.since,avant=etat(e.since).c;
    if(e.k==='P'&&avant.cont>0){const b=avant.partial?30:45;if(n>=b&&n<b+3&&!faits.has(e.id+'ok')){faits.add(e.id+'ok');alerter(`Ta pause de ${b} minutes est faite. Tu peux repartir.`)}}
  }
}

/* ---------- Disque ---------- */
let simul=null;
function disque(e,now){
  const pt=(m,r)=>{const a=m/1440*2*Math.PI-Math.PI/2;return[200+r*Math.cos(a),200+r*Math.sin(a)].map(x=>x.toFixed(1)).join(' ')};
  const arc=(t,n,k,o=1)=>{n=Math.min(n,1439);if(n<1)return'';const a=heure(t),R={C:158,T:158,D:158,P:158,F:158}[k],w=k==='C'?34:k==='T'?22:k==='D'?14:7;return`<path d="M${pt(a,R)}A${R} ${R} 0 ${n>720?1:0} 1 ${pt(a+n,R)}" fill="none" stroke="var(--${k==='F'?'P':k})" stroke-width="${w}" opacity="${o}"/>`};
  let s='<circle cx="200" cy="200" r="196" fill="#fdfdf8"/><circle cx="200" cy="200" r="180" fill="none" stroke="#c9d3e3"/><circle cx="200" cy="200" r="136" fill="none" stroke="#c9d3e3"/><circle cx="200" cy="200" r="104" fill="none" stroke="#c9d3e3"/>';
  for(let h=0;h<24;h++){s+=`<path d="M${pt(h*60,180)}L${pt(h*60,h%6?173:166)}" stroke="#55657f" stroke-width="${h%6?1:2.5}"/>`;if(h%3===0){const[x,y]=pt(h*60,120).split(' ');s+=`<text x="${x}" y="${+y+6}" text-anchor="middle" font-size="18" font-weight="${h%6?400:800}" fill="#10192b" font-family="Overpass,sans-serif">${h}</text>`}}
  for(const x of e.segs)s+=arc(x.t,x.n,x.k);
  if(simul&&simul.fin>now)for(const x of simul.seg)s+=arc(x.t,x.n,x.k,.38);
  s+=`<path d="M${pt(heure(now),186)}L${pt(heure(now),104)}" stroke="#c8201a" stroke-width="4" stroke-linecap="round"/>`;
  $('disque').innerHTML=s;
}
function tick(){
  const now=mn(),e=etat(now),L=regles(e),c=e.c,repos=e.k==='P'||e.k==='F'||!e.k;
  document.querySelectorAll('#activites button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===e.k));
  let g,p;
  if(repos&&e.since!=null&&c.start==null){const n=now-e.since;g=dur(n);p=n<660?`de repos, 11 h à ${quand(e.since+660)}`:'de repos, tu peux repartir'}
  else if(repos&&e.since!=null){const n=now-e.since,b=etat(e.since).c.partial?30:45,q=b-n;g=q>0?dur(q):dur(n);p=q>0?`avant de repartir, à ${hh(e.since+b)}`:'de pause, c\'est bon'}
  else{const x=e.k==='C'?prochaine(e,now):limites(c,now,L).filter(q=>q.d).reduce((a,b)=>b.n<a.n?b:a);g=dur(x.n);p=e.k==='C'?x.n<=0?'de conduite, arrête-toi':`de conduite, stop à ${hh(now+Math.max(0,x.n))}`:'de conduite possible'}
  $('centre').innerHTML=`<b>${g}</b>${esc(p)}`;disque(e,now);
  const amp=c.start==null?0:now-c.start,nuit=c.night,sv=nuit?600:720,last=S.last!=null?S.last*60:e.prev;
  const J=[['Avant la pause',c.cont,270,''],['Amplitude',amp,L.amp,c.start==null?'Démarre à ta prise de service':`Début ${hh(c.start)}, fin au plus tard ${quand(c.start+L.amp)}`],['Conduite du jour',c.drive,L.cap,`Journées à 10 h utilisées : ${e.tens} sur 2`],[nuit?'Service, avec travail de nuit':'Service',c.service,sv,''],['Conduite de la semaine',c.week,3360,`Sur deux semaines : ${dur(last+c.week)} sur 90 h`]];
  $('jauges').innerHTML=J.map(([n,v,m,s])=>`<div class="j${m-v<=30?' fin':''}"><span>${n}</span><b>${v>m?'dépassé de '+dur(v-m):'reste '+dur(m-v)}</b><i><s style="width:${Math.min(100,v/m*100)}%"></s></i>${s?`<small>${esc(s)}</small>`:''}</div>`).join('');
  alertes(e,now);basNav(e,now);
}
function horloge(){const d=new Date();$('horloge').firstChild.textContent=p2(d.getHours())+':'+p2(d.getMinutes());$('horloge').lastChild.textContent=d.toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'short'})+', '+(Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop()||'').replace(/_/g,' ')}

/* ---------- Itinéraire ---------- */
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]+/g,' ').trim();
const ville=s=>VILLES.findIndex(v=>norm(v)===norm(s));
const attente=(u,o={},ms=20000)=>fetch(u,{...o,signal:AbortSignal.timeout(ms)}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()});
let ici=null,route=null,lieux={};
async function lieu(s){
  if(s==='Ma position'){if(ici)return ici;throw new Error('Ta position n\'est pas encore connue. Autorise la localisation.')}
  if(lieux[s])return lieux[s];
  const r=await attente('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr&countrycodes=fr,be,lu,nl,de,ch,it,es,pt,at,gb&q='+encodeURIComponent(s)).catch(()=>{throw new Error('RESEAU')});
  if(!r[0])throw new Error(`Lieu introuvable : ${s}. Ajoute le code postal ou la ville.`);return lieux[s]={lat:+r[0].lat,lon:+r[0].lon};
}
function decoder(s){const o=[];let i=0,la=0,lo=0;const n=()=>{let b,r=0,d=0;do{b=s.charCodeAt(i++)-63;r|=(b&31)<<d;d+=5}while(b>=32);return r&1?~(r>>1):r>>1};while(i<s.length){la+=n();lo+=n();o.push([la/1e6,lo/1e6])}return o}
const R_=Math.PI/180,metres=(a,b,c,d)=>{const x=(d-b)*R_*Math.cos((a+c)/2*R_),y=(c-a)*R_;return Math.hypot(x,y)*6371000};
async function itineraire(A,B){
  const P=S.profil,q={locations:[A,B].map(x=>({lat:x.lat,lon:x.lon,radius:300})),costing:'truck',costing_options:{truck:{height:P.h,width:P.l,length:P.L,weight:P.p,axle_load:P.e,hazmat:P.adr,top_speed:85}},language:'fr-FR',units:'kilometers'};
  const r=await fetch('https://valhalla1.openstreetmap.de/route',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q),signal:AbortSignal.timeout(30000)}).catch(()=>{throw new Error('RESEAU')});
  if(r.status===400)throw new Error('Aucun itinéraire trouvé pour ce gabarit. Vérifie la hauteur et le poids dans ton profil.');if(!r.ok)throw new Error('RESEAU');
  const t=(await r.json()).trip,pts=decoder(t.legs[0].shape),cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+metres(...pts[i-1],...pts[i]));
  return{km:t.summary.length,min:t.summary.time/60,pts,cum,man:t.legs[0].maneuvers,i:0,B};
}
const minutes=(km,min=0)=>Math.max(1,Math.round(Math.max(min,km/S.profil.moy*60)));
const nbKm=k=>Math.round(k).toLocaleString('fr-FR');
$('trajet').onsubmit=async ev=>{ev.preventDefault();const b=ev.submitter;if(b)b.disabled=true;$('verdict').innerHTML='<p>Calcul en cours.</p>';
  try{const{de,a}=S.trajet,km=+$('km').value;let k,m=0,src='';route=null;
    if(km){k=km;src='distance saisie'}
    else{const i=ville(de),j=ville(a),table=()=>{if(i<0||j<0||i===j)return false;k=KM[Math.max(i,j)][Math.min(i,j)];src='distance routière moyenne, sans tenir compte du gabarit';return true};
      if(ESSAI){if(!table())throw new Error('Choisis deux villes de la liste, ou saisis la distance.')}
      else try{route=await itineraire(await lieu(de),await lieu(a));k=route.km;m=route.min;src=`itinéraire pour ${S.profil.h} m de haut et ${S.profil.p} t`}
      catch(e){if(e.message!=='RESEAU')throw e;if(!table())throw new Error('Pas de réseau. Saisis la distance, ou choisis deux villes de la liste.');src+=', sans réseau'}}
    juger(k,minutes(k,m),src);tracer();meteo();
  }catch(e){$('verdict').innerHTML=`<h3 class="non">${esc(e.message)}</h3>`}finally{if(b)b.disabled=false}};
let phrase='';
function calcul(drive,charge,decharge,t){
  const now=mn(),tard=t>now,cur=etat(now),e=etat(t,tard&&cur.k&&cur.k!=='P'&&cur.k!=='F'?[...S.ev,{t:now,k:'P'}]:S.ev),L=regles(e);
  return{e,r:meilleur({t,load:charge,drive,unload:decharge,c:e.c,L},e.tens)};
}
function juger(km,drive,src){
  const t=$('dep').value?Math.floor(new Date($('dep').value).getTime()/6e4):mn(),{charge,decharge,de,a}=S.trajet,{e,r}=calcul(drive,charge||0,decharge||0,t);simul=r;
  const arrive=r.arrivee&&r.fait.drive>=drive,kmf=km*r.fait.drive/drive,red=e.red<3,x=S.profil.p>7.5?conflit(r.seg):null;let h;
  if(r.ok)h=`<h3>Oui, ça passe. Arrivée à ${esc(quand(r.arrivee))}.</h3>`;
  else if(arrive)h=`<h3 class="non">Tu arrives à ${esc(quand(r.arrivee))}, mais il te manque du temps pour décharger.</h3>`;
  else h=`<h3 class="non">Non, pas d'une traite. Tu peux faire ${nbKm(kmf)} km, puis tu t'arrêtes à ${esc(quand(r.fin))}.</h3>`;
  h+=`<p>${esc(de)} – ${esc(a)} : ${nbKm(km)} km, ${dur(drive)} de conduite. ${esc(src[0].toUpperCase()+src.slice(1))}.</p>`;
  if(!r.ok)h+=`<p>Ce qui bloque : ${POURQUOI[r.stop]}. ${r.stop==='semaine'?`Reprise de la conduite lundi, après ton repos hebdomadaire.`:`Reprise à ${esc(quand(r.fin+660))} après 11 h de repos${red?`, ou à ${esc(quand(r.fin+540))} avec un repos réduit de 9 h`:''}. Il restera ${nbKm(km-kmf)} km.`}</p>`;
  if(r.dix)h+=`<p>Ce trajet utilise une journée à 10 h de conduite (${e.tens+(e.c.drive>540?0:1)} sur 2 cette semaine).</p>`;
  if(x)h+=`<p class="non"><b>Interdiction de circuler (${esc(x.quoi)})</b> à partir de ${esc(quand(x.t))}, levée à ${esc(quand(x.fin))}, sauf dérogation.</p>`;
  if(S.profil.p>7.5&&!EXTRA[D(t).getFullYear()])h+=`<p class="note">Les samedis d'interdiction complémentaires de ${D(t).getFullYear()} ne sont pas dans l'application. Vérifie sur <a href="https://www.bison-fute.gouv.fr/regime-general,10852.html" target="_blank" rel="noopener noreferrer">Bison Futé</a>.</p>`;
  h+=`<ol class="etapes">${r.seg.map(s=>`<li><b>${esc(quand(s.t))}</b><span>${s.k==='P'?`Pause de ${s.n} min`:s.k==='T'?`Autre travail, ${dur(s.n)}`:`Conduite, ${dur(s.n)}, environ ${nbKm(km*s.n/drive)} km`}</span></li>`).join('')}<li><b>${esc(quand(r.fin))}</b><span>${r.ok?'Terminé':'Arrêt obligatoire'}</span></li></ol><p>À la fin : ${dur(r.c.drive)} de conduite et ${dur(r.fin-r.c.start)} d'amplitude dans la journée.</p><div class="boutons"><button id="ecouter">Écouter</button></div>`;
  phrase=(r.ok?`Oui, ça passe. ${de} ${a}, ${Math.round(km)} kilomètres, ${dit(drive)} de conduite. Arrivée à ${hh(r.arrivee)}.`:`Non, tu ne peux pas tout faire. Tu peux rouler ${Math.round(kmf)} kilomètres, puis tu t'arrêtes à ${hh(r.fin)}, à cause de ${POURQUOI[r.stop]}.`)+(x?' Attention, interdiction de circuler sur le trajet.':'');
  $('verdict').innerHTML=h;$('ecouter').onclick=()=>dire(phrase);tick();
}

/* ---------- Carte et GPS ---------- */
let carte,ligne,moi,calque,nav=false,suivi=null,mouv={},dernier=null,horsRoute=0,recalc=0,dits=new Set(),vitesse=0,suivreCarte=true;
function ouvrirCarte(){
  if(carte||ESSAI||!window.L)return;carte=L.map('carte',{zoomControl:false}).setView([46.6,2.4],5);L.control.zoom({position:'bottomright'}).addTo(carte);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(carte);
  calque=L.layerGroup().addTo(carte);carte.on('dragstart',()=>{suivreCarte=false;setTimeout(()=>suivreCarte=true,15000)});zones();
}
function tracer(){if(!carte)return;ligne?.remove();ligne=null;if(route){ligne=L.polyline(route.pts,{color:'#0b4a9e',weight:7,opacity:.85}).addTo(carte);if(!nav)carte.fitBounds(ligne.getBounds(),{padding:[24,24]})}}
function zones(){if(!calque)return;calque.clearLayers();S.zones.forEach(z=>{const b=document.createElement('button');b.textContent='Retirer cette zone';b.onclick=()=>changer(()=>S.zones=S.zones.filter(x=>x.id!==z.id),'Zone retirée.');L.circle([z.lat,z.lon],{radius:300,color:'#c8201a'}).bindPopup(b).addTo(calque)})}
function suivre(){
  if(suivi!=null)return;if(!navigator.geolocation){toast('Ce téléphone ne donne pas sa position.');return}
  suivi=navigator.geolocation.watchPosition(position,e=>{if(e.code===1)toast('Autorise la localisation dans les réglages du navigateur pour utiliser le GPS.');else if(!dernier||Date.now()-dernier.t>120000)toast('Position GPS introuvable pour le moment.');if(e.code===1)arreterSuivi()},{enableHighAccuracy:true,maximumAge:2000,timeout:30000});
}
function arreterSuivi(){if(suivi!=null&&!nav&&!S.auto){navigator.geolocation.clearWatch(suivi);suivi=null}}
function position(p){
  const{latitude:lat,longitude:lon,accuracy}=p.coords,t=Date.now();if(accuracy>200)return;
  let v=p.coords.speed;if(v==null&&dernier&&t>dernier.t)v=metres(dernier.lat,dernier.lon,lat,lon)/((t-dernier.t)/1000);vitesse=v||0;dernier={lat,lon,t};ici={lat,lon};
  if(carte){moi?moi.setLatLng([lat,lon]):moi=L.marker([lat,lon],{icon:L.divIcon({className:'camion',iconSize:[24,24]}),title:'Ma position'}).addTo(carte);if(nav&&suivreCarte)carte.setView([lat,lon],Math.max(carte.getZoom(),15))}
  if(S.auto)detecter(vitesse,t);
  for(const z of S.zones){const d=metres(lat,lon,z.lat,z.lon);if(d>3000)dits.delete(z.id);else if(d<1000&&vitesse>3&&!dits.has(z.id)){dits.add(z.id);alerter('Zone de danger devant toi. Sois prudent.',false)}}
  if(nav&&route)guider(lat,lon);
}
// Comme le tachygraphe : ça roule, c'est de la conduite ; à l'arrêt, c'est autre travail jusqu'au choix du conducteur.
function detecter(v,t){const k=etat().k;
  if(v>2.5){mouv.arret=null;mouv.roule??=t;if(k!=='C'&&t-mouv.roule>20000)activite('C',Math.floor(mouv.roule/6e4))}
  else if(v<.8){mouv.roule=null;mouv.arret??=t;if(k==='C'&&t-mouv.arret>120000){activite('T',Math.floor(mouv.arret/6e4));alerter("Tu es à l'arrêt. Dis pause si tu prends ta pause.",false)}}}
function guider(lat,lon){
  let b=0,m=Infinity;route.pts.forEach((p,i)=>{const d=metres(lat,lon,p[0],p[1]);if(d<m){m=d;b=i}});
  if(b>0||route.pts.length>1){for(const i of[b-1,b])if(i>=0&&i+1<route.pts.length)m=Math.min(m,ecart(lat,lon,route.pts[i],route.pts[i+1]))}
  if(m>150){if(++horsRoute>=3&&Date.now()-recalc>60000){recalc=Date.now();horsRoute=0;dire('Je recalcule.');itineraire({lat,lon},route.B).then(r=>{if(nav){route=r;dits.clear();tracer()}}).catch(()=>toast('Itinéraire non recalculé : pas de réseau.'))}}else{horsRoute=0;route.i=b}
  const fait=route.cum[route.i],x=route.man.find(q=>q.begin_shape_index>route.i),fin=route.cum.at(-1)-fait;
  if(x){const d=route.cum[x.begin_shape_index]-fait,aff=d>950?(d/1000).toFixed(d>9500?0:1).replace('.',',')+' km':Math.max(10,Math.round(d/50)*50)+' m';
    $('panneau').innerHTML=`<div><b>${aff}</b><span>${esc(x.instruction)}</span></div>`;
    const k=x.begin_shape_index;
    if(d<=100){if(!dits.has(k+'-100')){dits.add(k+'-100').add(k+'-800');dire(x.verbal_pre_transition_instruction||x.instruction)}}
    else if(d<=800&&!dits.has(k+'-800')){dits.add(k+'-800');dire(`Dans ${Math.round(d/100)*100} mètres, ${x.instruction}`)}}
  if(fin<80){alerter('Tu es arrivé.',false);finNav()}
  basNav(etat(),mn());
}
function ecart(la,lo,a,b){const k=Math.cos(la*R_),X=(a[1]-lo)*k,Y=a[0]-la,U=(b[1]-lo)*k-X,V=b[0]-la-Y,q=U*U+V*V,t=q?Math.max(0,Math.min(1,-(X*U+Y*V)/q)):0;return Math.hypot(X+t*U,Y+t*V)*R_*6371000}
const reste=()=>{const f=1-route.cum[route.i]/route.cum.at(-1);return{km:route.km*f,min:minutes(route.km*f,route.min*f)}};
function basNav(e,now){if(!nav||!route)return;const q=reste(),r=calcul(q.min,0,S.trajet.decharge||0,now).r,x=prochaine({...e,k:'C'},now),amp=e.c.start==null?regles(e).amp:regles(e).amp-(now-e.c.start);
  $('bas').innerHTML=[[hh(now),'heure'],[dur(x.n),'conduite'],[dur(amp),'amplitude'],[r.arrivee&&r.fait.drive>=q.min?hh(r.arrivee):'repos',nbKm(q.km)+' km']].map(([a,b])=>`<div><b>${a}</b>${b}</div>`).join('')}
function finNav(){nav=false;document.body.classList.remove('nav');$('panneau').hidden=$('bas').hidden=true;$('naviguer').textContent='Démarrer le guidage';arreterSuivi();setTimeout(()=>carte?.invalidateSize(),50)}
$('naviguer').onclick=()=>{if(nav)return finNav();if(!route)return toast("Vérifie d'abord un trajet : l'itinéraire s'affichera ici.");bipMuet();nav=true;dits.clear();document.body.classList.add('nav');$('panneau').hidden=$('bas').hidden=false;$('panneau').innerHTML=`<div><span>${esc(route.man[0].instruction)}</span></div>`;$('naviguer').textContent='Arrêter le guidage';suivre();basNav(etat(),mn());setTimeout(()=>carte?.invalidateSize(),50);dire('Guidage démarré. '+route.man[0].instruction)};
$('ici').onclick=()=>navigator.geolocation?.getCurrentPosition(p=>{ici={lat:p.coords.latitude,lon:p.coords.longitude};S.trajet.de='Ma position';garder();remplir();carte?.setView([ici.lat,ici.lon],13)},()=>toast('Autorise la localisation pour partir de ta position.'),{enableHighAccuracy:true,timeout:20000});
$('danger').onclick=()=>{const c=ici||(carte&&carte.getZoom()>9?{lat:carte.getCenter().lat,lon:carte.getCenter().lng}:null);if(!c)return toast('Active le GPS ou zoome sur le lieu, puis recommence.');changer(()=>S.zones.push({id:uid(),...c,l:''}),'Zone de danger marquée. Elle reste sur ton carnet.')};

/* ---------- Parkings et météo ---------- */
async function chercherParkings(){
  const z=$('listeparkings');z.innerHTML='<p>Recherche des parkings.</p>';
  try{const e=etat(),x=prochaine({...e,k:'C'},mn());let autour,rayon=3000,depuis=null;
    if(route){const m0=route.cum[route.i],lim=Math.min(route.cum.at(-1),m0+x.n/60*S.profil.moy*1000),deb=Math.max(m0,lim-50000),P=[];let d=deb;for(let i=0;i<route.pts.length;i++)if(route.cum[i]>=d&&route.cum[i]<=lim){P.push(route.pts[i]);d=route.cum[i]+5000}if(!P.length)P.push(route.pts[route.i]);autour=P.map(p=>p.map(n=>n.toFixed(4)).join(',')).join(',');depuis=P}
    else if(ici){autour=ici.lat+','+ici.lon;rayon=20000}else throw new Error('Vérifie un trajet ou active le GPS pour trouver des parkings.');
    const a=`(around:${rayon},${autour})`,q=`[out:json][timeout:25];(nwr${a}[amenity=parking][hgv~"^(yes|designated|only)$"];nwr${a}[highway~"^(services|rest_area)$"][hgv!=no];);out center tags 60;`;
    const dem=(u,ms)=>attente(u,{method:'POST',body:new URLSearchParams({data:q})},ms),K='https://overpass.kumi.systems/api/interpreter',pause=()=>new Promise(r=>setTimeout(r,11000));
    // Service public souvent chargé : il demande 10 secondes entre deux essais.
    const r=await dem(K,28000).catch(()=>dem('https://overpass-api.de/api/interpreter',12000)).catch(()=>{z.innerHTML='<p>Le service des parkings est chargé, je réessaie.</p>';return pause().then(()=>dem(K,28000))}).catch(()=>pause().then(()=>dem(K,28000))).catch(()=>{throw new Error('Le service des parkings ne répond pas. Réessaie dans un moment.')});
    const o=r.elements.map(q=>{const t=q.tags||{},c=q.center||q;let km=null;if(route){let m=Infinity,i=0;route.pts.forEach((p,j)=>{const d=metres(c.lat,c.lon,...p);if(d<m){m=d;i=j}});km=(route.cum[i]-route.cum[route.i])/1000}else km=metres(ici.lat,ici.lon,c.lat,c.lon)/1000;
      return{id:q.type+'/'+q.id,nom:t.name||(t.highway==='services'?'Aire de services':t.highway==='rest_area'?'Aire de repos':'Parking poids lourds'),lat:+c.lat,lon:+c.lon,km,garde:t.supervised==='yes'||/yes|guard/.test(t.security||''),cap:parseInt(t['capacity:hgv'])||0,fee:t.fee==='yes'}}).filter(p=>p.km>=0);
    const note=p=>(p.garde?100:0)+(S.avis[p.id]?.n||0)*10+Math.min(p.cap,50)/10;
    parkingsVus=o.sort((a,b)=>note(b)-note(a)||b.km-a.km).slice(0,12);dessinerParkings(x);
  }catch(e){z.innerHTML=`<p class="note">${esc(e.message)}</p>`}
}
let parkingsVus=[];
function dessinerParkings(){
  $('listeparkings').innerHTML=`<h2>Parkings avant ta pause</h2>${parkingsVus.length?'':'<p>Aucun parking poids lourds connu dans cette zone. Vérifie plus tôt sur ton trajet.</p>'}`+parkingsVus.map(p=>{const v=S.avis[p.id]||{};return`<div class="l" data-p="${esc(p.id)}"><p><b>${esc(p.nom)}</b><small>${[p.garde?'Surveillé':'Surveillance non indiquée',p.cap?p.cap+' places PL':'',p.fee?'payant':''].filter(Boolean).join(', ')}</small></p><b>${nbKm(p.km)} km</b><div class="etoiles" role="group" aria-label="Ma note">${[1,2,3,4,5].map(n=>`<button data-n="${n}" aria-label="${n} sur 5" aria-pressed="${v.n>=n}">${v.n>=n?'★':'☆'}</button>`).join('')}</div><div class="boutons"><button data-aller>Y aller</button></div><label style="grid-column:1/-1">Ma remarque<input id="r-${esc(p.id.replace('/','-'))}" maxlength="200" value="${esc(v.txt||'')}"></label></div>`}).join('')+'<p class="note">Données OpenStreetMap : les places libres ne sont pas connues. Tes notes et remarques restent sur ton carnet.</p>';
}
$('parkings').onclick=()=>{if(nav)finNav();chercherParkings().then(()=>$('listeparkings').scrollIntoView({block:'start'}))};
$('listeparkings').onclick=async e=>{const l=e.target.closest('[data-p]');if(!l)return;const id=l.dataset.p,p=parkingsVus.find(x=>x.id===id);
  if(e.target.dataset.n){const n=+e.target.dataset.n;S.avis[id]={txt:'',...S.avis[id],n:S.avis[id]?.n===n?0:n};garder();dessinerParkings()}
  if('aller'in e.target.dataset){try{route=await itineraire(ici||{lat:route.pts[0][0],lon:route.pts[0][1]},p);S.trajet.a=p.nom;lieux[p.nom]={lat:p.lat,lon:p.lon};garder();remplir();juger(route.km,minutes(route.km,route.min),'itinéraire vers le parking');tracer();$('zonecarte').scrollIntoView()}catch{toast('Itinéraire vers ce parking impossible pour le moment.')}}};
$('listeparkings').onchange=e=>{const l=e.target.closest('[data-p]');if(l&&e.target.maxLength===200){const id=l.dataset.p;S.avis[id]={n:0,...S.avis[id],txt:e.target.value};garder()}};
async function meteo(){
  const z=$('meteo');z.innerHTML='';if(!route||!simul)return;
  try{const f=[0,.33,.66,1],P=f.map(q=>route.pts[Math.round(q*(route.pts.length-1))]),T=f.map(q=>simul.seg[0].t+q*(simul.fin-simul.seg[0].t));
    const r=[await attente(`https://api.open-meteo.com/v1/forecast?latitude=${P.map(p=>p[0].toFixed(2))}&longitude=${P.map(p=>p[1].toFixed(2))}&hourly=temperature_2m,precipitation,snowfall,wind_gusts_10m,visibility&timeformat=unixtime&forecast_days=7`)].flat();
    z.innerHTML='<h2>Météo sur le trajet</h2>'+r.map((x,i)=>{const h=x.hourly,j=h.time.findIndex(t=>t*1000>=T[i]*6e4);if(j<0)return'';const a=[h.wind_gusts_10m[j]>=70?'rafales fortes, prudence à vide':'',h.snowfall[j]>0?'neige':'',h.temperature_2m[j]<=1&&h.precipitation[j]>0?'risque de verglas':'',h.visibility[j]<500?'brouillard':'',h.precipitation[j]>3?'forte pluie':''].filter(Boolean);
      return`<div class="l"><p>${['Départ','Premier tiers','Deuxième tiers','Arrivée'][i]}, ${esc(quand(T[i]))}<small>Vent ${Math.round(h.wind_gusts_10m[j])} km/h en rafales, pluie ${h.precipitation[j]} mm${a.length?`. <b class="non">${a.join(', ')}</b>`:''}</small></p><b>${Math.round(h.temperature_2m[j])} °C</b></div>`}).join('')+'<p class="note">Météo : Open-Meteo. Trafic : <a href="https://www.bison-fute.gouv.fr" target="_blank" rel="noopener noreferrer">Bison Futé</a>.</p>';
  }catch{z.innerHTML='<p class="note">Météo indisponible pour le moment.</p>'}
}

/* ---------- Semaine ---------- */
let sem=0;
function semaineVue(){
  const L=plusJours(lundi(),7*sem),J=journees(S.ev,mn()),fin=plusJours(L,7),W=J.filter(j=>j.start>=L&&j.start<fin);
  $('titresem').textContent=sem===0?'Cette semaine':'Semaine du '+D(L).toLocaleDateString('fr-FR',{day:'numeric',month:'long'});$('semap').disabled=sem>=0;
  const s=k=>W.reduce((a,j)=>a+j[k],0),sv=s('drive')+s('work')+s('dispo'),e=etat();
  $('chiffres').innerHTML=[[dur(s('drive')),'de conduite, sur 56 h'],[dur(sv),`de service, sur ${S.profil.cat/60} h`],[W.filter(j=>j.drive>540).length+' sur 2','journées à plus de 9 h'],[(sem?W.filter(j=>j.repos<660).length:e.red)+' sur 3','repos réduits']].map(([a,b])=>`<div><b>${a}</b>${b}</div>`).join('');
  $('barres').innerHTML=[0,1,2,3,4,5,6].map(i=>{const d=plusJours(L,i),x=W.filter(j=>j.start>=d&&j.start<plusJours(d,1));if(i===6&&!x.length)return'';const q=k=>x.reduce((a,j)=>a+j[k],0),am=x.reduce((a,j)=>a+j.fin-j.start,0);
    return`<div class="b"><span>${D(d).toLocaleDateString('fr-FR',{weekday:'long'})}</span><div role="img" aria-label="Conduite ${dur(q('drive'))}, travail ${dur(q('work'))}, disponibilité ${dur(q('dispo'))}, pauses ${dur(q('pause'))}">${[['drive','#fff'],['work','#ff9a62'],['dispo','#b9c3d3'],['pause','#6fa3e6']].map(([k,c])=>`<s style="width:${q(k)/900*100}%;background:${c}"></s>`).join('')}</div><span>${am?dur(am):'–'}</span></div>`}).join('')+'<div class="cle"><span><i style="background:#fff"></i>Conduite</span><span><i style="background:#ff9a62"></i>Autre travail</span><span><i style="background:#b9c3d3"></i>Disponibilité</span><span><i style="background:#6fa3e6"></i>Pause</span><span>À droite : amplitude, barre pleine à 15 h</span></div>';
  const q=dettes(J);let h='';if(e.since!=null&&(e.k==='F'||e.k==='P')&&e.c.start==null)h+=`<p>En repos depuis ${esc(quand(e.since))}. Repos réduit de 9 h : ${esc(quand(e.since+540))}. Repos de 11 h : ${esc(quand(e.since+660))}. Repos hebdomadaire réduit de 24 h : ${esc(quand(e.since+1440))}. Repos hebdomadaire de 45 h : ${esc(quand(e.since+2700))}.</p>`;
  h+=q.length?q.map(d=>`<div class="l"><p>Repos hebdomadaire de ${dur(d.repos)}, le ${esc(jj(d.t))}<small>${S.rendu[d.id]?'Récupéré':`À récupérer d'un seul bloc avant le ${esc(jj(d.avant-1))}`}</small></p><b>${dur(d.du)}</b><div class="choix"><label class="coche"><input type="checkbox" data-r="${d.id}" ${S.rendu[d.id]?'checked':''}>Récupéré</label></div></div>`).join(''):'<p>Aucune heure de repos hebdomadaire à récupérer dans ton carnet.</p>';
  $('repos').innerHTML=h;
}
$('repos').onchange=e=>{const r=e.target.dataset.r;if(r){e.target.checked?S.rendu[r]=true:delete S.rendu[r];garder();semaineVue()}};
$('semav').onclick=()=>{sem--;semaineVue()};$('semap').onclick=()=>{sem++;semaineVue()};

/* ---------- Frais ---------- */
function calcFrais(){const L=plusJours(lundi(),7*sem),m=new Date(),deb=new Date(m.getFullYear(),m.getMonth(),1).getTime()/6e4;return{deb,J:journees(S.ev,mn()).filter(j=>j.start>=deb).map(j=>({j,d:iso(j.start),f:frais(j,S.frais[iso(j.start)]||{},baremeDu(S.baremes,j.start))}))}}
function fraisVue(){
  const{J,deb}=calcFrais(),dep=S.depenses.filter(d=>d.d>=iso(deb)),a=J.reduce((s,x)=>s+x.f.total,0),b=dep.reduce((s,x)=>s+x.m,0);
  $('totalfrais').innerHTML=`<b>${eur(a+b)}</b>en ${esc(D(deb).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))} : ${eur(a)} d'indemnités et ${eur(b)} de dépenses`;
  $('joursfrais').innerHTML=J.length?[...J].reverse().map(({j,d,f})=>`<div class="l"><p><b>${esc(jj(j.start))}</b><small>De ${hh(j.start)} à ${hh(j.fin)}${f.lignes.length?'. '+f.lignes.map(x=>esc(x[0])).join(', '):''}</small></p><b>${eur(f.total)}</b><div class="choix">${[['midi','Repas midi'],['soir','Repas soir'],['casse','Casse-croûte'],['dec','Découcher']].map(([k,n])=>`<label class="coche"><input type="checkbox" data-d="${d}" data-q="${k}" ${f[k]?'checked':''}>${n}</label>`).join('')}</div></div>`).join(''):'<p>Tes journées du mois apparaîtront ici dès que le carnet en contient. Les repas et le casse-croûte se cochent tout seuls selon tes horaires, le découcher est à cocher.</p>';
  $('depenses').innerHTML=dep.map(d=>`<div class="l"><p>${esc(d.l)}<small>${esc(jj(new Date(d.d+'T12:00').getTime()/6e4))}</small></p><b>${eur(d.m)}</b><div class="boutons"><button data-x="${esc(d.id)}">Supprimer</button></div></div>`).join('');
  $('tarifs').innerHTML=[...S.baremes].sort((x,y)=>x.date<y.date?1:-1).map(b=>`<div class="l"><p><b>À partir du ${esc(new Date(b.date+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}))}</b><small>Repas ${eur(b.repas)}, casse-croûte ${eur(b.casse)}, 1 repas et découcher ${eur(b.gd1)}, 2 repas et découcher ${eur(b.gd2)}</small></p>${S.baremes.length>1?`<button data-b="${esc(b.date)}">Supprimer</button>`:''}</div>`).join('');
}
$('joursfrais').onchange=e=>{const{d,q}=e.target.dataset;if(d){(S.frais[d]??={})[q]=e.target.checked;garder();fraisVue()}};
$('depense').onsubmit=e=>{e.preventDefault();changer(()=>S.depenses.push({id:uid(),d:$('depd').value,l:$('depl').value.trim(),m:+$('depm').value}),'Dépense ajoutée.');$('depl').value=$('depm').value=''};
$('depenses').onclick=e=>{const x=e.target.dataset.x;if(x)changer(()=>S.depenses=S.depenses.filter(d=>d.id!==x),'Dépense supprimée.')};
$('bareme').onsubmit=e=>{e.preventDefault();const date=$('bd').value;changer(()=>S.baremes=[...S.baremes.filter(b=>b.date!==date),{date,nom:'',repas:+$('br').value,casse:+$('bc').value,gd1:+$('b1').value,gd2:+$('b2').value}],'Barème ajouté.');e.target.reset()};
$('tarifs').onclick=e=>{const x=e.target.dataset.b;if(x)changer(()=>S.baremes=S.baremes.filter(b=>b.date!==x),'Barème supprimé.')};

/* ---------- Carnet ---------- */
let plusLignes=false;
function carnetVue(){
  const E=[...S.ev].sort((a,b)=>b.t-a.t).slice(0,plusLignes?400:12);let j='';
  $('lignes').innerHTML=E.length?E.map(e=>{const d=jj(e.t),h=d!==j?`<h3>${esc(d)}</h3>`:'';j=d;return h+`<div class="ev" data-e="${esc(e.id)}">${e.k==='B'?`<span>${hh(e.t)}, reprise</span><span>${dur(e.drive)} déjà conduites</span>`:`<input id="t-${esc(e.id)}" type="datetime-local" value="${isoT(e.t)}" aria-label="Heure"><select id="k-${esc(e.id)}" aria-label="Activité">${['C','T','D','P','F'].map(k=>`<option value="${k}" ${k===e.k?'selected':''}>${NOM[k]}</option>`).join('')}</select>`}<button data-x>Supprimer</button></div>`}).join(''):'<p style="margin-top:16px">Ton carnet est vide. Appuie sur Conduite dans l\'écran Route, ou lis ta carte conducteur.</p>';
  if(!plusLignes&&S.ev.length>12){const b=Object.assign(document.createElement('button'),{textContent:'Voir tout le carnet'});b.style.marginTop='12px';b.onclick=()=>{plusLignes=true;carnetVue()};$('lignes').append(b)}
}
$('lignes').onchange=e=>{const id=e.target.closest('[data-e]')?.dataset.e;if(!id)return;const v=e.target.value,t=e.target.type==='datetime-local'?Math.floor(new Date(v).getTime()/6e4):null;if(t!==null&&!(t<=mn())){toast("Choisis une heure passée.");return carnetVue()}changer(()=>{const x=S.ev.find(q=>q.id===id);t!==null?x.t=t:x.k=v},'Ligne modifiée.')};
$('lignes').onclick=e=>{if('x'in e.target.dataset){const id=e.target.closest('[data-e]').dataset.e;changer(()=>S.ev=S.ev.filter(q=>q.id!==id),'Ligne supprimée.')}};
$('ajouter').onclick=()=>changer(()=>S.ev.push({id:uid(),t:mn(),k:'P'}),"Ligne ajoutée. Règle son heure et son activité.");
$('base').onsubmit=e=>{e.preventDefault();const n=mn(),[h,m]=$('bst').value.split(':').map(Number),d=new Date();d.setHours(h,m,0,0);let st=Math.floor(d/6e4);if(st>n)st-=1440;const dr=+$('bdr').value,tr=+$('btr').value;if(dr+tr>n-st)return toast('Conduite et travail dépassent le temps écoulé depuis ta prise de service. Vérifie les minutes.');if(+$('bco').value>dr)return toast('La conduite depuis la pause ne peut pas dépasser celle du jour.');
  changer(()=>S.ev.push({id:uid(),t:n,k:'B',start:st,drive:dr,cont:+$('bco').value,service:dr+tr,before:+$('bav').value},{id:uid(),t:n,k:'T'}),'Journée reprise. Choisis ton activité dans Route.');$('reprise').open=false};
$('ddd').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>5e6)return toast('Ce fichier est trop gros pour une carte conducteur.');
  try{const{parseCard,dayIntervals}=await import('./dddparser.js'),b=new Uint8Array(await f.arrayBuffer());if(b[0]===0x76)throw new Error('Ce fichier vient du véhicule. Choisis celui de ta carte conducteur.');
    const c=parseCard(b),A=c.gen2?.activity?.length?c.gen2.activity:c.gen1?.activity,x=A?.length?carteVersCarnet(A,dayIntervals,mn()-60*1440).filter(q=>q.t<=mn()):[];
    if(!x.length)throw new Error('Aucune activité des 60 derniers jours dans ce fichier.');const a=x[0].t,z=x.at(-1).t;changer(()=>{S.ev=S.ev.filter(q=>q.t<a||q.t>z);x.forEach(q=>S.ev.push({id:uid(),...q}))},`Carte lue : du ${jj(a)} au ${jj(z)}.`);
  }catch(q){toast(/^(Ce|Aucune)/.test(q.message)?q.message:'Fichier illisible. Choisis un fichier DDD ou C1B de ta carte conducteur.')}};
function bilan(){const e=etat(),c=e.c,L=regles(e),x=prochaine({...e,k:'C'},mn());return c.start==null?`Tu n'as pas commencé ta journée. Cette semaine, tu as conduit ${dit(c.week)}.`:`Aujourd'hui, tu as conduit ${dit(c.drive)}. Il te reste ${dit(x.n)} de conduite avant ${POURQUOI[x.q]}. Ton amplitude se termine à ${hh(c.start+L.amp)}. Cette semaine, tu as conduit ${dit(c.week)}.`}
$('lirerapport').onclick=()=>dire(bilan());
function releve(){
  const n=mn(),J=journees(S.ev,n).filter(j=>j.start>=plusJours(lundi(),-28)).reverse(),e=etat(),td=a=>'<tr>'+a.map(x=>`<td>${esc(x)}</td>`).join('')+'</tr>',{J:F}=calcFrais();
  return`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Relevé du ${esc(jj(n))}</title><style>body{font:14px sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px;text-align:left}</style></head><body><h1>Relevé d'activité</h1><p>Établi le ${esc(jj(n))} à ${hh(n)}${S.profil.nom?`, véhicule ${esc(S.profil.nom)}`:''}, ${S.profil.p} t.</p><p>${esc(bilan())}</p><h2>Journées des 28 derniers jours</h2><table><tr><th>Jour</th><th>Début</th><th>Fin</th><th>Conduite</th><th>Autre travail</th><th>Disponibilité</th><th>Pauses</th><th>Amplitude</th><th>Repos suivant</th></tr>${J.map(j=>td([jj(j.start),hh(j.start),hh(j.fin),dur(j.drive),dur(j.work),dur(j.dispo),dur(j.pause),dur(j.fin-j.start),j.repos?dur(j.repos):''])).join('')}</table><h2>Activités de la semaine</h2><table><tr><th>Date</th><th>Heure</th><th>Activité</th></tr>${S.ev.filter(x=>x.t>=lundi()).sort((a,b)=>a.t-b.t).map(x=>td([jj(x.t),hh(x.t),NOM[x.k]])).join('')}</table><h2>Frais du mois</h2><table><tr><th>Jour</th><th>Détail</th><th>Montant</th></tr>${F.map(x=>td([jj(x.j.start),x.f.lignes.map(l=>l[0]).join(', '),eur(x.f.total)])).join('')}${S.depenses.filter(d=>d.d>=iso(calcFrais().deb)).map(d=>td([d.d,d.l,eur(d.m)])).join('')}</table><p>Relevé d'aide au suivi. Seules les données du tachygraphe et de la carte conducteur font foi lors d'un contrôle.</p></body></html>`}
let dl=null,drive=null;
async function enregistrer(nom,data,type){
  if(ESSAI){if(!dl)return toast('Enregistrement indisponible ici.');try{await dl.save({filename:nom,data})}catch{toast('Fichier non enregistré.')}return}
  const f=new File([data],nom,{type});if(navigator.canShare?.({files:[f]}))try{return await navigator.share({files:[f],title:nom})}catch(e){if(e.name==='AbortError')return}
  const u=URL.createObjectURL(f),a=Object.assign(document.createElement('a'),{href:u,download:nom});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)}
$('rapport').onclick=()=>enregistrer(`releve-${iso(mn())}.html`,releve(),'text/html');
$('drive').onclick=async e=>{e.target.disabled=true;try{await drive.callTool('Google Drive','create_file',{title:`Relevé ${jj(mn())}`,textContent:releve(),contentMimeType:'text/html'});toast('Relevé envoyé dans ton Drive.')}catch(x){toast(x?.code==='server_not_connected'?'Connecte Google Drive dans les réglages de Claude, puis recommence.':"Le relevé n'est pas parti dans Drive. Réessaie, ou enregistre-le.")}finally{e.target.disabled=false}};

/* ---------- Coffre ---------- */
const bd=()=>new Promise((ok,ko)=>{const r=indexedDB.open('baroudeur-coffre',1);r.onupgradeneeded=()=>{r.result.createObjectStore('meta');r.result.createObjectStore('docs',{keyPath:'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)});
async function tx(m,mode,f){const b=await bd();try{return await new Promise((ok,ko)=>{const t=b.transaction(m,mode),r=f(t.objectStore(m));t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>ko(t.error)})}finally{b.close()}}
const meta=k=>tx('meta','readonly',s=>s.get(k)),ecrire=(k,v)=>tx('meta','readwrite',s=>v==null?s.delete(k):s.put(v,k));
let cof=null,inactif,apercu;
function verrouiller(){cof?.verrouiller();cof=null;clearTimeout(inactif);if(apercu){URL.revokeObjectURL(apercu);apercu=null}if(!$('v-carnet').hidden)coffreVue()}
const bouge=()=>{if(cof){clearTimeout(inactif);inactif=setTimeout(verrouiller,120000)}};for(const x of['pointerdown','keydown'])addEventListener(x,bouge,true);
addEventListener('visibilitychange',()=>{if(document.hidden&&!choixFichier)verrouiller()});let choixFichier=false;
const champ=(id,l,x='')=>`<label>${l}<input id="${id}" type="password" autocomplete="off" required ${x}></label>`;
async function coffreVue(msg=''){
  const z=$('coffre');let serrure,pin;try{serrure=await meta('serrure');pin=await meta('pin')}catch{z.innerHTML='<p>Le coffre ne peut pas fonctionner dans ce navigateur, qui refuse d\'enregistrer des données.</p>';return}
  const m=msg?`<p class="non" role="alert"><b>${esc(msg)}</b></p>`:'';
  if(!serrure){z.innerHTML=m+`<form id="fc" class="grille">${champ('m1','Mot de passe, 10 caractères au minimum','minlength="10"')}${champ('m2','Le même mot de passe')}<div class="boutons"><button class="fort">Créer le coffre</button></div></form><p class="note" style="margin-top:12px">Personne ne peut retrouver ce mot de passe. Si tu l'oublies, les documents sont perdus : garde les originaux.</p>`;
    $('fc').onsubmit=async e=>{e.preventDefault();if($('m1').value!==$('m2').value)return coffreVue('Les deux mots de passe sont différents.');try{const r=await Coffre.creer($('m1').value);await ecrire('serrure',r.serrure);navigator.storage?.persist?.();cof=r.coffre;bouge();coffreVue()}catch(x){coffreVue(x.message)}};return}
  if(!cof){z.innerHTML=m+(pin?`<form id="fp" class="grille">${champ('pi','Code PIN','inputmode="numeric"')}<div class="boutons"><button class="fort">Ouvrir avec le code</button></div></form>`:'')+`<form id="fo" class="grille">${champ('m1','Mot de passe')}<div class="boutons"><button class="${pin?'':'fort'}">Ouvrir le coffre</button></div></form>`;
    const o=f=>async e=>{e.preventDefault();e.submitter.disabled=true;try{cof=await f();bouge();coffreVue()}catch(x){coffreVue(x.message)}};
    if(pin)$('fp').onsubmit=o(async()=>Coffre.ouvrirPin(await meta('pin'),$('pi').value,v=>ecrire('pin',v)));$('fo').onsubmit=o(()=>Coffre.ouvrir(serrure,$('m1').value));return}
  const docs=await tx('docs','readonly',s=>s.getAll()),L=[];for(const d of docs)try{const x=await cof.lire(d);L.push({id:d.id,nom:x.nom,n:x.octets.length})}catch{L.push({id:d.id,nom:'Document abîmé',n:0})}
  z.innerHTML=m+`<div class="boutons"><label class="bouton fort">Ajouter un document<input id="cd" type="file" accept="image/*,application/pdf" class="cache"></label><button id="cv">Verrouiller</button></div>${L.length?L.map(d=>`<div class="l" data-c="${esc(d.id)}"><p><b>${esc(d.nom)}</b><small>${Math.ceil(d.n/1024)} Ko</small></p><div class="boutons"><button data-voir>Voir</button><button data-sup class="rouge">Supprimer</button></div></div>`).join(''):'<p style="margin-top:14px">Le coffre est vide. Ajoute une photo ou un PDF.</p>'}<div id="vue"></div><details><summary>${pin?'Changer le code PIN':'Ouvrir plus vite avec un code PIN'}</summary><form id="fn" class="grille">${champ('m1','Mot de passe')}${champ('pi','Code PIN, 6 chiffres au minimum','inputmode="numeric" minlength="6"')}<div class="boutons"><button class="fort">Enregistrer le code</button></div></form></details><details><summary>Changer le mot de passe</summary><form id="fm" class="grille">${champ('m3','Mot de passe actuel')}${champ('m4','Nouveau mot de passe','minlength="10"')}<div class="boutons"><button class="fort">Changer le mot de passe</button></div></form></details><p class="note">Le coffre se verrouille après 2 minutes sans activité, ou dès que tu quittes l'application.</p>`;
  $('cv').onclick=verrouiller;$('cd').onclick=()=>{choixFichier=true;addEventListener('focus',()=>setTimeout(()=>choixFichier=false,1500),{once:true})};
  $('cd').onchange=async e=>{choixFichier=false;const f=e.target.files[0];if(!f)return;if(!/^image\/(jpeg|png|webp|gif|heic)$|^application\/pdf$/.test(f.type))return coffreVue('Choisis une photo ou un PDF.');if(f.size>15e6)return coffreVue('Document trop lourd : 15 Mo au maximum.');try{const d=await cof.ranger({nom:f.name.slice(0,100),type:f.type,octets:new Uint8Array(await f.arrayBuffer())});await tx('docs','readwrite',s=>s.put(d));coffreVue()}catch{coffreVue('Document non enregistré. Vérifie la place libre sur ton téléphone.')}};
  z.querySelectorAll('[data-c]').forEach(l=>{const id=l.dataset.c;l.querySelector('[data-voir]').onclick=async()=>{try{const x=await cof.lire(docs.find(d=>d.id===id));if(apercu)URL.revokeObjectURL(apercu);const b=new Blob([x.octets],{type:x.type});if(x.type.startsWith('image/')){apercu=URL.createObjectURL(b);const i=Object.assign(new Image(),{src:apercu,alt:x.nom});i.style.cssText='max-width:100%;margin-top:14px';$('vue').replaceChildren(i);i.scrollIntoView({block:'nearest'})}else await enregistrer(x.nom,ESSAI?x.octets:b,x.type)}catch(x){coffreVue(x.message)}};
    const s=l.querySelector('[data-sup]');s.onclick=async()=>{if(s.dataset.sup!=='1'){s.dataset.sup='1';s.textContent='Confirmer la suppression';return}await tx('docs','readwrite',q=>q.delete(id));coffreVue()}});
  $('fn').onsubmit=async e=>{e.preventDefault();try{await ecrire('pin',await Coffre.creerPin(serrure,$('m1').value,$('pi').value));coffreVue();toast('Code PIN enregistré.')}catch(x){coffreVue(x.message)}};
  $('fm').onsubmit=async e=>{e.preventDefault();try{await ecrire('serrure',await Coffre.changer(serrure,$('m3').value,$('m4').value));coffreVue();toast('Mot de passe changé.')}catch(x){coffreVue(x.message)}};
}

/* ---------- Profil ---------- */
$('modeles').onclick=e=>{const m=MODELES[e.target.dataset.m];if(m){changer(()=>Object.assign(S.profil,m),'Gabarit rempli. Vérifie-le sur ta carte grise.');remplir()}};
$('testvoix').onclick=()=>alerter('Attention, il te reste 30 minutes de conduite. Commence à trouver un parking pour te garer.');
function rappelsVue(){const n=mn();$('rappels').innerHTML=[...S.rappels].sort((a,b)=>a.d<b.d?-1:1).map(r=>{const j=Math.ceil((new Date(r.d+'T23:59').getTime()/6e4-n)/1440)-1;return`<div class="l"><p><b>${esc(r.l)}</b><small>${esc(new Date(r.d+'T12:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}))}</small></p><b class="${j<30?'non':''}">${j<0?'dépassé':j===0?"aujourd'hui":'dans '+j+' j'}</b><div class="boutons"><button data-x="${esc(r.id)}">Supprimer</button></div></div>`}).join('')}
$('rappel').onsubmit=e=>{e.preventDefault();changer(()=>S.rappels.push({id:uid(),l:$('rq').value.trim(),d:$('rj').value}),'Rappel ajouté.');e.target.reset()};
$('rappels').onclick=e=>{const x=e.target.dataset.x;if(x)changer(()=>S.rappels=S.rappels.filter(r=>r.id!==x),'Rappel supprimé.')};
$('exporter').onclick=()=>enregistrer(`baroudeur-${iso(mn())}.json`,JSON.stringify(S),'application/json');
$('importer').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>5e6)throw 0;const x=JSON.parse(await f.text());if(x.v!==1)throw 0;changer(()=>S=propre(x),'Sauvegarde restaurée.');remplir()}catch{toast("Ce fichier n'est pas une sauvegarde du Baroudeur.")}};
$('effacer').onclick=async e=>{const b=e.target;if(b.dataset.ok!=='1'){b.dataset.ok='1';b.textContent='Confirmer : effacer le carnet et le coffre';setTimeout(()=>{b.dataset.ok='';b.textContent='Tout effacer'},6000);return}verrouiller();S=neuf();try{localStorage.removeItem(CLE);await ecrire('serrure',null);await ecrire('pin',null);await tx('docs','readwrite',s=>s.clear())}catch{}if(dbPret)await dbDoc.set({json:JSON.stringify(S)}).catch(()=>{});b.dataset.ok='';b.textContent='Tout effacer';remplir();tout();toast('Tout est effacé.')};

/* ---------- Commande vocale ---------- */
let ecoute=null,actif=false;const RC=window.SpeechRecognition||window.webkitSpeechRecognition;
async function ordre(x){
  const q=norm(x);const a=(k,m)=>{activite(k);dire(m)};
  if(/combien|reste/.test(q))return dire(bilan());
  if(/arrive|passe|trajet/.test(q))return dire(phrase||"Aucun trajet vérifié pour l'instant.");
  if(/parking|garer/.test(q)){await chercherParkings();const p=parkingsVus[0];return dire(p?`Le mieux placé : ${p.nom}, à ${Math.round(p.km)} kilomètres.`:'Aucun parking trouvé.')}
  if(/fin de (la )?journee|termine/.test(q))return a('F','Fin de journée. Bon repos.');
  if(/pause/.test(q))return a('P','Pause commencée.');if(/dispo/.test(q))return a('D','Disponibilité.');if(/travail|charge/.test(q))return a('T','Autre travail.');
  if(/conduite|je roule|conduire/.test(q))return a('C','Conduite.');if(/guidage|navigation/.test(q))return $('naviguer').click();
  if(/danger/.test(q))return $('danger').click();if(/quelle heure/.test(q))return dire('Il est '+hh(mn()));if(/stop|silence/.test(q))return basculer(false);
}
function basculer(o){actif=o;$('micro').setAttribute('aria-pressed',o);if(!o)return ecoute?.stop();
  ecoute=new RC();ecoute.lang='fr-FR';ecoute.continuous=true;ecoute.onresult=e=>{const r=e.results[e.results.length-1];if(r.isFinal&&!parle)ordre(r[0].transcript)};
  ecoute.onerror=e=>{if(/not-allowed|service/.test(e.error)){basculer(false);toast('Autorise le micro pour parler au Baroudeur.')}};ecoute.onend=()=>{if(actif)setTimeout(()=>{try{ecoute.start()}catch{}},400)};
  try{ecoute.start();toast('Je t\'écoute. Dis « pause », « conduite », « combien il me reste » ou « parking ».')}catch{basculer(false)}}
$('micro').onclick=()=>basculer(!actif);if(!RC)$('micro').hidden=true;

/* ---------- Démarrage ---------- */
function tout(){tick();if(!$('v-semaine').hidden)semaineVue();if(!$('v-frais').hidden)fraisVue();if(!$('v-carnet').hidden)carnetVue();rappelsVue();zones()}
function ecran(){let v=location.hash.slice(1);if(!document.querySelector(`[data-v="${CSS.escape(v)}"]`))v=PREMIER&&!S.u?'profil':'route';
  document.querySelectorAll('[data-v]').forEach(s=>s.hidden=s.dataset.v!==v);document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  if(v!=='carnet')verrouiller();else coffreVue();if(v==='route'){ouvrirCarte();setTimeout(()=>carte?.invalidateSize(),50)}tout();scrollTo(0,0)}
addEventListener('hashchange',ecran);
$('villes').innerHTML=[...VILLES].sort().map(v=>`<option>${esc(v)}</option>`).join('');$('depd').value=iso(mn());
$('ousont').textContent=ESSAI?'Ton carnet est enregistré dans ton espace privé de cette page.':'Ton carnet est enregistré sur cet appareil. Pense à le sauvegarder de temps en temps.';
if(ESSAI){document.querySelectorAll('.reseau').forEach(e=>e.hidden=true);$('horsreseau').hidden=false}
remplir();horloge();setInterval(horloge,1000);ecran();setInterval(tick,10000);if(S.auto&&!ESSAI)suivre();
{const r=S.rappels.filter(r=>new Date(r.d+'T23:59')-Date.now()<30*864e5);if(r.length)toast('À ne pas oublier : '+r.map(x=>x.l).join(', ')+'.')}
if(!ESSAI){if('serviceWorker'in navigator&&location.protocol==='https:'||location.hostname==='localhost')navigator.serviceWorker?.register('sw.js').catch(()=>{});
  // Nouveaux tarifs publiés avec l'application : ajoutés sans toucher aux tiens.
  fetch('baremes.json',{cache:'no-cache'}).then(r=>r.json()).then(b=>{const n=propre({baremes:b}).baremes.filter(x=>!S.baremes.some(y=>y.date===x.date)&&x.date>'2026-12-01');if(n.length){S.baremes.push(...n);garder();toast('Nouveaux tarifs de frais ajoutés.')}}).catch(()=>{})}
if(window.claude?.use){const use=n=>window.claude.use(n).catch(()=>null);
  use('tts').then(t=>tts=t);use('downloads').then(d=>{dl=d;$('rapport').hidden=$('exporter').hidden=!d});use('mcp').then(m=>{drive=m;$('drive').hidden=!m});
  Promise.all([use('db'),use('user')]).then(async([db,user])=>{if(!db||!user)return;const id=await user.id();if(!id)return;dbDoc=db.doc('data/users/'+id+'/carnet');
    dbDoc.onSnapshot(s=>{if(s.metadata?.fromCache&&!s.exists)return;const x=s.exists?propre(JSON.parse(s.data().json)):null;if(x&&x.u>S.u){S=x;local();if(!document.activeElement?.matches('input,select'))remplir();tout()}const premier=!dbPret;dbPret=!s.metadata?.fromCache||dbPret;if(premier&&dbPret&&S.u&&(!x||x.u<S.u))garder()})}).catch(()=>{})}
}
