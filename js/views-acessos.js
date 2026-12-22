import { supabase } from './supabase.js';
import { AREAS } from './acesso.js';

const ORG = 'org-metralha';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

const labelOf = role => (AREAS.find(a => a[0] === role) || [role, role])[1];
// Guarda o que já foi carregado: redesenhar a tela não volta para "Carregando...".
let cache = null;
let openId = '';

function personName(person, members) {
  const email = (person.email || '').toLowerCase();
  const member = email && members.find(m => (m.email || '').toLowerCase() === email);
  return person.full_name || member?.name || email.split('@')[0] || person.user_id;
}

function personRow(person, name, reload) {
  const item = el('details', 'acc-person');
  item.open = openId === person.user_id;
  const summary = el('summary');
  summary.append(el('span', 'acc-name', name), el('span', person.roles.length ? 'acc-tag' : 'acc-tag is-waiting', person.roles.length ? person.roles.map(labelOf).join(', ') : 'Sem acesso'));
  const form = el('form', 'acc-form');
  form.append(el('p', 'text-muted', person.email || person.user_id));
  for (const [role, label, hint] of AREAS) {
    const row = el('label', 'acc-area');
    const box = el('input');
    box.type = 'checkbox';
    box.value = role;
    box.checked = person.roles.includes(role);
    const text = el('span');
    text.append(el('strong', '', label), el('span', 'text-muted', hint));
    row.append(box, text);
    form.append(row);
  }
  const status = el('p', 'text-muted');
  status.setAttribute('role', 'status');
  const save = el('button', 'btn btn-primary btn-sm', 'Salvar acesso');
  save.type = 'submit';
  form.append(save, status);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const roles = [...form.querySelectorAll('input:checked')].map(box => box.value);
    save.disabled = true;
    status.textContent = 'Salvando...';
    const { error } = await supabase.rpc('acesso_definir', { p_org: ORG, p_user: person.user_id, p_roles: roles });
    save.disabled = false;
    if (error) status.textContent = `Não foi salvo: ${error.message}`;
    else { openId = ''; reload(`Acesso de ${name} salvo. Vale a partir da próxima vez que a pessoa abrir o painel.`); }
  });
  item.append(summary, form);
  // Uma pessoa aberta por vez.
  item.addEventListener('toggle', () => {
    if (item.open) {
      openId = person.user_id;
      item.parentElement?.querySelectorAll('details[open]').forEach(other => { if (other !== item) other.open = false; });
    } else if (openId === person.user_id) openId = '';
  });
  return item;
}

export function renderAcessos(ctx = {}) {
  const members = ctx.state?.members || [];
  return {
    html: `<div class="page-header"><h1>Acessos</h1><p class="text-muted">Quem pode entrar no painel e quais áreas cada pessoa vê.</p></div>
      <div class="card" style="margin-bottom:12px"><h3 class="card-title">Liberar uma pessoa</h3>
        <p class="text-muted">1. A pessoa abre o painel, toca em "Criar conta" e preenche nome, e-mail e senha.<br>2. Ela aparece no começo desta lista, sem acesso. Confirme que é ela mesma, toque no nome, marque as áreas e salve.<br>Quem recebe qualquer área consegue ler os dados do painel, então libere só quem é da diretoria.</p></div>
      <div id="acessoList"></div>`,
    bind: root => {
      const list = root.querySelector('#acessoList');
      const paint = message => {
        const sorted = cache.map(person => ({ person, name: personName(person, members) }))
          .sort((a, b) => Number(a.person.roles.length > 0) - Number(b.person.roles.length > 0) || a.name.localeCompare(b.name, 'pt-BR'));
        const box = el('div', 'card acc-list');
        box.append(...sorted.map(({ person, name }) => personRow(person, name, load)));
        list.replaceChildren(...(message ? [el('p', '', message)] : []), box);
      };
      const load = async message => {
        if (!cache) list.replaceChildren(el('p', 'text-muted', 'Carregando...'));
        const { data, error } = await supabase.rpc('acesso_listar', { p_org: ORG });
        if (error) {
          const retry = el('button', 'btn btn-secondary btn-sm', 'Tentar de novo');
          retry.type = 'button';
          retry.addEventListener('click', () => load());
          list.replaceChildren(el('p', '', `Não foi possível carregar: ${error.message}`), retry);
          return;
        }
        const same = !message && JSON.stringify(data) === JSON.stringify(cache);
        cache = data;
        if (!same) paint(message);
      };
      if (cache) paint();
      load();
    }
  };
}
