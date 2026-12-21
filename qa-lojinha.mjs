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
 const report={screens,controls,disabled,actions,exports,formsOpened:forms.length,filesChecked:filesChecked.length,fileErrors,scenarios,unbound,nested,nestedUnbound,nestedErrors,formsInventoried:formInventory.size,formInventory:[...formInventory],stateChanges,unpersisted,skipped,noEffect,actionErrors,routeErrors};report.scope="lojinha";report.width=frame.contentWindow.innerWidth;out.textContent='CONCLUÍDO\n'+JSON.stringify(report,null,2);await fetch('/qa-result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(report)});document.querySelector('#run').disabled=false;
};
