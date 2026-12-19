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
