// Parser determinista de pedidos internos. Sin IA ni dependencias externas.
const TZ = "America/Argentina/Buenos_Aires";
const WEEKDAYS = ["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
const normalize = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const datePattern = "(?:hoy|mañana|manana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|\\d{1,2}/\\d{1,2}(?:/\\d{4})?|\\d{4}-\\d{2}-\\d{2})";
function localDateParts(time){
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(time);
  const get=type=>parts.find(p=>p.type===type)?.value;
  return {date:`${get("year")}-${get("month")}-${get("day")}`,minutes:Number(get("hour"))*60+Number(get("minute"))};
}
const iso = d => d.toISOString().slice(0,10);
function dateAt(s){return new Date(s+"T12:00:00Z");}
function plusDays(s,n){const d=dateAt(s);d.setUTCDate(d.getUTCDate()+n);return iso(d);}
function weekday(s){return dateAt(s).getUTCDay();}
function makeDate(y,m,d){
  const result=`${String(y).padStart(4,"0")}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
  const parsed=dateAt(result);
  if(!Number.isFinite(+parsed)||iso(parsed)!==result) throw new Error("Fecha inválida: "+result);
  return result;
}
export function nextDispatchDate(time=new Date()){
  const {date,minutes}=localDateParts(time);
  // Antes de 04:20 se prepara el reparto del día; después, el próximo L-S.
  // Si se desea un domingo/feriado, indicarlo expresamente.
  let target=minutes<260?date:plusDays(date,1);
  if(weekday(target)===0) target=plusDays(target,1);
  return target;
}
export function resolveDeliveryDate(spec,time=new Date()){
  const {date:today}=localDateParts(time);
  let s=normalize(spec).trim().replace(/^para\s+(?:el\s+)?/,"");
  if(s==="hoy") return today;
  if(s==="manana") return plusDays(today,1);
  if(WEEKDAYS.includes(s)){let n=(WEEKDAYS.indexOf(s)-weekday(today)+7)%7;if(n===0)n=7;return plusDays(today,n);}
  let result;
  const ymd=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dm=s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if(ymd) result=makeDate(+ymd[1],+ymd[2],+ymd[3]);
  else if(dm){
    const y=+today.slice(0,4);
    result=makeDate(dm[3]?+dm[3]:y,+dm[2],+dm[1]);
    // Diciembre -> enero y equivalentes, sin convertir fechas recientes pasadas en un año futuro.
    if(!dm[3] && result<today && (dateAt(today)-dateAt(result))/86400000>180)
      result=makeDate(y+1,+dm[2],+dm[1]);
  }else throw new Error("No pude reconocer la fecha. Usá hoy, mañana, 21/12 o 21/12/2026.");
  if(result<today) throw new Error("La fecha indicada ya pasó. Corregí el mensaje o cargá el pedido manualmente.");
  return result;
}
export function normalizeProductName(s){
  return String(s||"").replace(/\bozobuco\b/gi,"osobuco").replace(/\brof\s*bef\b/gi,"roastbeef")
    .replace(/\broast\s*beef\b/gi,"roastbeef").replace(/\bbondiolas?\b/gi,"bondiola")
    .replace(/\bpalomitas?\b/gi,"palomita").replace(/\bnalgas?\s+s\/?t(?:apa)?\b/gi,"nalga sin tapa")
    .replace(/\bnalgas?\s+c\/?t(?:apa)?\b/gi,"nalga con tapa").replace(/\bchinchus?\b/gi,"chinchulín")
    .replace(/\bsupremas?\b/gi,"suprema").replace(/\bvac[ií]os\b/gi,"vacío").replace(/\blomos\b/gi,"lomo").replace(/\bentrañas\b/gi,"entraña").replace(/\s+/g," ").trim().replace(/[.,;:]+$/,"");
}
export function productKey(s){return normalize(normalizeProductName(s)).replace(/[^a-z0-9\s]/g,"").replace(/\s+/g," ").trim();}
const UNITS={kg:"kg",k:"kg",kilo:"kg",kilos:"kg",pieza:"piezas",piezas:"piezas",pz:"piezas",p:"piezas",
  unidad:"unidad",unidades:"unidad",un:"unidad",u:"unidad",caja:"caja",cajas:"caja",cajon:"caja",cajones:"caja",c:"caja",
  gancho:"gancho",ganchos:"gancho",g:"gancho",maple:"unidad",maples:"unidad"};
const PIECE_PRODUCTS=["bondiola","nalga","vacio","lomo","roastbeef","palomita","peceto","mondongo","pollo","bife","tapa asado","tapa de asado","rinon","lengua","picana","carre","churrasco","paleta","colita","entrana","matambre","asado entero"];
function inferUnit(p){
  const x=normalize(p);
  if(/\bmaples?\b/.test(x))return "unidad";
  if(/\b(caja|cajon)\b/.test(x))return "caja";
  if(/\bgancho\b/.test(x))return "gancho";
  return PIECE_PRODUCTS.some(a=>x.includes(a))?"piezas":"kg";
}
function quantity(s){
  const n=s.replace(/\s/g,"").replace(",",".");
  if(n.includes("/")){const [a,b]=n.split("/").map(Number);return b?a/b:NaN;}
  return Number(n);
}
function parseItem(line){
  // Se exige un límite de palabra de unidad. "1 paleta" NO se convierte en "1 p aleta".
  const q=line.match(/^(\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?)(.*)$/u);
  if(!q)return null;
  const remainder=q[2];
  const found=remainder.match(/^\s*(kg|kilos?|k|piezas?|pz|p|unidades?|un|u|cajas?|caj[oó]n(?:es)?|c|ganchos?|g|maples?)(?=\s)\s+(.*)$/iu);
  if(!found && !/^\s/.test(remainder))throw new Error("Separá la cantidad del producto: "+line);
  const amount=quantity(q[1]);
  const name=normalizeProductName((found?found[2]:remainder.trim()).replace(/^de\s+/i,""));
  if(!Number.isFinite(amount)||amount<=0||amount>100000||!name||name.length>140||!/[a-záéíóúñ]/i.test(name))
    throw new Error("Producto o cantidad inválidos: "+line);
  if(/(?:\$|\s[x×]\s*\d|\b(?:cancelar|anular|sacar|restar|reemplazar)\b)/i.test(name))
    throw new Error("Enviá productos y cantidades sin precios ni instrucciones de modificación: "+line);
  return {product:name,product_key:productKey(name),quantity:amount,unit:found?UNITS[normalize(found[1])]:inferUnit(name)};
}
const clean = s=>String(s).trim().replace(/^[\s\-–—•·*]+/u,"").replace(/\*+$/u,"").trim();
function splitHeader(line){
  const suffix=new RegExp("(?:\\s+[–—-]\\s*|\\s+)(?:para\\s+(?:el\\s+)?)?("+datePattern+")$","iu");
  const m=line.match(suffix);
  if(m)return {client:line.slice(0,m.index).replace(/[:\s]+$/,"").trim(),spec:m[1]};
  return {client:line.replace(/:$/,"").trim(),spec:null};
}
export function parseWhatsAppOrder(text,time=new Date()){
  if(!Number.isFinite(+time))throw new Error("No pude identificar la hora del mensaje.");
  if(typeof text!=="string"||text.length>4096)throw new Error("Enviá un pedido de texto de hasta 4096 caracteres.");
  const groups=[];
  let current=null,globalDate=nextDispatchDate(time),itemCount=0;
  function finish(){
    if(!current)return;
    if(!current.items.length)throw new Error("Faltan productos para "+current.client+".");
    groups.push(current);
    if(groups.length>25)throw new Error("Máximo 25 clientes por mensaje.");
    current=null;
  }
  for(const raw of text.split(/\r?\n/)){
    const line=clean(raw);
    if(!line||/^(pedidos?|buen día|buen dia|hola|gracias|por favor)[.!:]?$/i.test(line))continue;
    if(/^(agreg[aá]|agregar|cancel[aá]|cancelar|modific[aá]|modificar|sac[aá]|sacar|anul[aá]|anular|rest[aá]|restar|reemplaz[aá]|reemplazar|correg[ií]|corregir|cambi[aá]|cambiar)\b/i.test(line))
      throw new Error("Las modificaciones y cancelaciones se hacen en la aplicación; no se registró este mensaje.");
    const explicit=line.match(new RegExp("^fecha(?: de reparto)?\\s*:\\s*("+datePattern+")$","iu"));
    const onlyDate=line.match(new RegExp("^("+datePattern+")$","iu"));
    if(explicit||onlyDate){
      const delivery=resolveDeliveryDate((explicit||onlyDate)[1],time);
      if(current){if(current.items.length)throw new Error("Indicá la fecha antes de los productos.");current.delivery_date=delivery;}
      else globalDate=delivery;
      continue;
    }
    if(/^fecha\b/i.test(line))throw new Error("Fecha incorrecta. Usá «Fecha: 21/12».");
    if(/^\d/.test(line)){
      if(!current)throw new Error("Poné el nombre del cliente antes de los productos.");
      const item=parseItem(line);if(!item||!item.unit||!item.product_key)throw new Error("Renglón inválido: "+line);
      current.items.push(item);if(++itemCount>100)throw new Error("Máximo 100 renglones por mensaje.");
    }else{
      finish();
      const {client,spec}=splitHeader(line);
      if(!client||client.length>100||!/[a-záéíóúñ]/i.test(client))throw new Error("Nombre de cliente inválido.");
      current={client:client.toUpperCase(),delivery_date:spec?resolveDeliveryDate(spec,time):globalDate,items:[]};
    }
  }
  finish();
  if(!groups.length)throw new Error("No reconocí ningún pedido. Escribí cliente y productos con cantidad debajo.");
  return groups;
}
