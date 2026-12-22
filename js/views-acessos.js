import { supabase } from './supabase.js';
import { AREAS } from './acesso.js';

const ORG = 'org-metralha';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

function personCard(person, reload) {
  const card = el('form', 'card');
  card.style.marginBottom = '12px';
  card.append(el('h3', 'card-title', person.email || person.user_id));
  if (!person.roles.length) card.append(el('p', 'text-muted', 'Sem acesso ao painel.'));
  for (const [role, label, hint] of AREAS) {
    const row = el('label');
    row.style.cssText = 'display:flex;gap:10px;align-items:flex-start;padding:7px 0;cursor:pointer';
    const box = el('input');
    box.type = 'checkbox';
    box.value = role;
    box.checked = person.roles.includes(role);
    const text = el('span');
    text.append(el('strong', '', label), el('span', 'text-muted', ` — ${hint}`));
    row.append(box, text);
    card.append(row);
  }
  const status = el('p', 'text-muted');
  status.setAttribute('role', 'status');
  const save = el('button', 'btn btn-primary btn-sm', 'Salvar acesso');
  save.type = 'submit';
  card.append(save, status);
  card.addEventListener('submit', async event => {
    event.preventDefault();
    const roles = [...card.querySelectorAll('input:checked')].map(box => box.value);
    save.disabled = true;
    status.textContent = 'Salvando...';
    const { error } = await supabase.rpc('acesso_definir', { p_org: ORG, p_user: person.user_id, p_roles: roles });
    save.disabled = false;
    if (error) status.textContent = `Não foi salvo: ${error.message}`;
    else reload(`Acesso de ${person.email} salvo. Vale a partir da próxima vez que a pessoa abrir o painel.`);
  });
  return card;
}

export function renderAcessos() {
  return {
    html: `<div class="page-header"><h1>Acessos</h1><p class="text-muted">Quem pode entrar no painel e quais áreas cada pessoa vê.</p></div>
      <div class="card" style="margin-bottom:12px"><h3 class="card-title">Adicionar uma pessoa</h3>
        <p class="text-muted">1. No Supabase, abra Authentication, Users, Add user, Create new user. Informe o e-mail e uma senha, com "Auto Confirm User" marcado.<br>2. Volte aqui, marque as áreas dela e salve.</p>
        <a class="btn btn-secondary btn-sm" href="https://supabase.com/dashboard/project/vakrcuhpxkscvvqpqbvt/auth/users" target="_blank" rel="noopener" style="text-decoration:none">Abrir usuários no Supabase</a></div>
      <div id="acessoList"></div>`,
    bind: root => {
      const list = root.querySelector('#acessoList');
      const load = async message => {
        list.replaceChildren(el('p', 'text-muted', 'Carregando...'));
        const { data, error } = await supabase.rpc('acesso_listar', { p_org: ORG });
        if (error) {
          const retry = el('button', 'btn btn-secondary btn-sm', 'Tentar de novo');
          retry.type = 'button';
          retry.addEventListener('click', () => load());
          list.replaceChildren(el('p', '', `Não foi possível carregar: ${error.message}`), retry);
          return;
        }
        const note = message ? [el('p', '', message)] : [];
        list.replaceChildren(...note, ...data.map(person => personCard(person, load)));
      };
      load();
    }
  };
}
