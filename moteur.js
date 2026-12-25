// Moteur de calcul. Temps en minutes absolues (epoch / 60000).
// k : C conduite, T autre travail, D disponibilité, P pause ou repos, F fin de journée
const heure=t=>{const d=new Date(t*6e4);return d.getHours()*60+d.getMinutes()};
const vide=()=>({start:null,drive:0,service:0,cont:0,run:0,partial:false,breaks:0,night:false,long:false,week:0});
// Lit le carnet et rend les compteurs à l'instant « now ».
function lire(ev,now,lundi,duo=false){
  ev=ev.filter(e=>e.t<=now).sort((a,b)=>a.t-b.t);
  let c=vide(),segs=[],tens=0,red=0,prev=0,k=null,since=null,id=null;
  const inWeek=t=>t>=lundi;
  const clore=()=>{if(c.start!=null&&c.drive>540&&inWeek(c.start))tens++};
  ev.forEach((e,i)=>{
    const fin=i+1<ev.length?ev[i+1].t:now,n=fin-e.t;
    if(e.k==='B'){c={...vide(),start:e.start,drive:e.drive,cont:e.cont,service:Math.max(e.service,e.drive),run:e.cont,week:inWeek(e.t)?e.before+e.drive:0};k=null;segs=[];return}
    k=e.k;since=e.t;id=e.id;
    if(k==='P'||k==='F'){
      if(n>=540){
        if(c.start!=null){clore();if(n<660&&!c.long&&inWeek(e.t))red++;}
        const w=c.week;c=vide();c.week=w;segs=[];
      }else if(c.start!=null){
        if(n>=15){c.breaks+=n;c.run=0}
        if(n>=180)c.long=true;
        if(n>=45||(c.partial&&n>=30)){c.cont=0;c.partial=false}else if(n>=15)c.partial=true;
        segs.push({k,t:e.t,n});
      }
      return;
    }
    if(c.start==null)c.start=e.t;
    for(let m=0;m<n&&!c.night;m++)if(k!=='D'&&heure(e.t+m)<300)c.night=true;
    c.service+=n;
    if(k==='C'){c.drive+=n;c.cont+=n;
      c.week+=Math.max(0,fin-Math.max(e.t,lundi));
      prev+=Math.max(0,Math.min(fin,lundi)-Math.max(e.t,lundi-10080));}
    if(k!=='D')c.run+=n;
    if(duo&&k==='D'&&n>=45){c.cont=0;c.run=0;c.partial=false} // double équipage : 45 min à côté du conducteur valent pause
    segs.push({k,t:e.t,n});
  });
  return{c,segs,k,since,id,tens,red,prev};
}
// L : {cap, amp, svc, sem} ; sem = conduite encore permise cette semaine
function limites(c,t,L){
  const nuit=c.night||heure(t)<300,r=[
    ['pause',270-c.cont,1],['jour',L.cap-c.drive,1],['semaine',L.sem,1],
    ['six',360-c.run,0],[nuit?'nuit':'service',(nuit?Math.min(600,L.svc):L.svc)-c.service,0],
    ['amplitude',L.amp-(c.start==null?0:t-c.start),0]];
  return r.map(([q,n,d])=>({q,n,d}));
}
// Déroule chargement, conduite, déchargement minute par minute et place les pauses.
function simuler(o){
  const c={...o.c};let t=o.t,sem=o.L.sem,stop=null;const seg=[],fait={load:0,drive:0,unload:0};
  const add=(k,n)=>{const l=seg.at(-1);l&&l.k===k?l.n+=n:seg.push({k,t,n});t+=n};
  if(c.start==null)c.start=t;
  let arrivee=null;
  boucle:for(const[nom,k]of[['load','T'],['drive','C'],['unload','T']]){
    let n=o[nom]||0;
    while(n>0){
      const l=limites(c,t,{...o.L,sem}),x=l.find(q=>q.q!=='pause'&&q.q!=='six'&&(k==='C'||!q.d)&&q.n<=0);
      if(x){stop=x.q;break boucle}
      if((k==='C'&&c.cont>=270)||c.run>=360){const b=c.partial?30:45;add('P',b);c.cont=c.run=0;c.partial=false;c.breaks+=b;continue}
      if(heure(t)<300)c.night=true;
      add(k,1);n--;fait[nom]++;c.service++;c.run++;if(k==='C'){c.drive++;c.cont++;c.week++;sem--}
    }
    if(nom==='drive')arrivee=t;
  }
  while(stop&&seg.at(-1)?.k==='P')t-=seg.pop().n; // pause finale inutile si la journée s'arrête là
  return{seg,stop,fait,c,fin:t,arrivee,ok:!stop};
}
// Essaie à 9 h, puis à 10 h si une prolongation reste disponible.
function meilleur(o,tens){
  let r=simuler({...o,L:{...o.L,cap:540}});
  if(r.stop==='jour'&&tens<2)r=simuler({...o,L:{...o.L,cap:600}});
  r.dix=r.c.drive>540;return r;
}
// Journées de travail et repos qui les suivent, pour le tableau de bord.
function journees(ev,now){
  ev=ev.filter(e=>e.t<=now).sort((a,b)=>a.t-b.t);const J=[];let j=null;
  ev.forEach((e,i)=>{
    const fin=i+1<ev.length?ev[i+1].t:now,n=fin-e.t;
    if(e.k==='B'){if(!j){j={start:e.start,drive:0,work:0,dispo:0,pause:0,fin:e.t};J.push(j)}
      j.start=e.start;j.drive=e.drive;j.work=Math.max(0,e.service-e.drive);j.fin=e.t;return}
    if(e.k==='P'||e.k==='F'){if(!j)return;
      if(n>=540){j.repos=n;j.reposEnCours=i+1===ev.length;j=null}else{j.pause+=n;j.attente=n}return}
    if(!j){j={start:e.t,drive:0,work:0,dispo:0,pause:0,fin:e.t};J.push(j)}
    j[{C:'drive',T:'work',D:'dispo'}[e.k]]+=n;j.fin=fin;
  });
  return J;
}
const lundiDe=t=>{const d=new Date(t*6e4);d.setHours(0,0,0,0);d.setDate(d.getDate()-(d.getDay()+6)%7);return d.getTime()/6e4};
const plusJours=(t,n)=>{const d=new Date(t*6e4);d.setDate(d.getDate()+n);return d.getTime()/6e4};
// Repos hebdomadaires réduits (24 h à moins de 45 h) : heures à rendre avant la fin de la 3e semaine suivante.
function dettes(J){
  return J.filter(j=>j.repos>=1440&&j.repos<2700&&!j.reposEnCours).map(j=>({id:j.fin,t:j.fin,repos:j.repos,du:2700-j.repos,avant:plusJours(lundiDe(j.fin),28)}));
}
// Interdiction générale des plus de 7,5 t : de 22 h la veille à 22 h les dimanches et jours fériés.
function feries(a){
  const x=a%19,b=Math.floor(a/100),c=a%100,h=(19*x+b-(b>>2)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30,
    l=(32+2*(b%4)+2*(c>>2)-h-c%4)%7,m=Math.floor((x+11*h+22*l)/451),q=h+l-7*m+114,p=[Math.floor(q/31)-1,q%31+1];
  const d=n=>{const z=new Date(a,p[0],p[1]+n);return z.getMonth()*100+z.getDate()};
  return new Set([1,401,408,614,715,1001,1011,1125,d(1),d(39),d(50)]);
}
const EXTRA={ // samedis complémentaires publiés, [mois-1, jour, de, à, zone]
  2026:[[1,7,7,18,'Rhône-Alpes'],[1,14,7,18,'Rhône-Alpes'],[1,21,7,18,'Rhône-Alpes'],[1,28,7,18,'Rhône-Alpes'],[2,7,7,18,'Rhône-Alpes'],[6,11,7,19,''],[6,18,7,19,''],[6,25,7,19,''],[7,1,7,19,''],[7,8,7,19,'']]};
const chome=d=>d.getDay()===0||feries(d.getFullYear()).has(d.getMonth()*100+d.getDate());
function interdit(t){
  const d=new Date(t*6e4),h=d.getHours(),v=new Date(d);v.setDate(v.getDate()+1);
  if(h<22&&chome(d))return d.getDay()===0?'dimanche':'jour férié';
  if(h>=22&&chome(v))return v.getDay()===0?'veille de dimanche':'veille de jour férié';
  const x=(EXTRA[d.getFullYear()]||[]).find(e=>e[0]===d.getMonth()&&e[1]===d.getDate()&&h>=e[2]&&h<e[3]);
  return x?'samedi complémentaire'+(x[4]?' ('+x[4]+')':''):null;
}
// Première et dernière minute d'interdiction rencontrées par des segments de conduite.
function conflit(seg){for(const s of seg)if(s.k==='C')for(let m=0;m<s.n;m+=5){const w=interdit(s.t+m);if(w){let f=s.t+m;while(interdit(f))f+=5;return{t:s.t+m,quoi:w,fin:f}}}return null}
// Frais d'une journée. o : choix du conducteur, qui priment sur le calcul.
function frais(j,o,bar){
  const d=new Date(j.start*6e4);d.setHours(0,0,0,0);const z=d.getTime()/6e4,couvre=(a,b)=>j.start<=z+a&&j.fin>=z+b;
  const r={midi:o.midi??couvre(705,855),soir:o.soir??couvre(1125,1275),casse:o.casse??(j.start-z<300),dec:!!o.dec};
  const n=+r.midi+ +r.soir,L=[];
  if(r.dec)L.push(n>1?['Grand déplacement, 2 repas et découcher',bar.gd2]:['Grand déplacement, 1 repas et découcher',bar.gd1]);
  else{for(let i=0;i<n;i++)L.push(['Repas',bar.repas]);if(r.casse)L.push(['Casse-croûte',bar.casse])}
  return{...r,lignes:L,total:L.reduce((s,x)=>s+x[1],0)};
}
const baremeDu=(B,t)=>{const s=[...B].sort((a,b)=>a.date<b.date?-1:1);const d=new Date(t*6e4),k=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;return s.filter(b=>b.date<=k).at(-1)||s[0]};
// Jours lus sur la carte conducteur (heures UTC) vers lignes du carnet.
function carteVersCarnet(jours,intervalles,depuis){
  const M={driving:'C',work:'T',availability:'D',rest:'P'},out=[];
  for(const j of jours){const z=Date.parse(String(j.date).slice(0,10)+'T00:00:00Z')/6e4;if(!(z>=depuis))continue;
    for(const s of intervalles(j)){const k=M[s.activity]||'P';if(out.at(-1)?.k!==k)out.push({t:z+s.start,k})}}
  return out.sort((a,b)=>a.t-b.t).filter((e,i,a)=>!i||a[i-1].k!==e.k);
}
if(typeof module!=='undefined')module.exports={lire,limites,simuler,meilleur,vide,heure,journees,lundiDe,plusJours,dettes,feries,interdit,conflit,frais,baremeDu,carteVersCarnet};
