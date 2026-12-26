/* Lectura de remitos: propuestas conservadoras, sin escritura ni acceso a la red. */
(function(root){
  "use strict";
  function norm(s){
    return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
      .replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
  }
  function canonical(s){
    return norm(s).replace(/\broast\s?beef\b|\brosbif\b|\bros bif\b/g,"roastbeef")
      .replace(/\bbife de chorizo\b/g,"bife chorizo")
      .replace(/\btapa de asado\b/g,"tapa asado")
      .replace(/\bpata y muslo\b/g,"pata muslo")
      .replace(/\bcajones\b/g,"cajon").replace(/\bmaples\b/g,"maple")
      .replace(/\bhuevos\b/g,"huevo").replace(/\bcajas\b/g,"caja");
  }
  function unitFor(item){
    const p=canonical(item.product);
    if(/\b(?:huevo|maple)\b/.test(p)) return "unidad";
    if(/^(?:(?:cajon|caja)(?: de)? pollo|pollo(?: entero)? (?:en )?(?:cajon|caja))$/.test(p)) return "unidad";
    // "1 cajón pollo" se guarda como producto pollo, unidad caja.
    if(/^(?:pollo|pollo entero|pollo fresco)$/.test(p)&&/^(?:caja|cajon|unidad)$/.test(norm(item.unit))) return "unidad";
    return "kg";
  }
  function tokens(line){
    const re=/(?:\$\s*)?\d+(?:[.,]\d+)*/g;
    return Array.from(line.matchAll(re),m=>{
      const a=m.index,b=a+m[0].length;
      const right=line.slice(b);
      const left=line.slice(0,a);
      const trailing=right.match(/^\s*(kg\b|kilos?\b|k\b|unidades?\b|un\b|u\b|piezas?\b|pz\b|caj(?:a|as|[oó]n|ones)\b|ganchos?\b|maples?\b)/i);
      const leading=left.match(/\b(kg|kilos?|k|unidades?|un|u|piezas?|pz)\s*[:=]\s*$/i);
      const tag=norm(trailing?.[1]||leading?.[1]||"");
      return {raw:m[0],a,b,tag,currency:m[0].includes("$")||/\$\s*$/.test(left)};
    });
  }
  const isKg=t=>/^(?:kg|kilo|kilos|k)$/.test(t.tag);
  const isCount=t=>!!t.tag&&!isKg(t);
  function weight(t,unit){
    if(!t||t.currency) return null;
    const s=t.raw.trim();
    if(!/^\d+(?:[.,]\d{1,3})?$/.test(s)) return null;
    const n=Number(s.replace(",","."));
    return n>0&&n<=100000&&(unit==="kg"||Number.isInteger(n))?n:null;
  }
  function price(t){
    if(!t)return NaN;
    let s=t.raw.replace(/[$\s]/g,"");
    if(s.includes(","))s=s.replace(/\./g,"").replace(",",".");
    else if(/^\d{1,3}(?:\.\d{3})+$/.test(s))s=s.replace(/\./g,"");
    return Number(s);
  }
  function fitsAmount(q,p,total){
    return q>0&&p>0&&total>0&&Math.abs(q*p-total)<=Math.max(1,total*0.001);
  }
  function guess(line,item){
    const unit=unitFor(item);
    const nums=tokens(line);
    if(!nums.length)return null;
    // La indicación explícita de unidad prima sobre números de otras columnas.
    const explicit=nums.filter(t=>!t.currency&&(unit==="kg"?isKg(t):isCount(t)));
    if(explicit.length===1){
      const q=weight(explicit[0],unit);
      if(q===null)return null;
      const following=nums.slice(nums.indexOf(explicit[0])+1);
      if(following.length===2){
        const p=price(following[0]),a=price(following[1]);
        if(!fitsAmount(q,p,a))return null;
        return {quantity:q,line,printedPrice:p,printedAmount:a};
      }
      return {quantity:q,line};
    }
    if(explicit.length>1)return null;
    if(unit==="unidad"&&nums.some(isKg))return null;
    // En las tablas, cantidad × precio unitario = importe; tolera columnas de piezas adicionales.
    const candidates=nums.filter(t=>!t.currency&&!(unit==="kg"&&isCount(t)));
    const supported=[];
    for(let i=0;i<nums.length-2;i++){
      const t=nums[i];
      if(!candidates.includes(t))continue;
      const q=weight(t,unit);
      if(q!==null&&fitsAmount(q,price(nums[i+1]),price(nums[i+2])))supported.push({quantity:q,line,printedPrice:price(nums[i+1]),printedAmount:price(nums[i+2])});
    }
    if(supported.length===1)return supported[0];
    if(supported.length>1)return null;
    // Un renglón sin precios o con un precio: sólo una cantidad plausible.
    // Si muestra tres números pero el total no coincide, no se adivina.
    if(nums.length>=3)return null;
    if(unit==="kg"&&nums.some(isCount)&&!nums.some(isKg))return null;
    const plausible=candidates.filter(t=>{
      const q=weight(t,unit);
      return q!==null&&(q<=500||unit==="unidad")&&!/^\d{1,3}\.\d{3}$/.test(t.raw);
    });
    // 22.240 puede ser un peso cuando es el único número de la fila.
    if(nums.length===1&&candidates.length===1){
      const q=weight(candidates[0],unit);
      if(q!==null&&q<=500)return {quantity:q,line};
    }
    if(plausible.length===1)return {quantity:weight(plausible[0],unit),line};
    // Un primer número decimal y un precio grande sin signo no es ambiguo.
    if(nums.length===2&&candidates.includes(nums[0])){
      const q=weight(nums[0],unit);
      if(q!==null&&q<=500&&price(nums[1])>=1000&&!isCount(nums[1])&&!isKg(nums[1]))return {quantity:q,line};
    }
    return null;
  }
  function remitoNumber(text){
    const lines=String(text||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const found=new Set();
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      // El talonario Don Zoilo dice PRESUPUESTO y el número impreso va debajo.
      const nearHeader=lines.slice(Math.max(0,i-4),i).some(l=>/\b(?:REMITO|RTO|PRESUPUESTO|DOCUMENTO NO V[AÁ]LIDO)\b/i.test(l));
      const labeled=line.match(/\b(?:REMITO|RTO|PRESUPUESTO)\s*(?:(?:N[.º°o]*|NRO\.?|N[ÚU]M(?:ERO)?\.?)\s*)?[:#-]?\s*(\d{4,}(?:\s*-\s*\d{4,})?)(?![\d/])/i);
      const separate=nearHeader&&line.match(/^\s*(?:N[.º°o]*|NRO\.?|N[ÚU]M(?:ERO)?\.?)\s*[:#-]?\s*(\d{4,}(?:\s*-\s*\d{4,})?)\s*$/i);
      const m=labeled||separate;
      if(m){
        const full=m[1].replace(/\s/g,"");
        // En el talonario PRESUPUESTO el número viene impreso con al menos
        // cinco dígitos. Una lectura de cuatro puede haber perdido uno.
        const isBudget=lines.slice(Math.max(0,i-5),i+1).some(l=>/\bPRESUPUESTO\b/i.test(l));
        if(isBudget&&full.replace(/\D/g,"").length<5)continue;
        found.add(full.slice(-4));
      }
    }
    return found.size===1?[...found][0]:"";
  }
  function read(text,items){
    const lines=String(text||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const names=items.map(i=>canonical(i.product));
    const matches=items.map(()=>[]);
    const unassigned=[];
    for(const line of lines){
      const c=canonical(line);
      if(!/\d/.test(line)||/^(?:remito|rto|fecha|cuit|total|subtotal|iva|tel|telefono|saldo|domicilio|cliente|original|duplicado|importe)\b/.test(c)) continue;
      const full=names.map((name,i)=>({name,i})).filter(x=>x.name&&(" "+c+" ").includes(" "+x.name+" "));
      // Preferir descripción específica y no confundir "sin tapa" con "con tapa".
      full.sort((a,b)=>b.name.length-a.name.length);
      const best=full[0];
      if(!best){if(/[a-záéíóúñ]{3}/i.test(line)&&tokens(line).length>0)unassigned.push(line);continue;}
      if(full[1]&&full[1].name.length===best.name.length){unassigned.push(line);continue;}
      // Dos productos distintos sin relación de inclusión: una fila mezclada no es segura.
      if(full.slice(1).some(x=>!best.name.includes(x.name))){unassigned.push(line);continue;}
      const qualifiers=/\b(?:con|sin) tapa\b|\b(?:con lomo|chorizo|fresco|fresca|caja|cajon|deshuesado|deshuesada)\b/g;
      const qf=[...c.matchAll(qualifiers)].map(m=>m[0]);
      const other=qf.some(q=>!best.name.includes(q)&&names.some(n=>n!==best.name&&n.includes(q)&&n.includes(best.name.split(" ")[0])));
      if(other){unassigned.push(line);continue;}
      // Una variante no escrita no se infiere por aproximación.
      matches[best.i].push({line,guess:guess(line,items[best.i])});
    }
    return {text,remito:remitoNumber(text),unassigned:[...new Set(unassigned)],rows:items.map((item,i)=>{
      // Si el mismo producto aparece más de una vez, no asumir que es copia ni sumarlo sin revisar.
      const m=matches[i];
      return {item,unit:unitFor(item),guess:m.length===1?m[0].guess:null,
        reason:m.length===1&&m[0].guess?"":m.length>1?"Hay más de un renglón de este producto; revisá el peso.":m.length===1&&!m[0].guess?"No pude identificar una cantidad segura.":"No encontré una coincidencia clara.",
        lines:m.map(x=>x.line)};
    })};
  }
  function reviewQuantity(raw,unit){
    const s=String(raw??"").trim();
    if(!/^\d+(?:[.,]\d{1,3})?$/.test(s))return null;
    const n=Number(s.replace(",","."));
    return n>0&&n<=100000&&(unit==="kg"||Number.isInteger(n))?n:null;
  }
  function reviewPrice(raw){
    let s=String(raw??"").trim().replace(/^\$\s*/,"");
    if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s))s=s.replace(/\./g,"").replace(",",".");
    else if(/^\d+(?:[.,]\d{1,2})?$/.test(s))s=s.replace(",",".");
    else return null;
    const n=Number(s);
    return n>0&&n<=1e9?n:null;
  }
  const api={read,unitFor,remitoNumber,guess,reviewQuantity,reviewPrice};
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
  else root.DZReceiptOCR=api;
})(typeof globalThis!=="undefined"?globalThis:this);
