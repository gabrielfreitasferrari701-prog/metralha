/* Operações verificáveis do protótipo, sem serviços bancários. */
import {txDate,txKind,accById,accOfTx,postTx,round2} from './members-core.js';
import {parseDate,todayIso,uid} from './ui.js';
const signed=r=>r.kind==='in'?Math.abs(Number(r.amount)):-Math.abs(Number(r.amount));
const cents=v=>Math.round(Number(v)*100);
const stamp=(state)=>({at:new Date().toISOString(),by:state.user?.name||'Diretoria'});
export const validFinDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d||''))&&!!parseDate(d);
const reconciled=(state,t,exclude)=> (state.reconciliations||[]).some(r=>r!==exclude&&r.status==='Conciliado'&&!r.confirmOnly&&r.txId===t.id);
export function reconcileCandidates(state,r){
 const date=parseDate(txDate(r));if(!date||!Number.isFinite(Number(r.amount)))return [];
 const matchOrigin=String(r.ref||'').replace(/^sale:/,'');
 return (state.transactions||[]).filter(t=>{
  if(t.origin==='conciliacao:'+r.id)return true;
  if(r.confirmOnly&&matchOrigin&&t.origin===matchOrigin)return true;
  return accOfTx(state,t)?.id===r.accountId&&txKind(t)===r.kind&&(r.kind!=='transfer'||t.toAccountId===r.toAccountId)&&cents(t.amount)===cents(signed(r))&&Math.abs((parseDate(txDate(t))||new Date(0))-date)<=3*86400000;
 }).sort((a,b)=>Number(b.origin===matchOrigin)-Number(a.origin===matchOrigin)||txDate(b).localeCompare(txDate(a)));
}
export function reconcileIssue(state,r){
 if(!r||r.status!=='Pendente')return 'Movimento não está pendente.';
 if(!validFinDate(txDate(r))||!String(r.desc||'').trim()||!Number.isFinite(Number(r.amount))||Math.abs(cents(r.amount))<1||!['in','out','transfer'].includes(r.kind))return 'Revise data, descrição, tipo e valor.';
 const a=accById(state,r.accountId);if(!a||a.active===false)return 'Selecione uma conta ativa.';
 if(r.kind==='transfer'&&(!accById(state,r.toAccountId)||accById(state,r.toAccountId).active===false||r.toAccountId===r.accountId))return 'Selecione outra conta de destino ativa.';
 return '';
}
export function resolveReconciliation(state,r,{mode,txId='',reason=''}={}){
 const issue=reconcileIssue(state,r);if(issue)throw Error(issue);
 const candidates=reconcileCandidates(state,r),existing=(state.transactions||[]).find(t=>t.origin==='conciliacao:'+r.id);
 let t,action;
 if(mode==='link'){
  t=candidates.find(t=>t.id===txId);
  if(!t)throw Error('Selecione um lançamento compatível.');
  if(cents(t.amount)!==cents(signed(r))||accOfTx(state,t)?.id!==r.accountId||txKind(t)!==r.kind||r.kind==='transfer'&&t.toAccountId!==r.toAccountId)throw Error('Valor, tipo ou conta divergem. Revise antes de conciliar.');
  if(reconciled(state,t,r)&&!r.confirmOnly)throw Error('Lançamento já conciliado com outro movimento.');
  action='Vinculado sem alterar saldo';
 }else if(mode==='new'){
  if(r.confirmOnly)throw Error('Venda já contabilizada: vincule ao lançamento existente.');
  if(existing){if(cents(existing.amount)!==cents(signed(r))||accOfTx(state,existing)?.id!==r.accountId||txKind(existing)!==r.kind||r.kind==='transfer'&&existing.toAccountId!==r.toAccountId)throw Error('Lançamento anterior divergente. Confira no extrato.');t=existing;action='Lançamento existente recuperado';}
  else{
   if(candidates.length&&!String(reason).trim())throw Error('Há lançamento semelhante. Vincule ou justifique o registro separado.');
   t=postTx(state,{date:txDate(r),desc:r.desc,category:r.category,accountId:r.accountId,toAccountId:r.kind==='transfer'?r.toAccountId:'',amount:r.amount,kind:r.kind,origin:'conciliacao:'+r.id,attachment:r.proof||''});
   action='Novo lançamento';
  }
 }else throw Error('Escolha como conciliar.');
 r.status='Conciliado';r.approved=true;r.txId=t.id;r.confirmedAt=new Date().toISOString();r.confirmedBy=state.user?.name||'Diretoria';r.resolution=action;r.resolutionReason=String(reason).trim();
 (r.history||=[]).unshift({...stamp(state),text:action});
 if(!r.confirmOnly&&mode==='link')for(const q of state.reconciliations||[]){if(q!==r&&q.confirmOnly&&q.status==='Pendente'&&q.ref==='sale:'+t.origin&&q.accountId===accOfTx(state,t)?.id&&cents(q.amount)===cents(t.amount)){q.status='Conciliado';q.txId=t.id;q.resolution='Conferido por movimento vinculado';q.confirmedAt=r.confirmedAt;q.confirmedBy=r.confirmedBy;(q.history||=[]).unshift({...stamp(state),text:q.resolution});}}
 return t;
}
export function ignoreReconciliation(state,r,reason){
 if(r.status!=='Pendente'||!String(reason||'').trim())throw Error('Informe o motivo para ignorar.');
 r.status='Ignorado';r.resolution='Ignorado';r.resolutionReason=String(reason).trim();(r.history||=[]).unshift({...stamp(state),text:'Ignorado: '+r.resolutionReason});
}
export function monthClosing(state,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mês inválido.');
 const txs=(state.transactions||[]).filter(t=>txDate(t).slice(0,7)===month);
 const entries=txs.map(t=>({id:t.id,date:txDate(t),desc:t.desc||'',kind:txKind(t),cents:cents(t.amount),accountId:accOfTx(state,t)?.id||'',toAccountId:t.toAccountId||'',category:t.category||'',center:t.center||'Geral',origin:t.origin||''})).sort((a,b)=>String(a.id).localeCompare(String(b.id))||JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const total=k=>round2(entries.filter(t=>t.kind===k).reduce((s,t)=>s+Math.abs(t.cents),0)/100);
 const pending=(state.reconciliations||[]).filter(r=>r.status==='Pendente'&&txDate(r).slice(0,7)===month);
 const exceptions=entries.filter(t=>!Number.isFinite(t.cents)||!t.accountId||t.kind==='transfer'&&(!t.toAccountId||t.accountId===t.toAccountId));
 return {month,entries,signature:JSON.stringify(entries),count:entries.length,income:total('in'),expense:total('out'),transfers:total('transfer'),pending:pending.length,exceptions:exceptions.length};
}
export function saveMonthClosing(state,month,note=''){
 const snapshot=monthClosing(state,month);const prior=state.finClosings?.[month];
 const record={...snapshot,...stamp(state),note:String(note).trim(),version:(prior?.version||0)+1,previous:prior?[{at:prior.at,by:prior.by,note:prior.note||'',signature:prior.signature,count:prior.count,income:prior.income,expense:prior.expense,transfers:prior.transfers,version:prior.version||1},...(prior.previous||[])].slice(0,12):[]};
 (state.finClosings||={})[month]=record;return record;
}
export function closingChanges(state,month){
 const now=monthClosing(state,month),prior=state.finClosings?.[month];if(!prior?.entries)return {now,prior,changed:!!prior,added:[],removed:[],edited:[]};
 const old=new Map(prior.entries.map(t=>[t.id,t])),current=new Map(now.entries.map(t=>[t.id,t]));
 return {now,prior,changed:now.signature!==prior.signature,added:now.entries.filter(t=>!old.has(t.id)),removed:prior.entries.filter(t=>!current.has(t.id)),edited:now.entries.filter(t=>old.has(t.id)&&JSON.stringify(t)!==JSON.stringify(old.get(t.id)))};
}
export function refundTransition(state,r,action,{reason='',accountId='',date=todayIso(),proof=''}={}){
 if(!r)throw Error('Pedido indisponível.');
 const log=text=>(r.history||=[]).unshift({...stamp(state),text});
 if(action==='approve'){
  if(r.status!=='Pendente'||!Number.isFinite(Number(r.amount))||cents(r.amount)<1)throw Error('Pedido não pode ser aprovado.');
  if(!r.attachment&&!String(reason).trim())throw Error('Sem nota: informe uma justificativa.');
  r.status='Aprovado';r.approvedBy=state.user?.name||'Diretoria';r.approvedAt=new Date().toISOString();r.approvalReason=String(reason).trim();log('Aprovado'+(reason?': '+reason:''));return;
 }
 if(action==='reject'||action==='cancel'){
  if(r.status!=='Pendente'||!String(reason).trim())throw Error('Pedido não pode ser alterado; informe o motivo.');
  r.status=action==='reject'?'Recusado':'Cancelado';r.reason=String(reason).trim();log(r.status+': '+r.reason);return;
 }
 if(action==='pay'){
  const a=accById(state,accountId);if(r.status!=='Aprovado'||!a||a.active===false||!validFinDate(date)||date>todayIso()||!Number.isFinite(Number(r.amount))||cents(r.amount)<1)throw Error('Revise o pedido, data, conta e valor.');
  const origin='reembolso:'+r.id;const existing=(state.transactions||[]).find(t=>t.origin===origin);
  if(existing&&(cents(existing.amount)!==-cents(r.amount)||existing.accountId!==accountId))throw Error('Já há uma baixa divergente no extrato. Confira antes de continuar.');
  const t=existing||postTx(state,{date,desc:'Reembolso — '+r.requester+': '+r.desc,category:'Reembolsos',accountId,amount:r.amount,kind:'out',attachment:proof||'',origin,notes:'Baixa demonstrativa'});
  r.status='Pago';r.paidAt=txDate(t);r.paidFromId=t.accountId;r.paidTxId=t.id;r.paymentProof=proof||t.attachment||'';log('Baixa registrada no extrato');return t;
 }
 throw Error('Ação inválida.');
}

/* Centros e prestação de contas usam o extrato como única fonte de caixa. */
const amountCents=v=>Number.isFinite(Number(v))?Math.round(Number(v)*100):0;
const money=n=>n/100;
const obRemaining=o=>Math.max(0,amountCents(o.amount)-(o.payments||[]).reduce((n,p)=>n+amountCents(p.amount),0));
export function departmentFinance(state,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mês inválido.');
 const txs=(state.transactions||[]).filter(t=>txDate(t).slice(0,7)===month);
 const obligations=(state.finObligations||[]).filter(o=>!o.cancelled&&validFinDate(o.due)&&o.due.slice(0,7)===month&&obRemaining(o)>0);
 const budgets=state.finBudgets?.[month]||{};
 const names=[...new Set(['Geral',...Object.keys(state.rolePerms||{}).filter(x=>x!=='Membro'),...(state.finCenters||[]),...Object.keys(budgets),...txs.map(t=>t.center||'Geral'),...obligations.map(o=>o.center||'Geral')])];
 const rows=names.map(center=>{
  const entries=txs.filter(t=>(t.center||'Geral')===center),open=obligations.filter(t=>(t.center||'Geral')===center);
  const income=entries.filter(t=>txKind(t)==='in').reduce((n,t)=>n+Math.abs(amountCents(t.amount)),0),expense=entries.filter(t=>txKind(t)==='out').reduce((n,t)=>n+Math.abs(amountCents(t.amount)),0);
  const payable=open.filter(o=>o.kind==='out').reduce((n,o)=>n+obRemaining(o),0),unapproved=open.filter(o=>o.kind==='out'&&!o.approved).reduce((n,o)=>n+obRemaining(o),0),receivable=open.filter(o=>o.kind==='in').reduce((n,o)=>n+obRemaining(o),0);
  const hasBudget=Object.prototype.hasOwnProperty.call(budgets,center),budget=hasBudget?amountCents(budgets[center]):null;
  return {center,budget:budget===null?null:money(budget),income:money(income),expense:money(expense),net:money(income-expense),payable:money(payable),unapproved:money(unapproved),receivable:money(receivable),available:budget===null?null:money(budget-expense-payable),count:entries.filter(t=>txKind(t)!=='transfer').length};
 });
 const totals=Object.fromEntries(['income','expense','net','payable','unapproved','receivable','count'].map(k=>[k,k==='count'?rows.reduce((n,r)=>n+r[k],0):money(rows.reduce((n,r)=>n+amountCents(r[k]),0))]));
 return {month,rows,totals,undated:(state.finObligations||[]).filter(o=>!o.cancelled&&obRemaining(o)>0&&!validFinDate(o.due)).length};
}
export function transparencyReport(state,month,source='current'){
 const now=monthClosing(state,month),saved=state.finClosings?.[month];
 const useSaved=source==='closed'&&Array.isArray(saved?.entries);
 const entries=useSaved?saved.entries:now.entries;
 const aggregate=(field)=>{
  const map=new Map();
  for(const t of entries){if(!['in','out'].includes(t.kind)||!Number.isFinite(t.cents))continue;const key=String(t[field]||'Geral');const row=map.get(key)||{name:key,income:0,expense:0};row[t.kind==='in'?'income':'expense']+=Math.abs(t.cents);map.set(key,row);}
  return [...map.values()].map(r=>({name:r.name,income:money(r.income),expense:money(r.expense),net:money(r.income-r.expense)})).sort((a,b)=>b.expense+b.income-a.expense-a.income||a.name.localeCompare(b.name));
 };
 const categories=aggregate('category'),centers=aggregate('center');
 const income=money(categories.reduce((n,r)=>n+amountCents(r.income),0)),expense=money(categories.reduce((n,r)=>n+amountCents(r.expense),0));
 // No account identifiers, individual descriptions, proof files, names or notes in returned rows.
 return {month,source:useSaved?'closed':'current',version:useSaved?saved.version:null,hasClosing:Array.isArray(saved?.entries),changed:!!saved&&closingChanges(state,month).changed,generatedAt:useSaved?saved.at:null,income,expense,net:round2(income-expense),count:entries.filter(t=>t.kind!=='transfer').length,categories,centers};
}
export function partnershipSources(state,today=todayIso()){
 const db=state.institution||{},obs=state.finObligations||[];
 const contracts=(db.contracts||[]).map(c=>{
  const sponsor=(db.sponsors||[]).find(s=>s.id===c.sponsorId);
  return {type:'contract',id:c.id,title:c.name,party:sponsor?.name||c.counterparty||'',department:c.department||'Geral',status:c.status,due:c.end||'',reference:Number.isFinite(Number(c.value))&&Number(c.value)>0?round2(c.value):null,detail:sponsor?'Patrocínio':'Contrato',eligible:c.status==='Vigente'};
 });
 const purchases=(state.purchaseOrders||[]).map(p=>{
  const supplier=(state.suppliers||[]).find(s=>s.id===p.supplierId);
  const complete=p.items?.length&&p.items.every(i=>i.cost!==null&&i.cost!==undefined&&i.cost!==''&&Number.isFinite(Number(i.cost))&&Number(i.cost)>=0&&Number.isFinite(Number(i.qty))&&Number(i.qty)>0);
  return {type:'purchase',id:p.id,title:'Pedido '+(p.code||p.id),party:supplier?.name||p.supplierName||'',department:'Produtos',status:p.status,due:p.due||p.expectedAt||'',reference:complete?money(p.items.reduce((n,i)=>n+amountCents(Number(i.cost)*Number(i.qty)),0)):null,detail:'Fornecedor',eligible:!['Cancelado','Rascunho'].includes(p.status)};
 });
 return [...contracts,...purchases].map(x=>{
  const linked=obs.filter(o=>!o.cancelled&&o.sourceLink?.type===x.type&&o.sourceLink?.id===x.id);
  const allocated=money(linked.reduce((n,o)=>n+amountCents(o.amount),0)),paid=money(linked.reduce((n,o)=>n+(o.payments||[]).reduce((z,p)=>z+amountCents(p.amount),0),0));
  return {...x,linked,allocated,paid,open:money(linked.reduce((n,o)=>n+obRemaining(o),0)),available:x.reference===null?null:round2(x.reference-allocated),renewal:x.type==='contract'&&x.eligible&&validFinDate(x.due)&&x.due<today?'Vencido':x.type==='contract'&&x.eligible&&validFinDate(x.due)&&parseDate(x.due)-parseDate(today)<=30*86400000?'Vence em 30 dias':''};
 });
}
export function linkPartnershipCommitment(state,type,id,data){
 const src=partnershipSources(state).find(x=>x.type===type&&x.id===id);
 if(!src||!src.eligible)throw Error('Origem indisponível para novos vínculos.');
 const current=(state.finObligations||[]).find(o=>o.id===data.existingId);
 if(data.existingId&&(!current||current.cancelled||current.sourceLink))throw Error('Compromisso já vinculado, cancelado ou inexistente.');
 const kind=current?.kind||data.kind,amount=amountCents(current?.amount??data.amount),due=current?.due||data.due;
 const party=String(current?.party||data.party||src.party||'').trim(),title=String(current?.title||data.title||src.title||'').trim();
 if(!['in','out'].includes(kind)||type==='purchase'&&kind!=='out'||!validFinDate(due)||amount<1||!party||!title)throw Error('Revise tipo, valor, vencimento e contraparte.');
 if(src.linked.some(o=>o.kind!==kind))throw Error('O tipo deve ser consistente com os vínculos já cadastrados.');
 if(src.available!==null&&amount>amountCents(src.available))throw Error('Valor excede a referência ainda não vinculada.');
 if(!current&&(state.finObligations||[]).some(o=>!o.cancelled&&o.kind===kind&&amountCents(o.amount)===amount&&o.due===due&&String(o.party||'').trim().toLowerCase()===party.toLowerCase()))throw Error('Já existe compromisso semelhante. Use o vínculo de um registro existente.');
 const sourceLink={type,id,title:src.title},h={...stamp(state),text:'Vinculado à origem: '+src.title};
 if(current){current.sourceLink=sourceLink;(current.history||=[]).unshift(h);return current;}
 const o={id:uid('ob'),title,party,kind,amount:money(amount),due,center:data.center||src.department||'Geral',category:data.category||'Outros',notes:String(data.notes||''),sourceLink,approved:kind==='in',payments:[],createdAt:new Date().toISOString(),history:[h]};
 (state.finObligations||=[]).push(o);return o;
}
