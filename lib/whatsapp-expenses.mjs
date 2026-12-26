// Gastos internos Don Zoilo. Fecha contable independiente del reparto.
const TZ = "America/Argentina/Buenos_Aires";
const norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const clean = s => String(s).trim().replace(/^\s*(?:[•·*]+\s*|[-–—]\s+)/u,"").replace(/\*+$/u,"").trim();
const linesOf = text => text.split(/\r?\n/).map(clean).filter(Boolean);
const header = /^gastos?(?=\s|:|$)\s*:?\s*(.*)$/i;
export function isExpenseMessage(text){
  return typeof text==="string" && header.test(linesOf(text)[0]||"");
}
export const EXPENSE_CATEGORIES = ["CASA","LEO","ROMI","SERVICIOS","VACACIONES","TARJETAS","LOCAL","MERMA","DESAYUNO","IMPUESTOS","RETENCIONES","NAFTA","PEAJE","PROPINA","REPARTO","ATENCIÓN","SUELDOS","KANGOO","OTROS"];
const categoryMap=new Map(EXPENSE_CATEGORIES.map(x=>[norm(x),x]));
for(const [key,value] of Object.entries({combustible:"NAFTA",combustibles:"NAFTA",peajes:"PEAJE",propinas:"PROPINA",sueldo:"SUELDOS",desayunos:"DESAYUNO",impuesto:"IMPUESTOS",retencion:"RETENCIONES",mermas:"MERMA"}))categoryMap.set(key,value);
const methods=Object.freeze(Object.assign(Object.create(null),{efectivo:"efectivo",transferencia:"transferencia",tarjeta:"tarjeta"}));
function localDate(time){
  if(!Number.isFinite(+time))throw Error("No pude identificar la fecha del mensaje.");
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(time);
  const get=k=>parts.find(x=>x.type===k).value;
  return get("year")+"-"+get("month")+"-"+get("day");
}
function makeDate(y,m,d){
  const iso=String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");
  const t=new Date(iso+"T12:00:00Z");
  if(y<1900||!Number.isFinite(+t)||t.toISOString().slice(0,10)!==iso)throw Error("Fecha inválida. Usá DD/MM o DD/MM/AAAA.");
  return iso;
}
const previousDay=(iso,days)=>{const t=new Date(iso+"T12:00:00Z");t.setUTCDate(t.getUTCDate()-days);return t.toISOString().slice(0,10)};
const isDateSpec=s=>/^(?:hoy|ayer|anteayer|ma[nñ]ana|\d{1,2}\/\d{1,2}(?:\/\d{4})?|\d{4}-\d{2}-\d{2})$/i.test(s.trim());
export function resolveExpenseDate(spec,time=new Date()){
  const today=localDate(time),s=norm(spec);
  if(s==="hoy")return today;
  if(s==="ayer")return previousDay(today,1);
  if(s==="anteayer")return previousDay(today,2);
  const dm=s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/),ymd=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(s==="manana")throw Error("No cargues gastos futuros. Indicá hoy o una fecha anterior.");
  let date;
  if(dm)date=makeDate(dm[3]?+dm[3]:+today.slice(0,4),+dm[2],+dm[1]);
  else if(ymd)date=makeDate(+ymd[1],+ymd[2],+ymd[3]);
  else throw Error("Fecha de gasto incorrecta. Usá hoy, ayer, DD/MM o DD/MM/AAAA.");
  if(date>today)throw Error("No cargues gastos futuros. Para un año anterior, escribí la fecha completa.");
  return date;
}
function parseAmount(s){
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s))throw Error("Importe incorrecto. Ejemplo: 45000 o 45.000,50.");
  const n=Number(s.replace(/\./g,"").replace(",","."));
  if(!Number.isFinite(n)||n<=0||n>1000000000)throw Error("El importe debe ser mayor a cero y no superar $1.000.000.000.");
  return n;
}
function parseLine(line){
  let method=null,body=line;
  const suffix=body.match(/\s+(efectivo|transferencia|tarjeta)$/i);
  if(suffix){method=methods[norm(suffix[1])];body=body.slice(0,suffix.index).trim();}
  // Solo un importe final. Los separadores deben ser inequívocos.
  const match=body.match(/^(.+?)\s+\$?\s*(\d[\d.,]*)$/u);
  if(!match)throw Error("Gasto incorrecto: "+line.slice(0,100)+". Escribí concepto, importe y medio de pago.");
  let concept=match[1].trim().replace(/:\s*$/,""),category;
  if(/[|$]/.test(concept)||/[\s]\d[\d.,]*$/.test(concept)||/[-+−]\s*$/.test(concept))throw Error("Importe ambiguo: "+line.slice(0,100)+". Usá un solo importe por renglón.");
  const explicit=concept.match(/^([^:]+):\s*(.+)$/u);
  if(explicit){
    category=categoryMap.get(norm(explicit[1]));
    if(!category)throw Error("Rubro desconocido: "+explicit[1]+". Usá un rubro de Gastos o quitá el signo dos puntos.");
    concept=explicit[2].trim();
  }else{
    const first=norm(concept).split(/\s+/)[0];
    category=categoryMap.get(first)||"OTROS";
  }
  if(!concept||concept.length>140||!/[a-záéíóúñü]/i.test(concept)||/[|$]/.test(concept))throw Error("Concepto inválido.");
  if(/^(?:cancelar|anular|borrar|eliminar|corregir|modificar|pedido[s]?)(?:\s|$)/i.test(concept))throw Error("Las correcciones y anulaciones se hacen desde la app.");
  return {concept,category,amount:parseAmount(match[2]),payment_method:method};
}
export function parseWhatsAppExpenses(text,time=new Date()){
  if(typeof text!=="string"||text.length>4096)throw Error("Enviá hasta 4096 caracteres.");
  const lines=linesOf(text),first=(lines.shift()||"").match(header);
  if(!first)throw Error("Empezá el mensaje con GASTO o GASTOS.");
  let date=localDate(time),dateSet=false,items=[];
  const rest=first[1].trim();
  if(rest){
    if(isDateSpec(rest)){date=resolveExpenseDate(rest,time);dateSet=true;}
    else if(/^fecha\b/i.test(rest))throw Error("Indicá la fecha después de GASTOS, o en otra línea: Fecha: 23/12.");
    else lines.unshift(rest);
  }
  for(const line of lines){
    if(/^fecha\b/i.test(line)||isDateSpec(line)){
      if(items.length||dateSet)throw Error("Indicá una sola fecha, antes de los gastos. Para otra fecha, enviá otro mensaje.");
      date=resolveExpenseDate(line.replace(/^fecha\s*:?\s*/i,""),time);dateSet=true;continue;
    }
    const method=methods[norm(line)];
    if(method){
      const item=items.at(-1);
      if(!item||item.payment_method)throw Error("Medio de pago sin gasto o repetido. Escribilo al final del gasto.");
      item.payment_method=method;continue;
    }
    items.push(parseLine(line));
    if(items.length>25)throw Error("Máximo 25 gastos por mensaje.");
  }
  if(!items.length)throw Error("Faltan gastos. Ejemplo: Nafta 45000 efectivo.");
  return {date,items:items.map(x=>({...x,payment_method:x.payment_method||"efectivo"}))};
}
