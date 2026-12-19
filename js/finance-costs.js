/* Fases 38–40: rateio de caixa e cenários, sem novos lançamentos. */
import {txDate,txKind} from './members-core.js';
import {departmentFinance,transparencyReport,financialPerformance} from './finance-ops.js';
const cents=v=>Math.round(Number(v)*100),money=v=>v/100;
export function costTargets(s){
 return [['event','Evento',s.events],['product','Produto',s.products],['trip','Viagem',s.trips]].flatMap(([type,label,items])=>(items||[]).filter(x=>x.id).map(x=>({key:type+':'+x.id,type,label,name:String(x.name||x.title||x.id)})));
}
function auto(s,t,targets){
 const o=String(t.origin||'');
 for(const x of targets){
  const id=x.key.slice(x.type.length+1);
  if(x.type==='event'&&(o.startsWith('ev:'+id+':')||(s.events||[]).find(e=>e.id===id)?.orders?.some(a=>a.id&&o.startsWith('ev-refund:'+a.id+':'))))return x.key;
  if(x.type==='trip'&&(o==='trip:'+id||o.startsWith('trip:'+id+':')))return x.key;
 }
 // A baixa de compromisso de compra pode ser atribuída automaticamente apenas se houver um único produto.
 if(txKind(t)==='out'&&o.startsWith('obrigacao:')){
  const obligation=(s.finObligations||[]).find(a=>a.sourceLink?.type==='purchase'&&(a.payments||[]).some(p=>o==='obrigacao:'+a.id+':'+p.id));
  const purchase=(s.purchaseOrders||[]).find(p=>p.id===obligation?.sourceLink?.id);
  const productIds=[...new Set((purchase?.items||[]).map(i=>i.productId))];
  if(productIds.length===1&&targets.some(x=>x.key==='product:'+productIds[0]))return 'product:'+productIds[0];
 }
 const order=(s.orders||[]).find(a=>a.id&&['shop:','shop-refund:'].some(p=>o===p+a.id||o.startsWith(p+a.id+':')));
 const ids=[...new Set((order?.lineItems||[]).map(l=>l.productId))];
 return ids.length===1&&targets.some(x=>x.key==='product:'+ids[0])?'product:'+ids[0]:'';
}
export function allocatedCash(s,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mês inválido.');
 const targets=costTargets(s),map=new Map(targets.map(x=>[x.key,{...x,income:0,expense:0,count:0}])),transactions=[],counts=new Map();
 for(const t of s.transactions||[])counts.set(t.id,(counts.get(t.id)||0)+1);
 let unIncome=0,unExpense=0,totalIncome=0,totalExpense=0;
 for(const t of s.transactions||[]){
  const kind=txKind(t);if(txDate(t).slice(0,7)!==month||!['in','out'].includes(kind)||!Number.isFinite(Number(t.amount)))continue;
  const n=Math.abs(cents(t.amount)),editable=!!t.id&&counts.get(t.id)===1;
  if(kind==='in')totalIncome+=n;else totalExpense+=n;
  const saved=editable&&Object.hasOwn(s.finCostAllocations||{},t.id)?s.finCostAllocations[t.id]:null;
  let parts=[],mode='Sem vínculo';
  if(saved){
   const seen=new Set();let used=0;mode='Manual';
   if(saved.amount!==n||saved.kind!==kind||saved.date!==txDate(t)||!Array.isArray(saved.parts))mode='Revisar rateio';
   else for(const p of saved.parts){if(!map.has(p.target)||seen.has(p.target)||!Number.isSafeInteger(p.cents)||p.cents<=0||used+p.cents>n){mode='Revisar rateio';break;}seen.add(p.target);used+=p.cents;parts.push({...p});}
   if(mode==='Revisar rateio')parts=[];
  }else if(editable&&n){const key=auto(s,t,targets);if(key){parts=[{target:key,cents:n}];mode='Origem integrada';}}
  const used=parts.reduce((a,p)=>a+p.cents,0);for(const p of parts){const r=map.get(p.target);r[kind==='in'?'income':'expense']+=p.cents;r.count++;}
  if(kind==='in')unIncome+=n-used;else unExpense+=n-used;
  transactions.push({id:t.id,editable,date:txDate(t),desc:String(t.desc||t.category||'Lançamento'),kind,amount:money(n),parts:parts.map(p=>({target:p.target,amount:money(p.cents)})),unallocated:money(n-used),mode});
 }
 return {month,targets:[...map.values()].map(r=>({...r,income:money(r.income),expense:money(r.expense),net:money(r.income-r.expense),margin:r.income?Math.round((r.income-r.expense)*10000/r.income)/100:null})),transactions,totalIncome:money(totalIncome),totalExpense:money(totalExpense),unIncome:money(unIncome),unExpense:money(unExpense)};
}
export function saveCostAllocation(s,id,parts){
 const hits=(s.transactions||[]).filter(t=>t.id===id),t=hits[0];
 if(!id||hits.length!==1||!['in','out'].includes(txKind(t))||!Number.isFinite(Number(t.amount)))throw Error('Lançamento indisponível.');
 if(parts===null){const next={...(s.finCostAllocations||{})};delete next[id];s.finCostAllocations=next;return;}
 if(!Array.isArray(parts))throw Error('Rateio inválido.');
 const targets=new Set(costTargets(s).map(t=>t.key)),seen=new Set(),normalized=[];let sum=0;
 for(const p of parts){const n=cents(p.amount);if(!targets.has(p.target)||seen.has(p.target)||!Number.isSafeInteger(n)||n<=0)throw Error('Informe destinos distintos e valores positivos.');seen.add(p.target);normalized.push({target:p.target,cents:n});sum+=n;}
 const amount=Math.abs(cents(t.amount));if(sum>amount)throw Error('O rateio ultrapassa o lançamento.');
 s.finCostAllocations={...(s.finCostAllocations||{}),[id]:{parts:normalized,amount,kind:txKind(t),date:txDate(t),updatedAt:new Date().toISOString()}};
}
export function viability(values){
 const v={};for(const k of ['price','variable','fixed','units']){if(values[k]===null||values[k]===undefined||String(values[k]).trim()==='')return null;const n=Number(values[k]);if(!Number.isFinite(n)||n<0||n>999999999||(k==='units'&&!Number.isInteger(n)))throw Error('Informe valores não negativos e quantidade inteira.');v[k]=k==='units'?n:cents(n);}
 const contribution=v.price-v.variable,revenue=v.price*v.units,cost=v.fixed+v.variable*v.units;
 if(!Number.isSafeInteger(revenue)||!Number.isSafeInteger(cost))throw Error('Valores acima do limite da simulação.');
 return {price:money(v.price),variable:money(v.variable),fixed:money(v.fixed),units:v.units,contribution:money(contribution),breakEven:contribution>0?Math.ceil(v.fixed/contribution):null,revenue:money(revenue),cost:money(cost),result:money(revenue-cost),margin:revenue?Math.round((revenue-cost)*10000/revenue)/100:null};
}
export function saveViability(s,target,values){
 if(!costTargets(s).some(t=>t.key===target))throw Error('Operação não encontrada.');
 const v=viability(values);if(!v)throw Error('Preencha as quatro premissas.');
 s.finViability={...(s.finViability||{}),[target]:{price:v.price,variable:v.variable,fixed:v.fixed,units:v.units}};return v;
}
export function consolidatedFinance(s,month){return {cash:allocatedCash(s,month),departments:departmentFinance(s,month),goals:financialPerformance(s,month),report:transparencyReport(s,month,'current')};}
