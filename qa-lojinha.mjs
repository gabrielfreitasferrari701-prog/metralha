const out=document.querySelector('#result'),frame=document.querySelector('#app');
const routeMap={lojinha:['produtos','pedidos','posvenda','comercial','retirada','estoque','encomendas','pdv','formularios','pagina','config']};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const descr=b=>[b.id?'#'+b.id:'',[...b.attributes].filter(x=>x.name.startsWith('data-')).map(x=>x.name).join(','),(b.getAttribute('aria-label')||b.title||b.textContent).trim().replace(/\s+/g,' ').slice(0,65)].filter(Boolean).join(' ');
const visible=b=>!!(b.getClientRects().length&&!b.closest('[hidden],.hidden')&&b.ownerDocument.defaultView.getComputedStyle(b).visibility==='visible');
document.querySelector('#run').onclick=async()=>{
 document.querySelector('#run').disabled=true;const full=document.querySelector('#all').checked;frame.style.width=document.querySelector('#width').value+'px';
 localStorage.clear();sessionStorage.clear();
 frame.src='/admin.html';
 for(let n=0;n<80&&!frame.contentWindow?.qaApi;n++)await pause(50);
 let w=frame.contentWindow,d=w.document; if(!w.qaApi){out.textContent='FALHA: app não iniciou';return;}
 let api=w.qaApi;
 // Grant admin only to fixture member for complete menu visibility; this state stays local.
 const me=api.state.members?.find(m=>String(m.email).toLowerCase()===String(api.state.user.email).toLowerCase());if(me)me.isAdmin=true;
 for(const t of api.state.trips||[]) t.manageLodging=true;
 const base=structuredClone(api.state);let screens=0,controls=0,disabled=0,unbound=[],routeErrors=[],forms=[],noEffect=[],actionErrors=[],exports=0,actions=0,filesChecked=[],fileErrors=[],scenarios=[],nested=0,nestedUnbound=[],nestedErrors=[],nestedSeen=new Set(),formInventory=new Set(),guarded=[],skipped=[],stateChanges=0,unpersisted=[];
 const issue=(list,x)=>{if(list.length<1000)list.push(x)};
 const reset=(r,s)=>{api.closeModal();d.querySelector('#drawerRoot')?.remove();api.resetFixture(base);api.navigate(r,s||null);};
 const active=()=>d.querySelector('#mainContent');
 const overlay=()=>d.querySelector('#modalRoot:not(.hidden)')||d.querySelector('#drawerRoot');
 const detail=b=>[b.id,...[...b.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name+'='+a.value),b.textContent.trim().replace(/\s+/g,' ')].join('|');
 const bindings=b=>{if(b.onclick||w.qaListeners.get(b)?.has('click'))return 'direct';if(b.closest('form')&&(b.type==='submit'||!b.getAttribute('type')))return 'submit';if(b.closest('summary'))return 'native';for(let p=b.parentElement;p&&p!==d.body;p=p.parentElement)if(p.onclick||w.qaListeners.get(p)?.has('click'))return 'delegated';return 'none'};
 const capture=()=>[active()?.innerHTML,d.querySelector('#modalRoot')?.innerHTML,d.querySelector('#drawerRoot')?.innerHTML,d.querySelector('#toastRoot')?.textContent,w.location.hash,JSON.stringify(api.state),w.qaDownloads.length,w.qaExternal.length,[...d.querySelectorAll('input,select,textarea')].map(e=>[e.id,e.name,e.value,e.checked,e.disabled]).flat().join('|')].join('\n');
 if(!document.querySelector('#onlyForms').checked)for(const [r,subs] of Object.entries(routeMap))for(const s of subs){
  const route=r+(s?'/'+s:'');reset(r,s);await pause(0);screens++;
  const errStart=w.qaErrors.length;const main=active();if(d.documentElement.scrollWidth>w.innerWidth+1)issue(routeErrors,route+': overflow '+d.documentElement.scrollWidth+' > '+w.innerWidth);
  if(main?.textContent.includes('Sem acesso a este módulo'))issue(routeErrors,route+': bloqueado na fixture');
  const bs=[...main.querySelectorAll('button')].filter(visible);controls+=bs.length;disabled+=bs.filter(b=>b.disabled).length;
  for(const b of bs.filter(b=>!b.disabled&&!b.closest('form')))if(bindings(b)==='none')issue(unbound,route+': '+descr(b));
  // Exercise one representative of every action signature; avoid actions with external side effects (also blocked by mock/CSP).
  const signatures=new Set();const candidates=bs.filter(b=>!b.disabled&&(!b.closest('form')||b.type==='button')&&!b.closest('details:not([open])')&&!['btnLogout','btnResetDemo','btnDeleteAccount','btnTour'].includes(b.id)&&(full||!b.closest('.subtabs,.fin-navigation')));
  for(const f of main.querySelectorAll('form'))if(visible(f))formInventory.add(route+' / '+(f.id||'sem ID'));
  for(const first of candidates){
   let sig=first.id||[...first.attributes].filter(x=>x.name.startsWith('data-')).map(x=>x.name).join(':')||descr(first);
   if(!full&&signatures.has(sig))continue;signatures.add(sig);
   // Reset the fixture per action (no Supabase or production writes).
   reset(r,s);await pause(full?0:20);
   const now=[...active().querySelectorAll('button')].filter(visible);
   let b=first.id?d.getElementById(first.id):now.find(x=>detail(x)===detail(first))||now.find(x=>descr(x)===descr(first));
   if(!b||b.disabled){skipped.push(route+': '+detail(first));continue;}
   let before=capture(),start=w.qaErrors.length,dl=w.qaDownloads.length,oldState=JSON.stringify(api.state),writes=w.qaWrites;
   try{b.click();await pause(2);actions++;const after=capture();
    if(w.qaDownloads.length>dl){exports++;for(const f of w.qaDownloads.slice(dl)){try{
     const blob=w.qaBlobs.get(f.url);if(!blob||!blob.size)throw Error('Arquivo vazio ou não capturado');
     const content=await blob.text(),ext=f.name.split('.').pop().toLowerCase();
     if(ext==='csv'){const rows=[];let row=1,quoted=false;for(let i=0;i<content.length;i++){const c=content[i];if(c==='"'){if(quoted&&content[i+1]==='"')i++;else quoted=!quoted;}else if(!quoted&&c===';')row++;else if(!quoted&&c==='\n'){rows.push(row);row=1;}}if(quoted||rows.length<1||rows.some(n=>n!==rows[0]))throw Error('CSV com colunas inconsistentes');}
     else if(ext==='pdf'){if(!content.startsWith('%PDF-')||!content.includes('%%EOF')||!content.includes('startxref'))throw Error('PDF inválido');}
     else if(ext==='ics'){if(!content.includes('BEGIN:VCALENDAR')||!content.includes('END:VCALENDAR'))throw Error('ICS inválido');}
     filesChecked.push({route,name:f.name,bytes:blob.size});
    }catch(e){fileErrors.push(route+': '+f.name+' '+e.message);}}}
    if(d.querySelector('#modalRoot:not(.hidden) form')||d.querySelector('#drawerRoot form'))forms.push(route+': '+descr(b));
    if(before===after)issue(noEffect,route+': '+descr(b));
    if(oldState!==JSON.stringify(api.state)){stateChanges++;if(w.qaWrites===writes)issue(unpersisted,route+': '+descr(b));}
    const layer=overlay();if(layer){for(const f of layer.querySelectorAll('form'))if(visible(f))formInventory.add(route+' / '+(f.id||'sem ID'));
      const inner=[...layer.querySelectorAll('button')].filter(x=>visible(x)&&!x.disabled&&!x.closest('details:not([open])'));
      for(const sub of inner){if(bindings(sub)==='none')issue(nestedUnbound,route+': '+descr(b)+' → '+descr(sub));
       const key=route+'|'+sig+'|'+(sub.id||descr(sub));if(!full||nestedSeen.has(key)||['btnLogout','btnResetDemo','btnDeleteAccount','btnTour'].includes(sub.id)||sub.closest('form')&&(sub.type==='submit'||!sub.getAttribute('type'))||sub.id==='dlgYes'&&/Excluir minha conta/.test(layer.textContent))continue;
       nestedSeen.add(key);reset(r,s);await pause(0);const top=[...active().querySelectorAll('button')].find(x=>detail(x)===detail(first))||d.getElementById(first.id);
       if(!top||top.disabled)continue;top.click();await pause(0);const area=overlay();const target=area&&[...area.querySelectorAll('button')].find(x=>detail(x)===detail(sub)||descr(x)===descr(sub));
       if(!target||target.disabled||target.id==='dlgYes'&&/Excluir conta|Apagar tudo e restaurar/i.test(target.textContent))continue;const ne=w.qaErrors.length;target.click();await pause(0);nested++;if(w.qaErrors.length>ne)issue(nestedErrors,route+': '+descr(b)+' → '+descr(target)+' '+w.qaErrors.slice(ne).join(' | '));
      }
    }
    if(w.qaErrors.length>start)issue(actionErrors,route+': '+descr(b)+' → '+w.qaErrors.slice(start).join(' | '));
   }catch(e){issue(actionErrors,route+': '+descr(b)+' → '+e.message)}
  }
  if(w.qaErrors.length>errStart)for(const e of w.qaErrors.slice(errStart))issue(routeErrors,route+': '+e);
  out.textContent=JSON.stringify({screens,controls,disabled,actions,exports,formsOpened:forms.length,filesChecked:filesChecked.length,fileErrors,scenarios,unbound,nested,nestedUnbound,nestedErrors,formsInventoried:formInventory.size,formInventory:[...formInventory],stateChanges,unpersisted,skipped,noEffect,actionErrors,routeErrors},null,2);
 }
 if(w.document!==d){routeErrors.push('A varredura navegou para outra página; cenários reiniciados em fixture limpa.');}
 frame.src='/admin.html?qaScenarios=1';await pause(100);
 for(let n=0;n<80&&(!frame.contentWindow.qaApi||frame.contentWindow.document===d);n++)await pause(50);
 w=frame.contentWindow;d=w.document;api=w.qaApi;api.resetFixture(base);
 const scenario=async(name,fn)=>{try{await fn();scenarios.push({name,ok:true});}catch(e){scenarios.push({name,ok:false,error:e.message});}finally{w.qaFailSave=false;}};
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const click=async sel=>{const el=d.querySelector(sel);check(el,'Controle ausente: '+sel);el.click();await pause(20);};
 const fill=(form,fields)=>{check(form,'Formulário não abriu');for(const [name,value] of Object.entries(fields))form.elements[name].value=value;};
 const saved=()=>JSON.parse(w.localStorage.getItem('metralha_gestao_v4')||'null');

 await scenario('Produtos: busca contínua e cursor',async()=>{
  reset('lojinha','produtos');const el=d.querySelector('#pQ');el.focus();el.value=api.state.products[0].name.slice(0,5);el.setSelectionRange(2,2);el.dispatchEvent(new w.Event('input'));await pause(240);const n=d.querySelector('#pQ');check(n===d.activeElement&&n.selectionStart===2,'Foco ou cursor perdido');check(d.querySelectorAll('.prod-tile').length<api.state.products.length,'Não filtrou');
 });
 await scenario('Produtos: editar descontos, URL e opções sem perder informações',async()=>{
  reset('lojinha','produtos');await click('#pNew');let f=d.querySelector('#prodForm');fill(f,{name:'QA Produto',price:'100',socio_value:'12',promo_value:'5',promoStart:'2026-12-01T10:00',promoEnd:'2027-12-01T10:00'});f.elements.promoActive.checked=true;await click('[data-seg="socio_type"] [data-v="brl"]');await click('[data-seg="promo_type"] [data-v="brl"]');d.querySelector('#imgUrl').value='https://example.test/qa.png';await click('#imgAdd');await click('#optSizes');f=d.querySelector('#prodForm');check(f.elements.socio_value.value==='12'&&f.elements.socio_type.value==='brl'&&f.elements.promo_value.value==='5'&&f.elements.promo_type.value==='brl'&&f.elements.promoActive.checked,'Desconto perdido');check(f.elements.promoStart.value==='2026-12-01T10:00','Data perdida');f.requestSubmit();await pause(30);const prod=api.state.products.find(p=>p.name==='QA Produto');check(prod?.images?.[0]==='https://example.test/qa.png','Foto não salva');check(prod.socioDiscount.value===12&&prod.promo.value===5,'Desconto não salvo');
 });
 await scenario('Produtos: ocultar mantém ordem e recalcula destaque',async()=>{
  reset('lojinha','produtos');const first=d.querySelector('[data-pub]');const id=first.dataset.pub;first.click();await pause(30);const list=[...api.state.products].sort((a,b)=>a.sortOrder-b.sortOrder);check(list[0].id===id&&!list[0].published,'Produto deslocado');check(list.filter(x=>x.featured).map(x=>x.id).join()===list.filter(x=>x.published).slice(0,4).map(x=>x.id).join(),'Destaques incorretos');await click('[data-move="'+id+'|1"]');check([...api.state.products].sort((a,b)=>a.sortOrder-b.sortOrder)[1].id===id,'Ordem oculta incorreta');
 });
 await scenario('Pedidos: dados mobile e gaveta/exports',async()=>{
  reset('lojinha','pedidos');const row=d.querySelector('.shop-orders tbody tr');check(row&&[...row.cells].every(c=>visible(c)),'Colunas escondidas');await click('[data-view-ord]');check(d.querySelector('#drawerRoot'),'Gaveta não abriu');check(Number(w.getComputedStyle(d.querySelector('.toast-container')).zIndex)>=1300,'Toast atrás da gaveta');d.querySelector('#drawerRoot')?.remove();await click('#oExport');check(d.querySelector('#exCsv')&&d.querySelector('#exPdf')&&d.querySelector('#exTxt'),'Exportações ausentes');const n=w.qaDownloads.length;await click('#exCsv');await click('#exPdf');check(w.qaDownloads.length>=n+2,'Exportação não gerada');
 });
 await scenario('PDV: itens, cupom, próxima etapa e retorno',async()=>{
  reset('lojinha','pdv');await click('[data-u-shop$="|1"]');check(!d.querySelector('#uShopNext').disabled,'Sem itens');await click('#uShopNext');check(visible(d.querySelector('#uPdvForm')),'Dados não visíveis');d.querySelector('[name="buyer"]').value='Cliente QA';d.querySelector('[name="buyer"]').dispatchEvent(new w.Event('input',{bubbles:true}));await click('#uShopBack');check(visible(d.querySelector('#uPdvSearch')),'Não voltou');await click('#uShopNext');check(d.querySelector('[name="buyer"]').value==='Cliente QA','Dados perdidos');
 });
 await scenario('Prévia: botão de ordem de toque',async()=>{
  reset('lojinha','pagina');const before=d.querySelector('#pgOrder li')?.dataset.dragId;await click('[data-pg-move="0|1"]');check(d.querySelectorAll('#pgOrder li')[1]?.dataset.dragId===before,'Ordem não alterada');
 });
 await scenario('Formulário: reordenação de perguntas por toque',async()=>{
  reset('lojinha','formularios');await click('#fNew');await click('#fbAdd');const list=d.querySelectorAll('[data-fl$="|label"]');list[0].value='Primeira';list[1].value='Segunda';await click('[data-fmove="0|1"]');check(d.querySelector('[data-fl="0|label"]').value==='Segunda','Ordem não alterada');
 });

 await scenario('Gaveta: conferência manual, anotar, rejeitar e retirada protegida',async()=>{
  reset('lojinha','pedidos');const pending=api.state.orders.find(o=>o.status==='Pendente');check(pending,'Fixture sem pedido pendente');await click('[data-view-ord="'+pending.id+'"]');await click('#oOk');check(d.querySelector('#receiptReviewForm'),'Trava de conciliação ausente');let n=api.state.transactions.length;d.querySelector('#receiptReviewForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await pause(30);check(api.state.transactions.length===n&&pending.status==='Pendente','Aprovou sem conferir');
  api.closeModal();await click('#oNo');check(d.querySelector('#rs'),'Rejeição não abriu');api.closeModal();d.querySelector('#oNote').value='Nota QA';await click('#oNoteSave');check(api.state.orders.find(o=>o.id===pending.id).orderLog.some(l=>l.text.includes('Nota QA')),'Nota não salva');await click('#oDel');check(d.querySelector('#toastRoot').textContent.includes('histórico'),'Exclusão não bloqueada');
  reset('lojinha','pedidos');const paid=api.state.orders.find(o=>o.status==='Aprovado');await click('[data-view-ord="'+paid.id+'"]');await click('#oPick');check(w.location.hash.includes('retirada'),'Retirada não abriu');
 });
 await scenario('Cupons: exclusão exige confirmação',async()=>{
  reset('lojinha','produtos');await click('#pCoupons');const n=api.state.coupons.length;check(n>0,'Fixture sem cupom');await click('[data-cp-del]');check(d.querySelector('#dlgYes')&&api.state.coupons.length===n,'Excluiu antes da confirmação');await click('#dlgYes');check(api.state.coupons.length===n-1&&d.querySelector('#cpNew'),'Lista não voltou');
 });
 const waitFor=async(fn,msg)=>{for(let i=0;i<100;i++){if(fn())return;await pause(30);}throw Error(msg)};
 const upload=(sel,file)=>{const dt=new w.DataTransfer();dt.items.add(file);const el=d.querySelector(sel);check(el,'Arquivo: campo ausente '+sel);el.files=dt.files;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
 const png=()=>{const c=d.createElement('canvas');c.width=12;c.height=12;c.getContext('2d').fillRect(0,0,12,12);return new Promise(resolve=>c.toBlob(b=>resolve(new w.File([b],'qa.png',{type:'image/png'}))));};
 const pdf=()=>new w.File(['%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF'],'qa.pdf',{type:'application/pdf'});
 const qOrder=()=>api.state.orders.find(o=>o.status==='Pendente');
 const openOrd=async o=>{await click('[data-view-ord="'+o.id+'"]')};
 const fillReview=(o,ref)=>{let f=d.querySelector('#receiptReviewForm');fill(f,{txId:'new',accountId:api.state.accounts[0].id,date:new Date().toISOString().slice(0,10),payer:o.buyer,ref});f.elements.confirmed.checked=true;return f;};
 await scenario('Comprovante: PDF, visualização, troca por foto e formato inválido',async()=>{
  reset('lojinha','pedidos');let o=qOrder();await openOrd(o);upload('#oProof',pdf());await waitFor(()=>o.proof?.startsWith('data:application/pdf'),'PDF não anexado');await click('#oViewProof');check(d.querySelector('#modalRoot').textContent.includes('Comprovante'),'Visualização ausente');api.closeModal();upload('#oProof',await png());await waitFor(()=>o.proof?.startsWith('data:image/'),'Imagem não anexada');let before=o.proof;upload('#oProof',new w.File(['x'],'qa.txt',{type:'text/plain'}));await pause(40);check(o.proof===before&&d.querySelector('#toastRoot').textContent.includes('até 3 MB'),'Formato inválido aceito');
 });
 await scenario('Conciliação e Pix parcelado: baixa individual, referência e navegação',async()=>{
  reset('lojinha','pedidos');let o=qOrder();let a=o.total/2;o.installments=[{n:1,amount:a,status:'Pendente',due:'2026-12-21'},{n:2,amount:a,status:'Pendente',due:'2027-01-21'}];api.render();await openOrd(o);await click('#oOk');let f=fillReview(o,'QA-E2E-1');f.requestSubmit();await waitFor(()=>o.status==='Aprovado','Não aprovou '+d.querySelector('#toastRoot').textContent);check(o.installments[0].status==='Pago'&&o.installments[1].status!=='Pago','Baixa indevida');await openOrd(o);await click('[data-inst-pay="2"]');f=fillReview(o,'QA-E2E-1');f.requestSubmit();await pause(100);check(o.installments[1].status!=='Pago','Referência duplicada aceita');f=fillReview(o,'QA-E2E-2');f.requestSubmit();await waitFor(()=>o.installments[1].status==='Pago','Segunda parcela não baixada '+d.querySelector('#toastRoot').textContent);await waitFor(()=>d.querySelector('#oFinance'),'Gaveta não voltou');await click('#oFinance');check(w.location.hash.includes('financeiro/receber'),'Financeiro não abriu');
 });
 await scenario('Retirada: QR digitado, terceiro obrigatório, quantidade parcial e quitação',async()=>{
  reset('lojinha','retirada');let o=api.state.orders.find(o=>o.status==='Aprovado'&&o.lineItems.every(l=>!l.pickedUp));o.lineItems[0].qty=2;o.lineItems[0].readyQty=2;o.installments=[{n:1,amount:o.total,status:'Pendente'}];api.render();await click('#pkReadQr');fill(d.querySelector('#pkQrForm'),{code:'METRALHA-RETIRADA:'+o.code});d.querySelector('#pkQrForm').requestSubmit();await pause(40);let card=d.querySelector('[data-pick-card="'+o.id+'"]');check(card.textContent.includes('Retirada bloqueada')&&!card.querySelector('[data-deliver]'),'Não bloqueou retirada');o.installments[0].status='Pago';api.render();card=d.querySelector('[data-pick-card="'+o.id+'"]');check(card.querySelector('[data-deliver]'),'Não liberou retirada');card.querySelector('[data-other]').click();card.querySelector('[data-line="0"]').click();card.querySelector('[data-qty="0"]').value='1';card.querySelector('[data-deliver]').click();await pause(30);check(!d.querySelector('#dlgYes')&&d.querySelector('#toastRoot').textContent.includes('Informe o nome'),'Terceiro sem nome aceito');card.querySelector('[data-other-name]').value='Pessoa QA';card.querySelector('[data-deliver]').click();await click('#dlgYes');check(o.lineItems[0].pickedQty===1&&!o.lineItems[0].pickedUp&&o.otherPersonName==='Pessoa QA','Retirada parcial incorreta');check(o.pickupLog?.length,'Sem histórico');
 });
 await scenario('Rejeição: motivo gravado e pedido indisponível para retirada',async()=>{
  reset('lojinha','pedidos');let o=qOrder();await openOrd(o);await click('#oNo');d.querySelector('#rt').value='QA motivo';await click('#rOk');check(o.status==='Rejeitado'&&o.reason==='QA motivo','Não rejeitou');api.navigate('lojinha','retirada');check(!d.querySelector('[data-pick-card="'+o.id+'"]'),'Pedido rejeitado disponível');
 });
 await scenario('Estorno interno: crédito vinculado, registro e bloqueio após retirada',async()=>{
  reset('lojinha','pedidos');let o=api.state.orders.find(o=>o.status==='Aprovado'&&o.lineItems.every(l=>!l.pickedUp));api.state.transactions.push({id:'qa-tx',origin:'shop:'+o.id,accountId:api.state.accounts[0].id,amount:o.total,date:'21/12/2026',type:'Receita'});await openOrd(o);await click('#oRefund');await click('#dlgYes');check(o.status==='Estornado'&&api.state.transactions.some(t=>t.origin==='shop-refund:'+o.id+':qa-tx'&&t.amount<0),'Estorno incorreto '+d.querySelector('#toastRoot').textContent);
  reset('lojinha','pedidos');o=api.state.orders.find(o=>o.status==='Aprovado'&&o.lineItems.some(l=>l.pickedUp));await openOrd(o);await click('#oRefund');check(!d.querySelector('#dlgYes')&&o.status==='Aprovado','Permitiu estorno após retirada');
 });
 await scenario('Prévia: upload e remoção de banner e brasão antes de salvar',async()=>{
  reset('lojinha','pagina');upload('#pgBanner',await png());await waitFor(()=>!d.querySelector('#pgBannerDel').hidden,'Banner não atualizou');upload('#pgLogo',await png());await waitFor(()=>!d.querySelector('#pgLogoDel').hidden,'Brasão não atualizou');await click('#pgBannerDel');await click('#pgLogoDel');check(d.querySelector('#pgBannerDel').hidden&&d.querySelector('#pgLogoDel').hidden,'Remoção falhou');d.querySelector('#pgForm').requestSubmit();await pause(50);check(!api.state.storeConfig.bannerImg&&!api.state.storeConfig.logoImg,'Imagens removidas reapareceram');
 });
 await scenario('Formulários: criar, testar anexo, respostas, exportar, avaliar, duplicar e apagar',async()=>{
  reset('lojinha','formularios');await click('#fNew');let f=d.querySelector('#fbForm');fill(f,{title:'Seleção QA',kind:'Seleção'});await click('#fbAdd');d.querySelector('[data-fl="1|label"]').value='Anexo';let typ=d.querySelector('[data-fl="1|type"]');typ.value='Arquivo';typ.dispatchEvent(new w.Event('change'));f.requestSubmit();await waitFor(()=>api.state.forms.some(x=>x.title==='Seleção QA'),'Não criou');let form=api.state.forms.find(x=>x.title==='Seleção QA');await click('[data-f-test="'+form.id+'"]');fill(d.querySelector('#ft'),{q0:'Pessoa QA'});upload('#ft [name=q1]',pdf());d.querySelector('#ft').requestSubmit();await waitFor(()=>form.responses.length>0,'Teste não enviado');check(form.responses[0].test&&form.responses[0].answers.Anexo.startsWith('data:application/pdf'),'Resposta ou anexo incorretos');form.responses.unshift({id:'real-qa',date:'21/12/2026',answers:{'Nome completo':'Pessoa QA'}});api.render();await click('[data-f-res="'+form.id+'"]');let n=w.qaDownloads.length;await click('#rCsv');await click('#rPdf');check(w.qaDownloads.length===n+2,'Exportações ausentes');api.closeModal();await click('[data-f-review="'+form.id+'"]');await click('[data-review="real-qa"]');f=d.querySelector('#candForm');fill(f,{stage:'Em análise',score:'8.5',notes:'QA'});f.requestSubmit();await waitFor(()=>form.responses[0].review?.score===8.5,'Avaliação não salva');api.closeModal();await click('[data-f-insights="'+form.id+'"]');check(d.querySelector('#modalRoot').textContent.includes('Resultados'),'Gráficos não abriram');api.closeModal();await click('[data-f-dup="'+form.id+'"]');check(api.state.forms.some(x=>x.title==='Seleção QA (cópia)'&&!x.responses.length),'Duplicação não isolou respostas');let dup=api.state.forms.find(x=>x.title==='Seleção QA (cópia)');await click('[data-f-del="'+dup.id+'"]');await click('#dlgYes');check(!api.state.forms.some(x=>x.id===dup.id),'Não apagou cópia');
 });
 await scenario('WhatsApp: destinatário corresponde ao pedido, sem enviar mensagem',async()=>{
  reset('lojinha','pedidos');const o=api.state.orders[0];await openOrd(o);const a=d.querySelector('.shop-wa');check(a&&a.href.includes(String(o.whatsapp).replace(/\D/g,''))&&decodeURIComponent(a.href).includes(String(o.code)),'Link não identifica pedido/telefone');
 });

 await scenario('QR: código deve corresponder exatamente ao pedido, sem aceitar prefixo',async()=>{
  reset('lojinha','retirada');let o=api.state.orders.find(o=>o.status==='Aprovado');let collision=structuredClone(o);collision.id='qa-qr-collision';collision.code=String(o.code)+'0';api.state.orders.push(collision);api.render();await click('#pkReadQr');fill(d.querySelector('#pkQrForm'),{code:'METRALHA-RETIRADA:'+o.code});d.querySelector('#pkQrForm').requestSubmit();await pause(40);const cards=[...d.querySelectorAll('[data-pick-card]')];check(cards.length===1&&cards[0].dataset.pickCard===o.id&&cards[0].classList.contains('is-open'),'QR selecionou múltiplos pedidos ou não abriu o titular');
 });
 const report={screens,controls,disabled,actions,exports,formsOpened:forms.length,filesChecked:filesChecked.length,fileErrors,scenarios,unbound,nested,nestedUnbound,nestedErrors,formsInventoried:formInventory.size,formInventory:[...formInventory],stateChanges,unpersisted,skipped,noEffect,actionErrors,routeErrors};report.scope="lojinha";report.width=frame.contentWindow.innerWidth;out.textContent='CONCLUÍDO\n'+JSON.stringify(report,null,2);await fetch('/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});document.querySelector('#run').disabled=false;
};
