// Prototype: independent manual bank confirmation, not payment-provider verification.
import {esc,fmtBRL} from './store.js';
import {todayIso,fmtDate,readFileAsDataUrl,compressImage} from './ui.js';
import {txKind,txDate,accOfTx,postTx} from './members-core.js';
import {commitLocal} from './local-commit.js';
import {isStoredProof,sameProof} from './proofs.js';
import {uploadProofFile} from './supabase.js';
const cents=v=>Math.round(Number(v)*100);
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
export function receiptCandidates(state,origin,amount){
 return (state.transactions||[]).filter(t=>txKind(t)==='in'&&cents(t.amount)===cents(amount)&&!!accOfTx(state,t)&&!t.receiptReview&&(!t.origin||t.origin===origin||t.origin.startsWith('conciliacao:')));
}
export function confirmReceipt(state,{origin,amount,payer,proof='',desc,category},data) {
 const actual=String(data.payer||'').trim(),ref=String(data.ref||'').trim(),reason=String(data.reason||'').trim(),account=(state.accounts||[]).find(a=>a.id===data.accountId);
 if(!origin||!Number.isFinite(Number(amount))||cents(amount)<=0||!account||!actual||!ref||!data.confirmed)throw Error('Confira o crédito no banco e preencha pagador, conta e referência.');
 if(norm(actual)!==norm(payer)&&!reason)throw Error('Explique por que o pagador é diferente do titular.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||new Date(data.date+'T12:00:00Z').toISOString().slice(0,10)!==data.date||data.date>todayIso())throw Error('Informe a data real do crédito.');
 const txs=state.transactions||[];
 if(txs.some(t=>t.receiptReview?.origin===origin))throw Error('Já há uma baixa registrada para essa cobrança. Se foi parcial, conclua em Financeiro, A receber.');
 if(txs.some(t=>t.receiptReview&&(norm(t.receiptReview.ref)===norm(ref)||t.receiptReview.origin===origin||sameProof(t.attachment,proof))))throw Error('Esse pagamento ou comprovante já foi utilizado.');
 let tx;
 if(data.txId&&data.txId!=='new'){
  tx=receiptCandidates(state,origin,amount).find(t=>t.id===data.txId);
  if(!tx||accOfTx(state,tx)?.id!==account.id||txDate(tx)!==data.date)throw Error('O lançamento selecionado não corresponde à conta, data ou valor.');
  if(txs.some(t=>t!==tx&&t.origin===origin))throw Error('A cobrança já tem outro lançamento registrado.');
  tx.previousOrigin=tx.origin||'';tx.origin=origin;
 }else{
  if(txs.some(t=>t.origin===origin))throw Error('A cobrança já tem um lançamento. Vincule-o.');
  if(receiptCandidates(state,origin,amount).some(t=>accOfTx(state,t)?.id===account.id&&txDate(t)===data.date))throw Error('Existe entrada com o mesmo valor, conta e data. Confira e vincule antes de criar outro lançamento.');
  tx=postTx(state,{date:data.date,desc,category,accountId:account.id,amount,kind:'in',origin,attachment:proof});
 }
 if(proof)tx.attachment=proof;
 tx.receiptReview={origin,payer:actual,expectedPayer:payer,ref,reason,date:data.date,accountId:account.id,by:state.user?.name||'Diretoria',at:new Date().toISOString()};
 return tx;
}
export function openReceiptReview(ctx,info,apply,onDone=ctx.rerender){
 const {state,openModal,closeModal,toast,persist}=ctx;
 let candidates=receiptCandidates(state,info.origin,info.amount);
 let proof=info.proof||'';
 const legacy=typeof proof==='string'&&/^(?:data:(?:image\/(?:png|jpeg|webp|gif)|application\/pdf);base64,|https:\/\/)/i.test(proof);
 const proofHtml=isStoredProof(proof)||legacy?'<div class="proof-view proof-small" data-review-proof><p class="text-muted">Abrindo arquivo...</p></div>':'<p class="text-dim">Sem comprovante enviado. Confira pelo extrato bancário.</p>';
 const options=()=>`<option value="" disabled selected>Escolha uma entrada</option><option value="new">Novo lançamento (não consta no extrato interno)</option>${candidates.map(t=>`<option value="${esc(t.id)}">${esc(fmtDate(txDate(t))+' · '+accOfTx(state,t).name+' · '+t.desc+' · '+fmtBRL(t.amount))}</option>`).join('')}`;
 openModal('Conferir recebimento',`<form id="receiptReviewForm" class="review-form"><div class="review-block"><div class="card-title">Cobrança esperada</div><p><strong>${esc(info.payer)}</strong><br>${esc(info.desc)}<br><strong>${fmtBRL(info.amount)}</strong></p>${proofHtml}<label class="form-label" for="reviewProofFile">Anexar ou trocar comprovante (opcional)</label><input type="file" class="input" id="reviewProofFile" accept="image/jpeg,image/png,image/webp,application/pdf"></div><div class="review-block"><div class="card-title">Crédito identificado no banco</div><p class="text-muted">Comprovante não confirma pagamento. Compare o valor e a conta de entrada.</p>${info.partial?`<div class="form-group"><label class="form-label">Valor recebido (R$)</label><input class="input" type="number" name="value" step="0.01" min="0.01" max="${info.amount}" value="${info.amount}" required><small class="text-dim">Valor menor dá baixa parcial e mantém o saldo em aberto.</small></div>`:''}<div class="form-group"><label class="form-label">Lançamento no extrato</label><select class="select" name="txId" required>${options()}</select></div><div class="form-group"><label class="form-label">Conta que recebeu</label><select class="select" name="accountId" required><option value="">Selecione a conta</option>${state.accounts.filter(a=>a.active!==false).map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Data do crédito</label><input required type="date" class="input" name="date" max="${todayIso()}"></div><div class="form-group"><label class="form-label">Nome real do pagador</label><input required class="input" name="payer" placeholder="Como consta no banco"></div><div class="form-group"><label class="form-label">ID da transação / E2E</label><input required class="input" name="ref" placeholder="Referência bancária única"></div><div class="form-group"><label class="form-label">Justificativa se o pagador for diferente</label><textarea class="textarea" name="reason" rows="2"></textarea></div><label class="review-check"><input required type="checkbox" name="confirmed"> Conferi a entrada efetiva no extrato bancário.</label></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-success">Confirmar recebimento</button></div></form>`,m=>{
  const holder=m.querySelector('[data-review-proof]');
  if(holder)(async()=>{try{let url=proof;if(isStoredProof(proof)){const {getProofSignedUrl}=await import('./supabase.js');url=await getProofSignedUrl(proof.storagePath);}
    const pdf=isStoredProof(proof)?proof.mimeType==='application/pdf':/^data:application\/pdf/i.test(proof);
    holder.innerHTML=pdf?`<a class="btn btn-secondary btn-sm" href="${esc(url)}" download="comprovante.pdf" target="_blank" rel="noopener">Abrir ou baixar PDF</a>`:`<img class="proof-image" src="${esc(url)}" alt="Comprovante">`;}catch(err){holder.textContent=err.message;}})();
  const form=m.querySelector('#receiptReviewForm'),sel=form.elements.txId;
  if(candidates.length===1)sel.value=candidates[0].id;
  const value=form.elements.value;
  if(value)value.onchange=()=>{candidates=receiptCandidates(state,info.origin,Number(value.value));sel.innerHTML=options();};
  const select=()=>{const t=candidates.find(x=>x.id===sel.value);if(t){form.elements.accountId.value=accOfTx(state,t).id;form.elements.date.value=txDate(t);}};
  sel.onchange=select;select();
  let busy=false;
  form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const btn=form.querySelector('button[type="submit"],button:not([type])');if(btn)btn.disabled=true;
   try{const f=m.querySelector('#reviewProofFile').files[0];if(f)proof=await uploadProofFile(f,{scope:'recebimentos'});
    const data=Object.fromEntries(new FormData(form));
    const paid=info.partial?Math.round(Number(data.value)*100)/100:info.amount;
    if(!(paid>0)||cents(paid)>cents(info.amount))throw Error('O valor recebido precisa ser maior que zero e não passar do saldo.');
    commitLocal(state,persist,()=>{const tx=confirmReceipt(state,{...info,amount:paid,proof},data);apply(proof,paid,tx,data);});closeModal();toast(paid<info.amount?'Baixa parcial registrada. O saldo continua em aberto.':'Recebimento conferido e vinculado ao extrato.');await onDone?.();
   }catch(err){toast(err.message||'Não foi possível confirmar.');}finally{busy=false;if(btn)btn.disabled=false;}
  };
 },true);
}
