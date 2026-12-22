import { supabase } from './supabase.js';
import { ORG, parseCents, money, today, brDate, friendlyError } from './fin-core.js';

const root = document.getElementById('app');
const PAGE = 50;
const CENTERS = [['geral', 'Geral'], ['bateria', 'Bateria'], ['esportes', 'Esportes'], ['eventos', 'Eventos'], ['lojinha', 'Lojinha'], ['viagens', 'Viagens'], ['associacao', 'Associação']];
const TABS = [['resumo', 'Visão geral'], ['extrato', 'Extrato'], ['lancar', 'Lançar'], ['transferir', 'Transferir'], ['pagar', 'A pagar'], ['receber', 'A receber'], ['comprovantes', 'Comprovantes'], ['contas', 'Contas'], ['fechamento', 'Fechar mês']];
const view = { tab: 'resumo', account: '', from: today().slice(0, 8) + '01', to: today(), search: '', offset: 0 };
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
  const box = document.getElementById('notice');
  box.textContent = text;
  box.className = `fin-notice ${text ? kind : 'hidden'}`;
};
const field = (label, control) => h('label', { class: 'form-group' }, h('span', { class: 'form-label' }, label), control);
const input = (name, type = 'text', extra = {}) => h('input', { class: 'input', name, type, ...extra });
const select = (name, options, value, extra = {}) => {
  const el = h('select', { class: 'input', name, ...extra }, options.map(([v, t]) => h('option', { value: v }, t)));
  if (value !== undefined) el.value = value;
  return el;
};
const accountOptions = () => accounts.filter(a => a.active).map(a => [a.id, `${a.name} (${money(a.balance_cents)})`]);
const table = (heads, rows) => h('div', { class: 'table-wrap' }, h('table', { class: 'fin-table' },
  h('thead', {}, h('tr', {}, heads.map(t => h('th', {}, t)))),
  h('tbody', {}, rows.map(cells => h('tr', {}, cells.map((c, i) => h('td', { 'data-label': heads[i] }, c)))))));
const card = (title, ...body) => h('section', { class: 'card' }, h('h2', { class: 'card-title' }, title), ...body);

// Um formulário mantém a mesma chave até dar certo, para uma nova tentativa não duplicar o lançamento.
function form(fields, submitLabel, send, done) {
  let key = crypto.randomUUID();
  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, submitLabel);
  return h('form', { class: 'fin-form', onsubmit: async event => {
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
      h('div', { class: 'fin-stats' }, stats.map(([label, v]) => h('div', { class: 'card' }, h('span', { class: 'text-muted' }, label), h('strong', {}, money(v))))),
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
            h('span', { class: r.value_cents < 0 ? 'fin-out' : 'fin-in' }, money(r.value_cents)),
            money(r.balance_cents),
            r.type !== 'transfer' && !r.refund_of_tx_id ? h('button', { class: 'btn btn-secondary btn-xs', type: 'button', onclick: () => askRefund(r) }, 'Estornar') : '—'
          ])) : h('p', { class: 'text-muted' }, 'Nenhum lançamento no período.'),
          h('div', { class: 'fin-pages' },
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
    return [periodBar(), h('div', { class: 'fin-row' }, field('Conta', picker), field('Buscar', search)), card('Extrato', list)];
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
    const pending = unwrap(await supabase.from('receipts').select('id, module, file_name, payer_name, amount_cents, bank_reference, created_at').eq('org_id', ORG).eq('status', 'pending').order('created_at', { ascending: false }).limit(100));
    return [
      card('Aguardando conferência', pending.length ? table(['Enviado em', 'Quem pagou', 'Área', 'Valor', 'Ação'], pending.map(r => [
        brDate(r.created_at), r.payer_name || r.file_name, CENTERS.find(c => c[0] === r.module)?.[1] || r.module, money(r.amount_cents),
        h('button', { class: 'btn btn-secondary btn-xs', type: 'button', onclick: () => review(r) }, 'Conferir')
      ])) : h('p', { class: 'text-muted' }, 'Nenhum comprovante pendente.')),
      card('Enviar comprovante', h('p', { class: 'text-muted' }, 'Enviar não aprova nada: o valor só entra no caixa depois da conferência.'), form([
        field('Arquivo (imagem ou PDF, até 10 MB)', input('file', 'file', { required: true, accept: 'image/jpeg,image/png,image/webp,application/pdf' })),
        field('Área', select('module', [['financeiro', 'Financeiro'], ...CENTERS.filter(c => c[0] !== 'geral'), ['pdv', 'Maquininha']])),
        field('Valor', input('value', 'text', { inputmode: 'decimal', required: true, placeholder: '0,00' })),
        field('Quem pagou', input('payer', 'text', { required: true, maxlength: 120 })),
        field('Identificador do banco (opcional)', input('reference', 'text', { maxlength: 120 }))
      ], 'Enviar', d => {
        const body = new FormData();
        body.append('file', d.file);
        body.append('module', d.module);
        body.append('amount_cents', String(cents(d.value)));
        body.append('payer_name', d.payer.trim());
        body.append('bank_reference', d.reference.trim());
        return receiptsApi(body);
      }, 'Comprovante enviado para conferência.'))
    ];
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
  return h('div', { class: 'fin-row' },
    field('De', input('from', 'date', { value: view.from, onchange: change('from') })),
    field('Até', input('to', 'date', { value: view.to, onchange: change('to') })));
}

function askRefund(row) {
  const dialog = h('dialog', { class: 'fin-dialog card' });
  dialog.append(
    h('h2', { class: 'card-title' }, 'Estornar lançamento'),
    h('p', { class: 'text-muted' }, `${brDate(row.date)} · ${row.description} · ${money(Math.abs(row.value_cents))}. O estorno não pode ser apagado depois.`),
    form([
      field('Valor do estorno', input('value', 'text', { inputmode: 'decimal', required: true, value: (Math.abs(row.value_cents) / 100).toFixed(2).replace('.', ',') })),
      field('Data', input('date', 'date', { required: true, value: today() })),
      field('Motivo', input('reason', 'text', { required: true, maxlength: 160 })),
      h('p', { class: 'fin-dialog-error' })
    ], 'Confirmar estorno', async (d, key) => {
      try {
        await rpc('fin_estornar', { p_org: ORG, p_tx: row.id, p_amount_cents: cents(d.value), p_date: d.date, p_reason: d.reason.trim(), p_key: key });
      } catch (error) {
        dialog.querySelector('.fin-dialog-error').textContent = friendlyError(error);
        throw error;
      }
      dialog.close();
    }, 'Estorno gravado.'),
    h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => dialog.close() }, 'Cancelar'));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

async function review(receipt) {
  let file;
  try { file = await receiptsApi({ id: receipt.id }); } catch (error) { return say(friendlyError(error), 'bad'); }
  const dialog = h('dialog', { class: 'fin-dialog card' });
  const problem = h('p', { class: 'fin-dialog-error' });
  const decide = (approve, extra, done) => async () => {
    await rpc('fin_revisar_comprovante', { p_org: ORG, p_receipt: receipt.id, p_approve: approve, ...extra() });
    dialog.close();
    await show();
    say(done);
  };
  const run = action => async event => {
    event.currentTarget.disabled = true;
    const button = event.currentTarget;
    problem.textContent = '';
    try { await action(); } catch (error) { problem.textContent = friendlyError(error); button.disabled = false; }
  };
  const account = select('account', accountOptions());
  const reason = input('reason', 'text', { maxlength: 160, placeholder: 'Obrigatório para recusar' });
  dialog.append(
    h('h2', { class: 'card-title' }, 'Conferir comprovante'),
    h('p', { class: 'text-muted' }, `${receipt.payer_name || receipt.file_name} · ${money(receipt.amount_cents)}${receipt.bank_reference ? ' · ' + receipt.bank_reference : ''}`),
    file.mime === 'application/pdf' ? h('iframe', { class: 'fin-proof', src: file.url, title: 'Comprovante' }) : h('img', { class: 'fin-proof', src: file.url, alt: 'Comprovante' }),
    h('a', { href: file.url, target: '_blank', rel: 'noopener' }, 'Abrir em outra aba'),
    accounts.length ? field('Entrar na conta', account) : h('p', { class: 'text-muted' }, 'Cadastre uma conta antes de aprovar.'),
    field('Motivo da recusa', reason),
    problem,
    h('div', { class: 'fin-pages' },
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => dialog.close() }, 'Fechar'),
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: run(decide(false, () => ({ p_reason: reason.value.trim() }), 'Comprovante recusado.')) }, 'Recusar'),
      accounts.length ? h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: run(decide(true, () => ({ p_account: account.value }), 'Aprovado e lançado no caixa.')) }, 'Aprovar') : null));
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
        h('span', { class: b.due_date < today() ? 'fin-out' : '' }, brDate(b.due_date)), b.description, b.counterparty || '—', money(b.amount_cents),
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
  const dialog = h('dialog', { class: 'fin-dialog card' });
  const problem = h('p', { class: 'fin-dialog-error' });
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
    accounts.length ? h('div', { class: 'fin-row' }, field('Conta', account), field(bill.kind === 'pagar' ? 'Data do pagamento' : 'Data do recebimento', date)) : h('p', { class: 'text-muted' }, 'Cadastre uma conta do caixa antes de dar baixa.'),
    field('Motivo do cancelamento', reason),
    problem,
    h('div', { class: 'fin-pages' },
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: () => dialog.close() }, 'Fechar'),
      h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: act('fin_cancelar_conta', () => ({ p_reason: reason.value.trim() }), 'Conta cancelada.') }, 'Cancelar conta'),
      accounts.length ? h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: act('fin_baixar_conta', () => ({ p_account: account.value, p_date: date.value }), 'Baixa feita e lançada no caixa.') }, 'Dar baixa') : null));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

async function show() {
  const mine = ++turn;
  const main = document.getElementById('screen');
  document.querySelectorAll('.fin-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === view.tab));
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

function loginScreen(message) {
  const error = h('p', { class: 'fin-dialog-error', role: 'alert' }, message || '');
  root.replaceChildren(h('div', { class: 'card fin-login' },
    h('h1', { class: 'card-title' }, 'Financeiro — Atlética Metralha'),
    h('p', { class: 'text-muted' }, 'Entre com o e-mail e a senha da Tesouraria.'),
    h('form', { onsubmit: async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.currentTarget));
      const button = e.currentTarget.querySelector('button');
      button.disabled = true;
      error.textContent = '';
      const result = await supabase.auth.signInWithPassword({ email: data.email, password: data.password });
      button.disabled = false;
      if (result.error) error.textContent = friendlyError(result.error);
      else start();
    } },
      field('E-mail', input('email', 'email', { required: true, autocomplete: 'username' })),
      field('Senha', input('password', 'password', { required: true, autocomplete: 'current-password' })),
      error,
      h('button', { class: 'btn btn-primary', type: 'submit' }, 'Entrar'))));
}

async function start() {
  try {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return loginScreen();
    const roles = unwrap(await supabase.from('org_memberships').select('role').eq('org_id', ORG).eq('user_id', user.id).eq('active', true));
    if (!roles.some(r => r.role === 'admin' || r.role === 'tesouraria')) {
      await supabase.auth.signOut();
      return loginScreen('Esse usuário não tem acesso ao Financeiro.');
    }
    root.replaceChildren(
      h('header', { class: 'fin-header' },
        h('strong', {}, 'Financeiro'),
        h('span', { class: 'fin-flag' }, 'Em teste: o que for gravado aqui vai para o banco real e não aparece no caixa antigo'),
        h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onclick: async () => { await supabase.auth.signOut(); loginScreen(); } }, 'Sair')),
      h('nav', { class: 'fin-tabs' }, TABS.map(([id, label]) => h('button', { type: 'button', 'data-tab': id, onclick: () => { view.tab = id; view.offset = 0; say(''); show(); } }, label))),
      h('div', { id: 'notice', class: 'fin-notice hidden', role: 'status' }),
      h('main', { id: 'screen' }));
    await show();
  } catch (error) {
    loginScreen(friendlyError(error));
  }
}

start();
