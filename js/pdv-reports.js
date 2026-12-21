// Indicadores do PDV por cobrador e visão consolidada da central de cobranças.
// Somente leitura: deriva tudo de cobranças, vendas, turnos, fechamentos, extrato e retorno bancário.
import {pdvChargeStatus,pdvChargeOpen,pdvSaleFinance,pdvReconciliationStatus,pdvActors} from './pdv-core.js';
import {analyzeBank} from './bank-sim.js';

const cents=n=>Math.round(Number(n||0)*100);
const brl=n=>n/100;
const norm=v=>String(v??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const dayFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'});
export const localDay=iso=>{const t=Date.parse(iso);return Number.isNaN(t)?'':dayFmt.format(t);};
export const PAY_GROUPS=[['Pix',p=>String(p).startsWith('Pix')],['Débito',p=>p==='Débito'],['Crédito',p=>String(p).startsWith('Crédito')],['Dinheiro',p=>p==='Dinheiro']];
const payGroup=p=>PAY_GROUPS.find(([,f])=>f(p))?.[0]||'Outros';

// Identificador estável do cobrador (registros antigos sem id usam o nome).
export const collectorKey=x=>x.cobradorId||('nome:'+(x.operator||'Não identificado'));
function inFilter(x,f,dateField='createdAt'){
 const day=localDay(x[dateField]||x.at||x.openedAt);
 if(f.from&&day<f.from)return false;if(f.to&&day>f.to)return false;
 if(f.eventId&&(x.eventId||'')!==f.eventId)return false;
 if(f.point&&norm(x.point||'Caixa geral')!==norm(f.point))return false;
 if(f.collector&&collectorKey(x)!==f.collector)return false;
 return true;
}
export function pdvPoints(state){return [...new Set([...(state.pdvSales||[]),...(state.pdvCharges||[]),...(state.pdvShifts||[])].map(x=>x.point||'Caixa geral'))].sort((a,b)=>a.localeCompare(b,'pt-BR'));}
export function pdvCollectors(state){
 const map=new Map(pdvActors(state).map(a=>[a.id,a.name]));
 for(const x of [...(state.pdvSales||[]),...(state.pdvCharges||[]),...(state.pdvShifts||[]).map(s=>({...s,cobradorId:s.actorId})),...(state.pdvClosings||[])]){const k=collectorKey(x);if(!map.has(k))map.set(k,x.operator||'Não identificado');}
 return [...map].map(([id,name])=>({id,name}));
}

// Situação de uma cobrança para a central: estado, conciliação, retorno bancário e divergências.
export function chargeRows(state,now=Date.now(),bank=analyzeBank(state,now)){
 const sales=new Map((state.pdvSales||[]).map(s=>[s.id,s]));
 const groups=new Map();for(const c of state.pdvCharges||[]){const g=c.requestId||c.id;groups.set(g,(groups.get(g)||0)+1);}
 return (state.pdvCharges||[]).map(c=>{
  const status=pdvChargeStatus(c,now),recon=pdvReconciliationStatus(state,c),b=bank.charges.get(c.id)||{rows:[],issues:[]},sale=c.saleId&&sales.get(c.saleId);
  const fin=sale?pdvSaleFinance(state,sale):null;
  // Sem fonte bancária ligada (ou com comprovante anexado), a falta de retorno do banco não é divergência.
 const noBank=!(state.bankFeed||[]).length;
 const issues=[...b.issues.filter(i=>i.severity!=='info'&&!(i.code==='sem_recebimento'&&(noBank||c.proof)))];
  if(recon==='Divergente')issues.push({code:'extrato',label:'Extrato divergente',severity:'danger'});
  if(fin&&fin.refunded>0&&!issues.some(i=>i.code.startsWith('estorno')))issues.push({code:'estorno_sistema',label:fin.status==='Estornado'?'Estornado':'Estorno parcial',severity:'warning'});
  const approved=status==='Aprovado';
  return {charge:c,status,recon,bank:b,issues,info:b.issues.filter(i=>i.severity==='info'),sale,fin,attempts:groups.get(c.requestId||c.id)||1,
   approvedAmount:approved?Number(c.amount||0):0,received:fin?fin.received:approved?Number(c.received||0):0,pending:pdvChargeOpen(c,now)?Number(c.amount||0):0,expired:status==='Expirado',divergent:issues.some(i=>i.severity==='danger'||i.severity==='warning')};
 });
}
export function chargeTotals(rows){
 const s=f=>brl(rows.reduce((t,r)=>t+cents(f(r)),0));
 return {count:rows.length,charged:s(r=>r.charge.amount),approved:s(r=>r.approvedAmount),received:s(r=>r.received),pending:s(r=>r.pending),open:rows.filter(r=>r.pending>0).length,expired:rows.filter(r=>r.expired).length,divergent:rows.filter(r=>r.divergent).length,unreconciled:s(r=>r.status==='Aprovado'&&r.recon!=='Conciliado'?r.charge.received||0:0)};
}
export function filterChargeRows(rows,f={},now=Date.now()){
 const q=norm(f.q||'').trim();
 return rows.filter(r=>{const c=r.charge;
  if(!inFilter(c,f))return false;
  if(f.pay&&payGroup(c.pay)!==f.pay)return false;
  if(f.status&&f.status!=='Todas'){
   if(f.status==='Abertas'&&!r.pending)return false;
   if(f.status==='Divergentes'&&!r.divergent)return false;
   if(f.status==='A conferir'&&r.recon!=='A conferir')return false;
   if(f.status==='Conciliado'&&r.recon!=='Conciliado')return false;
   if(f.status==='Sem retorno bancário'&&!r.issues.some(i=>i.code==='sem_recebimento'))return false;
   if(['Aguardando','Processando','Em análise','Aprovado','Recusado','Cancelado','Expirado'].includes(f.status)&&r.status!==f.status)return false;
  }
  if(q&&!norm([c.code,c.previousCode,c.saleCode,c.buyer,c.payerName,c.operator,c.sellerName,c.paymentReference,c.bankTxId,c.point,...(c.items||[]).map(i=>i.name),...r.bank.rows].join(' ')).includes(q))return false;
  return true;
 });
}

// Painel por cobrador: valores, contagens, turnos, pontos, conciliação e diferenças de fechamento.
export function collectorReport(state,f={},now=Date.now()){
 const bank=analyzeBank(state,now),rows=chargeRows(state,now,bank);
 const sales=(state.pdvSales||[]).filter(s=>inFilter(s,f)).map(s=>pdvSaleFinance(state,s));
 const shifts=(state.pdvShifts||[]).map(s=>({...s,cobradorId:s.actorId,createdAt:s.openedAt})).filter(s=>inFilter(s,f));
 const closings=(state.pdvClosings||[]).filter(c=>inFilter({...c,createdAt:c.openedAt||c.at,eventId:(state.pdvShifts||[]).find(s=>s.id===c.shiftId)?.eventId||''},f));
 const charges=filterChargeRows(rows,f,now);
 const people=new Map();
 const get=(key,name)=>{let p=people.get(key);if(!p){p={id:key,name,charged:0,chargeCount:0,approved:0,pendingCount:0,pendingAmount:0,refused:0,cancelled:0,expired:0,byPay:Object.fromEntries(PAY_GROUPS.map(([k])=>[k,0])),directSales:0,fee:0,refunded:0,received:0,salesCount:0,shifts:0,openShifts:0,points:new Set(),unreconciled:0,divergences:0,closingDiff:0,closings:0,pendingReviews:0,history:[]};people.set(key,p);}if(name&&p.name==='Não identificado')p.name=name;return p;};
 for(const r of charges){const c=r.charge,p=get(collectorKey(c),c.operator);
  p.charged+=cents(c.amount);p.chargeCount++;p.points.add(c.point||'Caixa geral');
  if(r.status==='Aprovado')p.approved++;if(r.pending){p.pendingCount++;p.pendingAmount+=cents(c.amount);}
  if(r.status==='Recusado')p.refused++;if(r.status==='Cancelado')p.cancelled++;if(r.expired)p.expired++;
  if(r.status==='Aprovado'&&r.recon!=='Conciliado')p.unreconciled+=cents(c.received);
  if(r.divergent)p.divergences++;
  p.history.push({at:c.createdAt,type:'Cobrança',ref:c.code,detail:c.pay+' · '+c.buyer,amount:Number(c.amount||0),status:r.status,issues:r.issues});
 }
 for(const s of sales){const p=get(collectorKey(s),s.operator);
  p.salesCount++;p.points.add(s.point||'Caixa geral');
  p.byPay[payGroup(s.pay)]=(p.byPay[payGroup(s.pay)]||0)+cents(s.received);p.fee+=cents(s.receivedFee);p.refunded+=cents(s.refunded);p.received+=cents(s.received);
  if(!s.chargeId){p.charged+=cents(s.total);p.chargeCount++;p.directSales++;p.history.push({at:s.createdAt,type:'Venda direta',ref:'#'+s.code,detail:s.pay+' · '+s.buyer,amount:Number(s.total||0),status:s.status});}
 }
 for(const s of shifts){const p=get(collectorKey(s),s.operator);p.shifts++;if(s.status==='Aberto')p.openShifts++;p.points.add(s.point);p.history.push({at:s.openedAt,type:'Turno',ref:s.point,detail:(s.eventName||'Operação geral')+' · fundo '+Number(s.openingCash||0).toFixed(2),amount:Number(s.openingCash||0),status:s.status});}
 for(const c of closings){const p=get(collectorKey(c),c.operator);p.closings++;const d=cents(c.cashDiff)+cents(c.pixDiff)+cents(c.cardDiff);p.closingDiff+=d;if(c.reviewStatus!=='Conferido')p.pendingReviews++;p.history.push({at:c.at,type:'Fechamento',ref:c.point||'Caixa geral',detail:'Diferença '+brl(d).toFixed(2)+' · '+(c.reviewStatus||'A conferir'),amount:brl(d),status:c.reviewStatus||'A conferir'});}
 const list=[...people.values()].map(p=>({...p,charged:brl(p.charged),pendingAmount:brl(p.pendingAmount),byPay:Object.fromEntries(Object.entries(p.byPay).map(([k,v])=>[k,brl(v)])),fee:brl(p.fee),refunded:brl(p.refunded),received:brl(p.received),unreconciled:brl(p.unreconciled),closingDiff:brl(p.closingDiff),points:[...p.points].sort(),history:p.history.sort((a,b)=>String(b.at).localeCompare(String(a.at)))})).sort((a,b)=>b.charged-a.charged||b.received-a.received||a.name.localeCompare(b.name,'pt-BR'));
 const total=k=>brl(list.reduce((s,p)=>s+cents(p[k]),0));
 return {list,totals:{charged:total('charged'),received:total('received'),fee:total('fee'),refunded:total('refunded'),pendingAmount:total('pendingAmount'),unreconciled:total('unreconciled'),closingDiff:total('closingDiff'),chargeCount:list.reduce((s,p)=>s+p.chargeCount,0),divergences:list.reduce((s,p)=>s+p.divergences,0)},bank};
}
