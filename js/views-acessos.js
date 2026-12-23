// Acessos: quem entra no painel, o que vê e como é convidado.
import { painel } from './supabase.js';
import { AREAS, CHAVES, FUNCOES, modeloDe, limpar, frase, rotasDe } from './acesso.js';
import { dialable } from './person-core.js';
import { esc } from './store.js';

let cache = null;
const iniciais = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('');
const nomesDe = f => (f || []).map(x => FUNCOES[x]?.nome).filter(Boolean).join(' e ');
const linkDe = token => `${location.origin}/admin#convite=${token}`;
const dias = d => Math.floor((Date.now() - new Date(d).getTime()) / 864e5);
const quando = d => d ? new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'nunca';
const viu = d => !d ? 'ainda não entrou' : dias(d) <= 0 ? 'entrou hoje' : dias(d) === 1 ? 'entrou ontem' : `entrou há ${dias(d)} dias`;
const diferente = p => p.perms && JSON.stringify(limpar(p.perms)) !== JSON.stringify(limpar(modeloDe(p.funcoes)));
const MENU = { dashboard: 'Início', agenda: 'Agenda', lojinha: 'Lojinha', eventos: 'Eventos', viagens: 'Viagens', membros: 'Membros', financeiro: 'Financeiro', esportes: 'Esportes', site: 'Meu Site', maquininha: 'Maquininha' };

/* O celular ao lado mostra o menu que a pessoa vai receber. */
export function previa(nome, funcoes, perms) {
  const itens = rotasDe(perms, funcoes.includes('presidencia')).filter(r => MENU[r]);
  return `<div class="ac-phone"><div class="ac-screen"><strong>Olá, ${esc(String(nome || '').split(' ')[0] || 'você')}</strong><span class="ac-sub">${esc(nomesDe(funcoes))}</span>
    ${itens.map(r => { const n = perms.areas[r]; return `<div class="ac-item"><span>${MENU[r]}</span>${n ? `<em class="ac-lv ac-lv${n}">${n === 2 ? 'edita' : 'só vê'}</em>` : ''}</div>`; }).join('')}</div></div>
    <p class="ac-frase">${esc(String(nome || 'A pessoa').split(' ')[0])} ${esc(frase(perms))}</p>`;
}

function ajusteHtml(nome, funcoes, perms) {
  return `<div class="ac-adjust"><div class="ac-areas">${AREAS.map(([id, rotulo, resumo, abas]) => `<fieldset class="ac-area"><div class="ac-area-head"><legend>${rotulo}<small>${resumo}</small></legend>
      <div class="ac-seg" role="group" aria-label="${rotulo}">${['Não vê', 'Só vê', 'Edita'].map((t, n) => `<button type="button" class="ac-opt ac-opt${n} ${perms.areas[id] === n ? 'on' : ''}" aria-pressed="${perms.areas[id] === n}" data-area="${id}" data-nivel="${n}">${t}</button>`).join('')}</div></div>
      ${abas.length && perms.areas[id] ? `<div class="ac-chips">${abas.map(([aba, t]) => { const fora = perms.abas[id]?.includes(aba); return `<button type="button" class="ac-chip ${fora ? 'off' : ''}" aria-pressed="${!fora}" data-aba="${id}:${aba}">${t}</button>`; }).join('')}</div>` : ''}</fieldset>`).join('')}
      <h4 class="ac-h">Permissões delicadas</h4><div class="ac-keys">${CHAVES.map(([id, t]) => `<label class="ac-key"><span>${t}</span><input type="checkbox" data-chave="${id}" ${perms.chaves[id] ? 'checked' : ''}/></label>`).join('')}</div></div>
    <aside class="ac-preview">${previa(nome, funcoes, perms)}</aside></div>`;
}

/* Passos: pessoa, função, ajuste, envio. `inicial` pula o que já se sabe. */
function assistente(ctx, inicial, recarregar) {
  const d = { nome: '', email: '', telefone: '', funcoes: [], perms: null, ...structuredClone(inicial || {}) };
  const editando = !!d.id;
  const membros = ctx.state.members || [];
  let passo = inicial?.passo || 1, link = '', ocupado = false, aviso = '';
  const desenhar = root => {
    const corpo = root.querySelector('#acWiz');
    const pontos = `<div class="ac-steps">${[1, 2, 3, 4].map(n => `<i class="${n <= passo ? 'on' : ''}"></i>`).join('')}<small>Passo ${passo} de ${editando ? 3 : 4}</small></div>`;
    const erro = `<p class="text-danger" role="alert">${esc(aviso)}</p>`;
    if (passo === 1) corpo.innerHTML = `${pontos}<div class="form-group"><label class="form-label" for="acNome">Quem você vai convidar?</label><input class="input" id="acNome" value="${esc(d.nome)}" autocomplete="off" placeholder="Digite o nome"/></div><div id="acSug"></div>
      <div class="ac-two"><div class="form-group"><label class="form-label" for="acEmail">E-mail para entrar</label><input class="input" id="acEmail" type="email" value="${esc(d.email)}"/></div><div class="form-group"><label class="form-label" for="acTel">WhatsApp</label><input class="input" id="acTel" inputmode="tel" value="${esc(d.telefone)}"/></div></div>${erro}
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="button" class="btn btn-primary" data-ir="2">Continuar</button></div>`;
    if (passo === 2) corpo.innerHTML = `${pontos}<p class="form-label">Qual a função de ${esc(d.nome.split(' ')[0])}?</p><div class="ac-roles">${Object.entries(FUNCOES).map(([id, f]) => `<button type="button" class="ac-role ${d.funcoes.includes(id) ? 'on' : ''}" aria-pressed="${d.funcoes.includes(id)}" data-funcao="${id}"><strong>${f.nome}</strong><small>${f.resumo}</small></button>`).join('')}</div><p class="text-muted">Quem acumula duas funções marca as duas e soma os acessos.</p>${erro}
      <div class="modal-footer">${editando ? '<button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button>' : '<button type="button" class="btn btn-secondary" data-ir="1">Voltar</button>'}<button type="button" class="btn btn-primary" data-ir="3">Continuar</button></div>`;
    if (passo === 3) corpo.innerHTML = `${pontos}${ajusteHtml(d.nome, d.funcoes, d.perms)}${erro}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-ir="2">Voltar</button><button type="button" class="btn btn-primary" id="acFim" ${ocupado ? 'disabled' : ''}>${ocupado ? 'Salvando...' : editando ? 'Salvar acesso' : 'Gerar convite'}</button></div>`;
    if (passo === 4) {
      const msg = `Oi, ${d.nome.split(' ')[0]}! Seu acesso ao painel da Metralha está liberado como ${nomesDe(d.funcoes)}. Crie sua senha aqui: ${link} O link vale por 7 dias e só funciona uma vez.`;
      const tel = dialable(d.telefone);
      corpo.innerHTML = `${pontos}<p><strong>Convite pronto para ${esc(d.nome)}</strong></p><div class="ac-bubble">${esc(msg)}</div>
        <a class="btn btn-primary ac-full" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(msg)}">${tel ? 'Abrir o WhatsApp' : 'Escolher o contato no WhatsApp'}</a>
        <button type="button" class="btn btn-secondary ac-full" id="acCopiar">Copiar link</button><p class="text-muted">O link aparece só agora. Se perder, gere outro.</p>
        <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Fechar</button></div>`;
    }
    ligar(root);
  };
  const sugerir = root => {
    const q = d.nome.trim().toLowerCase(), caixa = root.querySelector('#acSug');
    const achados = q.length < 2 ? [] : membros.filter(m => m.name?.toLowerCase().includes(q) && m.name.toLowerCase() !== q).slice(0, 4);
    caixa.innerHTML = achados.map(m => `<button type="button" class="ac-sug" data-membro="${esc(m.id)}"><span class="ac-av">${esc(iniciais(m.name))}</span><span><strong>${esc(m.name)}</strong><small>${esc([m.turma, m.phone || 'sem telefone'].filter(Boolean).join(' · '))}</small></span></button>`).join('');
    caixa.querySelectorAll('[data-membro]').forEach(b => b.addEventListener('click', () => {
      const m = membros.find(x => String(x.id) === b.dataset.membro);
      Object.assign(d, { nome: m.name, email: m.email || d.email, telefone: m.phone || d.telefone });
      desenhar(root);
    }));
  };
  const ligar = root => {
    root.querySelectorAll('#acWiz [data-close-modal]').forEach(b => b.addEventListener('click', ctx.closeModal));
    if (passo === 1) {
      const campo = (id, chave) => root.querySelector(id).addEventListener('input', e => { d[chave] = e.target.value; if (chave === 'nome') sugerir(root); });
      campo('#acNome', 'nome'); campo('#acEmail', 'email'); campo('#acTel', 'telefone'); sugerir(root);
    }
    root.querySelectorAll('[data-ir]').forEach(b => b.addEventListener('click', () => {
      const alvo = Number(b.dataset.ir);
      aviso = '';
      if (alvo === 2 && passo === 1 && (!d.nome.trim() || !/^\S+@\S+\.\S+$/.test(d.email.trim()))) aviso = 'Preencha o nome e um e-mail válido.';
      else if (alvo === 3 && !d.funcoes.length) aviso = 'Escolha a função.';
      else { passo = alvo; if (alvo === 3 && !d.perms) d.perms = limpar(modeloDe(d.funcoes)); }
      desenhar(root);
    }));
    root.querySelectorAll('[data-funcao]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.funcao;
      d.funcoes = d.funcoes.includes(id) ? d.funcoes.filter(x => x !== id) : [...d.funcoes, id];
      d.perms = null; desenhar(root);
    }));
    const redesenhaAjuste = () => { const pos = root.querySelector('.modal-box').scrollTop; desenhar(root); root.querySelector('.modal-box').scrollTop = pos; };
    root.querySelectorAll('[data-area]').forEach(b => b.addEventListener('click', () => { d.perms.areas[b.dataset.area] = Number(b.dataset.nivel); redesenhaAjuste(); }));
    root.querySelectorAll('[data-aba]').forEach(b => b.addEventListener('click', () => {
      const [area, aba] = b.dataset.aba.split(':'), fora = d.perms.abas[area] || [];
      d.perms.abas[area] = fora.includes(aba) ? fora.filter(x => x !== aba) : [...fora, aba];
      redesenhaAjuste();
    }));
    root.querySelectorAll('[data-chave]').forEach(b => b.addEventListener('change', () => { d.perms.chaves[b.dataset.chave] = b.checked; redesenhaAjuste(); }));
    root.querySelector('#acFim')?.addEventListener('click', async () => {
      ocupado = true; aviso = ''; desenhar(root);
      try {
        if (editando) {
          await painel('atualizar', { id: d.id, funcoes: d.funcoes, perms: d.perms });
          ctx.closeModal(); ctx.toast('Acesso salvo. Já está valendo.');
        } else {
          const r = await painel('convidar', d);
          link = linkDe(r.token); passo = 4;
        }
        recarregar();
      } catch (e) { aviso = e.message; }
      ocupado = false;
      if (root.querySelector('#acWiz')) desenhar(root);
    });
    root.querySelector('#acCopiar')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(link); ctx.toast('Link copiado.'); } catch { ctx.toast('Não deu para copiar. Selecione o texto da mensagem.'); }
    });
  };
  if (passo === 3 && !d.perms) d.perms = limpar(modeloDe(d.funcoes));
  ctx.openModal(editando ? `Acesso de ${esc(d.nome)}` : 'Convidar pessoa', '<div id="acWiz"></div>', desenhar, true);
}

function ficha(ctx, p, dados, recarregar) {
  const hist = dados.historico.filter(h => h.user_id === p.id || h.email === p.email).slice(0, 12);
  const linhas = p.admin ? '<p>Administrador: vê e altera tudo. O acesso de um administrador não muda por aqui.</p>' : `
    <div class="ac-box"><h4 class="ac-h">Pode fazer</h4>${[2, 1, 0].map(n => { const v = AREAS.filter(a => p.perms.areas[a[0]] === n).map(a => a[1]); return v.length ? `<p><em class="ac-lv ac-lv${n}">${['não vê', 'só vê', 'edita'][n]}</em> ${v.join(', ')}</p>` : ''; }).join('')}
      <p class="text-muted">${CHAVES.filter(c => p.perms.chaves[c[0]]).map(c => c[1]).join(' · ') || 'Nenhuma permissão delicada'}</p>${diferente(p) ? '<p><span class="ac-tag wait">diferente do cargo</span></p>' : ''}</div>`;
  const podeMexer = !p.admin && !p.eu;
  const senhaNova = dados.admin ? '<button type="button" class="btn btn-secondary btn-sm" data-ac="senha">Novo link de senha</button>' : '';
  ctx.openModal(esc(p.nome), `<p class="text-muted">${esc([p.admin ? 'Administrador' : nomesDe(p.funcoes), p.email, viu(p.visto)].join(' · '))}</p>${linhas}
    ${podeMexer ? `<div class="ac-actions">${p.status === 'ativo' ? '<button type="button" class="btn btn-primary btn-sm" data-ac="mudar">Mudar acesso</button><button type="button" class="btn btn-secondary btn-sm" data-ac="ver">Ver como essa pessoa</button>${senhaNova}<button type="button" class="btn btn-secondary btn-sm" data-ac="pausado">Pausar</button><button type="button" class="btn btn-danger btn-sm" data-ac="encerrado">Encerrar</button>' : '<button type="button" class="btn btn-primary btn-sm" data-ac="ativo">Reativar</button>'}</div>` : ''}
    <div class="ac-box"><h4 class="ac-h">Histórico deste acesso</h4>${hist.map(h => `<div class="ac-log"><strong>${esc(h.autor_nome || '')}: ${esc(h.acao)}</strong><small>${quando(h.em)}</small></div>`).join('') || '<p class="text-muted">Nada registrado ainda.</p>'}</div>`, root => {
    root.querySelectorAll('[data-ac]').forEach(b => b.addEventListener('click', async () => {
      const ac = b.dataset.ac;
      if (ac === 'mudar') return assistente(ctx, { id: p.id, nome: p.nome, email: p.email, funcoes: p.funcoes, perms: p.perms, passo: 3 }, recarregar);
      if (ac === 'senha') return assistente(ctx, { nome: p.nome, email: p.email, telefone: p.telefone, funcoes: p.funcoes, perms: p.perms, passo: 3 }, recarregar);
      if (ac === 'ver') { ctx.closeModal(); return ctx.verComo(p); }
      if (ac === 'encerrado' && b.dataset.certeza !== '1') { b.dataset.certeza = '1'; b.textContent = 'Toque de novo para encerrar'; return; }
      b.disabled = true;
      try { await painel('atualizar', { id: p.id, status: ac }); ctx.closeModal(); ctx.toast(ac === 'ativo' ? 'Acesso reativado.' : ac === 'pausado' ? 'Acesso pausado.' : 'Acesso encerrado.'); recarregar(); }
      catch (e) { ctx.toast(e.message); b.disabled = false; }
    }));
  });
}

function trocaDeGestao(ctx, ativos, recarregar) {
  ctx.openModal('Troca de gestão', `<p class="text-muted">Marque quem sai. O histórico de cada pessoa fica guardado. Depois é só convidar a nova diretoria.</p><form id="acTroca">${ativos.map(p => `<label class="ac-key"><span>${esc(p.nome)} <small>${esc(nomesDe(p.funcoes))}</small></span><input type="checkbox" value="${esc(p.id)}"/></label>`).join('') || '<p>Não há ninguém além dos administradores.</p>'}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger">Encerrar marcados</button></div></form>`, root => {
    root.querySelector('#acTroca').addEventListener('submit', async e => {
      e.preventDefault();
      const ids = [...e.target.querySelectorAll('input:checked')].map(x => x.value);
      if (!ids.length) return ctx.toast('Marque pelo menos uma pessoa.');
      e.target.querySelector('.btn-danger').disabled = true;
      try { for (const id of ids) await painel('atualizar', { id, status: 'encerrado' }); ctx.closeModal(); ctx.toast(`${ids.length} acesso(s) encerrado(s).`); }
      catch (err) { ctx.toast(err.message); }
      recarregar();
    });
  });
}

function tela(dados) {
  const ativos = dados.pessoas.filter(p => p.status === 'ativo'), parados = dados.pessoas.filter(p => p.status !== 'ativo');
  const vez = c => new Date(c.expira_em) > new Date();
  const esperando = dados.convites.filter(c => vez(c) && !ativos.some(p => p.email === c.email));
  const lugar = p => `<button type="button" class="ac-seat" data-pessoa="${esc(p.id)}"><span class="ac-av ${p.admin ? 'adm' : ''}">${esc(iniciais(p.nome))}</span><span><strong>${esc(p.nome)}</strong><small>${viu(p.visto)}${!p.admin && p.visto && dias(p.visto) >= 60 ? ' · parado há muito tempo' : ''}</small></span>${diferente(p) ? '<em class="ac-tag wait">ajustado</em>' : ''}</button>`;
  const grupo = (titulo, pessoas, funcao) => `<div class="ac-group"><h4 class="ac-h">${titulo}</h4>${pessoas.map(lugar).join('')}
    ${funcao && !pessoas.length ? `<button type="button" class="ac-seat vac" data-convidar="${funcao}"><span class="ac-av">+</span><span><strong>Convidar</strong><small>Ninguém ainda</small></span></button>` : ''}</div>`;
  return `<div class="ac-kpis"><div><strong>${ativos.length}</strong> com acesso</div><div class="wait"><strong>${esperando.length}</strong> convite(s) esperando</div><div><strong>${parados.length}</strong> parado(s)</div></div>
    ${esperando.map(c => `<div class="ac-pending"><span><strong>${esc(c.nome)} ainda não abriu o convite</strong><small>${esc(nomesDe(c.funcoes))} · enviado ${quando(c.criado_em)} · vale até ${quando(c.expira_em)}</small></span><button type="button" class="btn btn-secondary btn-sm" data-novo="${esc(c.id)}">Gerar novo link</button><button type="button" class="btn btn-secondary btn-sm" data-cancelar="${esc(c.id)}">Cancelar</button></div>`).join('')}
    <div class="ac-grid">${grupo('Administradores', ativos.filter(p => p.admin))}${Object.entries(FUNCOES).map(([id, f]) => grupo(f.nome, ativos.filter(p => !p.admin && p.funcoes.includes(id)), id)).join('')}
    ${parados.length ? grupo('Pausados e encerrados', parados) : ''}</div>`;
}

export function renderAcessos(ctx) {
  return {
    html: `<div class="page-header ac-top"><div><h1>Acessos</h1><p class="text-muted">A diretoria, por função. Só entra quem recebe convite.</p></div><div class="ac-actions"><button type="button" class="btn btn-secondary btn-sm" id="acTrocaBtn">Troca de gestão</button><button type="button" class="btn btn-primary" id="acConvidar">Convidar pessoa</button></div></div><div id="acArea"></div>`,
    bind: root => {
      const area = root.querySelector('#acArea');
      const pintar = () => {
        area.innerHTML = tela(cache);
        area.querySelectorAll('[data-pessoa]').forEach(b => b.addEventListener('click', () => ficha(ctx, cache.pessoas.find(p => p.id === b.dataset.pessoa), cache, carregar)));
        area.querySelectorAll('[data-convidar]').forEach(b => b.addEventListener('click', () => assistente(ctx, { funcoes: [b.dataset.convidar] }, carregar)));
        area.querySelectorAll('[data-novo]').forEach(b => b.addEventListener('click', () => { const c = cache.convites.find(x => x.id === b.dataset.novo); assistente(ctx, { nome: c.nome, email: c.email, telefone: c.telefone || '', funcoes: c.funcoes, perms: c.perms, passo: 3 }, carregar); }));
        area.querySelectorAll('[data-cancelar]').forEach(b => b.addEventListener('click', async () => { b.disabled = true; try { await painel('cancelarConvite', { id: b.dataset.cancelar }); await carregar(); } catch (e) { ctx.toast(e.message); b.disabled = false; } }));
      };
      const carregar = async () => {
        if (!cache) area.innerHTML = '<p class="text-muted">Carregando...</p>';
        try {
          const dados = await painel('listar');
          const mudou = JSON.stringify(dados) !== JSON.stringify(cache) || !area.querySelector('.ac-grid');
          cache = dados;
          if (mudou && area.isConnected) pintar();
        } catch (e) {
          if (cache) return ctx.toast(e.message);
          area.innerHTML = `<p>Não foi possível carregar: ${esc(e.message)}</p><button type="button" class="btn btn-secondary btn-sm" id="acDeNovo">Tentar de novo</button>`;
          area.querySelector('#acDeNovo').addEventListener('click', carregar);
        }
      };
      root.querySelector('#acConvidar').addEventListener('click', () => assistente(ctx, null, carregar));
      root.querySelector('#acTrocaBtn').addEventListener('click', () => trocaDeGestao(ctx, (cache?.pessoas || []).filter(p => !p.admin && !p.eu && p.status === 'ativo'), carregar));
      if (cache) pintar();
      carregar();
    }
  };
}
