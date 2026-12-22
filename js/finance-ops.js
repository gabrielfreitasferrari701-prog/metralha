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
/* Um recebimento de parcelamento único se divide entre centros; os demais têm um centro só. */
const centerParts=t=>Array.isArray(t.centerSplit)&&t.centerSplit.length?t.centerSplit.map(x=>({center:x.center||'Geral',amount:x.cents/100})):[{center:t.center||'Geral',amount:t.amount}];
export function departmentFinance(state,month){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mês inválido.');
 const txs=(state.transactions||[]).filter(t=>txDate(t).slice(0,7)===month);
 const obligations=(state.finObligations||[]).filter(o=>!o.cancelled&&validFinDate(o.due)&&o.due.slice(0,7)===month&&obRemaining(o)>0);
 const budgets=state.finBudgets?.[month]||{};
 const names=[...new Set(['Geral',...Object.keys(state.rolePerms||{}).filter(x=>x!=='Membro'),...(state.finCenters||[]),...Object.keys(budgets),...txs.flatMap(t=>centerParts(t).map(x=>x.center)),...obligations.map(o=>o.center||'Geral')])];
 const rows=names.map(center=>{
  const entries=txs.flatMap(t=>centerParts(t).filter(x=>x.center===center).map(x=>({...t,amount:x.amount}))),open=obligations.filter(t=>(t.center||'Geral')===center);
  const income=entries.filter(t=>txKind(t)==='in').reduce((n,t)=>n+Math.abs(amountCents(t.amount)),0),expense=entries.filter(t=>txKind(t)==='out').reduce((n,t)=>n+Math.abs(amountCents(t.amount)),0);
  const payable=open.filter(o=>o.kind==='out').reduce((n,o)=>n+obRemaining(o),0),unapproved=open.filter(o=>o.kind==='out'&&!o.approved).reduce((n,o)=>n+obRemaining(o),0),receivable=open.filter(o=>o.kind==='in').reduce((n,o)=>n+obRemaining(o),0);
  const hasBudget=Object.hasOwn(budgets,center)&&budgets[center]!==null&&String(budgets[center]).trim()!==''&&Number.isFinite(Number(budgets[center]))&&Number(budgets[center])>=0,budget=hasBudget?amountCents(budgets[center]):null;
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
  return {type:'purchase',id:p.id,title:'Pedido '+(p.code||p.id),party:supplier?.name||p.supplierName||'',department:'Produtos',status:p.status,due:p.due||p.expectedAt||'',reference:complete?money(p.items.reduce((n,i)=>n+amountCents(Number(i.cost)*Number(i.qty)),0)+amountCents(Number(p.freightCost)||0)):null,detail:'Fornecedor',eligible:!['Cancelado','Rascunho'].includes(p.status)};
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

/* Fases 32–34 — cálculos sem efeitos colaterais. */
export function budgetOverview(state,month){
 const d=departmentFinance(state,month),defined=d.rows.filter(r=>r.budget!==null);
 const total=k=>money(defined.reduce((s,r)=>s+amountCents(r[k]),0));
 return {...d,definedCount:defined.length,budgetTotal:defined.length?total('budget'):null,
  availableTotal:defined.length?total('available'):null,
  unbudgetedExpense:money(d.rows.filter(r=>r.budget===null).reduce((s,r)=>s+amountCents(r.expense),0)),
  unbudgetedPayable:money(d.rows.filter(r=>r.budget===null).reduce((s,r)=>s+amountCents(r.payable),0))};
}
export const CASH_SCENARIOS={
 base:{label:'Base',receive:100,overdue:100,review:100,expense:100},
 prudente:{label:'Prudente',receive:70,overdue:0,review:0,expense:100},
 estresse:{label:'Estresse',receive:50,overdue:0,review:0,expense:110}
};
const offsetDate=(today,n)=>{const d=parseDate(today);d.setDate(d.getDate()+n);return todayIso(d);};
export function cashProjection(state,rows,{today=todayIso(),days=30,scenario='base'}={}){
 if(!validFinDate(today)||![30,60,90,180].includes(days)||!Object.hasOwn(CASH_SCENARIOS,scenario))throw Error('Parâmetros inválidos de projeção.');
 const rule=CASH_SCENARIOS[scenario],until=offsetDate(today,days),seen=new Set(),scheduled=[],undated={in:0,out:0};
 for(const r of rows||[]){
  const n=amountCents(r.amount);if(n<=0||!['in','out'].includes(r.kind)||!r.key||seen.has(r.key))continue;seen.add(r.key);
  if(!validFinDate(r.due)){undated[r.kind]+=n;continue;}
  if(r.due>until)continue;
  const pct=r.kind==='out'?rule.expense:r.review?rule.review:r.due<today?rule.overdue:rule.receive;
  scheduled.push({...r,day:r.due<today?today:r.due,nominal:n,projected:Math.round(n*pct/100)});
 }
 // Approved reimbursements have no scheduled day. Reserve them on day zero, excluding an already posted origin.
 const approved=(state.reimbursements||[]).filter(r=>r.status==='Aprovado'&&amountCents(r.amount)>0&&!(state.transactions||[]).some(t=>txKind(t)==='out'&&(t.id===r.paidTxId||t.origin==='reembolso:'+r.id)));
 const reimbSeen=new Set();for(const r of approved){if(!r.id||reimbSeen.has(r.id))continue;reimbSeen.add(r.id);const n=amountCents(r.amount);scheduled.push({key:'refund:'+r.id,title:'Reembolso aprovado',kind:'out',source:'Reembolso sem data (reserva)',day:today,nominal:n,projected:Math.round(n*rule.expense/100)});}
 const start=(state.accounts||[]).filter(a=>a.active!==false).reduce((s,a)=>s+amountCents(a.balance),0);
 const daily=new Map();for(const r of scheduled){const v=daily.get(r.day)||{in:0,out:0};v[r.kind]+=r.projected;daily.set(r.day,v);}
 let balance=start,min=start,minDate=today,negativeDate=start<0?today:null,prev=-1;
 const blocks=[],step=days===30?7:days===60?15:30;
 let incoming=0,outgoing=0;
 for(let i=0;i<=days;i++){
  const date=offsetDate(today,i),v=daily.get(date)||{in:0,out:0};
  balance+=v.in-v.out;incoming+=v.in;outgoing+=v.out;
  if(balance<min){min=balance;minDate=date;}if(balance<0&&!negativeDate)negativeDate=date;
  if(i===0||i===days||i%step===0){const prior=blocks.at(-1);blocks.push({from:offsetDate(today,prev+1),to:date,income:money(incoming)-(prior?.cumulativeIncome||0),expense:money(outgoing)-(prior?.cumulativeExpense||0),cumulativeIncome:money(incoming),cumulativeExpense:money(outgoing),balance:money(balance),flow:money(balance-start)});prev=i;}
 }
 for(const b of blocks){b.income=round2(b.income);b.expense=round2(b.expense);}
 const nominal=k=>money(scheduled.filter(r=>r.kind===k).reduce((s,r)=>s+r.nominal,0));
 return {today,until,days,scenario,rule,start:money(start),end:money(balance),min:money(min),minDate,negativeDate,income:money(incoming),expense:money(outgoing),net:money(incoming-outgoing),nominalIncome:nominal('in'),nominalExpense:nominal('out'),reimbursements:money(scheduled.filter(r=>String(r.key).startsWith('refund:')).reduce((s,r)=>s+r.nominal,0)),undatedIncome:money(undated.in),undatedExpense:money(undated.out),blocks};
}
const operationLabels=['Lojinha','Eventos','Viagens','Associação','Patrocínios','Esportes','PDV avulso','Outros / sem classificação'];
export function financialOperation(t){
 const o=String(t.origin||''),c=String(t.category||'').trim().toLowerCase();
 if(/^(shop:|shop-refund:)/.test(o))return 'Lojinha';
 if(/^(ev:|ev-refund:)/.test(o))return 'Eventos';
 if(o.startsWith('trip:'))return 'Viagens';
 if(o.startsWith('socio:'))return 'Associação';
 if(o.startsWith('pdv:'))return 'PDV avulso';
 const categories=({'lojinha':'Lojinha','vendas lojinha':'Lojinha','eventos':'Eventos','viagens':'Viagens','sócios':'Associação','associação':'Associação','patrocínios':'Patrocínios','esportes':'Esportes'});return Object.hasOwn(categories,c)?categories[c]:'Outros / sem classificação';
}
export function financialPerformance(state,month){
 const d=departmentFinance(state,month),map=new Map(operationLabels.map(name=>[name,{name,income:0,expense:0,count:0}]));
 for(const t of state.transactions||[]){
  const kind=txKind(t);if(txDate(t).slice(0,7)!==month||!['in','out'].includes(kind))continue;
  const r=map.get(financialOperation(t));r[kind==='in'?'income':'expense']+=Math.abs(amountCents(t.amount));r.count++;
 }
 const operations=[...map.values()].map(r=>({...r,income:money(r.income),expense:money(r.expense),net:money(r.income-r.expense),margin:r.income?round2((r.income-r.expense)*100/r.income):null}));
 const goals=state.finGoals?.[month]||{},actual={income:d.totals.income,expense:d.totals.expense,net:d.totals.net};
 const metrics=['income','expense','net'].map(key=>{const target=Number.isFinite(goals[key])?goals[key]:null,value=actual[key];return {key,target,value,delta:target===null?null:round2(key==='expense'?target-value:value-target),met:target===null?null:key==='expense'?value<=target:value>=target};});
 return {month,operations,metrics,actual,margin:actual.income?round2(actual.net*100/actual.income):null};
}
export function saveFinancialGoals(state,month,values){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Mês inválido.');
 const record={};
 for(const key of ['income','expense','net']){
  const raw=values[key];if(raw===null||raw===undefined||String(raw).trim()==='')continue;
  const n=Number(raw);if(!Number.isFinite(n)||Math.abs(n)>999999999||key!=='net'&&n<0)throw Error('Informe metas válidas.');
  record[key]=round2(n);
 }
 (state.finGoals||={})[month]=record;return record;
}
