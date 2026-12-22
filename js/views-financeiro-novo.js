import { supabase } from './supabase.js';
import { ORG, parseCents, money, today, brDate, friendlyError, personKey, groupByPerson } from './fin-core.js';

const PAGE = 50;
const CENTERS = [['geral', 'Geral'], ['bateria', 'Bateria'], ['esportes', 'Esportes'], ['eventos', 'Eventos'], ['lojinha', 'Lojinha'], ['viagens', 'Viagens'], ['associacao', 'Associação']];
const TABS = [['resumo', 'Visão geral'], ['extrato', 'Extrato'], ['lancar', 'Lançar'], ['transferir', 'Transferir'], ['pagar', 'A pagar'], ['receber', 'A receber'], ['comprovantes', 'Comprovantes'], ['contas', 'Contas'], ['fechamento', 'Fechar mês']];
const view = { tab: 'resumo', account: '', from: today().slice(0, 8) + '01', to: today(), search: '', offset: 0, person: '', personSearch: '' };
let accounts = [];
let turn = 0;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const unwrap = ({ data, error }) => { if (error) throw error; return data; };
const say = (text, kind = 'ok') => {
  const box = host.querySelector('#fnNotice');
  box.textContent = text;
  box.className = `fn-notice ${text ? kind : 'hidden'}`;
};
const field = (label, control) => h('label', { class: 'form-group' }, h('span', { class: 'form-label' }, label), control);
const input = (name, type = 'text', extra = {}) => h('input', { class: 'input', name, type, ...extra });
const select = (name, options, value, extra = {}) => {
  const el = h('select', { class: 'input', name, ...extra }, options.map(([v, t]) => h('option', { value: v }, t)));
  if (value !== undefined) el.value = value;
  return el;
};
const accountOptions = () => accounts.filter(a => a.active).map(a => [a.id, `${a.name} (${money(a.balance_cents)})`]);
const table = (heads, rows) => h('div', { class: 'table-wrap' }, h('table', { class: 'fn-table' },
  h('thead', {}, h('tr', {}, heads.map(t => h('th', {}, t)))),
  h('tbody', {}, rows.map(cells => h('tr', {}, cells.map((c, i) => h('td', { 'data-label': heads[i] }, c)))))));
const card = (title, ...body) => h('section', { class: 'card' }, h('h2', { class: 'card-title' }, title), ...body);

// Um formulário mantém a mesma chave até dar certo, para uma nova tentativa não duplicar o lançamento.
function form(fields, submitLabel, send, done) {
  let key = crypto.randomUUID();
  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, submitLabel);
  return h('form', { class: 'fn-form', onsubmit: async event => {
    event.preventDefault();
    const el = event.currentTarget;
    const data = Object.fromEntries(new FormData(el));
    button.disabled = true;
    button.textContent = 'Enviando...';
    say('');
    try {
      await send(data, key);
      key = crypto.randomUUID();
      await show();
      say(done);
    } catch (error) {
      if (/chave já usada/i.test(error.message)) {
        key = crypto.randomUUID();
        say('A tentativa anterior já tinha sido gravada com outros dados. Confira o Extrato antes de enviar de novo.', 'bad');
      } else say(friendlyError(error), 'bad');
    } finally {
      button.disabled = false;
      button.textContent = submitLabel;
    }
  } }, fields, button);
}

function cents(text, { zero = false, negative = false } = {}) {
  const value = parseCents(text);
  if (value === null || (!zero && value === 0) || (!negative && value < 0)) throw new Error('Valor inválido. Use o formato 1.234,56.');
  return value;
}

const rpc = async (name, args) => unwrap(await supabase.rpc(name, args));
async function receiptsApi(body) {
  const { data, error } = await supabase.functions.invoke('comprovantes', { body });
  if (!error) return data;
  const detail = await error.context?.json?.().catch(() => null);
  throw new Error(detail?.error || error.message);
}
const loadAccounts = async () => {
  accounts = unwrap(await supabase.from('account_balances').select('*').eq('org_id', ORG).order('name'));
};

function needAccount() {
  return card('Nenhuma conta cadastrada', h('p', { class: 'text-muted' }, 'Comece cadastrando a conta da Atlética com o saldo inicial.'),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { view.tab = 'contas'; show(); } }, 'Cadastrar conta'));
}

const screens = {
  async resumo() {
    const [sum] = await rpc('fin_resumo', { p_org: ORG, p_from: view.from, p_to: view.to });
    const stats = [['Receitas', sum.receita_cents], ['Despesas', sum.despesa_cents], ['Resultado', sum.resultado_cents], ['Transferências', sum.transferencias_cents]];
    return [
      periodBar(),
      h('div', { class: 'fn-stats' }, stats.map(([label, v]) => h('div', { class: 'card' }, h('span', { class: 'text-muted' }, label), h('strong', {}, money(v))))),
      accounts.length ? card('Saldo por conta', table(['Conta', 'Saldo atual'], accounts.map(a => [a.name + (a.active ? '' : ' (inativa)'), money(a.balance_cents)]))) : needAccount()
    ];
  },

  async extrato() {
    if (!accounts.length) return [needAccount()];
    if (!accounts.some(a => a.id === view.account)) view.account = accounts[0].id;
    const list = h('div');
    let request = 0;
    const load = async () => {
      const mine = ++request;
      list.replaceChildren(h('p', { class: 'text-muted' }, 'Carregando...'));
      try {
        const rows = await rpc('fin_extrato', { p_account: view.account, p_from: view.from, p_to: view.to, p_search: view.search || null, p_limit: PAGE, p_offset: view.offset });
        if (mine !== request) return;
        const total = Number(rows[0]?.total || 0);
        const move = delta => { view.offset += delta; load(); };
        list.replaceChildren(
          rows.length ? table(['Data', 'Categoria', 'Descrição', 'Valor', 'Saldo', 'Ação'], rows.map(r => [
            brDate(r.date), r.category, r.description,
            h('span', { class: r.value_cents < 0 ? 'fn-out' : 'fn-in' }, money(r.value_cents)),
            money(r.balance_cents),
            r.type !== 'transfer' && !r.refund_of_tx_id ? h('button', { class: 'btn btn-secondary btn-xs', type: 'button', onclick: () => askRefund(r) }, 'Estornar') : '—'
          ])) : h('p', { class: 'text-muted' }, 'Nenhum lançamento no período.'),
          h('div', { class: 'fn-pages' },
            h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: view.offset === 0, onclick: () => move(-PAGE) }, 'Anteriores'),
            h('span', { class: 'text-muted' }, `${total} lançamento(s)`),
            h('button', { class: 'btn btn-secondary btn-sm', type: 'button', disabled: view.offset + PAGE >= total, onclick: () => move(PAGE) }, 'Próximos'))
        );
      } catch (error) {
        if (mine !== request) return;
        list.replaceChildren(h('p', {}, friendlyError(error)), h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: load }, 'Tentar de novo'));
      }
    };
    let timer;
    const picker = select('account', accountOptions(), view.account, { onchange: e => { view.account = e.target.value; view.offset = 0; load(); } });
    const search = input('search', 'search', { value: view.search, placeholder: 'Descrição, categoria ou pessoa', oninput: e => {
      clearTimeout(timer);
      timer = setTimeout(() => { view.search = e.target.value.trim(); view.offset = 0; load(); }, 300);
    } });
    load();
    return [periodBar(), h('div', { class: 'fn-row' }, field('Conta', picker), field('Buscar', search)), card('Extrato', list)];
  },

  async lancar() {
    if (!accounts.length) return [needAccount()];
    return [card('Novo lançamento', form([
      field('Tipo', select('type', [['in', 'Receita (entrada)'], ['out', 'Despesa (saída)']])),
      field('Conta', select('account', accountOptions())),
      field('Valor', input('value', 'text', { inputmode: 'decimal', required: true, placeholder: '0,00' })),
      field('Data', input('date', 'date', { required: true, value: today() })),
      field('Categoria', input('category', 'text', { required: true, maxlength: 80 })),
      field('Centro de custo', select('center', CENTERS, 'geral')),
      field('Descrição', input('description', 'text', { required: true, maxlength: 200 })),
      field('Pessoa ou fornecedor (opcional)', input('counterparty', 'text', { maxlength: 120 }))
    ], 'Lançar', (d, key) => rpc('fin_lancar', {
      p_org: ORG, p_account: d.account, p_type: d.type, p_amount_cents: cents(d.value), p_date: d.date, p_category: d.category.trim(),
      p_description: d.description.trim(), p_key: key, p_cost_center: d.center, p_counterparty: d.counterparty.trim() || null
    }), 'Lançamento gravado.'))];
  },

  async transferir() {
    if (accounts.filter(a => a.active).length < 2) return [card('Transferir', h('p', { class: 'text-muted' }, 'São necessárias duas contas ativas.'))];
    return [card('Transferência entre contas', h('p', { class: 'text-muted' }, 'Não conta como receita nem como despesa.'), form([
      field('De', select('from', accountOptions())),
      field('Para', select('to', accountOptions(), accountOptions()[1][0])),
      field('Valor', input('value', 'text', { inputmode: 'decimal', required: true, placeholder: '0,00' })),
      field('Data', input('date', 'date', { required: true, value: today() })),
      field('Descrição', input('description', 'text', { required: true, maxlength: 200 }))
    ], 'Transferir', (d, key) => {
      if (d.from === d.to) throw new Error('Escolha contas diferentes.');
      return rpc('fin_transferir', { p_org: ORG, p_from: d.from, p_to: d.to, p_amount_cents: cents(d.value), p_date: d.date, p_description: d.description.trim(), p_key: key });
    }, 'Transferência gravada.'))];
  },

  pagar: () => billsScreen('pagar'),
  receber: () => billsScreen('receber'),

  async comprovantes() {
    const [mine, store] = await Promise.all([
      supabase.from('receipts').select('id, module, file_name, payer_name, amount_cents, bank_reference, reference_note, status, review_reason, created_at').eq('org_id', ORG).order('created_at', { ascending: false }).limit(1000),
      supabase.from('payment_proofs').select('id, scope, payer_name, amount, status, proof_name, notes, created_at').order('created_at', { ascending: false }).limit(500)
    ]);
    const folders = groupByPerson([
      ...unwrap(mine).map(r => ({ id: r.id, person: r.payer_name || r.file_name, cents: Number(r.amount_cents || 0), status: STATUS[r.status], date: r.created_at, area: AREA(r.module), about: r.reference_note || '', bank: r.bank_reference, reason: r.review_reason, fromStore: false })),
      ...unwrap(store).map(r => ({ id: r.id, person: r.payer_name, cents: Math.round(Number(r.amount || 0) * 100), status: r.status, date: r.created_at, area: r.scope === 'evento' ? 'Eventos' : 'Links de pagamento', about: ['enviado pela pessoa no site', r.notes].filter(Boolean).join(' · '), fromStore: true }))
    ]);
    const open = folders.find(f => f.key === view.person);
    return open ? folderScreen(open) : [folderList(folders), uploadCard(folders)];
  },

  async contas() {
    return [
      accounts.length ? card('Contas', table(['Nome', 'Tipo', 'Saldo inicial', 'Saldo atual'], accounts.map(a => [
        a.name, { bank: 'Banco', cash: 'Dinheiro', subcash: 'Subcaixa' }[a.kind], money(a.opening_balance_cents), money(a.balance_cents)
      ]))) : needAccount(),
      card('Nova conta', form([
        field('Nome', input('name', 'text', { required: true, maxlength: 80 })),
        field('Tipo', select('kind', [['bank', 'Banco'], ['cash', 'Dinheiro'], ['subcash', 'Subcaixa (ex.: Bateria)']])),
        field('Centro de custo', select('center', CENTERS, 'geral')),
        field('Saldo inicial', input('value', 'text', { inputmode: 'decimal', required: true, value: '0,00' })),
        field('Data do saldo inicial', input('date', 'date', { required: true, value: today() }))
      ], 'Criar conta', d => rpc('fin_criar_conta', {
        p_org: ORG, p_name: d.name.trim(), p_kind: d.kind, p_cost_center: d.center, p_opening_cents: cents(d.value, { zero: true, negative: true }), p_opening_date: d.date
      }), 'Conta criada.'))
    ];
  },

  async fechamento() {
    const closed = unwrap(await supabase.from('finance_month_closings').select('month, notes').eq('org_id', ORG).order('month', { ascending: false }));
    return [
      card('Fechar um mês', h('p', { class: 'text-muted' }, 'Depois de fechado, os lançamentos do mês não podem mais ser alterados nem incluídos. Não há botão para reabrir.'), form([
        field('Mês', input('month', 'month', { required: true })),
        field('Observação (opcional)', input('notes', 'text', { maxlength: 200 }))
      ], 'Fechar mês', d => {
        if (!confirm(`Fechar ${d.month.split('-').reverse().join('/')}? Essa ação não tem volta pelo painel.`)) throw new Error('Fechamento cancelado.');
        return rpc('fin_fechar_mes', { p_org: ORG, p_month: `${d.month}-01`, p_notes: d.notes.trim() || null });
      }, 'Mês fechado.')),
      card('Meses fechados', closed.length ? table(['Mês', 'Observação'], closed.map(c => [brDate(c.month).slice(3), c.notes || '—'])) : h('p', { class: 'text-muted' }, 'Nenhum mês fechado.'))
    ];
  }
};

function periodBar() {
  const change = name => e => { if (!e.target.value) return; view[name] = e.target.value; view.offset = 0; show(); };
  return h('div', { class: 'fn-row' },
    field('De', input('from', 'date', { value: view.from, onchange: change('from') })),
    field('Até', input('to', 'date', { value: view.to, onchange: change('to') })));
}

function askRefund(row) {
  const dialog = h('dialog', { class: 'fn-dialog card' });
  dialog.append(
    h('h2', { class: 'card-title' }, 'Estornar lançamento'),
    h('p', { class: 'text-muted' }, `${brDate(row.date)} · ${row.description} · ${money(Math.abs(row.value_cents))}. O estorno não pode ser apagado depois.`),
    form([
      field('Valor do estorno', input('value', 'text', { inputmode: 'decimal', required: true, value: (Math.abs(row.value_cents) / 100).toFixed(2).replace('.', ',') })),
      field('Data', input('date', 'date', { required: true, value: today() })),
      field('Motivo', input('reason', 'text', { required: true, maxlength: 160 })),
      h('p', { class: 'fn-dialog-error' })
    ], 'Confirmar estorno', async (d, key) => {
      try {
        await rpc('fin_estornar', { p_org: ORG, p_tx: row.id, p_amount_cents: cents(d.value), p_date: d.date, p_reason: d.reason.trim(), p_key: key });
      } catch (error) {
        dialog.querySelector('.fn-dialog-error').textContent = friendlyError(error);
        throw error;
      }
      dialog.close();
    }, 'Estorno gravado.'),
    h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => dialog.close() }, 'Cancelar'));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

const STATUS = { pending: 'Em análise', approved: 'Aprovado', rejected: 'Recusado', duplicate: 'Duplicado' };
const AREA = module => [...CENTERS, ['financeiro', 'Financeiro'], ['pdv', 'Maquininha']].find(c => c[0] === module)?.[1] || module;
const badge = status => h('span', { class: `fn-badge ${status === 'Aprovado' ? 'ok' : status === 'Em análise' ? 'wait' : 'no'}` }, status);

function folderList(folders) {
  const list = h('div', { class: 'fn-people' });
  const draw = () => {
    const found = folders.filter(f => f.key.includes(personKey(view.personSearch)));
    list.replaceChildren(...(found.length ? found.map(f => {
      const pending = f.items.filter(i => i.status === 'Em análise').length;
      return h('button', { type: 'button', class: 'fn-person', onclick: () => { view.person = f.key; say(''); show(); } },
        h('span', { class: 'fn-avatar', 'aria-hidden': 'true' }, f.name.charAt(0).toUpperCase()),
        h('span', { class: 'fn-person-name' }, h('strong', {}, f.name), h('span', { class: 'text-muted' }, `${f.items.length} comprovante(s) · último em ${brDate(f.items[0].date)}`), h('span', { class: 'text-muted' }, [...new Set(f.items.map(i => i.area))].join(', '))),
        pending ? badge('Em análise') : null);
    }) : [h('p', { class: 'text-muted' }, folders.length ? 'Ninguém com esse nome.' : 'Nenhum comprovante ainda.')]));
  };
  const search = input('personSearch', 'search', { placeholder: 'Buscar pelo nome', 'aria-label': 'Buscar pelo nome', value: view.personSearch, oninput: e => { view.personSearch = e.target.value; draw(); } });
  draw();
  return card('Pastas por pessoa', search, list);
}

function folderScreen(folder) {
  const approved = folder.items.filter(i => i.status === 'Aprovado').reduce((sum, i) => sum + i.cents, 0);
  return [
    h('div', {}, h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => { view.person = ''; say(''); show(); } }, 'Voltar às pastas')),
    card(folder.name, h('p', { class: 'text-muted' }, `${folder.items.length} comprovante(s) · ${money(approved)} aprovado(s)`),
      [...new Set(folder.items.map(i => i.area))].map(area => h('section', {},
        h('h3', { class: 'fn-area' }, area),
        h('div', { class: 'fn-files' }, folder.items.filter(i => i.area === area).map(item => h('article', { class: 'fn-file' },
          h('div', { class: 'fn-file-top' }, h('strong', {}, money(item.cents)), badge(item.status)),
          h('span', {}, item.about || '—'),
          h('span', { class: 'text-muted' }, `Enviado em ${brDate(item.date)}${item.bank ? ' · ' + item.bank : ''}`),
          item.reason ? h('span', { class: 'text-muted' }, `Observação: ${item.reason}`) : null,
          h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => openProof(folder, item) }, !item.fromStore && item.status === 'Em análise' ? 'Ver e conferir' : 'Ver arquivo')))))))
  ];
}

function uploadCard(folders) {
  return card('Anexar comprovante', h('p', { class: 'text-muted' }, 'Vai para a pasta da pessoa. O valor só entra no caixa depois da conferência.'),
    h('datalist', { id: 'fnPeople' }, folders.map(f => h('option', { value: f.name }))),
    form([
      field('Quem pagou', input('payer', 'text', { required: true, maxlength: 120, list: 'fnPeople' })),
      field('Referente a', input('about', 'text', { required: true, maxlength: 200, placeholder: 'Ex.: 2ª parcela do Intermed' })),
      field('Área', select('module', [['financeiro', 'Financeiro'], ...CENTERS.filter(c => c[0] !== 'geral'), ['pdv', 'Maquininha']])),
      field('Valor', input('value', 'text', { inputmode: 'decimal', required: true, placeholder: '0,00' })),
      field('Arquivo (imagem ou PDF, até 10 MB)', input('file', 'file', { required: true, accept: 'image/jpeg,image/png,image/webp,application/pdf' })),
      field('Identificador do banco (opcional)', input('reference', 'text', { maxlength: 120 }))
    ], 'Anexar', async d => {
      const body = new FormData();
      body.append('file', d.file);
      body.append('module', d.module);
      body.append('amount_cents', String(cents(d.value)));
      body.append('payer_name', d.payer.trim());
      body.append('reference_note', d.about.trim());
      body.append('bank_reference', d.reference.trim());
      await receiptsApi(body);
      view.person = personKey(d.payer);
    }, 'Comprovante guardado na pasta.'));
}

// Arquivo enviado pelo site vem embutido; só imagem e PDF são exibidos.
async function loadProof(item) {
  if (!item.fromStore) return receiptsApi({ id: item.id });
  const row = unwrap(await supabase.from('payment_proofs').select('proof_data_url').eq('id', item.id).maybeSingle());
  const mime = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,/.exec(row?.proof_data_url || '')?.[1];
  if (!mime) throw new Error('Arquivo em formato que o painel não abre.');
  return { url: row.proof_data_url, mime };
}

async function openProof(folder, item) {
  let file;
  try { file = await loadProof(item); } catch (error) { return say(friendlyError(error), 'bad'); }
  const dialog = h('dialog', { class: 'fn-dialog card' });
  const problem = h('p', { class: 'fn-dialog-error' });
  const review = !item.fromStore && item.status === 'Em análise';
  const account = select('account', accountOptions());
  const reason = input('reason', 'text', { maxlength: 160, placeholder: 'Obrigatório para recusar' });
  const decide = (approve, extra, done) => async event => {
    const button = event.currentTarget;
    button.disabled = true;
    problem.textContent = '';
    try {
      await rpc('fin_revisar_comprovante', { p_org: ORG, p_receipt: item.id, p_approve: approve, ...extra() });
      dialog.close();
      await show();
      say(done);
    } catch (error) {
      problem.textContent = friendlyError(error);
      button.disabled = false;
    }
  };
  dialog.append(
    h('h2', { class: 'card-title' }, folder.name),
    h('p', { class: 'text-muted' }, `${money(item.cents)} · ${[item.area, item.about].filter(Boolean).join(' · ')}`),
    file.mime === 'application/pdf' ? h('iframe', { class: 'fn-proof', src: file.url, title: 'Comprovante' }) : h('img', { class: 'fn-proof', src: file.url, alt: 'Comprovante' }),
    file.url.startsWith('data:') ? '' : h('a', { href: file.url, target: '_blank', rel: 'noopener' }, 'Abrir em outra aba'),
    review ? (accounts.length ? field('Entrar na conta', account) : h('p', { class: 'text-muted' }, 'Cadastre uma conta antes de aprovar.')) : '',
    review ? field('Motivo da recusa', reason) : '',
    problem,
    h('div', { class: 'fn-pages' },
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => dialog.close() }, 'Fechar'),
      review ? h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: decide(false, () => ({ p_reason: reason.value.trim() }), 'Comprovante recusado.') }, 'Recusar') : '',
      review && accounts.length ? h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: decide(true, () => ({ p_account: account.value }), 'Aprovado e lançado no caixa.') }, 'Aprovar') : ''));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

async function billsScreen(kind) {
  const payable = kind === 'pagar';
  const bills = unwrap(await supabase.from('finance_bills').select('id, kind, description, category, counterparty, amount_cents, due_date').eq('org_id', ORG).eq('kind', kind).eq('status', 'aberta').order('due_date').limit(200));
  const total = bills.reduce((sum, b) => sum + Number(b.amount_cents), 0);
  const late = bills.filter(b => b.due_date < today()).length;
  return [
    card(payable ? 'Contas a pagar em aberto' : 'Valores a receber em aberto',
      h('p', { class: 'text-muted' }, `${money(total)} em ${bills.length} conta(s)${late ? `, ${late} vencida(s)` : ''}. Só entra no caixa quando der baixa.`),
      bills.length ? table(['Vencimento', 'Descrição', payable ? 'Fornecedor' : 'De quem', 'Valor', 'Ação'], bills.map(b => [
        h('span', { class: b.due_date < today() ? 'fn-out' : '' }, brDate(b.due_date)), b.description, b.counterparty || '—', money(b.amount_cents),
        h('button', { class: 'btn btn-secondary btn-xs', type: 'button', onclick: () => settle(b) }, payable ? 'Pagar' : 'Receber')
      ])) : h('p', { class: 'text-muted' }, 'Nada em aberto.')),
    card(payable ? 'Nova conta a pagar' : 'Novo valor a receber', form([
      field('Descrição', input('description', 'text', { required: true, maxlength: 200 })),
      field('Categoria', input('category', 'text', { required: true, maxlength: 80 })),
      field('Valor', input('value', 'text', { inputmode: 'decimal', required: true, placeholder: '0,00' })),
      field('Vencimento', input('due', 'date', { required: true })),
      field('Centro de custo', select('center', CENTERS, 'geral')),
      field(payable ? 'Fornecedor (opcional)' : 'De quem (opcional)', input('counterparty', 'text', { maxlength: 120 }))
    ], 'Cadastrar', (d, key) => rpc('fin_nova_conta_prevista', {
      p_org: ORG, p_kind: kind, p_description: d.description.trim(), p_category: d.category.trim(), p_amount_cents: cents(d.value),
      p_due: d.due, p_key: key, p_cost_center: d.center, p_counterparty: d.counterparty.trim() || null
    }), 'Conta cadastrada.'))
  ];
}

function settle(bill) {
  const dialog = h('dialog', { class: 'fn-dialog card' });
  const problem = h('p', { class: 'fn-dialog-error' });
  const account = select('account', accountOptions());
  const date = input('date', 'date', { value: today(), required: true });
  const reason = input('reason', 'text', { maxlength: 160, placeholder: 'Obrigatório para cancelar' });
  const act = (name, args, done) => async event => {
    const button = event.currentTarget;
    button.disabled = true;
    problem.textContent = '';
    try {
      await rpc(name, { p_org: ORG, p_bill: bill.id, ...args() });
      dialog.close();
      await show();
      say(done);
    } catch (error) {
      problem.textContent = friendlyError(error);
      button.disabled = false;
    }
  };
  dialog.append(
    h('h2', { class: 'card-title' }, bill.description),
    h('p', { class: 'text-muted' }, `${money(bill.amount_cents)} · vence ${brDate(bill.due_date)}`),
    accounts.length ? h('div', { class: 'fn-row' }, field('Conta', account), field(bill.kind === 'pagar' ? 'Data do pagamento' : 'Data do recebimento', date)) : h('p', { class: 'text-muted' }, 'Cadastre uma conta do caixa antes de dar baixa.'),
    field('Motivo do cancelamento', reason),
    problem,
    h('div', { class: 'fn-pages' },
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => dialog.close() }, 'Fechar'),
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: act('fin_cancelar_conta', () => ({ p_reason: reason.value.trim() }), 'Conta cancelada.') }, 'Cancelar conta'),
      accounts.length ? h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: act('fin_baixar_conta', () => ({ p_account: account.value, p_date: date.value }), 'Baixa feita e lançada no caixa.') }, 'Dar baixa') : null));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

async function show() {
  const mine = ++turn;
  const main = host.querySelector('#fnScreen');
  host.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === view.tab));
  main.setAttribute('aria-busy', 'true');
  try {
    await loadAccounts();
    const content = await screens[view.tab]();
    if (mine === turn) main.replaceChildren(...content);
  } catch (error) {
    if (mine === turn) main.replaceChildren(card('Não foi possível carregar', h('p', {}, friendlyError(error)), h('button', { class: 'btn btn-secondary', type: 'button', onclick: show }, 'Tentar de novo')));
  } finally {
    if (mine === turn) main.removeAttribute('aria-busy');
  }
}

// A tela é montada uma vez e reaproveitada: o painel redesenha com frequência e não pode apagar o que está sendo digitado.
let host;
let lastSubtab;
const ALIAS = { rotina: 'resumo', extrato: 'extrato', lancar: 'lancar', pagar: 'pagar', receber: 'receber', contas: 'contas' };

function build() {
  host = h('div', { id: 'fnHost' },
    h('nav', { class: 'subtabs', 'aria-label': 'Áreas do Financeiro' }, TABS.map(([id, label]) => h('button', { type: 'button', class: 'subtab-btn', 'data-tab': id, onclick: () => { view.tab = id; view.offset = 0; say(''); show(); } }, label))),
    h('div', { id: 'fnNotice', class: 'fn-notice hidden', role: 'status' }),
    h('div', { id: 'fnScreen' }));
}

const dirty = () => [...host.querySelectorAll('form input')].some(el => el.type === 'file' ? el.files.length : el.value !== el.defaultValue);

export function renderFinanceiroNovo(ctx) {
  return {
    html: `<div class="page-hero"><div><h1>Gestão Financeira</h1><p>Caixa da Atlética, gravado no banco de dados</p></div><div class="hero-actions"><button class="btn btn-glass" type="button" id="fnOld">Caixa antigo</button></div></div><div id="fnSlot"></div>`,
    bind(root) {
      const first = !host;
      if (first) build();
      const changed = ctx.subtab !== lastSubtab;
      lastSubtab = ctx.subtab;
      if (changed && ALIAS[ctx.subtab]) view.tab = ALIAS[ctx.subtab];
      root.querySelector('#fnSlot').replaceWith(host);
      root.querySelector('#fnOld').addEventListener('click', () => { sessionStorage.setItem('metralha_caixa_antigo', '1'); ctx.navigate('financeiro'); ctx.rerender(); });
      if (first || changed || !dirty()) show();
    }
  };
}
