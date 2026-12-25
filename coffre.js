// Coffre des documents personnels (permis, carte conducteur, visite médicale...).
// Tout est chiffré sur l'appareil en AES-256-GCM. Le mot de passe n'est jamais enregistré.
// Il ouvre une clé aléatoire, qui chiffre les documents : changer de mot de passe ne les réécrit pas.
const Coffre=(()=>{
  const C=globalThis.crypto,TOURS=600000,enc=new TextEncoder(),dec=new TextDecoder();
  const alea=n=>C.getRandomValues(new Uint8Array(n));
  async function cleDuMotDePasse(mdp,sel,tours){
    const k=await C.subtle.importKey('raw',enc.encode(mdp.normalize('NFKC')),'PBKDF2',false,['deriveKey']);
    return C.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:sel,iterations:tours},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  const verifier=m=>{if(typeof m!=='string'||m.length<10)throw new Error('Mot de passe trop court : 10 caractères au minimum.')};
  async function emballer(brute,mdp){
    const sel=alea(16),iv=alea(12),k=await cleDuMotDePasse(mdp,sel,TOURS);
    return{v:1,tours:TOURS,sel,iv,cle:new Uint8Array(await C.subtle.encrypt({name:'AES-GCM',iv},k,brute))};
  }
  async function deballer(serrure,mdp){
    const k=await cleDuMotDePasse(mdp,serrure.sel,serrure.tours);
    try{return new Uint8Array(await C.subtle.decrypt({name:'AES-GCM',iv:serrure.iv},k,serrure.cle))}
    catch{throw new Error('Mot de passe incorrect.')}
  }
  function ouvert(brute){
    let cle=C.subtle.importKey('raw',brute,'AES-GCM',false,['encrypt','decrypt']);brute.fill(0);
    const la=()=>{if(!cle)throw new Error('Le coffre est verrouillé.');return cle};
    return{
      verrouiller(){cle=null},
      // Le nom et le type sont chiffrés avec le contenu. Seul l'identifiant aléatoire reste lisible.
      async ranger({nom,type,octets}){
        const id=C.randomUUID(),iv=alea(12),t=enc.encode(JSON.stringify({nom,type})),p=new Uint8Array(4+t.length+octets.length);
        new DataView(p.buffer).setUint32(0,t.length);p.set(t,4);p.set(octets,4+t.length);
        return{id,iv,data:new Uint8Array(await C.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},await la(),p))};
      },
      async lire(d){
        const k=await la();let p;
        try{p=new Uint8Array(await C.subtle.decrypt({name:'AES-GCM',iv:d.iv,additionalData:enc.encode(d.id)},k,d.data))}
        catch{throw new Error('Document abîmé ou modifié.')}
        const n=new DataView(p.buffer).getUint32(0);return{...JSON.parse(dec.decode(p.subarray(4,4+n))),octets:p.slice(4+n)};
      }};
  }
  return{
    async creer(mdp){verifier(mdp);const b=alea(32),serrure=await emballer(b,mdp);return{serrure,coffre:ouvert(b)}},
    async ouvrir(serrure,mdp){return ouvert(await deballer(serrure,mdp))},
    async changer(serrure,ancien,nouveau){verifier(nouveau);const b=await deballer(serrure,ancien),s=await emballer(b,nouveau);b.fill(0);return s},
    // Ouverture rapide par code PIN, sur cet appareil seulement. La clé « appareil » ne peut pas être
    // exportée par le navigateur. Après 5 erreurs, le code est effacé et il faut le mot de passe.
    async creerPin(serrure,mdp,pin){
      if(!/^\d{6,}$/.test(pin))throw new Error('Le code PIN doit avoir au moins 6 chiffres.');
      if(/^(\d)\1+$/.test(pin)||'01234567890'.includes(pin)||'09876543210'.includes(pin))throw new Error('Code PIN trop facile à deviner.');
      const b=await deballer(serrure,mdp),s=await emballer(b,pin);b.fill(0);
      const appareil=await C.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv2=alea(12);
      return{...s,cle:new Uint8Array(await C.subtle.encrypt({name:'AES-GCM',iv:iv2},appareil,s.cle)),iv2,appareil,essais:5};
    },
    // « garder » enregistre l'état du code (ou null s'il est effacé). L'essai est décompté avant la vérification.
    async ouvrirPin(p,pin,garder){
      if(!p||p.essais<1)throw new Error('Code PIN effacé : utilise ton mot de passe.');
      const reste=p.essais-1;await garder(reste?{...p,essais:reste}:null);
      let b;
      try{const cle=new Uint8Array(await C.subtle.decrypt({name:'AES-GCM',iv:p.iv2},p.appareil,p.cle));b=await deballer({...p,cle},pin)}
      catch{throw new Error(reste?`Code PIN incorrect. Essais restants : ${reste}.`:'Code PIN effacé après 5 erreurs : utilise ton mot de passe.')}
      await garder({...p,essais:5});return ouvert(b);
    }
  };
})();
if(typeof module!=='undefined')module.exports=Coffre;
