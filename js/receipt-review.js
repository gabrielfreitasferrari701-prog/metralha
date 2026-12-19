// Prototype: independent manual bank confirmation, not payment-provider verification.
import {esc,fmtBRL} from './store.js';
import {todayIso,fmtDate,readFileAsDataUrl,compressImage} from './ui.js';
import {txKind,txDate,accOfTx,postTx} from './members-core.js';
import {commitLocal} from './local-commit.js';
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
 if(txs.some(t=>t.receiptReview&&(norm(t.receiptReview.ref)===norm(ref)||t.receiptReview.origin===origin||(proof&&t.attachment===proof))))throw Error('Esse pagamento ou comprovante já foi utilizado.');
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
 const {state,openModal,closeModal,toast,persist}=ctx,candidates=receiptCandidates(state,info.origin,info.amount);
 let proof=info.proof||'';
 const inline=/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(proof);
 const proofHtml=/^(?:data:(?:image\/(?:png|jpeg|webp|gif)|application\/pdf);base64,|https:\/\/)/i.test(proof)?inline?`<img src="${esc(proof)}" alt="Comprovante" style="max-width:100%;max-height:340px;object-fit:contain;">`:`<a class="btn btn-secondary" href="${esc(proof)}" download="comprovante.pdf" target="_blank" rel="noopener">Abrir / baixar arquivo anexado</a>`:'<p class="text-dim">Sem comprovante enviado. Você deve conferir pelo extrato bancário.</p>';
 openModal('Conferir recebimento',`<form id="receiptReviewForm"><div class="grid-2"><div><div class="card-title">Cobrança esperada</div><p><strong>${esc(info.payer)}</strong><br>${esc(info.desc)}<br><strong>${fmtBRL(info.amount)}</strong></p><div style="background:var(--bg);padding:10px;border:1px solid var(--border);border-radius:10px;text-align:center;">${proofHtml}</div><label class="form-label" style="margin-top:10px;">Anexar comprovante (opcional)</label><input type="file" class="input" id="reviewProofFile" accept="image/*,application/pdf"></div><div><div class="card-title">Crédito identificado no banco</div><p class="text-muted">Comprovante não confirma pagamento. Compare o valor e a conta de entrada.</p><div class="form-group"><label class="form-label">Lançamento no extrato</label><select class="select" name="txId" required><option value="" disabled selected>Escolha uma entrada</option><option value="new">Novo lançamento (não consta no extrato interno)</option>${candidates.map(t=>`<option value="${esc(t.id)}">${esc(fmtDate(txDate(t))+' · '+accOfTx(state,t).name+' · '+t.desc+' · '+fmtBRL(t.amount))}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Conta que recebeu</label><select class="select" name="accountId" required><option value="">Selecione a conta</option>${state.accounts.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Data do crédito</label><input required type="date" class="input" name="date" max="${todayIso()}"></div><div class="form-group"><label class="form-label">Nome real do pagador</label><input required class="input" name="payer" placeholder="Como consta no banco"></div><div class="form-group"><label class="form-label">ID da transação / E2E</label><input required class="input" name="ref" placeholder="Referência bancária única"></div><div class="form-group"><label class="form-label">Justificativa se o pagador for diferente</label><textarea class="textarea" name="reason" rows="2"></textarea></div><label><input required type="checkbox" name="confirmed"> Conferi a entrada efetiva de ${fmtBRL(info.amount)} no extrato bancário.</label></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-success">Confirmar e vincular recebimento</button></div></form>`,m=>{
  const form=m.querySelector('#receiptReviewForm'),sel=form.elements.txId;
  if(candidates.length===1)sel.value=candidates[0].id;
  const select=()=>{const t=candidates.find(x=>x.id===sel.value);if(t){form.elements.accountId.value=accOfTx(state,t).id;form.elements.date.value=txDate(t);}};
  sel.onchange=select;select();
  let busy=false;
  form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const btn=form.querySelector('button[type="submit"],button:not([type])');if(btn)btn.disabled=true;
   try{const f=m.querySelector('#reviewProofFile').files[0];if(f){if(f.size>5*1048576)throw Error('Arquivo muito grande; máximo 5 MB.');if(!/^image\//.test(f.type)&&f.type!=='application/pdf')throw Error('Escolha uma imagem ou PDF.');proof=f.type.startsWith('image/')?await compressImage(f,1200):await readFileAsDataUrl(f);}
    const data=Object.fromEntries(new FormData(form));commitLocal(state,persist,()=>{confirmReceipt(state,{...info,proof},data);apply(proof);});closeModal();toast('Recebimento conferido e vinculado ao extrato.');await onDone?.();
   }catch(err){toast(err.message||'Não foi possível confirmar.');}finally{busy=false;if(btn)btn.disabled=false;}
  };
 },true);
}
