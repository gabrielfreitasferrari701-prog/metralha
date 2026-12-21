import {parseDelimited} from './sheet-core.js';
import {parseDate,todayIso} from './ui.js';
import {recordSalePayment} from './sales-extras.js';
const cents=v=>Math.round(Number(v)*100);
const norm=v=>String(v??'').trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function amount(raw){
 const s=String(raw??'').replace(/^\s*R\$\s*/,'').trim();
 if(!s)return null;
 // Never silently turn malformed monetary values into zero.
 const normalized=/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(s)?s.replace(/\./g,'').replace(',','.'): /^\d+(?:[,.]\d{1,2})?$/.test(s)?s.replace(',','.'):null;
 return normalized===null?NaN:Number(normalized);
}
export function validPagBankCredit(row){
 return row?.status==='PAID'&&String(row.external_id||'').trim()&&parseDate(row.occurred_at)&&[row.gross_amount,row.fee_amount,row.net_amount].every(v=>v!==null&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0)&&cents(row.gross_amount)>0&&cents(row.net_amount)>0&&cents(row.gross_amount)===cents(row.net_amount)+cents(row.fee_amount);
}
export function parsePagBankCsv(text){
 const input=parseDelimited(text).filter(row=>row.some(c=>String(c).trim())),rows=[],issues=[];
 if(!input.length)return {rows,issues:[{line:1,reason:'Arquivo vazio.'}]};
 const head=input[0].map(norm),col=(...names)=>head.findIndex(h=>names.includes(h));
 const idx={date:col('data','data da venda','data da transacao','data transacao','date','occurred_at'),gross:col('valor bruto','bruto','valor total','valor','gross','gross_amount','amount'),fee:col('taxa','taxas','valor da taxa','tarifa','fee','fee_amount'),net:col('valor liquido','liquido','valor a receber','net','net_amount'),status:col('status','situacao','status da transacao'),id:col('id da transacao','codigo da transacao','codigo','id','nsu','transacao','external_id'),method:col('forma de pagamento','meio de pagamento','modalidade','tipo de pagamento','pagamento','payment_method'),desc:col('descricao','item','produto','referencia','description'),buyer:col('cliente','comprador','pagador','nome','buyer_name')};
 for(const k of ['date','gross','status','id'])if(idx[k]<0)issues.push({line:1,reason:'Coluna obrigatória ausente: '+({date:'Data',gross:'Valor bruto',status:'Status',id:'ID/NSU'}[k])});
 if(issues.length)return {rows,issues};
 const seen=new Map();
 for(let i=1;i<input.length;i++){
  const fields=input[i],v=k=>String(fields[idx[k]]??'').trim(),fail=reason=>issues.push({line:i+1,reason});
  if(fields.length!==head.length){fail('Número de colunas diferente do cabeçalho.');continue;}
  const id=v('id'),date=parseDate(v('date')),gross=amount(v('gross')),fee=amount(v('fee')),net=amount(v('net')),st=norm(v('status'));
  const status=/^(pag[oa]|paid|aprovad[oa]|concluid[oa]|confirmad[oa]|liquidad[oa])$/.test(st)?'PAID':/^(pendente|aguardando|waiting|processando|em analise)$/.test(st)?'WAITING':/^(recusad[oa]|cancelad[oa]|estornad[oa]|declined|canceled|cancelled|refunded)$/.test(st)?'CLOSED':'';
  if(!id||!date||!/^\d{2}\/\d{2}\/\d{4}|^\d{4}-\d{2}-\d{2}/.test(v('date'))||!Number.isFinite(gross)||gross<=0||!status){fail('ID, data, valor bruto ou situação inválidos.');continue;}
  if((fee!==null&&!Number.isFinite(fee))||(net!==null&&!Number.isFinite(net))){fail('Taxa ou líquido inválido.');continue;}
  let f=fee,n=net;
  if(status==='PAID'){
   if(f===null&&n===null){fail('Pagamento exige taxa ou valor líquido informado na fonte.');continue;}
   if(f===null)f=(cents(gross)-cents(n))/100;if(n===null)n=(cents(gross)-cents(f))/100;
   if(f<0||n<=0||cents(gross)!==cents(f)+cents(n)){fail('Bruto, taxa e líquido não conferem.');continue;}
  }
  const pay=v('method')||'Não informado',row={id:'csv-'+id,external_id:id,source:'csv',demo:true,terminal_name:'Moderninha PagBank (CSV de teste)',description:v('desc')||'Venda PagBank ('+pay+')',payment_method:pay,gross_amount:gross,fee_amount:f,net_amount:n,status,buyer_name:v('buyer'),buyer_phone:'',nsu:id,occurred_at:todayIso(date)+'T12:00:00',reconciled:false,sourceLine:i+1};
  if(seen.has(id)){const prev=seen.get(id);fail('ID repetido no arquivo: '+id);prev.conflict=true;continue;}
  seen.set(id,row);rows.push(row);
 }
 return {rows:rows.filter(r=>!r.conflict),issues};
}
export function postPagBankDemoRow(state,row){
 if(!validPagBankCredit(row))throw Error('Recebimento inválido ou não aprovado.');
 const next=structuredClone(state),stored=(next.pagbankImported||[]).find(r=>r.external_id===row.external_id);
 if(stored?.reconciled||row.reconciled)throw Error('Recebimento já lançado.');
 const origin='pb:'+row.external_id,existing=(next.transactions||[]).find(t=>t.origin===origin);
 if(existing)throw Error('Já existe lançamento com este identificador. Confira antes de lançar.');
 const accountId=next.storeConfig?.receivingAccountId||'acc-1',account=(next.accounts||[]).find(a=>a.id===accountId&&a.active!==false);
 if(!account)throw Error('Conta de recebimento indisponível.');
 const event=row.event_id&&(next.events||[]).find(e=>e.id===row.event_id&&!e.cancelled);
 if(row.event_id&&!event)throw Error('Evento indisponível.');
 const tx=recordSalePayment(next,{pay:row.payment_method,amount:Number(row.net_amount),desc:'PagBank — '+row.description,category:event?'Eventos':'Outras receitas',origin,accountId,date:todayIso(parseDate(row.occurred_at)),notes:row.demo?'Importação CSV de demonstração':''});
 if(event)(event.transactions||=[]).unshift({id:'pb-event-'+row.external_id,origin,date:tx.date,desc:tx.desc,category:'Bar / Bebidas',kind:'in',accountId,amount:tx.amount,attachment:''});
 const updated={...row,reconciled:true,event_id:event?.id||'',txId:tx.id};
 if(stored)Object.assign(stored,updated);else(next.pagbankImported||=[]).unshift(updated);
 return {next,row:updated,tx};
}
