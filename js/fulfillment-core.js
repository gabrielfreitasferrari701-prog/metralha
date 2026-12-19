/* Acompanhamento operacional: produção, separação e retirada são etapas distintas. */
import {isMadeToOrder,pickedQty,readyQty,orderBalance,orderLog} from './shop-core.js';
export const operationalToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function validDay(v){
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===v;
}
export function producedQty(state,o,li){
 const n=Number(li.producedQty);return Math.max(readyQty(state,o,li),Math.min(Number(li.qty)||0,Number.isInteger(n)?n:0));
}
export function productionLine(state,o,li,today=operationalToday()){
 const total=Number(li.qty)||0,picked=pickedQty(li),ready=readyQty(state,o,li),produced=producedQty(state,o,li);
 const due=validDay(li.productionDue)?li.productionDue:'',toProduce=total-produced,toSeparate=produced-ready,open=total-picked,waiting=ready-picked;
 const days=due&&validDay(today)?(Date.parse(due)-Date.parse(today))/86400000:null;
 const pending=toProduce+toSeparate;
 const deadline=!pending?'Conferido':days===null?'Sem prazo':days<0?'Atrasado':days<=7?'Até 7 dias':'No prazo';
 return {total,picked,ready,produced,due,days,toProduce,toSeparate,open,waiting,blocked:orderBalance(o)>0?waiting:0,available:orderBalance(o)===0?waiting:0,deadline};
}
export function fulfillmentRows(state,today=operationalToday()){
 const out=[];
 for(const o of state.orders||[])if(o.status==='Aprovado')for(const [i,li] of (o.lineItems||[]).entries())if(isMadeToOrder(state,li)){
  const p=state.products.find(p=>p.id===li.productId),m=productionLine(state,o,li,today);
  out.push({o,li,i,p,...m});
 }
 return out;
}
export function fulfillmentSummary(rows){
 const s={toProduce:0,toSeparate:0,available:0,blocked:0,picked:0,total:0,late:0,soon:0,undated:0,open:0,openOrders:0};
 const ids=new Set();
 for(const r of rows){
  for(const k of ['toProduce','toSeparate','available','blocked','picked','total','open'])s[k]+=r[k];
  if(r.open)ids.add(r.o.id);
  const pending=r.toProduce+r.toSeparate;
  if(r.deadline==='Atrasado')s.late+=pending;
  if(r.deadline==='Até 7 dias')s.soon+=pending;
  if(r.deadline==='Sem prazo')s.undated+=pending;
 }
 s.openOrders=ids.size;return s;
}
export function updateProduction(state,o,li,{produced,separated,due='',started=false}){
 if(o.status!=='Aprovado'||!o.lineItems?.includes(li)||!isMadeToOrder(state,li)||!productionLine(state,o,li).open)throw Error('Encomenda não disponível para atualização.');
 if(produced===''||separated===''||produced==null||separated==null)throw Error('Informe as duas quantidades.');
 const p=Number(produced),r=Number(separated),n=Number(li.qty),picked=pickedQty(li);
 if(!Number.isInteger(p)||!Number.isInteger(r)||r<picked||p<r||p>n)throw Error('Use quantidades inteiras: retiradas ≤ separadas ≤ produzidas ≤ solicitadas.');
 if(due&&!validDay(due))throw Error('Prazo inválido.');
 const before=productionLine(state,o,li),active=!!(started||p>0||li.productionStarted);
 if(p===before.produced&&r===before.ready&&due===before.due&&active===!!li.productionStarted)return false;
 li.producedQty=p;li.readyQty=r;li.productionDue=due;li.productionStarted=active;
 li.productionUpdatedAt=new Date().toISOString();
 orderLog(state,o,li.name+': '+p+'/'+n+' produzidas, '+r+' separadas; prazo '+(due||'não definido')+'.');
 return true;
}
