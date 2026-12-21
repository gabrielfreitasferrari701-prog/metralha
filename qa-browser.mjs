const out=document.querySelector('#result'),frame=document.querySelector('#app');
const routeMap={
 dashboard:[''],gerencia:[''],agenda:['','tarefas','reunioes'],lojinha:['produtos','estoque','pedidos','comercial','encomendas','retirada','posvenda','pdv','cupons','formularios','pagina','config'],
 eventos:['lista','geral','ingressos','pedidos','porta','pdv','promoters','financeiro','operacao','config'],maquininha:['vendas','cobrar','turnos','config'],
 viagens:['lista','geral','inscricoes','documentos','onibus','programacao','tarefas','checklist','quartos','financeiro','config'],
 membros:['lista','pedidos','planos','parceiros','carteirinha','operacao','cargos'],financeiro:['rotina','projecao','vencimentos','extrato','receber','pagar','conciliacao','reembolsos','planejamento','diretorias','prestacao','parcerias','relatorios','metas','custos','viabilidade','consolidado','contas','config'],
 esportes:['times','atletas','calendario','operacao','solicitacoes'],formularios:[''],institucional:['patrimonio','patrocinadores','diretorias','documentos','transicao','comunicados'],site:['aviso','inicio','paginas','atletica','rodape','politicas','versoes','midias','campanhas'],historico:[''],turmas:[''],perfil:['carteirinha','conta','aparencia','turma','documentos','plano']
};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const descr=b=>[b.id?'#'+b.id:'',[...b.attributes].filter(x=>x.name.startsWith('data-')).map(x=>x.name).join(','),(b.getAttribute('aria-label')||b.title||b.textContent).trim().replace(/\s+/g,' ').slice(0,65)].filter(Boolean).join(' ');
const visible=b=>!!(b.getClientRects().length&&!b.closest('[hidden],.hidden'));
document.querySelector('#run').onclick=async()=>{
 document.querySelector('#run').disabled=true;
 localStorage.clear();sessionStorage.clear();
 frame.src='/admin.html';
 for(let n=0;n<80&&!frame.contentWindow?.qaApi;n++)await pause(50);
 let w=frame.contentWindow,d=w.document; if(!w.qaApi){out.textContent='FALHA: app não iniciou';return;}
 const api=w.qaApi;
 // Grant admin only to fixture member for complete menu visibility; this state stays local.
 const me=api.state.members?.find(m=>String(m.email).toLowerCase()===String(api.state.user.email).toLowerCase());if(me)me.isAdmin=true;
 for(const t of api.state.trips||[]) t.manageLodging=true;
 const base=structuredClone(api.state);let screens=0,controls=0,disabled=0,unbound=[],routeErrors=[],forms=[],noEffect=[],actionErrors=[],exports=0,actions=0,filesChecked=[],fileErrors=[],scenarios=[];
 const issue=(list,x)=>{if(list.length<1000)list.push(x)};
 const reset=(r,s)=>{api.closeModal();d.querySelector('#drawerRoot')?.remove();for(const k of Object.keys(api.state))delete api.state[k];Object.assign(api.state,structuredClone(base));api.navigate(r,s||null);};
 const active=()=>d.querySelector('#mainContent');
 const bindings=b=>{if(b.onclick||w.qaListeners.get(b)?.has('click'))return 'direct';if(b.closest('form')&&(b.type==='submit'||!b.getAttribute('type')))return 'submit';if(b.closest('summary'))return 'native';for(let p=b.parentElement;p&&p!==d.body;p=p.parentElement)if(p.onclick||w.qaListeners.get(p)?.has('click'))return 'delegated';return 'none'};
 const capture=()=>[active()?.innerHTML,d.querySelector('#modalRoot')?.innerHTML,d.querySelector('#drawerRoot')?.innerHTML,d.querySelector('#toastRoot')?.textContent,w.location.hash,JSON.stringify(api.state),w.qaDownloads.length,w.qaExternal.length,[...d.querySelectorAll('input,select,textarea')].map(e=>[e.id,e.name,e.value,e.checked,e.disabled]).flat().join('|')].join('\n');
 for(const [r,subs] of Object.entries(routeMap))for(const s of subs){
  const route=r+(s?'/'+s:'');reset(r,s);await pause(0);screens++;
  const errStart=w.qaErrors.length;const main=active();
  if(main?.textContent.includes('Sem acesso a este módulo'))issue(routeErrors,route+': bloqueado na fixture');
  const bs=[...main.querySelectorAll('button')].filter(visible);controls+=bs.length;disabled+=bs.filter(b=>b.disabled).length;
  for(const b of bs.filter(b=>!b.disabled&&!b.closest('form')))if(bindings(b)==='none')issue(unbound,route+': '+descr(b));
  // Exercise one representative of every action signature; avoid actions with external side effects (also blocked by mock/CSP).
  const signatures=new Set();const candidates=bs.filter(b=>!b.disabled&&!b.closest('form')&&!b.closest('.subtabs,.fin-navigation')&&!b.closest('details:not([open])')&&b.id!=='btnLogout');
  for(const first of candidates){
   let sig=first.id||[...first.attributes].filter(x=>x.name.startsWith('data-')).map(x=>x.name).join(':')||descr(first);
   if(signatures.has(sig))continue;signatures.add(sig);
   // Reset the fixture per action (no Supabase or production writes).
   reset(r,s);await pause(20);
   const now=[...active().querySelectorAll('button')].filter(visible);
   let b=first.id?d.getElementById(first.id):now.find(x=>descr(x)===descr(first));
   if(!b||b.disabled)continue;
   let before=capture(),start=w.qaErrors.length,dl=w.qaDownloads.length;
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
    if(w.qaErrors.length>start)issue(actionErrors,route+': '+descr(b)+' → '+w.qaErrors.slice(start).join(' | '));
   }catch(e){issue(actionErrors,route+': '+descr(b)+' → '+e.message)}
  }
  if(w.qaErrors.length>errStart)for(const e of w.qaErrors.slice(errStart))issue(routeErrors,route+': '+e);
  out.textContent=JSON.stringify({screens,controls,disabled,actions,exports,formsOpened:forms.length,filesChecked:filesChecked.length,fileErrors,scenarios,unbound,noEffect,actionErrors,routeErrors},null,2);
 }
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
 out.textContent='CONCLUÍDO\n'+JSON.stringify({screens,controls,disabled,actions,exports,formsOpened:forms.length,filesChecked:filesChecked.length,fileErrors,scenarios,unbound,noEffect,actionErrors,routeErrors},null,2);document.querySelector('#run').disabled=false;
};
