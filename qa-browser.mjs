const out=document.querySelector('#result'),frame=document.querySelector('#app');
const routeMap={
 dashboard:[''],gerencia:[''],agenda:['','tarefas','reunioes'],lojinha:['produtos','estoque','pedidos','comercial','encomendas','retirada','posvenda','pdv','cupons','formularios','pagina','config'],
 eventos:['lista','geral','ingressos','pedidos','porta','pdv','promoters','financeiro','operacao','config'],maquininha:['vendas','cobrar','cobrancas','cobradores','banco','turnos'],
 viagens:['lista','geral','inscricoes','documentos','onibus','programacao','tarefas','checklist','quartos','financeiro','config'],
 membros:['lista','pedidos','planos','parceiros','carteirinha','operacao','cargos'],financeiro:['rotina','projecao','vencimentos','extrato','receber','pagar','conciliacao','reembolsos','planejamento','diretorias','prestacao','parcerias','relatorios','metas','custos','viabilidade','consolidado','contas','config'],
 esportes:['times','atletas','calendario','operacao','solicitacoes'],formularios:[''],institucional:['patrimonio','patrocinadores','diretorias','documentos','transicao','comunicados'],site:['aviso','inicio','paginas','atletica','rodape','politicas','versoes','midias','campanhas'],historico:[''],turmas:[''],perfil:['carteirinha','conta','aparencia','turma','documentos','plano']
};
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
  const errStart=w.qaErrors.length;const main=active();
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
 await scenario('Extrato: cancelar, validar, salvar e persistir saída',async()=>{
  reset('financeiro','extrato');await pause(30);const n=api.state.transactions.length;await click('#finNewTx');await click('#modalRoot .modal-footer [data-close-modal]');check(api.state.transactions.length===n,'Cancelar alterou registros');
  await click('#finNewTx');let form=d.querySelector('#txf');form.requestSubmit();check(api.state.transactions.length===n,'Aceitou vazio');
  const acc=api.state.accounts[0],balance=acc.balance;fill(form,{desc:'QA saída',amount:'12.34',accountId:acc.id});form.requestSubmit();
  check(api.state.transactions.length===n+1,'Não lançou');check(Math.round((balance-acc.balance)*100)===1234,'Saldo incorreto');check(saved()?.transactions?.some(t=>t.desc==='QA saída'),'Não persistiu');
 });
 await scenario('Extrato: falha de gravação reverte saldo e mantém formulário',async()=>{
  reset('financeiro','extrato');await pause(30);const n=api.state.transactions.length,acc=api.state.accounts[0],balance=acc.balance;await click('#finNewTx');const form=d.querySelector('#txf');fill(form,{desc:'QA falha',amount:'9.99',accountId:acc.id});w.qaFailSave=true;form.requestSubmit();
  check(api.state.transactions.length===n&&acc.balance===balance,'Estado alterado sem gravar');check(d.querySelector('#txf')===form,'Formulário fechado indevidamente');check(!saved()?.transactions?.some(t=>t.desc==='QA falha'),'Gravou apesar da falha');
 });
 await scenario('Transferência: bloqueia conta igual e transfere para outra',async()=>{
  reset('financeiro','extrato');await pause(30);const [a,b]=api.state.accounts;const n=api.state.transactions.length,ba=a.balance,bb=b.balance;await click('#fTransfer');const form=d.querySelector('#txf');fill(form,{desc:'QA transferência',amount:'5.50',accountId:a.id,toAccountId:a.id});form.requestSubmit();check(api.state.transactions.length===n,'Aceitou conta igual');
  form.elements.toAccountId.value=b.id;form.requestSubmit();check(api.state.transactions.length===n+1,'Não transferiu');check(Math.round((ba-a.balance)*100)===550&&Math.round((b.balance-bb)*100)===550,'Saldos incorretos');
 });
 await scenario('Agenda: recorrência semanal e salvamento',async()=>{
  reset('agenda','');await pause(30);const n=api.state.agenda.length;await click('#addAgendaBtn');const form=d.querySelector('#agendaForm');fill(form,{title:'QA semanal',repeat:'7'});form.requestSubmit();check(api.state.agenda.length===n+8,'Recorrência incorreta');check(saved()?.agenda?.filter(x=>x.title==='QA semanal').length===8,'Não persistiu série');
 });
 await scenario('Agenda: erro de gravação preserva formulário',async()=>{
  reset('agenda','');await pause(30);const n=api.state.agenda.length;await click('#addAgendaBtn');const form=d.querySelector('#agendaForm');fill(form,{title:'QA agenda falha'});w.qaFailSave=true;form.requestSubmit();check(api.state.agenda.length===n,'Compromisso fantasma');check(d.querySelector('#agendaForm')===form,'Perdeu formulário');
 });
 const createCases=[
  ['Produto','lojinha','produtos','#pNew','#prodForm',{name:'QA Produto',price:'12.50'},s=>s.products.find(x=>x.name==='QA Produto')],
  ['Cupom','lojinha','cupons','#cpNew','#cpForm',{code:'QA2026'},s=>s.coupons.find(x=>x.code==='QA2026')],
  ['Formulário','formularios','','#fNew','#fbForm',{title:'QA Formulário'},s=>s.forms.find(x=>x.title==='QA Formulário')],
  ['Membro','membros','lista','#mAdd','#memForm',{name:'QA Membro',phone:'65900001112',email:'qa@example.test'},s=>s.members.find(x=>x.email==='qa@example.test')],
  ['Plano','membros','planos','#plNew','#plf',{name:'QA Plano',price:'123.45'},s=>s.plans.find(x=>x.name==='QA Plano')],
  ['Atleta','esportes','atletas','#athNew','#athForm',{name:'QA Atleta',email:'qa-ath@example.test'},s=>s.athletes.find(x=>x.name==='QA Atleta')],
  ['Time','esportes','times','#btnNewTeam','#teamForm',{name:'QA Time'},s=>s.sports.find(x=>x.name==='QA Time')],
  ['Conta','financeiro','contas','#accNew','#af',{name:'QA Conta',balance:'10.00'},s=>s.accounts.find(x=>x.name==='QA Conta')],
  ['Link Pix','financeiro','receber','#finNewLink','#plForm',{title:'QA Cobrança',amount:'19.50'},s=>s.paymentLinks?.find(x=>x.title==='QA Cobrança')],
  ['Patrimônio','institucional','patrimonio','#instNew','#instForm',{name:'QA Equipamento',code:'QA-123',qty:'2',value:'10'},s=>s.institution?.assets?.find(x=>x.code==='QA-123')],
  ['Patrocinador','institucional','patrocinadores','#instNew','#instForm',{name:'QA Patrocinador'},s=>s.institution?.sponsors?.find(x=>x.name==='QA Patrocinador')],
  ['Documento','institucional','documentos','#instNew','#instForm',{name:'QA Documento'},s=>s.institution?.documents?.find(x=>x.name==='QA Documento')],
  ['Comunicado','institucional','comunicados','#instNew','#instForm',{name:'QA Comunicado',text:'Mensagem fictícia'},s=>s.institution?.notices?.find(x=>x.name==='QA Comunicado')],
  ['Inscrição de viagem','viagens','inscricoes','#rgAdd','#mrForm',{name:'QA Viajante',cpf:'11122233344',email:'qa-trip@example.test'},s=>s.trips.flatMap(x=>x.registrations||[]).find(x=>x.name==='QA Viajante')],
 ];
 for(const [name,route,tab,button,formSel,fields,find] of createCases){
  await scenario(name+': salvar de verdade',async()=>{reset(route,tab);await pause(10);await click(button);const form=d.querySelector(formSel);fill(form,fields);if(!form.checkValidity())throw Error('Campos inválidos: '+[...form.elements].filter(e=>!e.validity?.valid).map(e=>e.name).join(', '));form.requestSubmit();await pause(30);check(find(api.state),'Não criou o registro');check(find(saved()),'Registro não persistiu');});
  await scenario(name+': rollback em falha de gravação',async()=>{reset(route,tab);await pause(10);await click(button);const form=d.querySelector(formSel);fill(form,fields);w.qaFailSave=true;form.requestSubmit();await pause(30);check(!find(api.state),'Registro fantasma na memória');check(!find(saved()),'Registro persistiu apesar da falha');check(d.querySelector(formSel)===form,'Formulário fechou sem gravar');});
 }
 await scenario('Cancelamento de evento com ingresso usado: bloqueado sem efeito parcial',async()=>{
  reset('eventos','financeiro');await pause(10);const ev=api.state.events.find(e=>e.id===api.state.activeEventId)||api.state.events[0];const order=ev.orders.find(o=>o.status==='Aprovado');check(order?.tickets?.length,'Fixture sem ingresso ativo');order.tickets[0].checkedInAt=new Date().toISOString();api.persist();const old=JSON.stringify(ev);await click('#fnCancel');check(!d.querySelector('#dlgYes'),'Permitiu estorno geral indevido');check(JSON.stringify(ev)===old,'Evento alterado parcialmente');
 });
 await scenario('Evento novo: grava registro e navega',async()=>{
  reset('eventos','lista');const n=api.state.events.length;await click('#evNew');check(api.state.events.length===n+1&&saved().events.length===n+1,'Não criou evento');
 });
 await scenario('Viagem nova: grava registro e navega',async()=>{
  reset('viagens','lista');const n=api.state.trips.length;await click('#tpNew');check(api.state.trips.length===n+1&&saved().trips.length===n+1,'Não criou viagem');
 });
 const openTestShift=async(point='Bar QA',cash='0')=>{await click('#pbTopOpen');let f=d.querySelector('#pdvOpenForm');f.elements.point.value=point;f.elements.openingCash.value=cash;f.requestSubmit();await pause(20);check(api.state.pdvShifts?.[0]?.status==='Aberto','Turno não abriu');};
 const startPdv=async(pay='Pix')=>{reset('maquininha','cobrar');await pause(30);await openTestShift();await click('[data-u-maq$="|1"]');if(pay!=='Pix'){await click('#uPdvForm input[name="pay"][value="'+pay+'"]');}return d.querySelector('#uPdvForm');};
 await scenario('PDV Pix: gerar QR, voltar de outra aba, aprovar, conferir caixa e impedir repetição',async()=>{
  const form=await startPdv(),n=api.state.transactions.length,stock=api.state.posMachineProducts[0].sold||0;
  form.requestSubmit();await pause(30);const c=api.state.pdvCharges?.[0];check(c?.status==='Aguardando','Não criou cobrança');check(d.querySelector('.pdv-demo-qr svg'),'QR não abriu');check(api.state.transactions.length===n,'Creditou antes da aprovação');check(saved().pdvCharges[0].id===c.id,'Não persistiu cobrança');
  api.closeModal();api.navigate('financeiro','extrato');api.navigate('maquininha','cobrancas');await click('[data-charge-open]');check(d.querySelector('.pdv-demo-qr svg'),'QR não foi recuperado');
  await click('[data-charge-resolve="Aprovado"]');check(api.state.pdvCharges[0].status==='Aguardando','Aprovação manual sem motivo aceita');
  await click('[data-bank-sim="correto"]');check(api.state.pdvCharges[0].status==='Aprovado','Aprovação não persistiu');check(api.state.pdvCharges[0].bankTxId&&saved().bankFeed?.[0]?.id===api.state.pdvCharges[0].bankTxId,'Retorno bancário não vinculado');check(api.state.transactions.length===n+1,'Não creditou exatamente uma vez');check(api.state.posMachineProducts[0].sold===stock+1,'Quantidade vendida errada');check(!d.querySelector('[data-charge-resolve]'),'Permitiu nova aprovação');
  api.closeModal();api.navigate('maquininha','turnos');check(d.querySelector('[data-history-charge]'),'Venda sem vínculo à cobrança');await click('[data-history-charge]');check(d.querySelector('#chargeReceipt'),'Resumo indisponível');
 });
 for(const action of ['Recusado','Cancelado'])await scenario('PDV '+action+': sem venda nem crédito',async()=>{
  const f=await startPdv(),n=api.state.transactions.length;f.requestSubmit();await pause(20);await click('[data-charge-resolve="'+action+'"]');check(api.state.pdvCharges[0].status===action,'Estado incorreto');check(api.state.transactions.length===n,'Crédito indevido');check(!d.querySelector('[data-charge-resolve]'),'Ação repetível');
 });
 await scenario('PDV: falha ao gerar e aprovar mantém carrinho e cobrança',async()=>{
  let f=await startPdv(),n=api.state.transactions.length;w.qaFailSave=true;f.requestSubmit();await pause(20);check(!(api.state.pdvCharges||[]).length,'Cobrança fantasma');check(!d.querySelector('#uPdvSubmitBtn').disabled,'Carrinho perdido');w.qaFailSave=false;f.requestSubmit();await pause(20);check(api.state.pdvCharges[0].status==='Aguardando','Falhou ao repetir');w.qaFailSave=true;await click('[data-bank-sim="correto"]');check(api.state.pdvCharges[0].status==='Aguardando','Falsa aprovação');check(!(api.state.bankFeed||[]).length,'Retorno bancário fantasma');check(api.state.transactions.length===n,'Crédito fantasma');
 });
 await scenario('Cobrança avulsa Metralha: trocar cobrador, recusar, repetir, aprovar, conferir conta sem duplicar',async()=>{
  reset('maquininha','cobrancas');await pause(30);let n=api.state.transactions.length,account=api.state.accounts.find(a=>a.id===api.state.storeConfig.receivingAccountId),balance=account.balance;
  await click('#pbChangeOperator');let f=d.querySelector('#pdvActorForm');if(f.elements.actor.options.length>1)f.elements.actor.selectedIndex=1;f.requestSubmit();await pause(20);
  await openTestShift();await click('#pbQuick');f=d.querySelector('#pdvQuickForm');f.elements.amount.value='12.34';f.elements.desc.value='QA Metralha';f.elements.buyer.value='Cliente QA';f.requestSubmit();await pause(20);check(api.state.transactions.length===n,'Crédito antes de confirmar');
  await click('[data-charge-resolve="Recusado"]');await click('#chargeRetry');check(api.state.pdvCharges[0].attempt===2,'Tentativa ausente');
  await click('[data-charge-resolve="Processando"]');await click('[data-charge-resolve="Em análise"]');check(api.state.transactions.length===n,'Crédito prematuro');d.querySelector('#chargePayer').value='Terceiro QA';await click('[data-bank-sim="terceiro"]');check(d.querySelector('#chargeBankReconcile'),'Conciliação pelo banco indisponível');
  check(api.state.pdvCharges[0].payerName==='Terceiro QA','Pagador ausente');check(api.state.transactions.length===n+1,'Crédito não único');check(Math.round((api.state.accounts.find(a=>a.id===account.id).balance-balance)*100)===1234,'Conta incorreta');
  await click('#chargeReconcile');await click('#pdvReconcileFill');f=d.querySelector('#pdvReconcileForm');f.elements.amount.value='12.33';f.requestSubmit();await pause(20);check(!api.state.pdvCharges[0].reconciledAt,'Divergência aceita');f.elements.amount.value='12.34';f.requestSubmit();await pause(20);check(api.state.pdvCharges[0].reconciledAt,'Conciliação ausente');check(api.state.transactions.length===n+1,'Crédito duplicado');check(d.querySelector('#chargeReceipt'),'Comprovante ausente');
 });
 await scenario('PDV cartão: selecionar terminal, gerar e confirmar',async()=>{let f=await startPdv('Débito');check(f.elements.terminalId.value,'Terminal ausente');let n=api.state.transactions.length;f.requestSubmit();await pause(20);check(api.state.pdvCharges[0].pay==='Débito','Forma errada');check(!d.querySelector('.pdv-demo-qr'),'Cartão exibiu QR');check(api.state.transactions.length===n,'Crédito prematuro');await click('[data-bank-sim="correto"]');check(api.state.transactions.length===n+1,'Sem crédito');});
 await scenario('PDV: abertura, fundo, sangria, bloqueio por cobrança aberta, fechamento e conferência',async()=>{
  reset('maquininha','cobrancas');await pause(30);const n=api.state.transactions.length;
  await openTestShift('Portaria QA','100');await click('#pbCashMove');let f=d.querySelector('#pdvMoveForm');f.elements.amount.value='20';f.elements.note.value='Cofre QA';f.requestSubmit();await pause(20);check(api.state.pdvShifts[0].movements.length===1,'Sangria ausente');
  await click('#pbQuick');f=d.querySelector('#pdvQuickForm');f.elements.amount.value='5';f.elements.desc.value='QA turno';f.requestSubmit();await pause(20);api.closeModal();await click('#pbTopClose');check(d.querySelector('#pdvCloseForm button.btn-primary').disabled,'Fechamento com cobrança pendente autorizado');
  api.closeModal();await click('[data-charge-open]');await click('[data-bank-sim="correto"]');api.closeModal();await click('#pbTopClose');f=d.querySelector('#pdvCloseForm');f.elements.cash.value='80';f.elements.card.value='0';f.elements.pix.value='5';f.requestSubmit();await pause(20);
  check(api.state.pdvClosings[0].expectedCash===80,'Dinheiro esperado errado');check(api.state.pdvClosings[0].pixDiff===0,'Pix incorreto');check(api.state.pdvShifts[0].status==='Fechado','Turno não encerrou');check(api.state.transactions.length===n+1,'Fundo ou sangria alterou receita');
  api.navigate('maquininha','turnos');await click('[data-close-detail]');check(d.querySelector('#pdvClosePdf')&&d.querySelector('#pdvCloseCsv'),'Relatórios ausentes');api.closeModal();await click('#pbChangeOperator');f=d.querySelector('#pdvActorForm');const old=f.elements.actor.value;f.elements.actor.value=[...f.elements.actor.options].find(o=>o.value!==old).value;f.requestSubmit();await pause(20);await click('[data-close-detail]');f=d.querySelector('#pdvReviewForm');f.requestSubmit();await pause(20);check(api.state.pdvClosings[0].reviewStatus==='Conferido','Conferência por outro cobrador ausente');
 });
 await scenario('Banco simulado: valor menor retido, duplicado bloqueado, aprovação manual sinalizada e central destaca',async()=>{
  let f=await startPdv(),n=api.state.transactions.length;f.requestSubmit();await pause(20);await click('[data-bank-sim="inferior"]');check(api.state.pdvCharges[0].status==='Aguardando','Valor menor aprovou');check(api.state.transactions.length===n,'Valor menor creditou');check(d.querySelector('.pdvc-bankbox').textContent.includes('Valor inferior'),'Divergência não exibida');
  await click('[data-bank-sim="correto"]');check(api.state.pdvCharges[0].status==='Aguardando','Segundo pagamento aprovou cobrança já paga');check(api.state.transactions.length===n,'Crédito com divergência');
  d.querySelector('#chargeManualReason').value='Comprovante conferido no balcão';await click('[data-charge-resolve="Aprovado"]');check(api.state.pdvCharges[0].approvalSource==='Manual','Aprovação manual sem marca');check(api.state.transactions.length===n+1,'Aprovação manual não creditou');
  api.closeModal();api.navigate('maquininha','cobrancas');await pause(20);check(d.querySelector('.pdvc-divergent'),'Central sem destaque de divergência');
  const sel=d.querySelector('[data-pf="status"]');sel.value='Divergentes';sel.dispatchEvent(new w.Event('change'));await pause(20);check(d.querySelectorAll('.pdvc-row').length===1,'Filtro de divergências incorreto');check(JSON.parse(w.localStorage.getItem('metralha_pdv_central_v1')).status==='Divergentes','Filtro não persistiu');
  api.navigate('maquininha','banco');await pause(20);check(d.querySelectorAll('.pdvc-bank-row').length===2,'Extrato bancário incompleto');let bf=d.querySelector('#bankSimForm');bf.elements.scenario.value='sem_cobranca';bf.elements.scenario.dispatchEvent(new w.Event('change'));await pause(20);bf=d.querySelector('#bankSimForm');bf.elements.amount.value='7.50';bf.elements.payer.value='Desconhecido QA';bf.requestSubmit();await pause(30);check(api.state.bankFeed.length===3,'Recebimento sem cobrança não registrado');check(api.state.transactions.length===n+1,'Recebimento desconhecido creditou');await click('#bankCsv');check(w.qaDownloads.some(x=>x.name.startsWith('banco-simulado')),'CSV bancário ausente');
  const sf=d.querySelector('[data-pf-clear]');if(sf)sf.click();
 });
 await scenario('Cobradores: comparação, painel individual, filtros, CSV e PDF',async()=>{
  let f=await startPdv();f.requestSubmit();await pause(20);await click('[data-bank-sim="correto"]');api.closeModal();api.navigate('maquininha','cobradores');await pause(20);
  check(d.querySelector('[data-collector-open]'),'Cobrador ausente');await click('[data-collector-open]');check(d.querySelector('#collectorPanel'),'Painel individual não abriu');check(d.querySelector('#collectorPanel').textContent.includes('Bar QA'),'Ponto de venda ausente');
  const k=w.qaDownloads.length;await click('#collOneCsv');await click('#collOnePdf');await click('#collCsv');check(w.qaDownloads.length>=k+3,'Exportações ausentes');
  for(const k of ['from','to']){const el=d.querySelector('[data-pf="'+k+'"]');el.value='2000-01-01';el.dispatchEvent(new w.Event('change'));await pause(20);}check(!d.querySelector('#collectorPanel')||!d.querySelector('#collectorPanel').textContent.includes('Bar QA'),'Filtro de período ignorado');d.querySelector('[data-pf-clear]').click();
 });
 await scenario('PagBank CSV: revisão de linhas inválidas, evento vinculado e lançamento único',async()=>{
  reset('maquininha','vendas');await pause(30);const n=api.state.transactions.length;
  const upload=async()=>{const dt=new w.DataTransfer();dt.items.add(new w.File(['ID;Data;Valor bruto;Taxa;Líquido;Status\nQA-PB;20/12/2026;100,00;3,00;97,00;Pago\nINVALID;31/02/2026;100,00;3,00;97,00;Pago'],'qa.csv',{type:'text/csv'}));const input=d.querySelector('#pbCsvIn');input.files=dt.files;input.dispatchEvent(new w.Event('change',{bubbles:true}));await pause(80);};
  await upload();check(d.querySelector('#pbImportConfirm'),'Prévia não abriu');check(d.querySelector('#modalRoot').textContent.includes('1 erro'),'Linha inválida não sinalizada');check(api.state.transactions.length===n,'Importação creditou saldo');await click('#pbImportConfirm');
  const select=d.querySelector('[data-pb-ev="QA-PB"]');check(select,'Registro não importado');const ev=[...select.options].find(o=>o.value);check(ev,'Evento indisponível');select.value=ev.value;select.dispatchEvent(new w.Event('change',{bubbles:true}));await click('[data-pb-post="QA-PB"]');await pause(30);check(api.state.transactions.length===n+1,'Lançamento incorreto');check(api.state.pagbankImported.find(x=>x.external_id==='QA-PB').event_id===ev.value,'Vínculo perdido');await upload();check(d.querySelector('#pbImportConfirm').disabled,'ID duplicado aceito');check(api.state.transactions.length===n+1,'Duplicação de crédito');
 });
 await scenario('PDV: catálogo operacional editar produto sem configuração técnica',async()=>{reset('maquininha','cobrar');check(!d.querySelector('[data-subtab="config"]'),'Configuração técnica exposta');await click('#uPdvAddProd');await click('[data-edit-mp]');const f=d.querySelector('#uMpForm');f.elements.name.value='Produto QA';f.requestSubmit();check(api.state.posMachineProducts[0].name==='Produto QA','Produto não editado');});
 const report={screens,controls,disabled,actions,exports,formsOpened:forms.length,filesChecked:filesChecked.length,fileErrors,scenarios,unbound,nested,nestedUnbound,nestedErrors,formsInventoried:formInventory.size,formInventory:[...formInventory],stateChanges,unpersisted,skipped,noEffect,actionErrors,routeErrors};report.width=frame.contentWindow.innerWidth;out.textContent='CONCLUÍDO\n'+JSON.stringify(report,null,2);await fetch('/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});document.querySelector('#run').disabled=false;
};
