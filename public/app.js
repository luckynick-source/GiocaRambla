import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm';
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const COLS=['#ffc53d','#ff7a7a','#6cb6ff','#62d6a0','#c99bff','#ff9f43','#4dd8e6','#f78fb3'];
const DEF={luogo:'Via Don Giovanni Bosco, 37, 35010 Pieve PD',giorni:1,ora:'21:00',propOra:'18:00',chiusOra:'20:00',inizio:'',inizioDa:''};
const S={rep:{},albo:{},serate:[],tavoli:[],isc:{},pres:{},pts:{},membri:{},appr:{},cfg:{},me:null,owner:false,sel:null,busy:false,loaded:false,live:new Set()};
const NSUB=6;
let sb=null;
const ytId=u=>{const m=/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/.exec(String(u||''));return m?m[1]:''};
const okImg=u=>/^\/_blob\/[\w-]+$|^https:\/\//.test(String(u||''));
const pad=n=>String(n).padStart(2,'0');
const isoOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>isoOf(new Date());
const fmt=(iso,o={weekday:'long',day:'numeric',month:'long'})=>{const [y,m,d]=iso.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('it-IT',o)};
const quando=dt=>dt.toLocaleString('it-IT',{weekday:'long',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const nome=id=>S.membri[id]?.nome||'Giocatore';
const ok=id=>!!id&&!!S.membri[id]&&(S.appr[id]?.ok===true||(id===S.me&&S.owner));
const tipo=id=>S.appr[id]?.tipo||S.membri[id]?.richiesta||'membro';
const note=t=>{$('#note').textContent=t};
const nextWed=()=>{const d=new Date();d.setDate(d.getDate()+((3-d.getDay()+7)%7||7));return isoOf(d)};
const cfg=()=>({...DEF,...S.cfg});
const cmpN=(a,b)=>String(a).localeCompare(String(b),'it',{sensitivity:'base'});
const at=(iso,offDays,hhmm)=>{const [y,m,d]=iso.split('-').map(Number);const [h,mi]=String(hhmm||'00:00').split(':').map(Number);return new Date(y,m-1,d-offDays,h||0,mi||0)};
const scad=iso=>at(iso,Math.max(0,+cfg().giorni||0),cfg().ora);
const propEntro=iso=>at(iso,0,cfg().propOra);
const fineSerata=iso=>at(iso,-1,'00:00');
const chiusIsc=iso=>at(iso,0,cfg().chiusOra);
const nTurnisti=n=>n<=5?1:Math.ceil(n/4);
const tavoliDi=sid=>S.tavoli.filter(t=>t.serata===sid);
/* Un tavolo è attivo finché chi l'ha proposto è tra i presenti. Se si toglie, il tavolo resta
   visibile ma sospeso (non si prenotano posti) e torna attivo se il proponente ritorna. */
const attivo=t=>!t.propostoId||pres(t.propostoId,t.serata)==='si';
const tavoliAttivi=sid=>tavoliDi(sid).filter(attivo);

function membriOrd(){return Object.keys(S.membri).filter(id=>ok(id)&&tipo(id)==='membro').map(id=>({id,nome:nome(id)})).sort((a,b)=>cmpN(a.nome,b.nome)||a.id.localeCompare(b.id))}
function pres(u,sid){
  const p=S.pres[u]?.[sid];if(p)return p;
  for(const t of Object.keys(S.isc[u]||{})){const tv=S.tavoli.find(x=>x.id===t);if(tv&&tv.serata===sid)return 'si'}
  return '';
}
function presTs(u,sid){
  const t=S.pts[u]?.[sid];if(t)return t;let best='';
  for(const [k,v] of Object.entries(S.isc[u]||{})){const tv=S.tavoli.find(x=>x.id===k);if(tv&&tv.serata===sid&&(!best||String(v)<best))best=String(v)}
  return best;
}
const conStato=(sid,v)=>Object.keys(S.membri).filter(u=>ok(u)&&pres(u,sid)===v).sort((a,b)=>cmpN(nome(a),nome(b)));

/* Turni: giro alfabetico continuo tra i membri. Per ogni serata si parte dal membro dopo l'ultimo
   considerato la volta prima. Chi conferma "ci sono" è turnista; chi dice "non vengo" o non conferma
   entro la scadenza perde il turno e si passa al successivo. Il numero di turnisti dipende dai presenti. */
function calcTurni(){
  const ord=membriOrd(),c=cfg(),now=new Date(),R={};let ptr={nome:'',incl:true},reset=false;
  for(const s of S.serate){
    if(c.inizio&&c.inizioDa&&!reset&&s.id>=c.inizioDa){ptr={nome:c.inizio,incl:true};reset=true}
    const pr=conStato(s.id,'si'),sc=scad(s.id),closed=now>=sc;
    const prScad=closed?pr.filter(u=>{const t=presTs(u,s.id);return !t||new Date(t)<=sc}):pr;
    const tvS=tavoliAttivi(s.id),attesa=tvS.reduce((a,t)=>a+seats(t).wait.length,0),props=new Set(tvS.map(t=>t.propostoId).filter(u=>u&&pr.includes(u))).size;
    const kBase=nTurnisti(prScad.length);
    /* Un tavolo proposto in più (ad es. dall'admin) aggiunge un turnista solo se i presenti bastano
       a riempire un altro tavolo da almeno 3: con 2 presenti resta 1 turnista. */
    const maxTav=Math.max(kBase,Math.floor(pr.length/3)),extra=Math.max(Math.floor(attesa/3),Math.min(props,maxTav)-kBase,0),k=kBase+extra;
    if(s.esito&&Array.isArray(s.esito.turnisti)){
      R[s.id]={k:Math.max(1,s.esito.turnisti.length),pr,prScad,slots:s.esito.turnisti.map(u=>({u,st:'ok'})),salt:(s.esito.saltati||[]).map(u=>({u,why:'ha perso il turno'})),chiuso:true,frozen:true,ptrNext:{nome:s.esito.dopo||ptr.nome,incl:false}};
      if(s.esito.dopo)ptr={nome:s.esito.dopo,incl:false};continue;
    }
    const chiuso=closed,slots=[],salt=[];let last=null;
    if(ord.length){
      let i=ord.findIndex(m=>{const r=cmpN(m.nome,ptr.nome);return ptr.incl?r>=0:r>0});if(i<0)i=0;
      for(let n=0;n<ord.length&&slots.length<k;n++){
        const m=ord[(i+n)%ord.length];last=m;const st=pres(m.id,s.id),sub=salt.length>0;
        const ex=slots.length>=kBase;
        if(st==='si')slots.push({u:m.id,st:'ok',sub,ex});
        else if(st==='no')salt.push({u:m.id,why:'non viene'});
        else if(!chiuso)slots.push({u:m.id,st:'attesa',sub,ex});
        else salt.push({u:m.id,why:st==='forse'?'era ancora incerto alla scadenza':'non ha confermato in tempo'});
      }
    }
    if(last)ptr={nome:last.nome,incl:false};
    R[s.id]={k,kBase,extra,attesa,pr,prScad,slots,salt,chiuso,dopo:last?last.nome:'',ptrNext:{...ptr}};
  }
  return R;
}
function inFila(ptr,n,escl){
  const ord=membriOrd().filter(m=>!escl.includes(m.id));if(!ord.length)return[];
  let i=ord.findIndex(m=>{const r=cmpN(m.nome,ptr.nome);return ptr.incl?r>=0:r>0});if(i<0)i=0;
  const out=[];for(let k=0;k<Math.min(n,ord.length);k++)out.push(ord[(i+k)%ord.length].id);return out;
}

const frozenTried=new Set();
function freeze(R){
  if(!S.owner||!sb||S.live.size<NSUB)return;const now=new Date();
  for(const s of S.serate){
    if(now<fineSerata(s.id))break;
    if(s.esito||frozenTried.has(s.id)||!R[s.id])continue;frozenTried.add(s.id);const r=R[s.id];
    salvaEsito(s.id,{turnisti:r.slots.map(x=>x.u),saltati:r.salt.map(x=>x.u),dopo:r.dopo||'',presenti:r.pr.length,data:now.toISOString()}).catch(()=>{});
  }
}

function seats(t){
  const l=[];for(const [u,m] of Object.entries(S.isc)){if(m&&m[t.id])l.push({u,ts:String(m[t.id])})}
  l.sort((a,b)=>a.ts<b.ts?-1:a.ts>b.ts?1:0);const mx=Math.min(5,Math.max(1,+t.max||4));
  return{in:l.slice(0,mx),wait:l.slice(mx),mx};
}
const meeple=(c,f)=>`<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#m" fill="${f?c:'none'}" stroke="${f?c:'#5a63a8'}" stroke-width="${f?0:1.4}"/></svg>`;
const nomeT=u=>esc(nome(u))+(tipo(u)==='ospite'?' <i>(ospite)</i>':'');

function render(){
  const lg=cfg().luogo;$('#luogo').innerHTML=lg?`📍 <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lg)}" target="_blank" rel="noopener">${esc(lg)}</a>`:'';
  if(!S.me){renderAuth();return}
  const R=calcTurni();freeze(R);
  const up=S.serate.filter(s=>s.id>=today()),past=S.serate.filter(s=>s.id<today()).slice(-6),vis=[...past,...up];
  if(!vis.find(s=>s.id===S.sel))S.sel=(up[0]||past.at(-1))?.id||null;
  const mine=S.me&&S.membri[S.me],app=ok(S.me);
  $('#me').innerHTML=!S.me?'Accesso non disponibile':!mine?'Non sei ancora registrato':app?`Ciao <b>${esc(nome(S.me))}</b> · ${tipo(S.me)}${S.owner?' · admin':''}`:`<b>${esc(mine.nome)}</b> · in attesa di conferma`;
  $('#me').insertAdjacentHTML('beforeend',' · <button type="button" data-act="logout">Esci</button>');
  $('#dates').innerHTML=vis.map(s=>{const r=R[s.id];const t=s.id<today()?(tavoliDi(s.id).some(x=>S.rep[x.id])?'classifiche':'conclusa'):r&&r.slots.length?r.slots.map(x=>nome(x.u)+(x.st==='attesa'?'?':'')).join(', '):'turno da definire';
    return `<button data-act="sel" data-id="${esc(s.id)}"${s.id<today()?' class="old"':''} aria-pressed="${s.id===S.sel}">${esc(fmt(s.id,{weekday:'short',day:'numeric',month:'short'}))}<small>${esc(t)}</small></button>`}).join('');
  const ser=vis.find(s=>s.id===S.sel);
  if(!ser){$('#night').innerHTML=S.loaded?'<div class="empty">Nessuna serata in calendario. L\'amministratore può aggiungerne una qui sotto.</div>':'';}
  else $('#night').innerHTML=renderNight(ser,R[ser.id]||{k:1,pr:[],prScad:[],slots:[],salt:[],chiuso:false,ptrNext:{nome:'',incl:true}},app);
  renderHelp();renderPanels(R);renderMese();
}

const ICO=p=>p===1?`<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffc53d" d="M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V17h3v2H8v-2h3v-2.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3V3zM6 7v1a2 2 0 0 0 1 1.7V7H6zm11 0v2.7A2 2 0 0 0 18 8V7h-1zM7 20h10v1.5H7z"/></svg>`
  :p<=3?`<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${p===2?'#c9cfe0':'#d08a4e'}" opacity=".55" d="M6 1h5l2 6H9zM13 1h5l-3 6h-4z"/><circle cx="12" cy="15" r="7" fill="${p===2?'#c9cfe0':'#d08a4e'}"/><text x="12" y="18.6" text-anchor="middle" font-size="10" font-weight="700" fill="#1b1b2e">${p}</text></svg>`
  :`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" fill="none" stroke="#5a63a8" stroke-width="1.6"/><text x="12" y="16.6" text-anchor="middle" font-size="10" font-weight="700" fill="#b4b8db">${p}</text></svg>`;
const repPos=t=>{const r=S.rep[t.id];return r&&r.pos&&typeof r.pos==='object'?r.pos:{}};
function podio(t,s,app,aperta){
  const rep=S.rep[t.id]||{},pos=repPos(t),n0=Math.max(+rep.n||0,s.in.length),prev=!n0,n=n0||Math.min(5,Math.max(1,+t.max||4)),rows=Math.min(5,n);
  const gioc=[...new Set([...s.in.map(x=>x.u),...Object.values(pos)])].filter(Boolean);
  const can=app&&aperta&&!prev&&(S.owner||gioc.includes(S.me)||t.propostoId===S.me);
  const li=[];for(let p=1;p<=rows;p++){const u=pos[p]||'';
    const who=can?`<select class="pick" data-rep="${esc(t.id)}" data-p="${p}" aria-label="${p}° posto"><option value="">— scegli —</option>${gioc.map(g=>`<option value="${esc(g)}"${g===u?' selected':''}>${esc(nome(g))}</option>`).join('')}</select>`:`<span class="nm">${u?esc(nome(u)):'—'}</span>`;
    li.push(`<li>${ICO(p)}<span class="pt">${n-p+1} pt</span>${who}</li>`)}
  const nota=!aperta?`<div class="who">Si compila a fine serata, dalle 21:00 di mercoledì. I punti dipendono da quanti giocatori siedono al tavolo${prev?' (qui un esempio con '+n+')':''}.</div>`:'';
  return `<div class="repbox"><h4>Classifica di fine serata</h4>${nota}<ol class="podio${aperta?'':' off'}">${li.join('')}</ol>${rep.da&&Object.keys(pos).length?`<div class="who">Aggiornata da ${esc(nome(rep.da))}</div>`:''}</div>`;
}
function puntiMese(ym){
  const tot={};
  for(const [tid,r] of Object.entries(S.rep)){if(!r||!String(r.serata||'').startsWith(ym)||!r.pos)continue;const n=+r.n||0;
    for(const [p,u] of Object.entries(r.pos)){const v=n-(+p)+1;if(u&&v>0)tot[u]=(tot[u]||0)+v}}
  return tot;
}
const meseNome=ym=>{const [y,m]=ym.split('-').map(Number);const t=new Date(y,m-1,1).toLocaleDateString('it-IT',{month:'long',year:'numeric'});return t.charAt(0).toUpperCase()+t.slice(1)};
const albaTried=new Set();
function albo(){
  const cur=today().slice(0,7),mesi=new Set(Object.values(S.rep).map(r=>String(r?.serata||'').slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)&&m<cur)),out={...S.albo};
  for(const m of mesi){if(out[m])continue;const tot=puntiMese(m),mx=Math.max(0,...Object.values(tot));if(!mx)continue;
    out[m]={nomi:Object.keys(tot).filter(u=>tot[u]===mx).map(nome),punti:mx};
    if(S.owner&&sb&&S.live.size>=NSUB&&!albaTried.has(m)){albaTried.add(m);salvaAlbo({...S.albo,[m]:out[m]}).catch(()=>{})}}
  return Object.entries(out).filter(([m])=>m<cur).sort((a,b)=>b[0].localeCompare(a[0]));
}
function renderMese(){
  const tutti=Object.keys(S.membri).sort((a,b)=>cmpN(nome(a),nome(b))||a.localeCompare(b));
  const ym=today().slice(0,7),tot=puntiMese(ym),ids=Object.keys(tot).sort((a,b)=>tot[b]-tot[a]||cmpN(nome(a),nome(b))),mx=Math.max(1,...ids.map(u=>tot[u]));
  const bars=ids.length?`<div class="chart" role="img" aria-label="Punti del mese: ${esc(ids.map(u=>nome(u)+' '+tot[u]).join(', '))}">${ids.map((u,i)=>`<div class="col"><span class="v">${tot[u]}</span><span class="bar" style="height:${Math.max(4,Math.round(tot[u]/mx*180))}px;background:${COLS[Math.max(0,tutti.indexOf(u))%COLS.length]}"></span><span class="n">${esc(nome(u))}</span></div>`).join('')}</div>`:'<div class="empty">Ancora nessun punto questo mese: si comincia con la prima classifica inserita.</div>';
  const al=albo();
  $('#mese').innerHTML=`<h2>Classifica di ${esc(meseNome(ym).toLowerCase())}</h2><p class="sub">Punti sommati in tutte le serate del mese. Al tavolo il 1° prende tanti punti quanti sono i giocatori, il 2° uno in meno, e così via.</p>${bars}
  ${al.length?`<div class="panel" style="margin-top:22px"><h3>Albo dei vincitori</h3><ul class="list">${al.map(([m,v])=>`<li><span>${ICO(1)} ${esc((v.nomi||[]).join(', '))}</span><span class="tag w">${esc(meseNome(m))} · ${esc(v.punti)} pt</span></li>`).join('')}</ul></div>`:''}`;
}
function renderNight(ser,r,app){
  const sid=ser.id,tvAll=tavoliDi(sid).sort((a,b)=>(attivo(b)-attivo(a))||String(a.creato).localeCompare(String(b.creato))),tv=tvAll.filter(attivo),sosp=tvAll.filter(t=>!attivo(t));
  const myT=Object.keys(S.isc[S.me]||{}).filter(id=>tv.some(x=>x.id===id)),myP=pres(S.me,sid),sc=scad(sid),pe=propEntro(sid);
  const mySlot=r.slots.find(x=>x.u===S.me),mySalt=r.salt.find(x=>x.u===S.me);
  const used=[...r.slots,...r.salt].map(x=>x.u),fila=inFila(r.ptrNext,3,used);
  const forse=conStato(sid,'forse'),posti=tv.reduce((a,t)=>a+Math.max(1,+t.max||4),0);
  const iscChiuse=new Date()>=chiusIsc(sid),passata=new Date()>=fineSerata(sid),lock=r.frozen||passata||(iscChiuse&&!S.owner),ci=chiusIsc(sid),iniziata=new Date()>=at(sid,0,'21:00');
  const tardivi=r.pr.length-(r.prScad||r.pr).length,liberi=tv.reduce((a,t)=>{const x=seats(t);return a+Math.max(0,x.mx-x.in.length)},0);
  const canProp=app&&!r.frozen&&!passata&&(S.owner||!!mySlot);
  const nm=r.salt.map(x=>esc(nome(x.u))).join(', ');
  let msg='';
  if(app&&passata)msg=`<p>Serata conclusa: le classifiche dei tavoli sono qui sotto.</p>`;
  else if(app&&iscChiuse&&!r.frozen)msg=`<p>Iscrizioni chiuse (${esc(quando(ci))}). Per cambi dell'ultimo minuto scrivi all'organizzatore.</p>`;
  else if(app){
    if(mySlot&&mySlot.st==='attesa')msg=`<p class="hi"><b>Sei di turno!</b> Conferma la presenza entro <b>${esc(quando(sc))}</b>, altrimenti il turno passa a ${fila[0]?esc(nome(fila[0])):'il prossimo in fila'}.</p>`;
    else if(mySlot&&mySlot.ex&&!tv.some(t=>t.propostoId===S.me))msg=`<p class="hi"><b>Si è formata una lista d'attesa di ${r.attesa} persone: tocca a te aprire un nuovo tavolo.</b> Proponi un gioco qui sotto, poi chi è in attesa potrà spostarsi.</p>`;
    else if(mySlot)msg=`<p class="hi"><b>Sei di turno${mySlot.sub?' (subentri a '+nm+')':''}.</b> Proponi i tuoi giochi qui sotto${tv.some(t=>t.propostoId===S.me)?'':', possibilmente entro '+esc(quando(pe))}.</p>`;
    else if(mySalt&&mySalt.why!=='non viene')msg=`<p>Avevi il turno ma ${esc(mySalt.why)}: è passato al turnista successivo. Puoi comunque venire e sederti a un tavolo.</p>`;
    else if(myP==='si')msg=`<p>Ci sei. Scegli il tuo tavolo con i meeple qui sotto.</p>`;
    else if(myP==='forse')msg=`<p>Sei segnato come incerto: non conti tra i presenti finché non confermi.</p>`;
    else if(myP==='no')msg=`<p>Hai detto che non vieni. Se cambi idea basta un clic.</p>`;
    else msg=r.chiuso?`<p>Fai sapere se ci sei e scegli un posto libero a un tavolo.</p>`:`<p>Fai sapere se ci sei: il numero di presenti decide quanti turnisti propongono un gioco.</p>`;
  }
  const seg=(v,l)=>`<button class="b ${myP===v?'':'ghost'}" data-act="pres" data-v="${v}" aria-pressed="${myP===v}">${l}</button>`;
  const turniCard=`<div class="panel"><h3>Chi sceglie i giochi</h3>
    <p>${r.frozen?'Serata conclusa.':r.chiuso?`Turnisti fissati alla scadenza (${esc(quando(sc))}): con <b>${(r.prScad||r.pr).length}</b> presenti a quell'ora ${(r.kBase??r.k)===1?'c\'è <b>1 turnista</b>':'ci sono <b>'+(r.kBase??r.k)+' turnisti</b>'}. Chi si iscrive dopo riempie i tavoli esistenti; con 3 o più persone in lista d'attesa si apre un tavolo in più.${r.extra?` <b>Tavoli extra aperti: ${r.extra}.</b>`:''}`:`I turnisti confermano entro <b>${esc(quando(sc))}</b>. Chi non conferma perde il turno. Con <b>${r.pr.length}</b> ${r.pr.length===1?'presente':'presenti'} ${r.k===1?'c\'è <b>1 turnista</b>':'ci sono <b>'+r.k+' turnisti</b>'}.`}</p>
    <ul class="list">${r.slots.map(x=>`<li><span>${esc(nome(x.u))}<small>${x.st==='ok'?'Presenza confermata':'Deve confermare la presenza'}${x.sub?' · subentrato':''}${x.ex?' · tavolo extra per la lista d\'attesa':''}</small></span>${x.st==='ok'?'<span class="tag">Di turno</span>':'<span class="tag w">In attesa</span>'}</li>`).join('')||'<li><span>Nessun membro nel giro dei turni</span></li>'}
    ${r.salt.map(x=>`<li class="skip"><span><s>${esc(nome(x.u))}</s><small>Turno perso: ${esc(x.why)}</small></span></li>`).join('')}</ul>
    ${fila.length&&!r.frozen?`<h4>Prossimi in fila</h4><div class="names">${fila.map(u=>esc(nome(u))).join(' → ')}</div>`:''}</div>`;
  const presCard=`<div class="panel"><h3>Presenze</h3>${msg}
    ${r.chiuso&&!r.frozen&&!iscChiuse?`<p>Iscrizioni aperte fino a ${esc(quando(ci))}, ma solo per i posti liberi ai tavoli già proposti (${liberi} ${liberi===1?'posto':'posti'}). Se i tavoli sono pieni si va in lista d'attesa: con 3 persone in attesa si apre un tavolo in più.</p>`:''}
    ${app&&!lock?`<div class="row" role="group" aria-label="La tua presenza">${seg('si','Ci sono')}${seg('forse','Forse')}${seg('no','Non vengo')}</div>`:''}
    <h4>Presenti (${r.pr.length})${tardivi>0?' · '+tardivi+' dopo la scadenza':''}</h4><div class="names">${r.pr.map(nomeT).join(', ')||'<i>Ancora nessuno</i>'}</div>
    ${forse.length?`<h4>Forse (${forse.length})</h4><div class="names">${forse.map(nomeT).join(', ')}</div>`:''}</div>`;
  const grid=tvAll.length?'<div class="grid">'+tvAll.map(t=>{const on=attivo(t);
    const s=seats(t),inT=s.in.some(x=>x.u===S.me),inW=s.wait.some(x=>x.u===S.me),other=!inT&&!inW&&myT.some(id=>tv.find(x=>x.id===id));
    const dots=Array.from({length:s.mx},(_,i)=>meeple(COLS[i%COLS.length],!!s.in[i])).join('');
    const bgg=(/^https:\/\//.test(t.bgg||'')?`<a href="${esc(t.bgg)}" target="_blank" rel="noopener">BoardGameGeek</a>`:'')+(ytId(t.tutorial)?`<a href="https://www.youtube.com/watch?v=${ytId(t.tutorial)}" target="_blank" rel="noopener">▶ Tutorial in italiano</a>`:'');
    const cover=okImg(t.img)?t.img:ytId(t.tutorial)?`https://i.ytimg.com/vi/${ytId(t.tutorial)}/hqdefault.jpg`:'';
    let btn='';
    if(app&&!lock)btn=inT||inW?`<button class="b ghost" data-act="leave" data-id="${esc(t.id)}">Annulla</button>`:!on?'':`<button class="b" data-act="join" data-id="${esc(t.id)}">${s.in.length>=s.mx?'Tavolo pieno: lista d\'attesa':other?'Sposta qui':'Mi siedo qui'}</button>`;
    const canDel=S.owner||(t.propostoId&&t.propostoId===S.me);
    return `<article class="table${on?'':' off'}">${on?'':`<p class="sosp"><b>Sospeso:</b> ${esc(t.propostoNome||'chi l\'ha proposto')} non viene più. Torna attivo se ${esc(t.propostoNome||'il proponente')} conferma di nuovo la presenza${inT||inW?'. Intanto scegli un altro tavolo':''}.</p>`}${cover?`<img class="cover" src="${esc(cover)}" alt="${esc(t.gioco)}" loading="lazy">`:''}<h3>${esc(t.gioco)}</h3>
    <div class="meta"><span>${esc(t.min||1)}–${esc(s.mx)} giocatori</span><span>${esc(t.durata||'?')} min</span><span>Peso ${esc(t.peso||'?')}/5</span>${bgg}</div>
    <div class="seats" aria-label="${s.in.length} posti occupati su ${s.mx}">${dots}</div>
    <div class="who">${s.in.length?'Al tavolo: <b>'+s.in.map(x=>esc(nome(x.u))).join(', ')+'</b>':'Ancora nessuno al tavolo'}${s.wait.length?'<br>In attesa: '+s.wait.map(x=>esc(nome(x.u))).join(', '):''}<br>Proposto da ${esc(t.propostoNome||'—')}</div>
    ${on?podio(t,s,app,iniziata):''}
    <div class="row">${btn}${inT&&on?'<span class="tag">Sei al tavolo</span>':inW?'<span class="tag w">Sei in lista d\'attesa</span>':''}${canDel&&!r.frozen&&!passata?`<button class="b warn" data-act="deltav" data-id="${esc(t.id)}" aria-label="Elimina tavolo">Elimina</button>`:''}</div></article>`;
  }).join('')+'</div>':'';
  const vuoto=tv.length?'':`<div class="empty">${sosp.length?'Nessun tavolo attivo per ora.':'Ancora nessun gioco proposto per questa serata.'}${r.slots.length?' Tocca a '+esc(r.slots.map(x=>nome(x.u)).join(', '))+'.':''}</div>`;
  const form=canProp?`<div class="panel" style="margin-top:22px"><h3>Proponi un gioco</h3><p>${mySlot?'Sei di turno: aggiungi uno o più tavoli per questa serata. Proporre un gioco conferma anche la tua presenza.':'Come admin puoi aggiungere tavoli anche se non sei di turno.'}</p>
    <form data-form="prop"><label>Gioco<input name="gioco" required maxlength="80" placeholder="Es. Terraforming Mars"></label>
        <div class="two"><label>Min giocatori<input name="min" type="number" min="1" max="12" value="3"></label><label>Max giocatori (al tavolo max 5)<input name="max" type="number" min="1" max="5" value="4"></label><label>Durata (min)<input name="durata" type="number" min="10" max="600" step="5" value="90"></label><label>Peso 1–5<input name="peso" type="number" min="1" max="5" step="0.1" value="2.5"></label></div>
    <label>Link BoardGameGeek (facoltativo)<input name="bgg" type="url" placeholder="https://boardgamegeek.com/…"></label>
    <label>Tutorial su YouTube, in italiano (facoltativo)<input name="tutorial" type="url" placeholder="https://www.youtube.com/watch?v=…"></label>
    <div><button class="b">Aggiungi tavolo</button></div></form></div>`:'';
  return `<h2>${esc(fmt(sid))}</h2>
  <div class="turn"><span>Presenti: <strong>${r.pr.length}</strong></span><span>Turnisti: <strong>${r.k}</strong></span><span>${tv.length} ${tv.length===1?'tavolo':'tavoli'} · ${liberi} ${liberi===1?'posto libero':'posti liberi'} su ${posti}</span>${!r.frozen?`<span>Proposte entro: <strong>${esc(quando(pe))}</strong></span>`:''}</div>
  <div class="duo">${turniCard}${presCard}</div>${vuoto}${grid}${form}`;
}

function renderHelp(){
  const c=cfg(),g=+c.giorni||0,gg=g===0?'il mercoledì stesso':g===1?'il martedì':g===2?'il lunedì':g+' giorni prima';
  const h=`<summary>Come funzionano turni e presenze</summary><ul>
  <li>Il <b>membro</b> è chi frequenta, o ha intenzione di frequentare, il gruppo con regolarità. I membri sono nel giro dei turni, in ordine alfabetico per nome. Gli <b>ospiti</b> si iscrivono alla singola serata e si siedono ai tavoli, ma non hanno turni.</li>
  <li>Se la lista d'attesa dei tavoli pieni arriva ad almeno 3 persone si apre un nuovo tavolo: il turno passa al membro presente successivo in ordine alfabetico, anche dopo la scadenza.</li>
  <li>Quanti turnisti: fino a 5 presenti 1, da 6 a 8 2, da 9 a 12 3, e così via (uno ogni 4 presenti), così ogni tavolo ha da 3 a 5 giocatori.</li>
  <li>Chi è di turno deve confermare la presenza entro ${esc(gg)} alle ${esc(c.ora)}. Se dice che non viene, o non conferma in tempo, perde il turno e si passa al membro presente successivo.</li>
  <li>“Forse” non conta come presenza: alla scadenza un turnista incerto perde il turno.</li>
  <li>Il sostituto ha tempo fino a mercoledì alle ${esc(c.propOra)} per proporre il gioco. Il giro poi riprende da dove si è fermato.</li>
  <li>Dopo la scadenza il numero di turnisti resta fisso: chi si iscrive più tardi occupa i posti liberi dei tavoli già proposti, fino al quinto giocatore, così non nascono tavoli extra all'ultimo minuto.</li>
  <li>Le iscrizioni chiudono mercoledì alle ${esc(c.chiusOra)}.</li>
  <li>Classifica: dalle 21:00 ogni tavolo ha le posizioni con coppa e medaglie. Il 1° prende tanti punti quanti sono i giocatori al tavolo, il 2° uno in meno, e così via. I punti si sommano nel mese; dei mesi passati resta il vincitore nell'albo.</li>
  <li>Sedersi a un tavolo o proporre un gioco conferma automaticamente la presenza.</li></ul>`;
  const d=$('#help');if(d.dataset.h!==h){const o=d.open;d.innerHTML=h;d.dataset.h=h;d.open=o}
}

const LINK=location.origin+'/';
function waTesti(R){
  const ser=S.serate.find(s=>s.id===S.sel);if(!ser)return null;const r=R[ser.id];if(!r)return null;
  const g=fmt(ser.id),G=g.charAt(0).toUpperCase()+g.slice(1),sc=scad(ser.id),c=cfg();
  const used=[...r.slots,...r.salt].map(x=>x.u),fila=inFila(r.ptrNext,2,used).map(nome);
  const turn=r.slots.map(x=>nome(x.u)),tv=tavoliAttivi(ser.id);
  let t1=`🎲 GiocaRambla · ${G}\n\n`;
  if(!r.chiuso){
    t1+=`Di turno per scegliere i giochi: *${turn.join(', ')||'da definire'}*.\n\nVi chiedo due cose, prima possibile:\n1. Confermate la presenza nell'app (al massimo entro *${quando(sc)}*, poi il turno passa a ${fila.join(', ')||'chi viene dopo'}).\n2. Inserite nell'app il gioco che portate: *titolo e numero di giocatori* (min–max).\n\n`;
    t1+=`Tutti gli altri: segnate se ci siete (anche "forse"), così sappiamo quanti tavoli servono.\n👉 ${LINK}`;
  }else{
    t1+=`Turnisti confermati: *${turn.join(', ')||'nessuno'}*.`+(r.salt.length?`\nSubentrano a ${r.salt.map(x=>nome(x.u)).join(', ')}, che non hanno confermato in tempo.`:'')+`\nProponete il vostro gioco nell'app entro mercoledì alle ${c.propOra}.\n👉 ${LINK}`;
  }
  let t2=`🎲 Serata giochi GiocaRambla\n${G}, 21:00–24:00\n${c.luogo?'📍 '+c.luogo+'\n':''}\n`;
  if(tv.length)t2+='Tavoli proposti:\n'+tv.map(t=>{const x=seats(t),l=Math.max(0,x.mx-x.in.length);return `• ${t.gioco} (${l?l+(l===1?' posto libero':' posti liberi'):'pieno'})`}).join('\n')+'\n\n';
  else t2+=`I giochi li propone ${turn.join(', ')||'chi è di turno'}: a breve nell'app.\n\n`;
  t2+=`Vieni anche tu, ospiti benvenuti! Segna la presenza e scegli il tuo tavolo qui:\n👉 ${LINK}\nIscrizioni fino a mercoledì alle ${c.chiusOra}.`;
  return {g:G,t1,t2};
}
function waPanel(R){
  const w=waTesti(R);if(!w)return '';
  const box=(id,tit,txt,desc)=>`<h4>${tit}</h4><p style="margin:0 0 8px">${desc}</p><textarea id="${id}" readonly rows="7" style="width:100%;font:14px/1.45 Rubik,sans-serif;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);resize:vertical">${esc(txt)}</textarea>
    <div class="row" style="margin-top:8px"><button class="b sm" data-act="copia" data-id="${id}">Copia</button><a class="b sm ghost" style="display:inline-flex;align-items:center;text-decoration:none" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Apri in WhatsApp</a></div>`;
  return `<div class="panel"><h3>Messaggi per WhatsApp</h3><p>Testi pronti per ${esc(w.g)}, aggiornati con turni e tavoli di adesso. Copiali nel gruppo.</p>
  ${box('wa1','Promemoria turnisti',w.t1,'Da mandare lunedì, e di nuovo dopo la scadenza per annunciare i turnisti confermati.')}
  ${box('wa2','Invito alla serata',w.t2,'Per il gruppo e per gli ospiti: elenca i tavoli con i posti liberi.')}</div>`;
}
function renderPanels(R){
  let h='';if(!S.owner)$('#richieste').innerHTML='';const mine=S.me&&S.membri[S.me];
  if(S.me&&!mine)h+=`<div class="panel"><h3>Unisciti alle serate</h3><p>Registrati una volta: un amministratore confermerà la tua iscrizione e potrai segnare la presenza e prenotare il posto al tavolo.</p>
    <form data-form="reg"><label>Nome o nickname<input name="nome" required maxlength="40"></label>
    <label>Partecipo come<select name="richiesta"><option value="ospite">Ospite</option><option value="membro">Membro del gruppo</option></select></label>
    <p style="margin:-4px 0 0;font-size:14px"><b>Membro</b>: chi frequenta, o ha intenzione di frequentare, il gruppo con regolarità. Entra nel giro dei turni per scegliere i giochi.<br><b>Ospite</b>: chi partecipa occasionalmente a singole serate. Si siede ai tavoli e gioca, senza turni.</p>
    <label>Come ci hai conosciuto?<select name="come"><option>Evento annuale</option><option>Social</option><option>Passaparola</option><option>Altro</option></select></label><div><button class="b">Invia richiesta</button></div></form></div>`;
  else if(mine&&!ok(S.me))h+=`<div class="panel"><h3>Richiesta inviata</h3><p>Grazie ${esc(mine.nome)}! Appena un amministratore ti conferma potrai segnare la presenza e iscriverti ai tavoli.</p></div>`;
  if(S.owner){
    const ids=Object.keys(S.membri),pend=ids.filter(id=>!ok(id)),act=ids.filter(id=>ok(id));
    const mem=membriOrd(),osp=act.filter(id=>tipo(id)==='ospite').sort((a,b)=>cmpN(nome(a),nome(b))),c=cfg();
    /* Le richieste in attesa compaiono in cima alla pagina, così l'admin le vede appena apre l'app. */
    const ric=`<div class="panel ric"><h3>Richieste di iscrizione (${pend.length})</h3><p>Da confermare</p><ul class="list">${pend.map(id=>`<li><span>${esc(nome(id))}<small>Chiede di entrare come ${esc(S.membri[id].richiesta||'membro')} · ${esc(S.membri[id].come||'')}</small></span><span class="row"><button class="b sm" data-act="appr" data-v="membro" data-id="${esc(id)}">Membro</button><button class="b sm ghost" data-act="appr" data-v="ospite" data-id="${esc(id)}">Ospite</button><button class="b sm warn" data-act="delm" data-id="${esc(id)}">Rifiuta</button></span></li>`).join('')}</ul></div>`;
    $('#richieste').innerHTML=pend.length?ric:'';
    if(!pend.length)h+=`<div class="panel"><h3>Richieste di iscrizione</h3><p>Nessuna richiesta in attesa.</p></div>`;
    h+=`<div class="panel"><h3>Regole dei turni</h3><p>Scadenza per la conferma dei turnisti e orario entro cui il sostituto propone il gioco.</p>
      <form data-form="cfg"><label>Luogo delle serate<input name="luogo" maxlength="120" value="${esc(c.luogo)}"></label><div class="two"><label>Conferma turnisti<select name="giorni">${[[2,'Lunedì'],[1,'Martedì'],[0,'Mercoledì']].map(([v,l])=>`<option value="${v}"${+c.giorni===v?' selected':''}>${l}</option>`).join('')}</select></label><label>Entro le ore<input name="ora" type="time" required value="${esc(c.ora)}"></label><label>Proposte entro mercoledì ore<input name="propOra" type="time" required value="${esc(c.propOra)}"></label><label>Iscrizioni chiuse mercoledì ore<input name="chiusOra" type="time" required value="${esc(c.chiusOra)}"></label></div>
      <h4>Far ripartire il giro (facoltativo)</h4><div class="two"><label>Da<select name="inizio"><option value="">Ordine naturale</option>${mem.map(m=>`<option value="${esc(m.nome)}"${c.inizio===m.nome?' selected':''}>${esc(m.nome)}</option>`).join('')}</select></label><label>Dalla serata del<input name="inizioDa" type="date" value="${esc(c.inizioDa||S.sel||'')}"></label></div>
      <div><button class="b">Salva regole</button></div></form></div>`;
    h+=`<div class="panel"><h3>Calendario</h3><p>Aggiungi una serata: i turnisti vengono calcolati in automatico.</p>
      <form data-form="ser"><label>Data<input name="data" type="date" required value="${esc(nextWed())}"></label>
      <div class="row"><button class="b">Aggiungi serata</button>${S.sel?`<button type="button" class="b warn" data-act="delser" data-id="${esc(S.sel)}">Elimina serata selezionata</button>`:''}</div></form></div>`;
    const li=(id,n)=>`<li><span>${n?`<span class="num">${n}</span>`:''}${esc(nome(id))}</span><span class="row"><button class="b sm ghost" data-act="tipo" data-v="${tipo(id)==='membro'?'ospite':'membro'}" data-id="${esc(id)}">Rendi ${tipo(id)==='membro'?'ospite':'membro'}</button><button class="b sm warn" data-act="delm" data-id="${esc(id)}">Rimuovi</button></span></li>`;
    h+=`<div class="panel"><h3>Membri e ospiti</h3><p>${mem.length} membri nel giro dei turni (in ordine), ${osp.length} ospiti.</p><ul class="list">${mem.map((m,i)=>li(m.id,i+1)).join('')}</ul>${osp.length?`<h4>Ospiti</h4><ul class="list">${osp.map(id=>li(id,0)).join('')}</ul>`:''}</div>`;
  }
  if(S.owner)h+=waPanel(R);
  $('#panels').innerHTML=h;
}

/* ---------- Dati (Supabase) ---------- */
const chk=r=>{if(r&&r.error)throw r.error;return r?r.data:null};
const LOAD={
  serate:async()=>{const d=chk(await sb.from('serate').select('*').order('id'));S.serate=d.filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s.id))},
  tavoli:async()=>{const d=chk(await sb.from('tavoli').select('*'));S.tavoli=d.map(t=>({id:t.id,serata:t.serata,gioco:t.gioco,min:t.giocatori_min,max:t.giocatori_max,durata:t.durata,peso:t.peso,bgg:t.bgg,tutorial:t.tutorial,img:'',propostoId:t.proposto_id,propostoNome:t.proposto_nome,creato:t.creato}))},
  iscrizioni:async()=>{const d=chk(await sb.from('iscrizioni').select('*'));S.isc={};S.pres={};S.pts={};for(const x of d){S.isc[x.user_id]=x.tavoli||{};S.pres[x.user_id]=x.presenze||{};S.pts[x.user_id]=x.presenze_ts||{}}},
  profili:async()=>{const d=chk(await sb.from('profili').select('*'));S.membri={};S.appr={};S.owner=false;
    for(const x of d){S.membri[x.id]={nome:x.nome,richiesta:x.richiesta,come:x.come,creato:x.creato};if(x.approvato)S.appr[x.id]={ok:true,tipo:x.tipo||x.richiesta};if(x.id===S.me&&x.is_admin)S.owner=true}},
  report:async()=>{const d=chk(await sb.from('report').select('*'));S.rep={};for(const x of d)S.rep[x.tavolo_id]={serata:x.serata,gioco:x.gioco,n:x.n,pos:x.pos||{},da:x.da,ts:x.ts}},
  config:async()=>{const d=chk(await sb.from('config').select('*'));S.cfg=d.find(x=>x.id==='regole')?.data||{};S.albo=d.find(x=>x.id==='albo')?.data?.mesi||{}},
};
const TAB={serate:'serate',tavoli:'tavoli',iscrizioni:'iscrizioni',profili:'profili',report:'report',config:'config'};
async function load(keys=Object.keys(LOAD)){
  try{await Promise.all(keys.map(async k=>{await LOAD[k]();S.live.add(k)}));S.loaded=true}
  catch(e){console.error(e);S.loaded=true;note('Errore nel caricamento dei dati. Ricarica la pagina.')}
  render();
}
const pend=new Set();let pendT=null;
function reloadSoon(k){pend.add(k);clearTimeout(pendT);pendT=setTimeout(()=>{const ks=[...pend];pend.clear();load(ks)},250)}
let chan=null;
function live(){
  if(chan)return;chan=sb.channel('giocarambla');
  for(const [k,t] of Object.entries(TAB))chan.on('postgres_changes',{event:'*',schema:'public',table:t},()=>reloadSoon(k));
  chan.subscribe();
}

async function w(fn){
  if(S.busy||!sb||!S.me)return;S.busy=true;
  try{await fn();note('')}
  catch(e){console.error(e);note(e&&(e.code==='42501'||/row-level security/i.test(e.message||''))?'Non hai i permessi per questa operazione.':'Salvataggio non riuscito, riprova.')}
  finally{S.busy=false;await load()}
}
const myMap=()=>({...(S.isc[S.me]||{})});
const myPres=()=>({...(S.pres[S.me]||{})});
const saveMe=async(m,p)=>{const pt={};for(const [k,v] of Object.entries(p))if(v==='si'){const was=pres(S.me,k)==='si',t=presTs(S.me,k)||(was?'':new Date().toISOString());if(t)pt[k]=t}
  chk(await sb.from('iscrizioni').upsert({user_id:S.me,tavoli:m,presenze:p,presenze_ts:pt}))};
const salvaEsito=(sid,esito)=>sb.from('serate').update({esito}).eq('id',sid).then(chk);
const salvaAlbo=mesi=>sb.from('config').upsert({id:'albo',data:{mesi}}).then(chk);

document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const id=b.dataset.id,a=b.dataset.act,v=b.dataset.v;
  if(a==='sel'){S.sel=id;render();return}
  if(a==='authtab'){S.authTab=v;note('');render();return}
  if(a==='logout'){sb.auth.signOut();return}
  if(a==='copia'){const t=document.getElementById(id);const done=()=>{b.textContent='Copiato!';setTimeout(()=>{b.textContent='Copia'},1500)};t.select();(navigator.clipboard?navigator.clipboard.writeText(t.value):Promise.reject()).then(done,()=>{try{document.execCommand('copy');done()}catch(_){note('Copia non riuscita: seleziona il testo e copialo a mano.')}});return}
  if(a==='pres')w(async()=>{const sid=S.sel,m=myMap(),p=myPres();if(v==='no'||v==='forse'){for(const k of Object.keys(m)){const o=S.tavoli.find(x=>x.id===k);if(o&&o.serata===sid)delete m[k]}}p[sid]=v;await saveMe(m,p)});
  if(a==='join')w(async()=>{const t=S.tavoli.find(x=>x.id===id);if(!t||!attivo(t))throw new Error('Questo tavolo è sospeso: chi l\'ha proposto non viene più.');const m=myMap(),p=myPres();for(const k of Object.keys(m)){const o=S.tavoli.find(x=>x.id===k);if(!o||o.serata===t.serata)delete m[k]}m[id]=new Date().toISOString();p[t.serata]='si';await saveMe(m,p)});
  if(a==='leave')w(async()=>{const m=myMap();delete m[id];await saveMe(m,myPres())});
  if(a==='deltav'){if(!confirm('Eliminare questo tavolo?'))return;w(async()=>chk(await sb.from('tavoli').delete().eq('id',id)))}
  if(a==='appr')w(async()=>chk(await sb.from('profili').update({approvato:true,tipo:v==='ospite'?'ospite':'membro'}).eq('id',id)));
  if(a==='tipo')w(async()=>chk(await sb.from('profili').update({approvato:true,tipo:v==='ospite'?'ospite':'membro'}).eq('id',id)));
  if(a==='delm'){if(id===S.me){note('Non puoi rimuovere te stesso.');return}if(!confirm('Rimuovere '+nome(id)+'?'))return;w(async()=>{chk(await sb.from('iscrizioni').delete().eq('user_id',id));chk(await sb.from('profili').delete().eq('id',id))})}
  if(a==='delser'){if(!confirm('Eliminare la serata e i suoi tavoli?'))return;w(async()=>chk(await sb.from('serate').delete().eq('id',id)))}
});
document.addEventListener('change',e=>{const sel=e.target.closest&&e.target.closest('select[data-rep]');if(!sel)return;const tid=sel.dataset.rep,p=sel.dataset.p,u=sel.value,t=S.tavoli.find(x=>x.id===tid);if(!t)return;
  w(async()=>{const r=S.rep[tid]||{},pos={...repPos(t)};for(const k of Object.keys(pos))if(pos[k]===u)delete pos[k];if(u)pos[p]=u;else delete pos[p];
    const n=Math.max(+r.n||0,seats(t).in.length);chk(await sb.from('report').upsert({tavolo_id:tid,serata:t.serata,gioco:t.gioco,n,pos,da:S.me,ts:new Date().toISOString()}))});
});
document.addEventListener('error',e=>{if(e.target&&e.target.classList&&e.target.classList.contains('cover'))e.target.remove()},true);
document.addEventListener('submit',e=>{
  const f=e.target.closest('form[data-form]');if(!f)return;e.preventDefault();const v=Object.fromEntries(new FormData(f));const k=f.dataset.form;
  if(k==='login'||k==='signup'){auth(k,v,f);return}
  if(k==='reg')w(async()=>chk(await sb.from('profili').insert({id:S.me,nome:v.nome.trim().slice(0,40),richiesta:v.richiesta==='membro'?'membro':'ospite',come:String(v.come||'').slice(0,40)})));
  if(k==='prop')w(async()=>{
    const sid=S.sel,mn=Math.max(1,+v.min||1),mx=Math.min(5,Math.max(mn,+v.max||4));
    chk(await sb.from('tavoli').insert({serata:sid,gioco:v.gioco.trim().slice(0,80),giocatori_min:Math.min(12,mn),giocatori_max:mx,durata:+v.durata||90,peso:Math.min(5,Math.max(1,+v.peso||2.5)),bgg:/^https:\/\//.test(v.bgg)?v.bgg:'',tutorial:ytId(v.tutorial)?'https://www.youtube.com/watch?v='+ytId(v.tutorial):'',proposto_id:S.me,proposto_nome:nome(S.me)}));
    if(S.pres[S.me]?.[sid]!=='si'){const p=myPres();p[sid]='si';await saveMe(myMap(),p)}f.reset()});
  if(k==='ser')w(async()=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(v.data))return;if(!S.serate.find(s=>s.id===v.data))chk(await sb.from('serate').insert({id:v.data}));S.sel=v.data});
  if(k==='cfg')w(async()=>{const t=x=>/^\d{2}:\d{2}$/.test(x)?x:null;chk(await sb.from('config').upsert({id:'regole',data:{luogo:String(v.luogo||'').trim().slice(0,120),giorni:Math.min(2,Math.max(0,+v.giorni||0)),ora:t(v.ora)||DEF.ora,propOra:t(v.propOra)||DEF.propOra,chiusOra:t(v.chiusOra)||DEF.chiusOra,inizio:v.inizio?String(v.inizio).slice(0,40):'',inizioDa:v.inizio&&/^\d{4}-\d{2}-\d{2}$/.test(v.inizioDa)?v.inizioDa:''}}))});
});

/* ---------- Accesso ---------- */
async function auth(k,v,f){
  const btn=f.querySelector('button.b');btn.disabled=true;
  try{
    const email=String(v.email||'').trim(),password=String(v.password||'');
    if(k==='login'){
      const {error}=await sb.auth.signInWithPassword({email,password});
      if(error)note(/confirm/i.test(error.message)?'Devi prima confermare l\'email: controlla la posta.':'Email o password non corretti.');
    }else{
      if(password.length<8){note('La password deve avere almeno 8 caratteri.');return}
      const {data,error}=await sb.auth.signUp({email,password,options:{emailRedirectTo:location.origin,data:{nome:String(v.nome||'').trim().slice(0,40),richiesta:v.richiesta==='membro'?'membro':'ospite',come:String(v.come||'').slice(0,40)}}});
      if(error)note(/registered|exists/i.test(error.message)?'Questa email è già registrata: usa "Accedi".':'Registrazione non riuscita: '+error.message);
      else if(!data.session)note('Ti abbiamo mandato un\'email: conferma l\'indirizzo e poi accedi.');
    }
  }finally{btn.disabled=false}
}
function renderAuth(){
  const t=S.authTab||'login';
  $('#me').innerHTML='Non hai effettuato l\'accesso';$('#dates').innerHTML='';$('#panels').innerHTML='';$('#richieste').innerHTML='';$('#mese').innerHTML='';$('#help').innerHTML='';$('#help').dataset.h='';$('#help').hidden=true;
  if(!sb){$('#night').innerHTML='<div class="empty">Sito non ancora collegato al database: mancano le impostazioni SUPABASE_URL e SUPABASE_ANON_KEY.</div>';return}
  const tab=(v,l)=>`<button type="button" class="b ${t===v?'':'ghost'}" data-act="authtab" data-v="${v}" aria-pressed="${t===v}">${l}</button>`;
  $('#night').innerHTML=`<div class="panel auth"><div class="tabs">${tab('login','Accedi')}${tab('signup','Registrati')}</div>
  ${t==='login'?`<h3>Bentornato</h3><p>Entra con l'email e la password che hai scelto alla registrazione.</p>
    <form data-form="login"><label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password<input name="password" type="password" required autocomplete="current-password"></label><div><button class="b">Accedi</button></div></form>`
  :`<h3>Unisciti alle serate</h3><p>Registrati una volta: un amministratore confermerà la tua iscrizione e potrai segnare la presenza e prenotare il posto al tavolo.</p>
    <form data-form="signup"><label>Nome o nickname<input name="nome" required maxlength="40" autocomplete="nickname"></label>
    <label>Partecipo come<select name="richiesta"><option value="ospite">Ospite</option><option value="membro">Membro del gruppo</option></select></label>
    <p style="margin:-4px 0 0;font-size:14px"><b>Membro</b>: chi frequenta, o ha intenzione di frequentare, il gruppo con regolarità. Entra nel giro dei turni per scegliere i giochi.<br><b>Ospite</b>: chi partecipa occasionalmente a singole serate. Si siede ai tavoli e gioca, senza turni.</p>
    <label>Come ci hai conosciuto?<select name="come"><option>Evento annuale</option><option>Social</option><option>Passaparola</option><option>Altro</option></select></label>
    <label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password (almeno 8 caratteri)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
    <div><button class="b">Registrati</button></div></form>`}</div>`;
}

/* ---------- Avvio ---------- */
const CFG=window.GR_CONFIG||{};
const cfgOk=/^https:\/\/[\x21-\x7e]+$/.test(CFG.url||'')&&/^[\x21-\x7e]{20,}$/.test(CFG.key||'');
sb=cfgOk?createClient(CFG.url,CFG.key):null;
if(CFG.url&&!cfgOk)setTimeout(()=>note('Impostazioni del sito non valide: la chiave SUPABASE_ANON_KEY su Vercel è incompleta o contiene caratteri strani (ad es. "…"). Va ricopiata per intero.'),0);
let lastUser;
function onSession(session){
  const u=session?.user?.id||null;if(u===lastUser)return;lastUser=u;
  S.me=u;S.owner=false;S.live=new Set();S.loaded=false;$('#help').hidden=false;
  if(!u){if(chan){sb.removeChannel(chan);chan=null}render();return}
  render();load();live();
}
if(sb){sb.auth.onAuthStateChange((_ev,session)=>{setTimeout(()=>onSession(session),0)})}
else render();
}
