import {createHmac,timingSafeEqual} from "node:crypto";
import {parseWhatsAppOrder} from "../lib/whatsapp-orders.mjs";
import {isExpenseMessage,parseWhatsAppExpenses} from "../lib/whatsapp-expenses.mjs";

// Vercel Node.js, Web Request/Response API. Nunca se leen credenciales del navegador.
function secureEqual(a,b){
  const x=Buffer.from(String(a||"")),y=Buffer.from(String(b||""));
  return x.length===y.length && timingSafeEqual(x,y);
}
export function authenticSignature(body,signature,secret){
  if(!secret||!/^sha256=[a-f0-9]{64}$/i.test(signature||""))return false;
  const calculated="sha256="+createHmac("sha256",secret).update(body).digest("hex");
  return secureEqual(calculated,signature.toLowerCase());
}
const digits=s=>String(s||"").replace(/\D/g,"");
const reply=(body,status=200)=>new Response(body,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
export function GET(request){
  const u=new URL(request.url);
  const token=process.env.WHATSAPP_VERIFY_TOKEN;
  if(token && u.searchParams.get("hub.mode")==="subscribe" && secureEqual(u.searchParams.get("hub.verify_token"),token)){
    return reply(u.searchParams.get("hub.challenge")||"");
  }
  return reply("Forbidden",403);
}
function config(){
  const c={
    appSecret:process.env.WHATSAPP_APP_SECRET,
    phoneId:process.env.WHATSAPP_PHONE_NUMBER_ID,
    allow:new Set(String(process.env.WHATSAPP_ALLOWED_SENDERS||"").split(",").map(digits).filter(Boolean)),
    dbUrl:process.env.SUPABASE_URL?.replace(/\/$/,""),
    dbKey:process.env.SUPABASE_SERVICE_ROLE_KEY,
    accessToken:process.env.WHATSAPP_ACCESS_TOKEN,
    graphVersion:process.env.WHATSAPP_GRAPH_VERSION,
    sendReplies:process.env.WHATSAPP_SEND_REPLIES==="true"
  };
  if(!c.appSecret||!c.phoneId||!c.allow.size||!c.dbUrl||!c.dbKey)throw new Error("Webhook sin configurar.");
  if(c.sendReplies && (!c.accessToken||!/^v\d+\.\d+$/.test(c.graphVersion||"")))throw new Error("Faltan datos de respuesta de WhatsApp.");
  return c;
}
async function rpc(c,payload,expense=false){
  const operation=expense?"dz_register_whatsapp_expenses":"dz_register_whatsapp_order";
  const res=await fetch(c.dbUrl+"/rest/v1/rpc/"+operation,{
    method:"POST",headers:{"Content-Type":"application/json",apikey:c.dbKey,Authorization:"Bearer "+c.dbKey},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)
  });
  if(!res.ok)throw new Error("No se pudo registrar "+(expense?"el gasto":"el pedido")+". HTTP "+res.status);
  return res.json();
}
function formatDate(s){return s.split("-").reverse().join("/");}
export function confirmationText(result){
  if(result.status==="rejected")return "⚠️ No se cargó el pedido. "+result.reason+"\nRevisalo y volvé a enviarlo.";
  if(result.status!=="created")return null;
  const orders=(result.summary||[]).map(g=>g.client+" – "+formatDate(g.date)).join("\n");
  return "✅ Pedido(s) registrado(s) en Don Zoilo, pendientes de revisión:\n"+orders+
    "\n"+result.items+" renglón(es)."+(result.missing_prices?"\n⚠️ "+result.missing_prices+" sin precio. Completalos en la app antes de confirmar.":"")+
    "\nRevisá cantidades, pesos y precios antes de emitir el remito.";
}
export function expenseConfirmationText(result){
  if(result.status==="rejected")return "⚠️ No se cargó ningún gasto. "+result.reason+"\nRevisá el formato y volvé a enviarlo.";
  if(result.status!=="created")return null;
  const formatted=n=>Number(n).toLocaleString("es-AR",{style:"currency",currency:"ARS",maximumFractionDigits:2});
  const rows=(result.summary||[]).map(x=>x.concept+" · "+formatted(x.amount)+" · "+x.payment_method+" ("+x.category+")").join("\n");
  // WhatsApp limita el tamaño de un mensaje de texto; conservar fecha y total.
  const head="✅ "+result.items+" gasto(s) registrado(s) en Don Zoilo · "+formatDate(result.date)+"\nTotal: "+formatted(result.total);
  return head+(rows?"\n"+rows.slice(0,3000):"")+"\nPodés revisar o corregirlos en Gastos.";
}
async function sendAck(c,to,text){
  if(!c.sendReplies||!text)return;
  const res=await fetch("https://graph.facebook.com/"+c.graphVersion+"/"+encodeURIComponent(c.phoneId)+"/messages",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+c.accessToken},
    body:JSON.stringify({messaging_product:"whatsapp",to,type:"text",text:{body:text}}),
    signal:AbortSignal.timeout(8000)
  });
  if(!res.ok)throw new Error("WhatsApp no confirmó la respuesta: "+res.status);
}
export async function POST(request){
  try{
    const c=config();
    const declared=Number(request.headers.get("content-length")||"0");if(declared>1_000_000)return reply("Payload too large",413);
    const raw=Buffer.from(await request.arrayBuffer());
    if(raw.length>1_000_000)return reply("Payload too large",413);
    if(!authenticSignature(raw,request.headers.get("x-hub-signature-256"),c.appSecret))return reply("Forbidden",403);
    let payload;try{payload=JSON.parse(raw.toString("utf8"));}catch{return reply("Invalid JSON",400);}
    if(payload.object!=="whatsapp_business_account")return reply("OK");
    for(const entry of payload.entry||[]){
      for(const change of entry.changes||[]){
        const v=change.value||{};
        // No procesar estados de entrega, echoes salientes, grupos ni otros números.
        if(change.field!=="messages"||String(v.metadata?.phone_number_id)!==String(c.phoneId))continue;
        for(const m of v.messages||[]){
          if(!c.allow.has(digits(m.from))||m.group_id||m.context?.group_id||!m.id)continue;
          let parsed=[],expenseData=null,error=null;
          const expense=m.type==="text"&&isExpenseMessage(m.text?.body);
          const ts=Number(m.timestamp);
          if(!Number.isFinite(ts)||ts<=0)continue;
          const received=new Date(ts*1000);
          if(!Number.isFinite(+received))continue;
          try{
            if(m.type!=="text")throw new Error("Por ahora solo se aceptan mensajes de texto.");
            if(expense)expenseData=parseWhatsAppExpenses(m.text?.body,received);
            else parsed=parseWhatsAppOrder(m.text?.body,received);
          }catch(e){error=String(e.message||"Formato incorrecto.").slice(0,240);}
          const shared={p_message_id:m.id,p_received_at:received.toISOString(),p_parse_error:error};
          const result=await rpc(c,expense
            ?{...shared,p_expense_date:expenseData?.date??null,p_items:expenseData?.items??[]}
            :{...shared,p_groups:parsed},expense);
          // El rechazo y el alta quedan deduplicados antes de responder. Si la respuesta
          // falla, no repetimos la venta ni volvemos a intentar la confirmación al reentregar.
          try{await sendAck(c,digits(m.from),expense?expenseConfirmationText(result):confirmationText(result));}catch(e){console.warn("Mensaje procesado; respuesta no confirmada.",e.message);}
        }
      }
    }
    return reply("OK");
  }catch(e){console.error("Webhook WhatsApp:",e.message);return reply("Retry later",503);}
}
