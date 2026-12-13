const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),lerp=(a,b,t)=>a+(b-a)*t,ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,coarse=matchMedia('(pointer: coarse)').matches;
const narrow=()=>innerWidth<=760;

/* ---------- paisajes dibujados ---------- */
const PAL={
 warm:{sky:['#1e0f0c','#7b301a','#ef8a43'],sun:'#ffd9a0',r:['#3d2a33','#261a24','#130d13'],fog:'rgba(255,150,90,.28)'},
 cold:{sky:['#0b1621','#1c4a5c','#86c9c0'],sun:'#e8fff6',r:['#244553','#17303b','#0b1a21'],fog:'rgba(140,220,210,.22)'},
 moss:{sky:['#10150c','#445a2a','#d6c06a'],sun:'#fff0b0',r:['#2f3f24','#1f2b19','#0f160c'],fog:'rgba(214,192,106,.22)'},
 rose:{sky:['#1a0d14','#7a2c4c','#f09a86'],sun:'#ffe0cf',r:['#40213a','#2a1627','#150b15'],fog:'rgba(240,154,134,.24)'},
 raw:{sky:['#6b6964','#8d8a84','#a8a49c'],sun:'#c9c5bc',r:['#7a7772','#66635f','#514f4c'],fog:'rgba(200,196,188,.12)'}};
let sid=0;
function scene(p){const id='sc'+(++sid),c=PAL[p];
 return `<svg class="scene" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.sky[0]}"/><stop offset=".62" stop-color="${c.sky[1]}"/><stop offset="1" stop-color="${c.sky[2]}"/></linearGradient><radialGradient id="${id}s"><stop offset="0" stop-color="${c.sun}"/><stop offset="1" stop-color="${c.sun}" stop-opacity="0"/></radialGradient></defs><rect width="640" height="360" fill="url(#${id}g)"/><circle cx="470" cy="150" r="92" fill="url(#${id}s)" opacity=".85"/><circle cx="470" cy="150" r="30" fill="${c.sun}"/><g class="rg r1"><path d="M-40 230 L70 190 L120 215 L190 160 L250 205 L320 150 L400 210 L470 175 L540 215 L610 185 L690 205 L690 360 L-40 360Z" fill="${c.r[0]}"/></g><rect y="200" width="640" height="70" fill="${c.fog}"/><g class="rg r2"><path d="M-40 272 L90 225 L160 255 L240 205 L330 262 L410 225 L500 270 L580 240 L690 266 L690 360 L-40 360Z" fill="${c.r[1]}"/></g><g class="rg r3"><path d="M-40 322 L120 285 L220 318 L330 290 L450 325 L560 295 L690 320 L690 360 L-40 360Z" fill="${c.r[2]}"/></g></svg>`}
$('#heroScene').innerHTML=scene('warm');$('#rawScene').innerHTML=scene('raw');$('#edScene').innerHTML=scene('warm');
$('#dvScene').innerHTML=scene('cold');$('#endScene').innerHTML=scene('warm');
$$('.th[data-pal]').forEach(e=>e.innerHTML=scene(e.dataset.pal));

/* ---------- héroe: tira de clips ---------- */
(function(){const cols=['var(--teal)','var(--amber)','var(--rose)','var(--ink-soft)'];let h='';for(let i=0;i<18;i++){h+=`<i style="width:${90+((i*53)%120)}px;--c:${cols[i%4]}"></i>`}$('#strip').innerHTML=h})();
const tcStr=(t)=>{const f=Math.floor(t*30)%30,s=Math.floor(t)%60,m=Math.floor(t/60)%60;return `00:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}:${String(f).padStart(2,'0')}`};
if(!reduce)setInterval(()=>{const t=4.4+performance.now()/1000;$$('.tcnow').forEach(e=>e.textContent=tcStr(t))},100);

/* ---------- peso: palabras ---------- */
(function(){const p=$('#kin');const out=[];function walk(n,em){n.childNodes.forEach(c=>{if(c.nodeType===3){c.textContent.split(/\s+/).filter(Boolean).forEach(w=>out.push(`<span class="kw">${w}</span>`))}else if(c.nodeName==='EM'){const wrap=document.createElement('em');out.push('<em>');walk(c);out.push('</em>')}})}walk(p);p.innerHTML=out.join(' ')})();
const kw=$$('.kw');

/* ---------- el corte: clips ---------- */
let seed=11;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const REASONS=['silencio','toma repetida','clip negro','muletilla','silencio','tropiezo'];
const T0=1200,clips=[];let tot=0,ri=0;
for(let i=0;i<26;i++){const cut=(i%3===1)||(i%7===5);const w=cut?22+rnd()*34:40+rnd()*70;clips.push({w,cut,reason:cut?REASONS[ri++%REASONS.length]:''});tot+=w}
let acc=0;clips.forEach(c=>{c.w*=T0/tot;c.s=acc;acc+=c.w});
const Tf=clips.reduce((a,c)=>a+(c.cut?c.w*.012:c.w),0);
function wave(w,flat){const n=Math.max(6,Math.round(w/5));let s='';for(let i=0;i<n;i++){const hh=flat?.06:.2+rnd()*.78;s+=`<rect x="${i*4}" y="${(1-hh)*50}" width="2.4" height="${hh*100}" fill="#f2b04a"/>`}
 return `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n*4} 100" preserveAspectRatio="none">${s}</svg>`)}")`}
const inV=$('#inV'),inA=$('#inA');
clips.forEach(c=>{c.v=document.createElement('div');c.v.className='c';c.v.style.width=c.w+'px';inV.append(c.v);
 c.a=document.createElement('div');c.a.className='c wv';c.a.style.width=c.w+'px';c.a.style.backgroundImage=wave(c.w,c.cut&&c.reason!=='muletilla');inA.append(c.a)});
const BRO=[[8,12],[27,10],[46,14],[64,9],[80,12]],SUB=[];for(let i=0;i<14;i++)SUB.push([3+i*7,4.2]);
BRO.forEach(([l,w])=>{const d=document.createElement('i');d.className='bro';d.style.cssText=`left:${l}%;width:${w}%`;$('#lB').append(d)});
SUB.forEach(([l,w])=>{const d=document.createElement('i');d.className='sb';d.style.cssText=`left:${l}%;width:${w}%`;$('#lS').append(d)});
const bro=$$('.bro'),sbs=$$('.sb'),caps=$$('.cap'),rz=$('#rz'),rtag=$('#rtag'),duck=$('#duck'),note=$('#cutNote');
let laneW=1;
function measure(){laneW=$('#lV').clientWidth||1;heroH=$('#inicio').offsetHeight;secs=$$('#clips .clip').map(a=>$(a.getAttribute('href')));}
function renderCut(sp){
 const r=clamp(sp/.55)*T0;let x=0,rx=0;let reason='';
 for(let i=0;i<clips.length;i++){const c=clips[i];let f=1,k=0;
  if(c.cut){k=clamp((r-c.s)/(c.w*.9));f=1-ease(k)*.988}
  const tr=`translate3d(${x}px,0,0) scaleX(${f})`;c.v.style.transform=tr;c.a.style.transform=tr;
  const hot=c.cut&&k>0&&k<1,gone=c.cut&&k>=1;
  c.v.classList.toggle('hot',hot);c.a.classList.toggle('hot',hot);c.v.classList.toggle('gone',gone);c.a.classList.toggle('gone',gone);
  if(r>=c.s&&r<c.s+c.w){rx=x+(r-c.s)*f;if(c.cut&&k<1)reason=c.reason}
  x+=c.w*f}
 if(r>=T0)rx=x;
 const z0=laneW/T0,zf=laneW/Tf,z=lerp(z0,zf,ease(clamp((sp-.55)/.17)));
 inV.style.transform=inA.style.transform=`scaleX(${z})`;
 const ro=1-clamp((sp-.54)/.04),px=rx*z;
 rz.style.opacity=ro;rz.style.transform=`translate3d(${px}px,0,0)`;
 rtag.textContent=reason;rtag.style.opacity=reason&&ro>0?1:0;rtag.style.transform=`translate3d(${px}px,0,0)`;
 const kb=clamp((sp-.7)/.1);bro.forEach((e,i)=>e.style.opacity=clamp(kb*bro.length-i));
 const ks=clamp((sp-.76)/.1);sbs.forEach((e,i)=>e.style.opacity=clamp(ks*sbs.length-i)*.85);
 const kd=clamp((sp-.84)/.1);duck.style.strokeDasharray=1;duck.style.strokeDashoffset=1-kd;
 note.style.opacity=clamp((sp-.9)/.07);
 const ci=sp<.55?0:sp<.72?1:sp<.86?2:3;caps.forEach((e,i)=>e.classList.toggle('on',i===ci));
}

/* ---------- renderizadores de actos ---------- */
function renderKin(sp){const n=kw.length;kw.forEach((e,i)=>{e.style.opacity=.16+.84*clamp(sp*1.12*n-i,0,1.2)/1.2});
 const t=sp*5400;$('#ghost').textContent=tcStr(t/30*1.3)}
const edEl=$('#ed'),handle=$('#handle');
function renderRev(sp){const w=lerp(.05,1,ease(clamp(sp*1.05)));edEl.style.clipPath=`inset(0 ${(1-w)*100}% 0 0)`;handle.style.transform=`translate3d(${w*$('#frame').clientWidth}px,0,0)`;handle.style.opacity=w>.995?0:1}
const track=$('#track'),panBar=$('#panBar');
function renderPan(sp){if(narrow()||reduce){track.style.transform='none';return}
 const max=Math.max(0,track.scrollWidth-innerWidth);track.style.transform=`translate3d(${-sp*max}px,0,0)`;panBar.style.transform=`scaleX(${sp})`}

/* ---------- héroe en capas ---------- */
const hp=$$('.hero [data-s]'),mon=$('#mon');
let heroH=0,secs=[],sy=scrollY,px=0,py=0,cx=0,cy=0;
addEventListener('pointermove',e=>{if(e.pointerType==='touch'||reduce)return;px=e.clientX/innerWidth-.5;py=e.clientY/innerHeight-.5;kick()},{passive:true});
function renderHero(){if(reduce)return;const lim=Math.min(sy,heroH||innerHeight);
 hp.forEach(el=>{const s=+el.dataset.s,k=+el.dataset.k||0,m=narrow()?0:1;
  const tx=-cx*k*m,ty=lim*(1-s)-cy*k*.5*m;el.style.transform=`translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) ${el.dataset.base||''}`});
 mon.style.setProperty('--mx',(cx*2).toFixed(3))}

/* ---------- bucle ---------- */
const acts=[{el:$('#peso'),render:renderKin,fix:1},{el:$('#giro'),render:renderRev,fix:.55},{el:$('#adn'),render:renderPan,fix:0},{el:$('#corte'),render:renderCut,fix:1}];
const progOf=el=>{const r=el.getBoundingClientRect(),h=el.offsetHeight-innerHeight;return h>0?clamp(-r.top/h):0};
let raf=0;
const ph=$('#ph'),curName=$('#curName'),clipEls=$$('#clips .clip');
function frame(){raf=0;sy=scrollY;let busy=false;
 renderHero();
 acts.forEach(a=>{const t=reduce?a.fix:progOf(a.el);
  if(a.sp===undefined)a.sp=t;else{a.sp+=(t-a.sp)*(coarse?.3:.16);if(Math.abs(t-a.sp)<.0006)a.sp=t;else busy=true}
  if(a.sp!==a.last){a.render(a.sp);a.last=a.sp}});
 const doc=document.documentElement,max=doc.scrollHeight-innerHeight,pr=max>0?clamp(sy/max):0;
 ph.style.transform=`translate3d(${pr*($('#clips').clientWidth-2)}px,0,0)`;
 let on=0;secs.forEach((s,i)=>{if(s&&s.getBoundingClientRect().top<=innerHeight*.45)on=i});
 clipEls.forEach((c,i)=>c.classList.toggle('on',i===on));curName.textContent=clipEls[on].dataset.n;
 if(Math.abs(px-cx)>.001||Math.abs(py-cy)>.001){cx+=(px-cx)*.1;cy+=(py-cy)*.1;busy=true}
 if(busy)raf=requestAnimationFrame(frame)}
const kick=()=>{if(!raf)raf=requestAnimationFrame(frame)};
addEventListener('scroll',kick,{passive:true});
addEventListener('resize',()=>{measure();acts.forEach(a=>a.last=undefined);kick()});
measure();kick();document.fonts&&document.fonts.ready.then(()=>{measure();acts.forEach(a=>a.last=undefined);kick()});

/* ---------- control: modos y pantalla simulada ---------- */
const MODES={auto:'El agente avanza solo y pregunta únicamente cuando no tiene un camino viable.',steps:'Te muestra el plan y espera tu aprobación antes de cada etapa importante.',precise:'Sigue tus instrucciones y tu estilo al pie de la letra, sin decisiones creativas por su cuenta.'};
$$('.seg button').forEach(b=>b.addEventListener('click',()=>{$$('.seg button').forEach(x=>x.setAttribute('aria-pressed',x===b?'true':'false'));$('#modeTxt').textContent=MODES[b.dataset.m]}));
const dv=$('#dv'),playBtn=$('#playBtn'),statTxt=$('#statTxt');
function pauseDv(e){if(e&&e.target.closest&&e.target.closest('#playBtn'))return;if(dv.classList.contains('paused'))return;dv.classList.add('paused');statTxt.textContent='Pausado: tomaste el control';playBtn.hidden=false}
dv.addEventListener('pointerenter',pauseDv);dv.addEventListener('pointerdown',pauseDv);dv.addEventListener('focus',pauseDv);
playBtn.addEventListener('click',e=>{e.stopPropagation();dv.classList.remove('paused');statTxt.textContent='Trabajando';playBtn.hidden=true});

/* ---------- cierre ---------- */
/* ---------- lista de espera y estado de lanzamiento (todo lo decide el servidor) ---------- */
(function(){
 const form=$('#wl'),msg=$('#wlMsg'),email=$('#email'),btn=form.querySelector('button[type=submit]');
 const say=(text,ok)=>{msg.style.color=ok?'var(--teal)':'var(--accent)';msg.textContent=text};
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const v=email.value.trim();
  if(!/^\S+@\S+\.\S+$/.test(v)){say('Revisá el email. Falta algo para que sea válido.',false);return}
  if(!$('#consent').checked){say('Para anotarte tenés que aceptar los Términos y la Política de privacidad.',false);return}
  btn.disabled=true;say('Enviando...',true);
  try{
   const r=await fetch('/api/waitlist',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:v,website:$('#website').value,consent:true})});
   const d=await r.json().catch(()=>({}));
   if(r.ok){say('Listo. Te avisamos apenas abramos.',true);form.reset()}
   else say(d.message||'No pudimos guardar tu email. Probá de nuevo.',false);
  }catch{say('No hay conexión con el servidor. Probá de nuevo en un momento.',false)}
  finally{btn.disabled=false}
 });

 let offset=0,launchAt=null,launched=false,mainUrl='/';
 const cds=$$('.countdown'),ctas=$$('[data-cta]'),pad=n=>String(n).padStart(2,'0');
 const fmt=ms=>{const s=Math.max(0,Math.floor(ms/1000)),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return (d?d+' d ':'')+pad(h)+':'+pad(m)+':'+pad(s%60)};
 function paint(){
  if(launched){
   ctas.forEach(a=>{a.textContent='Entrar a KLIPTA';a.setAttribute('href',mainUrl)});
   form.hidden=true;msg.hidden=true;$('#wlFine').hidden=true;$('#enterBtn').hidden=false;cds.forEach(c=>c.hidden=true);return;
  }
  form.hidden=false;msg.hidden=false;$('#wlFine').hidden=false;$('#enterBtn').hidden=true;
  ctas.forEach(a=>{a.textContent='Entrar a la lista de espera';a.setAttribute('href','#cierre')});
  if(launchAt){
   const left=launchAt-(Date.now()+offset);
   if(left<=0){refresh();return}
   cds.forEach(c=>{c.hidden=false;c.textContent='Abrimos en '+fmt(left)});
  }else cds.forEach(c=>c.hidden=true);
 }
 async function refresh(){
  try{
   const r=await fetch('/api/status',{cache:'no-store'});if(!r.ok)return;
   const d=await r.json();
   offset=Date.parse(d.serverNow)-Date.now();launched=!!d.launched;if(typeof d.mainUrl==='string'){mainUrl=d.mainUrl;const ll=$('#loginLink');if(ll)ll.href=mainUrl+'/login'}launchAt=d.launchAt?Date.parse(d.launchAt):null;paint();
  }catch{/* sin conexión: se mantiene el último estado */}
 }
 refresh();setInterval(refresh,30000);setInterval(paint,1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
const stamp=$('#stamp');
if('IntersectionObserver' in window&&!reduce){new IntersectionObserver((en,ob)=>{en.forEach(x=>{if(x.isIntersecting){stamp.classList.add('pop');ob.disconnect()}})},{threshold:.6}).observe($('#endMon'))}
