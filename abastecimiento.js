/* Don Zoilo — Abastecimiento piloto 5.2. Escrituras exclusivas en dz_abastecimiento_drafts, con acceso privado. */
(()=>{
'use strict';
const $=id=>document.getElementById(id), root=$('abastecimiento'); if(!root)return;
const key='dz_abastecimiento_borrador_v1_', norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' '),
unit=x=>({pieza:'piezas',piezas:'piezas',unidad:'unidad',unidades:'unidad',cajas:'caja',ganchos:'gancho'}[norm(x)]||norm(x)||'kg'),
num=x=>Number(String(x??0).replace(',','.'))||0, fmt=x=>Number(x).toLocaleString('es-AR',{maximumFractionDigits:2}), sort=(a,b)=>String(a).localeCompare(String(b),'es',{sensitivity:'base'}),
category=p=>/chinchulin|molleja|rinon|lengua|mondongo|higado|achura/.test(norm(p))?3:/chorizo(?!.*bife)|morcilla|salchicha|longaniza/.test(norm(p))&&!/bife/.test(norm(p))?4:/suprema|pollo|pata.*muslo|alita/.test(norm(p))?2:/cerdo|bondiola|churrasquito|pechito|carre|matambrito/.test(norm(p))?1:0;
const habitual=['Cámara','Tito','Jorge','Chicago','Mailen','Erni','Prauer','Giovanni','Rey del Pollo','San Gabriel','Bravo'];
const aliases={'villa del parque':'vdp','guatemala 4450':'guat','guatemala 4455':'guat','guatemala':'guat','sendero costanera':'send','sendero':'send','intendencia moron':'int','moron plaza':'mor'};
function shortClient(name){let raw=String(name||'').trim(), n=norm(raw);if(!n)return '';if(aliases[n])return aliases[n];if(/^(vdp|guat|send|hae|ram|cas|noi|int|mor|bel|ard|gino|pal)$/.test(n))return n;n=n.replace(/^carlitos(?: de)?\s+/,'');return n.slice(0,3);}
function shortClients(value){return String(value||'').split(/,(?!\d)/).map(part=>{let v=part.trim();if(aliases[norm(v)])return aliases[norm(v)];if(/^(vdp|guat|send|hae|ram|cas|noi|int|mor|bel|ard|gino|pal)$/i.test(v))return v.toLowerCase();let match=v.match(/^(.*?)\s+(\d+(?:[.,]\d+)?(?:\s*(?:k|kg|c|g|piezas|unidad|unidades))?)$/i);return match?shortClient(match[1])+' '+match[2]:shortClient(v);}).filter(Boolean).join(', ');}
function providerName(v){let n=norm(v);if(n==='prawer'||n==='praw er')return 'Prauer';return habitual.find(x=>norm(x)===n)||String(v||'').trim();}
function providerOptions(){let all=[...habitual];try{if(typeof supplierNames==='function')all.push(...supplierNames());}catch(_){}all.push(...plan.map(r=>r.source));let unique=new Map();for(let v of all){v=providerName(v);if(v&&!unique.has(norm(v)))unique.set(norm(v),v);}return [...unique.values()];}
const productSort=(a,b)=>category(a)-category(b)||sort(a,b);
const groupKey=(p,u)=>JSON.stringify([norm(p),unit(u)]);
function consolidate(rows){const m=new Map();for(const r of rows){if(r.delivered||!String(r.product||'').trim())continue;let q=num(r.quantity);if(q<=0)continue;let k=groupKey(r.product,r.unit);if(!m.has(k))m.set(k,{product:r.product,unit:unit(r.unit),quantity:0,clients:new Map()});let g=m.get(k);g.quantity+=q;const client=String(r.client||'Sin cliente').trim();g.clients.set(client,(g.clients.get(client)||0)+q);}return [...m.values()].sort((a,b)=>productSort(a.product,b.product)||sort(a.unit,b.unit)).map(g=>({...g,clients:[...g.clients]}));}
function available(p,u,stock){return stock.filter(s=>norm(s.product)===norm(p)).map(s=>({detail:[s.detail_status,s.notes].filter(Boolean).join(' · '),kg:num(s.kg),quantity:num(s.quantity),unit:unit(s.unit)}));}
function quantity(q,u){return fmt(q)+(u==='kg'?'k':u==='caja'?' c':u==='gancho'?' g':u==='piezas'||u==='unidad'?'':' '+u);}
function output(rows,date){let groups=new Map();for(const r of rows){if(!r.product.trim()||num(r.qty)<=0)continue;let s=providerName(r.source)||'Sin asignar';if(!groups.has(s))groups.set(s,[]);groups.get(s).push(r);}let entries=[...groups].sort((a,b)=>(norm(a[0])==='camara'?-1:norm(b[0])==='camara'?1:sort(a[0],b[0])));return '*Pedidos – '+new Date(date+'T12:00:00').toLocaleDateString('es-AR',{weekday:'long'}).replace(/^./,c=>c.toUpperCase())+' '+date.slice(8,10)+'/'+date.slice(5,7)+'*\n\n'+entries.map(([s,rs])=>'*'+s+'*\n'+rs.sort((a,b)=>productSort(a.product,b.product)).map(r=>quantity(num(r.qty),r.unit)+' '+r.product.trim()+(shortClients(r.clients)?' ('+shortClients(r.clients)+')':'')).join('\n')).join('\n\n');}
// Historial de asignaciones guardadas (no comprobantes de compra).
// Usar el último día de reparto anterior con un proveedor real; si hay varios
// ese día, no adivinar cuál fue el último. Cámara no cuenta como proveedor.
function providerHistory(rows,date){
  const result=new Map();
  for(const d of [...rows].sort((a,b)=>String(b.delivery_date).localeCompare(String(a.delivery_date)))){
    if(typeof d.delivery_date!=='string'||d.delivery_date>=date||!Array.isArray(d.data?.plan))continue;
    for(const r of d.data.plan){
      if(!r||!norm(r.product)||!Number.isFinite(num(r.qty))||num(r.qty)<=0)continue;
      const p=norm(r.product),source=providerName(r.source);
      if(!source||['camara','sin asignar','__other__'].includes(norm(source)))continue;
      if(!result.has(p))result.set(p,{date:d.delivery_date,providers:[]});
      const entry=result.get(p);
      if(entry.date===d.delivery_date&&!entry.providers.some(v=>norm(v)===norm(source)))entry.providers.push(source);
    }
  }
  for(const entry of result.values())entry.providers.sort(sort);
  return result;
}
function suggestedSource(product,previous){
  const list=previous.get(norm(product))?.providers||[];
  return list.length===1?list[0]:'';
}
// Un proveedor automático se recalcula solo al editar el nombre del producto.
// Una elección manual, incluso dejarlo sin asignar, prevalece sobre la sugerencia.
function refreshAutomaticSource(row,previous){
  if(row.sourceAuto===true)row.source=suggestedSource(row.product,previous);
}
function completeEmptySources(rows,previous){
  let count=0;
  for(const row of rows){
    if(String(row.source||'').trim())continue;
    const source=suggestedSource(row.product,previous);
    if(!source)continue;
    row.source=source;row.sourceAuto=true;count++;
  }
  return count;
}
let demand=[],stock=[],plan=[],history=new Map(),loadedDate='',fingerprint='',busy=false,changed=false,review=null;
const next=new Date();next.setDate(next.getDate()+1);$('abDate').value=new Date(next.getTime()-next.getTimezoneOffset()*60000).toISOString().slice(0,10);
const elem=(tag,txt)=>{let el=document.createElement(tag);if(txt!==undefined)el.textContent=txt;return el;};
function say(s){$('abStatus').textContent=s;}
// Borradores privados por usuario y fecha. No utiliza el cliente anónimo del ERP para escribir.
let cloud=null,owner=null,project='',revision=null,pending=null,sending=null,conflict=false,localKey='',authBusy=false;
let dbPromise=null;
function openDraftDB(){if(dbPromise)return dbPromise;dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('dz_abastecimiento_local',1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('drafts'))req.result.createObjectStore('drafts');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Almacenamiento bloqueado'));}).catch(e=>{dbPromise=null;throw e;});return dbPromise;}
async function localOp(k,mode,value){const db=await openDraftDB();return new Promise((resolve,reject)=>{const tx=db.transaction('drafts',mode==='get'?'readonly':'readwrite'),s=tx.objectStore('drafts');const req=mode==='get'?s.get(k):mode==='del'?s.delete(k):s.put(value,k);tx.oncomplete=()=>resolve(req.result??null);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
const authStorage={getItem:k=>localOp('auth:'+k,'get'),setItem:(k,v)=>localOp('auth:'+k,'set',v),removeItem:k=>localOp('auth:'+k,'del')};
function validDraft(d){return !!d&&Array.isArray(d.plan);}
function savedText(t){$('abSaved').textContent=t;}
function snap(){return JSON.parse(JSON.stringify({plan,fingerprint}));}
function canonical(v){if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));return v;}
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function controls(enabled){$('abPlan').inert=!enabled;for(let id of ['abIncorporate','abReset','abAdd','abFillSources','abSave','abCopy','abApply','abCancelReview'])$(id).disabled=!enabled;}
function cloudConflict(msg){conflict=true;$('abUseCloud').hidden=false;savedText('CONFLICTO: '+msg+' Conservamos tu borrador local. Copiá tu lista antes de recuperar la nube.');}
function scope(date){return 'cloud:'+project+':'+owner+':'+date;}
async function cachePending(){try{await localOp(localKey,'set',pending?{base:revision,data:pending,conflict}:null);return true;}catch(_){return false;}}
async function readProviderHistory(date){
  let rows=[];
  // RLS y filtro de propietario: no se consultan borradores de otras cuentas.
  for(let i=0;;i+=100){
    const r=await cloud.from('dz_abastecimiento_drafts').select('delivery_date,data')
      .eq('owner',owner).lt('delivery_date',date).order('delivery_date',{ascending:false}).range(i,i+99);
    if(r.error)throw r.error;
    const page=r.data||[];rows.push(...page);
    if(page.length<100)return providerHistory(rows,date);
  }
}
async function readRemote(date){const r=await cloud.from('dz_abastecimiento_drafts').select('revision,data').eq('owner',owner).eq('delivery_date',date).maybeSingle();if(r.error)throw r.error;if(r.data&&(!validDraft(r.data.data)||!Number.isSafeInteger(Number(r.data.revision))))throw Error('Formato de borrador remoto desconocido.');return r.data;}
async function writeRemote(date,data,base){let q=cloud.from('dz_abastecimiento_drafts');const row={owner,delivery_date:date,revision:base===null?1:base+1,data};let r=base===null?await q.insert(row).select('revision').single():await q.update({revision:row.revision,data}).eq('owner',owner).eq('delivery_date',date).eq('revision',base).select('revision').maybeSingle();if(r.error&&r.error.code!=='23505')throw r.error;if(r.data)return Number(r.data.revision);const remote=await readRemote(date);if(remote&&same(remote.data,data))return Number(remote.revision);return null;}
async function flush(){if(sending)return sending;if(!pending||conflict||!owner||!loadedDate)return !pending&&!conflict;const date=loadedDate;const work=async()=>{while(pending&&!conflict){const data=pending,base=revision;savedText('Sincronizando borrador con Supabase…');const cached=await cachePending();try{const rev=await writeRemote(date,data,base);if(rev===null){cloudConflict('Otro dispositivo modificó este día.');await cachePending();return false;}revision=rev;if(pending===data)pending=null;await cachePending();}catch(e){savedText('NO sincronizado: '+(e.message||String(e))+(cached?' · Copia pendiente en este dispositivo.':' · No se pudo guardar copia local. Copiá la lista.'));return false;}}if(!conflict)savedText('✓ Guardado en Supabase · '+date.split('-').reverse().join('/')+' · revisión '+revision);return !pending&&!conflict;};sending=work();try{return await sending;}finally{sending=null;}}
function saveDraft(){if(!loadedDate||!owner)return Promise.resolve(false);pending=snap();void cachePending();if(conflict){savedText('CONFLICTO: cambios conservados localmente si el almacenamiento está disponible. Copiá la lista.');return Promise.resolve(false);}return flush();}
function edit(){updatePreview();void saveDraft();}
async function initPrivate(){if(cloud)return true;const cfg=window.DON_ZOILO_CLOUD_CONFIG||{};if(!cfg.url||!cfg.key||!window.supabase)throw Error('No se encontró la configuración pública de Supabase.');if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.url)||cfg.key.startsWith('sb_secret_'))throw Error('Configuración pública inválida.');try{if(JSON.parse(atob(cfg.key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='service_role')throw Error('No se admite service_role.');}catch(e){if(e.message==='No se admite service_role.')throw e;}project=cfg.url.replace(/\/$/,'');cloud=window.supabase.createClient(cfg.url,cfg.key,{auth:{storageKey:'donzoilo-abastecimiento-auth-v1',storage:authStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});return true;}
async function authenticate(){if(authBusy)return;authBusy=true;try{await initPrivate();const {data,error}=await cloud.auth.getSession();if(error)throw error;owner=data.session?.user?.id||null;showAuth();if(owner)await load();}catch(e){$('abLoginStatus').textContent='No se pudo conectar el acceso privado: '+e.message;}finally{authBusy=false;}}
function showAuth(){ $('abLogin').hidden=!!owner;$('abWork').hidden=!owner;$('abList').hidden=!owner;$('abLogout').hidden=!owner; }
$('abLoginForm').onsubmit=async e=>{e.preventDefault();if(authBusy)return;authBusy=true;try{await initPrivate();$('abLoginStatus').textContent='Ingresando…';const {data,error}=await cloud.auth.signInWithPassword({email:$('abEmail').value.trim(),password:$('abPassword').value});if(error)throw error;owner=data.session?.user?.id||null;if(!owner)throw Error('Sesión no disponible.');showAuth();await load();}catch(e){$('abLoginStatus').textContent='No se pudo ingresar: '+e.message;}finally{$('abPassword').value='';authBusy=false;}};
$('abLogout').onclick=async()=>{if(busy||authBusy)return;if(sending)await sending;if(pending||conflict){say('Hay cambios no sincronizados. Copiá la lista y resolvé el guardado antes de cerrar sesión.');return;}try{const {error}=await cloud.auth.signOut();if(error)throw error;owner=null;closeReview();loadedDate='';plan=[];demand=[];stock=[];history=new Map();revision=null;localKey='';$('abPlan').replaceChildren();$('abDemand').replaceChildren();$('abOutput').value='';showAuth();controls(false);}catch(e){say('No se pudo cerrar sesión: '+e.message);}};
function sourceField(r){
  const label=elem('label','Cámara / proveedor'),select=elem('select'),manual=elem('input'),hint=elem('small');
  manual.type='text';manual.placeholder='Escribí el proveedor';manual.setAttribute('aria-label','Nombre de otro proveedor');manual.hidden=true;
  hint.setAttribute('aria-live','polite');
  function refresh(){
    const suggestions=history.get(norm(r.product)),last=suggestions?.providers||[];
    const options=new Map();
    for(const value of [...last,...providerOptions(),r.source]){
      const v=providerName(value),k=norm(v);
      if(v&&!options.has(k))options.set(k,v);
    }
    select.replaceChildren();
    const opt=(v,t)=>{const o=elem('option',t);o.value=v;select.append(o);};
    opt('','Sin asignar');
    for(const [k,v] of options)opt(v,v+(last.some(x=>norm(x)===k)?' · último':''));
    opt('__other__','Otro proveedor…');
    select.value=manual.hidden?(options.get(norm(providerName(r.source)))||''):'__other__';
    hint.hidden=!last.length;
    hint.textContent=last.length?(r.sourceAuto===true&&last.length===1&&norm(r.source)===norm(last[0])?'Preseleccionado · ':'')+'Último borrador ('+suggestions.date.split('-').reverse().join('/')+'): '+last.join(' / '):'';
  }
  select.addEventListener('change',()=>{
    r.sourceAuto=false;
    if(select.value==='__other__'){manual.hidden=false;manual.value='';r.source='';manual.focus();}
    else{manual.hidden=true;r.source=select.value;}
    refresh();edit();
  });
  manual.addEventListener('input',()=>{r.sourceAuto=false;r.source=manual.value;edit();});
  label.append(select,manual,hint);label.refreshSuggestions=refresh;refresh();return label;
}

function drawDemand(){const box=$('abDemand');box.replaceChildren();if(!demand.length)box.append(elem('p','No hay pedidos pendientes para la fecha seleccionada.'));for(const g of demand){const el=elem('div');el.className='ab-item';el.append(elem('strong',quantity(g.quantity,g.unit)+' '+g.product),elem('div',g.clients.map(([c,q])=>c+' '+quantity(q,g.unit)).join(' · ')));const matches=available(g.product,g.unit,stock);const label=matches.length?matches.map(s=>[s.kg?fmt(s.kg)+' kg':'',s.quantity?fmt(s.quantity)+' '+s.unit:'',s.detail].filter(Boolean).join(' · ')).join(' | '):'Sin coincidencia exacta en cámara';el.append(elem('small','Cámara: '+label));box.append(el);}}
function drawPlan(){const box=$('abPlan');box.replaceChildren();plan.forEach((r,i)=>{const card=elem('div');card.className='ab-item ab-plan';const source=sourceField(r);const field=(label,name,type='text')=>{const l=elem('label',label), input=elem('input');input.type=type;input.value=r[name]??'';if(type==='number'){input.min='0';input.step='0.01';}input.addEventListener('input',()=>{r[name]=input.value;if(name==='product'){refreshAutomaticSource(r,history);source.refreshSuggestions();}edit();});l.append(input);return l;};const unitLabel=elem('label','Unidad'), sel=elem('select');for(const u of [...new Set(['kg','piezas','unidad','caja','gancho',r.unit])]){let opt=elem('option',u);opt.value=u;sel.append(opt);}sel.value=r.unit;sel.addEventListener('change',()=>{r.unit=sel.value;edit();});unitLabel.append(sel);const remove=elem('button','Quitar renglón');remove.type='button';remove.className='secondary';remove.onclick=()=>{plan.splice(i,1);drawPlan();saveDraft();};card.append(field('Producto','product'),field('Cantidad','qty','number'),unitLabel,source,field('Clientes (vacío = stock)','clients'),remove);box.append(card);});updatePreview();}
function updatePreview(){ $('abOutput').value=loadedDate?output(plan,loadedDate):'';const unassigned=plan.filter(r=>r.product.trim()&&num(r.qty)>0&&!r.source.trim()).length;$('abWarn').textContent=(changed?'Hay cambios en los pedidos sin incorporar. Usá el botón de novedades. ':'')+(unassigned?`${unassigned} renglón(es) sin proveedor o Cámara. Revisá antes de copiar.`:'Revisá cantidades, clientes, variantes y proveedores preseleccionados antes de copiar. Este piloto no comprueba la cobertura ni descuenta stock.');}
const clientText=g=>g.clients.map(([c,q])=>g.clients.length>1?shortClient(c)+' '+quantity(q,g.unit):shortClient(c)).join(', ');
const makeRow=g=>({product:g.product,qty:g.quantity,unit:g.unit,source:suggestedSource(g.product,history),sourceAuto:true,clients:clientText(g)});
const seed=()=>demand.map(makeRow);
// Comparación semántica por producto, unidad y cliente completo; el texto abreviado solo es presentación.
const roundQty=x=>Math.round(x*1e6)/1e6;
function demandMap(groups){if(!Array.isArray(groups))throw Error('No hay una referencia válida de pedidos.');const m=new Map();for(const g of groups){if(!g||typeof g.product!=='string'||!g.product.trim()||typeof g.unit!=='string'||!Array.isArray(g.clients))throw Error('Referencia de pedidos inválida.');const k=groupKey(g.product,g.unit);if(m.has(k))throw Error('Referencia de pedidos duplicada.');const clients=new Map();for(const pair of g.clients){if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!Number.isFinite(Number(pair[1]))||Number(pair[1])<=0)throw Error('Cantidad o cliente inválido en la referencia.');const [name,q]=pair,ck=norm(name);if(!ck)throw Error('Cliente sin nombre en la referencia.');const prev=clients.get(ck);clients.set(ck,{name:prev?.name||name,q:roundQty((prev?.q||0)+Number(q))});}const total=roundQty([...clients.values()].reduce((a,c)=>a+c.q,0));if(!Number.isFinite(Number(g.quantity))||Math.abs(total-Number(g.quantity))>1e-5)throw Error('La referencia de cantidades no coincide.');m.set(k,{product:g.product,unit:unit(g.unit),quantity:total,clients:[...clients.values()].map(c=>[c.name,c.q]),byClient:clients});}return m;}
function diffDemand(before,after){const a=demandMap(before),b=demandMap(after),out=[];for(const k of new Set([...a.keys(),...b.keys()])){const old=a.get(k),next=b.get(k),g=next||old,changes=[];for(const ck of new Set([...(old?.byClient.keys()||[]),...(next?.byClient.keys()||[])])){const x=old?.byClient.get(ck),y=next?.byClient.get(ck),prev=x?.q||0,now=y?.q||0,delta=roundQty(now-prev);if(delta)changes.push({client:y?.name||x.name,prev,now,delta});}if(changes.length)out.push({key:k,product:g.product,unit:g.unit,old,next,changes});}return out.sort((a,b)=>productSort(a.product,b.product)||sort(a.unit,b.unit));}
function parseReference(value){if(typeof value!=='string'||!value)throw Error('Borrador sin referencia de pedidos.');const groups=JSON.parse(value);demandMap(groups);return groups;}
function hasChanges(){try{return diffDemand(parseReference(fingerprint),demand).length>0;}catch(_){return true;}}
const clientSignature=v=>shortClients(v).split(',').map(x=>norm(x)).filter(Boolean).sort().join('|');
function exactRow(d,rows){if(!d.old)return -1;for(const g of [d.old,d.next])if(g&&new Set(g.clients.map(([c])=>shortClient(c))).size!==g.clients.length)return -1;const matches=rows.map((r,i)=>({r,i})).filter(({r})=>groupKey(r.product,r.unit)===d.key&&String(r.clients||'').trim());if(matches.length!==1)return -1;const {r,i}=matches[0];return Math.abs(num(r.qty)-d.old.quantity)<1e-6&&clientSignature(r.clients)===clientSignature(clientText(d.old))?i:-1;}
function additions(d){const clients=d.changes.filter(c=>c.delta>0).map(c=>[c.client,c.delta]);return clients.length?makeRow({product:d.product,unit:d.unit,quantity:roundQty(clients.reduce((n,c)=>n+c[1],0)),clients}):null;}
function applyDifferences(rows,diffs,actions){const result=rows.map(r=>({...r}));const replacements=[],extra=[];for(let i=0;i<diffs.length;i++){const d=diffs[i],action=actions[i],hasDown=d.changes.some(c=>c.delta<0);if(action==='replace'){const idx=exactRow(d,rows);if(idx<0)throw Error('El renglón de '+d.product+' fue modificado. Volvé a revisar las novedades.');if(d.next&&d.next.quantity>0){replacements.push([idx,{...rows[idx],qty:d.next.quantity,clients:clientText(d.next)}]);}else replacements.push([idx,null]);}else if(action==='add'&&!hasDown||action==='addReviewed'&&hasDown){const newRow=additions(d);if(!newRow)throw Error('No hay cantidades nuevas para agregar.');extra.push(newRow);}else if(action!=='reviewed')throw Error('Elegí cómo incorporar '+d.product+'.');}for(const [idx,row] of replacements)result[idx]=row;return result.filter(Boolean).concat(extra);}
function closeReview(){review=null;$('abReview').hidden=true;$('abDiff').replaceChildren();$('abReviewStatus').textContent='';}
function drawReview(diffs){const box=$('abDiff');box.replaceChildren();const picks=[];for(const d of diffs){const card=elem('div');card.className='ab-item';const down=d.changes.some(c=>c.delta<0),up=d.changes.some(c=>c.delta>0);card.append(elem('strong',d.product+' · '+quantity(d.old?.quantity||0,d.unit)+' → '+quantity(d.next?.quantity||0,d.unit)));for(const c of d.changes)card.append(elem('div',c.client+': '+quantity(c.prev,d.unit)+' → '+quantity(c.now,d.unit)+' ('+(c.delta>0?'+':'−')+quantity(Math.abs(c.delta),d.unit)+')'));if(down)card.append(elem('small','Baja o modificación: comprobá si hay que reducir una compra, liberar cámara o conservar el excedente para stock.'));const label=elem('label','Acción'),sel=elem('select');const opt=(v,t)=>{const o=elem('option',t);o.value=v;sel.append(o);};opt('','Elegí una acción…');const idx=exactRow(d,plan);if(idx>=0){const source=providerName(plan[idx].source)||'Sin asignar';opt('replace',(d.next?.quantity?'Actualizar':'Quitar')+' el renglón de '+source+(d.next?.quantity?' · '+quantity(d.next.quantity,d.unit):''));}if(up){const suggested=suggestedSource(d.product,history);const where=suggested?'con '+suggested+' sugerido':'sin asignar';opt(down?'addReviewed':'add','Agregar aumentos '+where+(down?'; ya revisé las bajas':''));}opt('reviewed','Ya contemplé manualmente todos estos cambios');if(!down){const existing=plan.some(r=>groupKey(r.product,r.unit)===d.key);const stockLine=plan.some(r=>groupKey(r.product,r.unit)===d.key&&!String(r.clients||'').trim());sel.value=idx>=0&&!stockLine?(norm(plan[idx].source)==='camara'?'add':'replace'):existing?'':'add';if(existing&&(idx<0||stockLine))card.append(elem('small','Hay cantidades o asignaciones manuales para este producto. Elegí cómo incorporarlo para evitar comprar de más.'));}else sel.value='';picks.push(sel);label.append(sel);card.append(label);box.append(card);}review={date:loadedDate,baseline:fingerprint,latest:JSON.stringify(demand),diffs,picks};$('abReview').hidden=false;$('abReviewStatus').textContent=diffs.length+' producto(s) con novedades. Revisá las acciones y confirmá.';}

async function readTable(table,filter){let out=[];for(let i=0;;i+=1000){let q=supabaseClient.from(table).select('*').order('id',{ascending:true});if(filter)q=filter(q);let r=await q.range(i,i+999);if(r.error)throw r.error;out.push(...(r.data||[]));if((r.data||[]).length<1000)return out;}}
async function load(discard=false){if(busy||!owner)return false;closeReview();const date=$('abDate').value;if(!date)return say('Elegí una fecha.');busy=true;$('abLoad').disabled=true;$('abDate').disabled=true;controls(false);say('Consultando pedidos, cámara y borrador de Supabase…');let ready=false;try{if(sending)await sending;if(pending&&!discard){const ok=await flush();if(!ok){$('abDate').value=loadedDate;ready=true;say('Hay un borrador sin sincronizar. No se cambió de fecha.');return;}}if(!supabaseClient)throw Error('Conectá la app principal a Supabase primero.');const [o,s,remote,providerData]=await Promise.all([readTable('orders',q=>q.eq('delivery_date',date)),readTable('inventory_stock'),readRemote(date),readProviderHistory(date).then(value=>({value})).catch(()=>({value:new Map(),unavailable:true}))]);history=providerData.value;let cached=null;try{cached=await localOp(scope(date),'get');}catch(_){}demand=consolidate(o);stock=s;const f=JSON.stringify(demand);loadedDate=date;localKey=scope(date);revision=remote?Number(remote.revision):null;pending=null;conflict=false;$('abUseCloud').hidden=true;$('abImport').hidden=true;plan=remote?remote.data.plan:seed();fingerprint=remote?remote.data.fingerprint:f;
if(discard){await cachePending();}else if(validDraft(cached?.data)&&!same(cached.data,remote?.data)){plan=cached.data.plan;fingerprint=cached.data.fingerprint;pending=cached.data;if(cached.conflict||cached.base!==revision)cloudConflict('La revisión en la nube cambió desde el último guardado local.');}else if(cached){await cachePending();}
if(!remote&&!pending){let old=null;try{old=JSON.parse(localStorage.getItem(key+date)||'null');}catch(_){}try{let idb=await localOp(date,'get');if(validDraft(idb)&&(!old||(idb.savedAt||0)>(old.savedAt||0)))old=idb;}catch(_){}if(validDraft(old)){$('abImport').hidden=false;$('abImport').onclick=()=>{if(revision!==null||pending)return;if(!confirm('¿Importar el borrador de este navegador a tu cuenta privada?'))return;plan=old.plan;fingerprint=old.fingerprint||f;changed=hasChanges();$('abImport').hidden=true;drawPlan();void saveDraft();};}}
changed=hasChanges();drawDemand();drawPlan();if(!conflict)savedText(remote?'✓ Borrador recuperado de Supabase · revisión '+revision:'Sin borrador en Supabase para esta fecha. Se creará al editar.');ready=true;say('Pedidos e inventario consultados. '+(changed?'ATENCIÓN: cambiaron los pedidos; revisá el borrador antes de comprar.':'Borrador listo para revisar.')+(providerData.unavailable?' No se pudo consultar el historial de proveedores; podés asignarlos manualmente.':''));if(pending&&!conflict)void flush();return true;}catch(e){say('No se pudo consultar: '+(e.message||String(e))+'. No uses datos anteriores sin verificar.');if(loadedDate)$('abDate').value=loadedDate;ready=!!loadedDate&&!!pending;return false;}finally{busy=false;$('abLoad').disabled=false;$('abDate').disabled=false;controls(ready);}}
$('abLoad').onclick=()=>load();
$('abIncorporate').onclick=async()=>{if(busy||!owner)return;const ok=await load();if(!ok||conflict||pending){say('No se puede incorporar hasta confirmar el borrador en Supabase. Revisá el estado de guardado.');return;}try{const diffs=diffDemand(parseReference(fingerprint),demand);if(!diffs.length){say('No hay pedidos nuevos ni modificaciones para esta fecha. Tu lista se conserva.');$('abReview').hidden=false;$('abDiff').replaceChildren(elem('p','No hay novedades para incorporar.'));$('abReviewStatus').textContent='';$('abApply').disabled=true;return;}drawReview(diffs);$('abApply').disabled=false;}catch(e){say('No se pudo comparar: '+e.message+' Revisá la lista manualmente. No se modificó el borrador.');}};
$('abCancelReview').onclick=()=>closeReview();
$('abApply').onclick=async()=>{if(!review||busy||conflict||!owner)return;const r=review,actions=r.picks.map(s=>s.value);if(actions.some(a=>!a)){ $('abReviewStatus').textContent='Elegí una acción para cada producto, especialmente para las bajas.';return;}if(!confirm('¿Confirmar estas novedades? Las compras de stock y las demás asignaciones se conservan.'))return;busy=true;controls(false);$('abDate').disabled=true;$('abLoad').disabled=true;try{if(sending)await sending;if(pending&&!await flush())throw Error('Hay cambios anteriores sin sincronizar.');if(conflict||r.date!==loadedDate||r.baseline!==fingerprint)throw Error('El borrador cambió. Consultá de nuevo.');const fresh=consolidate(await readTable('orders',q=>q.eq('delivery_date',loadedDate)));if(diffDemand(parseReference(r.latest),fresh).length){demand=fresh;changed=hasChanges();drawDemand();drawPlan();const diffs=diffDemand(parseReference(fingerprint),demand);if(diffs.length)drawReview(diffs);else closeReview();say('Llegaron más novedades mientras revisabas. Volvé a verificar antes de confirmar.');return;}const updated=applyDifferences(plan,r.diffs,actions);plan=updated;fingerprint=JSON.stringify(fresh);demand=fresh;changed=false;closeReview();drawDemand();drawPlan();const ok=await saveDraft();say(ok?'✓ Novedades incorporadas y guardadas en Supabase.':'Novedades en borrador local; guardado en Supabase NO confirmado. Revisá el aviso.');}catch(e){$('abReviewStatus').textContent=e.message;say('No se confirmó la incorporación: '+e.message);}finally{busy=false;controls(true);$('abDate').disabled=false;$('abLoad').disabled=false;}};
$('abReset').onclick=()=>{if(!loadedDate||busy)return;if(confirm('¿Recrear desde pedidos? Se pierden las asignaciones de este borrador si se guarda.')){closeReview();plan=seed();fingerprint=JSON.stringify(demand);changed=false;drawPlan();void saveDraft();}};
$('abAdd').onclick=()=>{if(!loadedDate||busy)return;plan.push({product:'',qty:'',unit:'kg',source:'',sourceAuto:true,clients:''});drawPlan();void saveDraft();};
$('abFillSources').onclick=async()=>{if(!loadedDate||busy||!owner||conflict)return;const count=completeEmptySources(plan,history);if(!count){say('No hay renglones sin asignar con un único proveedor anterior.');return;}drawPlan();const ok=await saveDraft();say(count+' proveedor(es) preseleccionado(s). '+(ok?'Borrador guardado.':'Guardado en Supabase NO confirmado.')+' Revisá la lista antes de comprar.');};
$('abSave').onclick=async()=>{const ok=await saveDraft();say(ok?'Borrador confirmado en Supabase.':'No se confirmó el guardado en Supabase. Revisá el aviso.');};
$('abUseCloud').onclick=async()=>{if(!confirm('¿Descartar el borrador local y recuperar la versión de Supabase? Copiá primero la lista si querés conservarla.'))return;await load(true);};
$('abCopy').onclick=async()=>{if(!loadedDate||busy)return;if(plan.some(r=>r.product.trim()&&num(r.qty)>0&&!r.source.trim())&&!confirm('Hay renglones sin asignar. ¿Copiar igualmente?'))return;if(changed&&!confirm('Hay novedades de pedidos todavía no incorporadas. ¿Copiar el borrador igualmente?'))return;const text=$('abOutput').value;try{await navigator.clipboard.writeText(text);const ok=pending?await flush():revision!==null?true:await saveDraft();say(ok?'Lista copiada y borrador confirmado en Supabase.':'Lista copiada; guardado en Supabase NO confirmado.');}catch(e){$('abOutput').focus();$('abOutput').select();say('Seleccioná y copiá el texto manualmente.');}};
$('abDate').onchange=()=>load();controls(false);showAuth();
const active=()=>root.classList.contains('active');
document.querySelector('.tab[data-view="abastecimiento"]')?.addEventListener('click',()=>{if(owner)void load();else void authenticate();});
window.addEventListener('focus',()=>{if(active()&&owner&&!busy&&!review&&!document.activeElement?.matches('input,select,textarea'))void load();});
window.addEventListener('beforeunload',e=>{if(pending||sending){e.preventDefault();e.returnValue='';}});
})();
