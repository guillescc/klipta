/* klipta-app-bundle */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const D={
n1:['Inicio','Home'],n2:['Proyecto','Project'],n3:['Estilos','Styles'],n4:['Marketplace','Marketplace'],n5:['Planes','Plans'],cr:['Créditos (ejemplo)','Credits (sample)'],
h0:['Mesa de montaje','Edit desk'],h1:['Vos filmás. Tu estilo edita.','You shoot. Your style edits.'],
q1:['Crear proyecto','New project'],q1d:['Subí tus videos y elegí un estilo','Upload videos and pick a style'],q2:['Crear estilo','New style'],q2d:['Enseñale cómo editás','Show it how you edit'],q3:['Marketplace','Marketplace'],q3d:['Estilos de otros creadores','Styles from other creators'],q4:['Biblioteca','Library'],q4d:['Tus estilos y su historial','Your styles and their history'],
t1:['Tareas en progreso','Tasks in progress'],t2:['Proyectos','Projects'],folders:['Carpetas: Canal principal, Clientes','Folders: Main channel, Clients'],open:['Abrir','Open'],
pn1:['Viaje al refugio','Trip to the refuge'],pn2:['Entrevista larga','Long interview'],pn3:['Resumen semanal','Weekly recap'],
s_work:['Trabajando','Working'],s_pause:['Pausado','Paused'],s_wait:['Esperando respuesta','Waiting for you'],s_rec:['Recuperándose','Recovering'],s_done:['Finalizado','Done'],
demo:['Maqueta con datos de ejemplo. Nada está conectado todavía.','Mockup with sample data. Nothing is connected yet.'],
ph:['Escribí al agente. Usá @archivo para referenciar','Write to the agent. Use @file to reference'],send:['Enviar','Send'],
m1:['Automático','Automatic'],m2:['Por pasos','Step by step'],m3:['Preciso','Precise'],
mt_auto:['El agente avanza solo y pregunta únicamente cuando no tiene un camino viable.','The agent moves on its own and asks only when it has no viable path.'],
mt_steps:['Te muestra el plan y espera tu aprobación antes de cada etapa importante.','It shows the plan and waits for your approval before each major stage.'],
mt_precise:['Sigue tus instrucciones y tu estilo al pie de la letra, sin decisiones creativas por su cuenta.','It follows your instructions and style to the letter, with no creative calls of its own.'],
pause:['Pausar','Pause'],play:['Play','Play'],cancel:['Cancelar','Cancel'],
est:['Estimación antes de editar: ~38 créditos','Estimate before editing: ~38 credits'],float:['Ventana flotante: chateás sin frenar a DaVinci','Floating window: chat without stopping DaVinci'],
approve:['Aprobar resultado final','Approve final result'],stamp:['Aprobado por vos','Approved by you'],
st1:['Análisis del material','Footage analysis'],st2:['Plan de edición','Edit plan'],st3:['Cortes y montaje','Cuts and assembly'],st4:['Subtítulos y B-roll','Subtitles and B-roll'],st5:['QA automático','Automatic QA'],st6:['Exportar MP4 y proyecto DaVinci','Export MP4 and DaVinci project'],
c0:['Analicé 2 h 14 min de material. Este es el plan: cortar silencios y tomas repetidas, subtítulos con palabra activa y música abajo cuando hablás.','I analyzed 2 h 14 min of footage. Plan: cut silences and repeat takes, word-highlight subtitles, music ducked when you talk.'],
c1:['Listo. Esa charla no pausó la edición.','Done. That chat did not pause the edit.'],
c2:['Llegué al paso de montaje. ¿Seguimos con el plan como está?','I reached the assembly step. Continue with the plan as is?'],c2b:['Aprobar etapa','Approve stage'],
c3:['Terminé. El proyecto quedó abierto en DaVinci y el MP4 está exportado. Revisalo y aprobalo para cerrar.','Finished. The project is open in DaVinci and the MP4 is exported. Review and approve to close.'],
c4:['Aprobado. ¿Qué guardo del estilo?','Approved. What should I save to the style?'],c4a:['Como regla','As a rule'],c4b:['Como ejemplo','As an example'],c4c:['Solo este proyecto','This project only'],c5:['Anotado.','Noted.'],
r1:['silencio','silence'],r2:['toma repetida','repeat take'],r3:['clip negro','black clip'],r4:['muletilla','filler word'],
newst:['Crear estilo','New style'],sn1:['Vlog de viaje','Travel vlog'],sn2:['Entrevista limpia','Clean interview'],sn3:['Cortos rápidos','Fast shorts'],
sd1:['Ritmo calmo, planos largos','Calm pace, long shots'],sd2:['Cortes simples, mucha voz','Simple cuts, voice first'],sd3:['Zooms y subtítulos grandes','Zooms and big subtitles'],
rv:['v3 · 12 reglas','v3 · 12 rules'],rl1:['Ritmo: plano de 2,5 a 4 s mientras hablás. Nunca más de 6 s sin corte o zoom.','Pace: 2.5 to 4 s shots while you talk. Never over 6 s without a cut or zoom.'],rl2:['Momentos emotivos: solo si la voz baja o hay silencio largo. Plano más largo, música abajo, sin zoom.','Emotional moments: only when the voice drops or there is a long silence. Longer shot, music down, no zoom.'],rl3:['Audio: la música baja cuando hablás y vuelve cuando parás.','Audio: music ducks when you talk and returns when you stop.'],
hh:['Quién decide','Who decides'],h_1:['Tu instrucción explícita','Your explicit instruction'],h_2:['La regla del estilo','The style rule'],h_3:['Tu memoria general','Your general memory'],h_4:['Criterio experimental, marcado como tal','Experimental judgment, flagged as such'],
hist:['Ver historial y restaurar versiones','View history and restore versions'],learn:['Aprobar sin cambios no crea reglas. Si corregís algo, vos decidís qué se guarda.','Approving without changes creates no rules. If you fix something, you decide what is saved.'],
search:['Buscar estilos','Search styles'],all:['Todos','All'],free:['Gratis','Free'],pop:['Populares','Popular'],own:['De la plataforma','By the platform'],paid:['Pago único','One-time'],use:['Pago por uso','Pay per use'],
mfine:['El comprador recibe una licencia de uso, no el archivo del estilo. 15 % para la plataforma, el resto es del creador. Cada estilo se publica con un resultado de prueba.','Buyers get a usage license, not the style file. 15% goes to the platform, the rest to the creator. Every style is published with a test result.'],
get:['Obtener','Get'],buy:['Comprar','Buy'],
mo:['Mensual','Monthly'],yr:['Anual','Yearly'],pm:['/ mes','/ mo'],py:['/ año','/ yr'],
pl1:['Básico','Basic'],pl2:['Plus','Plus'],pl3:['Empresa','Business'],
f1:['Estilos propios con aprendizaje','Own styles with learning'],f2:['Modos por pasos y preciso','Step by step and precise modes'],f3:['Modelos locales y tus propias APIs','Local models and your own APIs'],f4:['Modo full automático','Full automatic mode'],f5:['Clonar estilos del marketplace','Clone marketplace styles'],f6:['Administración avanzada de equipos','Advanced team admin'],f7:['Más créditos y almacenamiento','More credits and storage'],
choose:['Elegir plan','Choose plan'],
np:['Nuevo proyecto','New project'],back:['Volver','Back'],pnm:['Nombre del proyecto','Project name'],pnph:['Ej: Viaje al refugio','E.g. Trip to the refuge'],how:['Cómo querés empezar','How do you want to start'],how1:['Con videos originales','With original videos'],how2:['Con un proyecto de DaVinci','With a DaVinci project'],
how1d:['El agente abre DaVinci, importa los medios y crea el proyecto y la timeline desde cero.','The agent opens DaVinci, imports your media and builds the project and timeline from scratch.'],how2d:['Entregás tu proyecto existente con sus medios y su estructura.','You hand over your existing project with its media and structure.'],sl:['Estilo','Style'],nost:['Sin estilo (solo instrucciones)','No style (instructions only)'],
z_rec:['Grabaciones originales','Original recordings'],z_recd:['Una o varias. Usá las flechas para fijar el orden. Podés subir carpetas completas.','One or more. Use the arrows to set the order. You can upload whole folders.'],z_dv:['Proyecto de DaVinci','DaVinci project'],z_dvd:['El archivo del proyecto y sus medios.','The project file and its media.'],
z_scr:['Guion','Script'],z_scrd:['Texto que el agente debe seguir o usar de guía.','Text the agent should follow or use as a guide.'],z_mus:['Música y sonidos','Music and sounds'],z_musd:['Pistas, efectos y sonidos que querés usar.','Tracks, effects and sounds you want used.'],z_log:['Logos y gráficos','Logos and graphics'],z_logd:['Logos, overlays y piezas de marca.','Logos, overlays and brand pieces.'],
z_brl:['B-roll y recursos visuales','B-roll and visuals'],z_brld:['Tomas de apoyo, imágenes y clips extra.','Cutaways, images and extra clips.'],z_lnk:['Enlaces','Links'],z_lnkd:['YouTube, Google Drive u otras plataformas. Solo con permiso de acceso y derechos.','YouTube, Google Drive or other platforms. Only with access permission and rights.'],z_oth:['Otros','Other'],z_othd:['Cualquier otro archivo que el agente pueda necesitar.','Any other file the agent may need.'],
drop:['Arrastrá archivos acá o hacé clic para elegir','Drag files here or click to choose'],dir:['Subir carpeta','Upload folder'],lph:['Pegá un enlace y Enter','Paste a link and press Enter'],req:['Obligatorio','Required'],opt:['Opcional','Optional'],files:['archivos','files'],
xin:['Instrucciones extra','Extra instructions'],xph:['Ej: dejá la cima sin música. Podés nombrar archivos con @.','E.g. leave the summit without music. You can name files with @.'],cklist:['Lo que agregaste','What you added'],pfoot:['Antes de editar vas a ver el plan y la estimación de créditos.','Before editing you will see the plan and the credit estimate.'],mk:['Crear proyecto','Create project'],miss:['Falta','Missing'],
ns:['Nuevo estilo','New style'],snm:['Nombre del estilo','Style name'],snph:['Ej: Vlog de viaje','E.g. Travel vlog'],sdesc:['Descripción','Description'],sdph:['Una frase que lo describa','One sentence describing it'],cov:['Portada','Cover'],sug:['La IA sugiere','AI suggests'],sugn:['Mi estilo de vlog','My vlog style'],
ins:['Instrucciones escritas','Written instructions'],insph:['Ej: nunca más de 6 s sin corte o zoom','E.g. never over 6 s without a cut or zoom'],insadd:['Añadir instrucción','Add instruction'],insd:['Una regla por instrucción. Se guardan tal cual en el estilo.','One rule per instruction. They are saved as written in the style.'],
refs:['Referencias','References'],refd:['Podés crear un estilo con un solo video, pero la IA te va a avisar si la información no alcanza.','You can create a style with a single video, but the AI will warn you if it is not enough.'],
z_sv:['Videos finales editados','Final edited videos'],z_svd:['Lo que ya editaste y querés repetir.','What you already edited and want repeated.'],z_so:['Material original sin editar','Original unedited footage'],z_sod:['Sirve para comparar el antes y el después.','Helps compare before and after.'],
z_sd:['Timelines y proyectos de DaVinci','DaVinci timelines and projects'],z_sdd:['Muestran tus cortes, efectos y ajustes reales.','They show your real cuts, effects and settings.'],z_sc:['Capturas de configuraciones','Settings screenshots'],z_scd:['Ajustes de color, audio, efectos o plugins.','Color, audio, effect or plugin settings.'],
z_sg:['Diseños y recursos visuales','Designs and visual assets'],z_sgd:['Referencias de estética, subtítulos o gráficos.','Aesthetic, subtitle or graphic references.'],z_sk:['Enlaces a herramientas o videos','Links to tools or videos'],z_skd:['Herramientas específicas o videos de referencia.','Specific tools or reference videos.'],
res:['Recursos del estilo','Style assets'],resd:['Opcional. La IA va a detectar cuáles podrían hacer falta y te los va a pedir. Podés seguir sin ellos.','Optional. The AI will detect which ones may be needed and ask for them. You can continue without them.'],
z_r1:['Tipografías','Fonts'],z_r2:['Plantillas de subtítulos','Subtitle templates'],z_r3:['Sonidos y música','Sounds and music'],z_r4:['Overlays y gráficos','Overlays and graphics'],z_r5:['Logos y colores de marca','Logos and brand colors'],z_r6:['Plantillas de DaVinci','DaVinci templates'],z_r7:['Otros','Other'],
ckn:['Nombre','Name'],ckres:['Recursos del estilo','Style assets'],one:['Con un solo video la información puede no alcanzar','One video may not be enough information'],nfoot:['La IA analiza lo que cargaste y pregunta solo si le queda una duda real. Antes de usar un video nuevo para aprender, te pide permiso.','The AI analyzes what you uploaded and asks only if a real doubt remains. Before using a new video to learn, it asks your permission.'],
ms:['Analizar y crear estilo','Analyze and create style'],cmp:['Completitud','Completeness'],rv0:['v1 · en análisis','v1 · analyzing'],an:['La IA está analizando tus referencias. Te va a preguntar solo si le queda una duda real.','The AI is analyzing your references. It will ask only if a real doubt remains.'],nodesc:['Sin descripción','No description'],rl0:['Las reglas aparecen cuando termine el análisis.','Rules appear when the analysis is done.'],
pfine:['Los impuestos se suman según el país. Pagá con USD, USDC, USDT o moneda local cuando el medio lo permita. La prueba gratuita incluye un estilo y un proyecto, una sola vez por cuenta.','Taxes are added by country. Pay with USD, USDC, USDT or local currency where the method allows. The free trial includes one style and one project, once per account.']};
let lang='es',theme='dark',mode='auto',billing='m',PN=null;
const t=k=>(D[k]||[k,k])[lang==='es'?0:1];
function tr(){document.documentElement.lang=lang;$('#ptl').textContent=PN||t('pn1');$$('[data-i]').forEach(e=>e.textContent=t(e.dataset.i));$$('[data-p]').forEach(e=>e.placeholder=t(e.dataset.p));$('#lang').textContent=lang.toUpperCase();$('#mt').textContent=t('mt_'+mode);setState(S.s);renderSty();renderMkt();renderPlans();renderSteps();fillSel();rP();rS();$('#pb').textContent=t(S.paused?'play':'pause');drawChat()}
/* navegación */
function go(v){$$('.view').forEach(e=>e.classList.toggle('on',e.id===v));const w={newp:'proj',news:'sty'}[v]||v,its=$$('.it');its.forEach(b=>b.classList.toggle('on',b.dataset.v===w));const b=its.find(x=>x.dataset.v===w);if(b)$('#ph').style.transform=`translateY(${b.offsetTop}px)`;scrollTo(0,0)}
$$('.it').forEach(b=>b.onclick=()=>go(b.dataset.v));$$('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
$('#lang').onclick=()=>{lang=lang==='es'?'en':'es';tr()};
$('#theme').onclick=()=>{theme=theme==='dark'?'light':'dark';document.documentElement.dataset.theme=theme};
/* gesto propio: el cabezal de la navegación y las capas del encabezado siguen al puntero */
addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const x=e.clientX/innerWidth-.5,y=e.clientY/innerHeight-.5;$$('.sl').forEach((s,i)=>s.style.translate=`${-x*(30+i*30)}px ${-y*12}px`)},{passive:true});
/* proyecto: simulación del agente */
const S={p:0,s:'work',paused:false,approvedStage:false,done:false,msgs:[['a','c0']]};
const LV=[[8,0],[5,1],[7,0],[4,2],[9,0],[6,0],[3,3],[8,0],[5,1],[7,0],[6,0],[4,2]];
const reasons=['r1','r2','r3','r4','r1','r2'];
LV.forEach(([w,c])=>{const i=document.createElement('i');i.style.setProperty('--w',w+'%');i.dataset.c=c?'1':'';$('#lv').append(i);const a=i.cloneNode();$('#la').append(a)});
[[5,2],[20,2],[38,1],[60,2],[76,2]].forEach(([l,w])=>{});
const LVe=$$('#lv i'),LAe=$$('#la i');
function setState(s){S.s=s;const m={work:'s_work',pause:'s_pause',wait:'s_wait',rec:'s_rec',done:'s_done'};const p=$('#pp');p.className='pill '+s;$('#ppt').textContent=t(m[s]);const tp=$('#tp');if(tp){tp.className='pill '+s;tp.lastChild.textContent=t(m[s])}}
function renderSteps(){$('#steps').innerHTML=['st1','st2','st3','st4','st5','st6'].map((k,i)=>`<li class="${S.p>=(i+1)*16.6-1?'ok':''}"><b>${S.p>=(i+1)*16.6-1?'✓':'·'}</b>${t(k)}</li>`).join('')}
function drawChat(){const m=$('#msgs');m.innerHTML='';S.msgs.forEach(([w,k,x])=>{const d=document.createElement('div');d.className='bb'+(w==='u'?' u':'');d.innerHTML=(w==='u'?'':'')+(k==='raw'?'':'');if(k==='raw')d.textContent=x;else{d.textContent=t(k)}
 if(k==='c2'&&!S.approvedStage&&S.s==='wait'){const c=document.createElement('div');c.className='chips';c.innerHTML=`<button class="btn sm">${t('c2b')}</button>`;c.firstChild.onclick=()=>{S.approvedStage=true;S.msgs=S.msgs.filter(x=>x[1]!=='c2');S.msgs.push(['a','c5']);setState('work');drawChat()};d.append(c)}
 if(k==='c4'){const c=document.createElement('div');c.className='chips';['c4a','c4b','c4c'].forEach(q=>{const b=document.createElement('button');b.className='btn g sm';b.textContent=t(q);b.onclick=()=>{S.msgs.push(['a','c5']);drawChat()};c.append(b)});d.append(c)}
 m.append(d)});m.scrollTop=m.scrollHeight}
function tick(){if(S.paused||S.s==='wait'||S.done)return;S.p=Math.min(100,S.p+.7);
 if(mode==='steps'&&!S.approvedStage&&S.p>=50){setState('wait');S.msgs.push(['a','c2']);drawChat();return}
 const n=Math.floor(S.p/100*LVe.length);let hot=null,hr='';
 LVe.forEach((e,i)=>{const cut=e.dataset.c;e.classList.toggle('gone',!!cut&&i<n-0);e.classList.toggle('hot',!!cut&&i===n);if(cut&&i===n)hr=reasons[i%6]});
 LAe.forEach((e,i)=>e.classList.toggle('gone',!!e.dataset.c&&i<n));
 const tgt=LVe[Math.min(n,LVe.length-1)];const lane=$('#lv'),rz=$('#rz');rz.style.left=(54+lane.offsetLeft-lane.parentElement.offsetLeft+ (tgt?tgt.offsetLeft:0))+'px';
 const rt=$('#rt');rt.textContent=hr?t(hr):'';rt.style.opacity=hr?1:0;
 $('#tb').style.width=S.p+'%';renderSteps();
 if(S.p>=100){S.done=true;setState('done');S.msgs.push(['a','c3']);drawChat();$('#ap').disabled=false;$('#rt').style.opacity=0}}
setInterval(tick,140);
function lay(){const tgt=LVe[0];$('#rz').style.left=(54+(tgt?tgt.offsetLeft:0))+'px'}
$('#pb').onclick=()=>{if(S.done||S.s==='wait')return;S.paused=!S.paused;setState(S.paused?'pause':'work');$('#pb').textContent=t(S.paused?'play':'pause')};
$('#cb').onclick=()=>{S.p=0;S.done=false;S.paused=false;S.approvedStage=false;S.msgs=[['a','c0']];LVe.concat(LAe).forEach(e=>e.classList.remove('gone','hot'));$('#ap').disabled=true;$('#stamp').classList.remove('on');$('#tb').style.width=0;setState('work');$('#pb').textContent=t('pause');lay();renderSteps();drawChat()};
$('#ap').onclick=()=>{$('#ap').disabled=true;$('#stamp').classList.add('on');S.msgs.push(['a','c4']);drawChat()};
$$('.seg [data-m]').forEach(b=>b.onclick=()=>{mode=b.dataset.m;$$('.seg [data-m]').forEach(x=>x.setAttribute('aria-pressed',x===b));$('#mt').textContent=t('mt_'+mode)});
$('#say').onsubmit=e=>{e.preventDefault();const v=$('#sin').value.trim();if(!v)return;S.msgs.push(['u','raw',v]);S.msgs.push(['a','c1']);$('#sin').value='';drawChat()};
/* estilos */
const STY=[['sn1','sd1','w'],['sn2','sd2','c'],['sn3','sd3','r']];let selSty=0;
function renderSty(){$('#sgrid').innerHTML=STY.map((s,i)=>`<button class="card ${i===selSty?'on':''}" data-s="${i}"><div class="th ${s[2]}"></div><div class="bd"><h3>${esc(t(s[0]))}</h3><span class="soft">${esc(t(s[1]))}</span><span class="tag">${t(s[3]||'rv')}</span></div></button>`).join('')+`<button class="card add" id="addst"><b class="h" style="font-size:2rem">+</b><span>${t('newst')}</span></button>`;
 $$('#sgrid [data-s]').forEach(b=>b.onclick=()=>{selSty=+b.dataset.s;renderSty()});$('#addst').onclick=()=>go('news');
 const s=STY[selSty],nw=s[3]==='rv0',rl=nw?(s[4].length?s[4].map(esc):[t('rl0')]):[t('rl1'),t('rl2'),t('rl3')];
 $('#rules').innerHTML=`<span class="tag">${esc(t(s[0]))} · ${t(s[3]||'rv')}</span><ul>${rl.map(x=>`<li>${x}</li>`).join('')}</ul>${nw?`<p class="soft" style="font-size:14px">${t('an')}</p>`:''}<span class="tag" style="margin-top:6px">${t('hh')}</span><ul class="hier"><li>${t('h_1')}</li><li>${t('h_2')}</li><li>${t('h_3')}</li><li>${t('h_4')}</li></ul><p class="soft" style="font-size:14px">${t('learn')}</p><button class="btn g sm" style="width:fit-content">${t('hist')}</button>`}
/* marketplace */
const MK=[['Vlog cálido','Warm vlog','Lucía R.','w',4.8,'free'],['Documental sobrio','Quiet documentary','Tomás B.','c',4.6,'paid',19],['Shorts con zoom','Zoom shorts','Plataforma','r',4.4,'free','own'],['Tutorial limpio','Clean tutorial','Ana P.','m',4.9,'paid',29],['Podcast en video','Video podcast','Iván S.','c',4.2,'use',3],['Gaming veloz','Fast gaming','Plataforma','r',4.5,'free','own']];
let cat='all';const CATS=['all','free','pop','own'];
function renderMkt(){$('#chp').innerHTML=CATS.map(c=>`<button class="${c===cat?'on':''}" data-c="${c}">${t(c)}</button>`).join('');
 $$('#chp button').forEach(b=>b.onclick=()=>{cat=b.dataset.c;renderMkt()});
 const q=$('#q').value.toLowerCase();
 $('#mgrid').innerHTML=MK.filter(m=>(cat==='all'||(cat==='free'&&m[5]==='free')||(cat==='pop'&&m[4]>=4.6)||(cat==='own'&&m[6]==='own'))&&(m[lang==='es'?0:1]).toLowerCase().includes(q)).map(m=>`<div class="card"><div class="th ${m[3]}"></div><div class="bd"><h3>${m[lang==='es'?0:1]}</h3><div class="meta"><span>${m[2]}</span><span class="stars">${'★'.repeat(Math.round(m[4]))} <span class="mono soft">${m[4]}</span></span></div><div class="meta"><span class="price">${m[5]==='free'?t('free'):'USD '+m[6]}</span><span>${m[5]==='paid'?t('paid'):m[5]==='use'?t('use'):''}</span></div><button class="btn sm" style="margin-top:4px;width:fit-content">${m[5]==='free'?t('get'):t('buy')}</button></div></div>`).join('')}
$('#q').oninput=renderMkt;
/* planes */
const PL=[['pl1',19,199,['f1','f2','f3'],['f4','f5']],['pl2',49,499,['f1','f2','f3','f4','f5','f7'],[]],['pl3',149,1499,['f1','f2','f3','f4','f5','f6','f7'],[]]];
function renderPlans(){$('#plans').innerHTML=PL.map((p,i)=>`<div class="card plan ${i===1?'main':''}"><h3 class="h">${t(p[0])}</h3><div class="pr">${billing==='m'?p[1]:p[2].toLocaleString(lang==='es'?'es-AR':'en-US')} <span class="soft" style="font:500 14px var(--ft)">USD ${t(billing==='m'?'pm':'py')}</span></div><ul>${p[3].map(f=>`<li>${t(f)}</li>`).join('')}${p[4].map(f=>`<li class="no">${t(f)}</li>`).join('')}</ul><button class="btn ${i===1?'':'g'}" style="margin-top:auto;width:fit-content">${t('choose')}</button></div>`).join('')}
$$('[data-b]').forEach(b=>b.onclick=()=>{billing=b.dataset.b;$$('[data-b]').forEach(x=>x.setAttribute('aria-pressed',x===b));renderPlans()});
/* formularios: subir archivos */
const esc=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=b=>b<1e6?Math.max(1,Math.round(b/1e3))+' KB':(b/1e6).toFixed(1)+' MB';
const newP=()=>({name:'',mode:'vid',style:'0',rec:[],dv:[],scr:[],mus:[],log:[],brl:[],oth:[],lnk:[],xi:''});
const newS=()=>({name:'',desc:'',cover:'w',instr:[],sv:[],so:[],sd:[],sc:[],sg:[],sk:[],r1:[],r2:[],r3:[],r4:[],r5:[],r6:[],r7:[]});
const P=newP(),SS=newS();
const PZ=[['rec','z_rec','z_recd','o'],['dv','z_dv','z_dvd','f'],['scr','z_scr','z_scrd','f'],['mus','z_mus','z_musd','f'],['log','z_log','z_logd','f'],['brl','z_brl','z_brld','f'],['lnk','z_lnk','z_lnkd','l'],['oth','z_oth','z_othd','f']];
const ZR=[['sv','z_sv','z_svd','f'],['so','z_so','z_sod','f'],['sd','z_sd','z_sdd','f'],['sc','z_sc','z_scd','f'],['sg','z_sg','z_sgd','f'],['sk','z_sk','z_skd','l']];
const ZS=[1,2,3,4,5,6,7].map(i=>['r'+i,'z_r'+i,null,'f']);
function zones(el,st,defs,rq){el.innerHTML=defs.map(([k,tk,dk,kind])=>`<div class="zn" data-k="${k}"><div class="zh"><h3>${t(tk)}</h3><span class="tag"${rq(k)?' style="color:var(--accent)"':''}>${t(rq(k)?'req':'opt')}</span></div>${dk?`<p class="soft zd">${t(dk)}</p>`:''}`+
 (kind==='l'?`<div class="lk"><input class="in" type="url" placeholder="${t('lph')}" aria-label="${t(tk)}"></div>`:`<label class="dz" tabindex="0"><span>${t('drop')}</span><input type="file" multiple hidden></label>${kind==='o'?`<button class="btn g sm" data-dir>${t('dir')}</button><input type="file" webkitdirectory multiple hidden data-d>`:''}`)+
 `<ul class="fl">${st[k].map((f,i)=>`<li><span class="mono soft">${kind==='o'?i+1:'·'}</span><span class="fn">${esc(f.n)}</span>${f.s?`<small class="soft">${fmt(f.s)}</small>`:''}${kind==='o'?`<button data-mv="${i}:-1" aria-label="↑">↑</button><button data-mv="${i}:1" aria-label="↓">↓</button>`:''}<button data-rm="${i}" aria-label="✕">✕</button></li>`).join('')}</ul></div>`).join('')}
function bind(el,st,re){const K=e=>e.target.closest('.zn')?.dataset.k;
 el.addEventListener('change',e=>{if(e.target.type!=='file')return;const k=K(e);[...e.target.files].forEach(f=>st[k].push({n:f.webkitRelativePath||f.name,s:f.size}));re()});
 el.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const k=K(e);
  if(b.dataset.rm!==undefined)st[k].splice(+b.dataset.rm,1);
  else if(b.dataset.mv){const[i,dd]=b.dataset.mv.split(':').map(Number),j=i+dd;if(j<0||j>=st[k].length)return;[st[k][i],st[k][j]]=[st[k][j],st[k][i]]}
  else if(b.dataset.dir){e.target.closest('.zn').querySelector('[data-d]').click();return}else return;re()});
 el.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList.contains('dz'))e.target.querySelector('input').click();
  if(e.key==='Enter'&&e.target.matches('.lk input')){e.preventDefault();const v=e.target.value.trim();if(v){st[K(e)].push({n:v});re()}}});
 el.addEventListener('dragover',e=>{const z=e.target.closest('.dz');if(z){e.preventDefault();z.classList.add('ov')}});
 el.addEventListener('dragleave',e=>e.target.closest('.dz')?.classList.remove('ov'));
 el.addEventListener('drop',e=>{if(!e.target.closest('.dz'))return;e.preventDefault();const k=K(e);[...e.dataTransfer.files].forEach(f=>st[k].push({n:f.name,s:f.size}));re()})}
const ckh=a=>a.map(([l,x,dd])=>`<li class="${x}"><b>${x==='ok'?'✓':x==='warn'?'!':'○'}</b><span>${l}</span><small>${dd||''}</small></li>`).join('');
const cnt=a=>a.length?[a.length+' '+t('files'),'ok']:[t('opt'),'no'];
function fillSel(){$('#psty').innerHTML=STY.map((s,i)=>`<option value="${i}">${esc(t(s[0]))}</option>`).join('')+`<option value="none">${t('nost')}</option>`;$('#psty').value=P.style}
/* nuevo proyecto */
const pReq=k=>k==='rec'?P.mode==='vid':k==='dv'&&P.mode==='dv';
function rP(){$('#howd').textContent=t(P.mode==='vid'?'how1d':'how2d');zones($('#pz'),P,PZ.filter(d=>d[0]!=='dv'||P.mode==='dv'),pReq);ckP()}
function ckP(){const md=P.mode==='vid'?P.rec:P.dv,mk=P.mode==='vid'?'z_rec':'z_dv',ok=P.name.trim()&&md.length;
 const it=(k,tk)=>{const[c,x]=cnt(P[k]);return[t(tk),x,c]};
 const items=[[t('pnm'),P.name.trim()?'ok':'no',P.name.trim()?esc(P.name.trim()):t('req')],[t(mk),md.length?'ok':'no',md.length?md.length+' '+t('files'):t('req')],[t('sl'),P.style==='none'?'no':'ok',esc(P.style==='none'?t('nost'):t(STY[+P.style][0]))]];
 if(P.mode==='dv')items.push(it('rec','z_rec'));
 ['scr','mus','log','brl','lnk','oth'].forEach(k=>items.push(it(k,'z_'+k)));
 items.push([t('xin'),P.xi.trim()?'ok':'no',P.xi.trim()?'✓':t('opt')]);
 const ms=[];if(!P.name.trim())ms.push(t('pnm'));if(!md.length)ms.push(t(mk));
 $('#pck').innerHTML=`<span class="tag">${t('cklist')}</span><ul class="ck">${ckh(items)}</ul><p class="soft" style="font-size:13px">${t('pfoot')}</p><button class="btn" id="pgo"${ok?'':' disabled'}>${t('mk')}</button>${ok?'':`<p class="soft" style="font-size:13px">${t('miss')}: ${ms.join(', ')}</p>`}`;
 $('#pgo').onclick=()=>{PN=P.name.trim();$('#cb').click();Object.assign(P,newP());$('#pnm').value='';$('#pxi').value='';$$('[data-pm]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pm==='vid'));fillSel();rP();tr();go('proj')}}
bind($('#pz'),P,rP);
$('#pnm').oninput=e=>{P.name=e.target.value;ckP()};$('#pxi').oninput=e=>{P.xi=e.target.value;ckP()};$('#psty').onchange=e=>{P.style=e.target.value;ckP()};
$$('[data-pm]').forEach(b=>b.onclick=()=>{P.mode=b.dataset.pm;$$('[data-pm]').forEach(x=>x.setAttribute('aria-pressed',x===b));rP()});
/* nuevo estilo */
function rS(){zones($('#sz'),SS,ZR,()=>false);zones($('#sz2'),SS,ZS,()=>false);rI();rC();ckS()}
function rI(){$('#sil').innerHTML=SS.instr.map((x,i)=>`<li><span class="mono soft">${i+1}</span><span class="fn" style="white-space:normal">${esc(x)}</span><button data-ri="${i}" aria-label="✕">✕</button></li>`).join('')}
function rC(){$('#scov').innerHTML=['w','c','m','r'].map(c=>`<button class="cv${SS.cover===c?' on':''}" data-cv="${c}" aria-label="${c}"><div class="th ${c}"></div></button>`).join('')}
function addI(){const v=$('#sii').value.trim();if(!v)return;SS.instr.push(v);$('#sii').value='';rI();ckS()}
$('#sia').onclick=addI;$('#sii').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addI()}};
$('#sil').onclick=e=>{const b=e.target.closest('[data-ri]');if(b){SS.instr.splice(+b.dataset.ri,1);rI();ckS()}};
$('#scov').onclick=e=>{const b=e.target.closest('[data-cv]');if(b){SS.cover=b.dataset.cv;rC()}};
$('#snm').oninput=e=>{SS.name=e.target.value;ckS()};$('#sdesc').oninput=e=>{SS.desc=e.target.value};
$('#ssug').onclick=()=>{SS.name=t('sugn');$('#snm').value=SS.name;ckS()};
function ckS(){const RK=ZR.map(z=>z[0]),rc=RK.filter(k=>SS[k].length).length+(SS.instr.length?1:0),tot=RK.reduce((a,k)=>a+SS[k].length,0),res=ZS.reduce((a,z)=>a+SS[z[0]].length,0);
 const it=k=>{const[c,x]=cnt(SS[k]);return[t('z_'+k),x,c]};
 const items=[[t('ckn'),SS.name.trim()?'ok':'no',SS.name.trim()?esc(SS.name.trim()):t('req')],[t('ins'),SS.instr.length?'ok':'no',SS.instr.length?String(SS.instr.length):t('opt')]];
 RK.forEach(k=>items.push(it(k)));
 if(SS.sv.length===1&&tot===1)items[2]=[t('z_sv'),'warn','1 · '+t('one')];
 items.push([t('ckres'),res?'ok':'no',res?res+' '+t('files'):t('opt')]);
 const ok=SS.name.trim()&&(SS.instr.length||tot),pct=Math.round(rc/7*100);
 $('#ssug').style.display=!SS.name.trim()&&(tot||SS.instr.length)?'inline-flex':'none';$('#ssug').textContent=t('sug')+': '+t('sugn');
 $('#sck').innerHTML=`<span class="tag">${t('cklist')}</span><div class="bar"><i style="width:${pct}%"></i></div><span class="mono soft" style="font-size:12px">${t('cmp')} ${pct}%</span><ul class="ck">${ckh(items)}</ul><p class="soft" style="font-size:13px">${t('nfoot')}</p><button class="btn" id="sgo"${ok?'':' disabled'}>${t('ms')}</button>${ok?'':`<p class="soft" style="font-size:13px">${t('miss')}: ${[!SS.name.trim()&&t('ckn'),!(SS.instr.length||tot)&&t('ins')+' / '+t('refs')].filter(Boolean).join(', ')}</p>`}`;
 $('#sgo').onclick=()=>{STY.push([SS.name.trim(),SS.desc.trim()||t('nodesc'),SS.cover,'rv0',SS.instr.slice()]);selSty=STY.length-1;Object.assign(SS,newS());['snm','sdesc','sii'].forEach(i=>$('#'+i).value='');P.style=String(STY.length-1);fillSel();rS();renderSty();go('sty')}}
bind($('#sz'),SS,rS);bind($('#sz2'),SS,rS);
tr();lay();go('home');addEventListener('resize',()=>{lay();go($('.view.on').id)});
