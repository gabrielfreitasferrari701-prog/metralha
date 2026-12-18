import { fmtBRL, esc } from './store.js';
import { uid, todayIso, fmtDate, shortCode, copyText, sum, badge, statusBadge, kpi, filterChips, emptyState, confirmDialog, compressImage, readFileAsDataUrl, downloadCsvRows, printDocument, lineChart, barChart, donutChart, hbars, progress, toggle, waLink, openProofModal } from './ui.js';
import { ACCOUNT_TYPES, accountType, txDate, txKind, accById, accOfTx, postTx, undoTx, monthlySeries, canSeeBalance, queueSalesRecon, parseStatement, guessCategory, round2, addMonths, daysBetween } from './members-core.js';
import { installmentLink, paymentLinkUrl, recordSalePayment, pixCheckoutCardHtml, bindPixCheckoutCard } from './sales-extras.js';
import { updatePaymentProofStatus } from './supabase.js';

const TABS = [['extrato', 'Extrato'], ['receber', 'A receber'], ['conciliacao', 'Conciliação'], ['reembolsos', 'Reembolsos'], ['relatorios', 'Relatórios'], ['contas', 'Contas'], ['config', 'Categorias e ajustes']];
let f = { kind: 'all', acc: '', cat: '', period: 'month', q: '', from: '', to: '' };
let repMonths = 6, rbFilter = 'Pendente', rcvFilter = 'abertos';

function collectReceivables(state) {
  const today = todayIso();
  const items = [];
  for (const ev of state.events || []) {
    for (const o of ev.orders || []) {
      if (o.status === 'Estornado' || o.status === 'Rejeitado') continue;
      if (o.installments?.length) {
        for (const inst of o.installments) {
          const late = inst.status !== 'Pago' && inst.due && inst.due < today;
          items.push({
            kind: 'event_inst',
            key: `${ev.id}.${o.id}.${inst.n}`,
            title: `${ev.name} • Parcela ${inst.n}/${o.installments.length}`,
            payer: o.buyer,
            phone: o.phone || '',
            code: o.code,
            amount: Number(inst.amount || 0),
            due: inst.due || today,
            status: inst.status === 'Pago' ? 'Pago' : inst.status === 'Em análise' ? 'Em análise' : late ? 'Atrasado' : 'A vencer',
            proof: inst.proof || '',
            paidAt: inst.paidAt || '',
            link: installmentLink(ev, o, inst.n),
            ev, o, inst
          });
        }
      }
    }
  }
  for (const o of state.orders || []) {
    if (o.status === 'Estornado' || o.status === 'Rejeitado') continue;
    if (o.installments?.length) {
      for (const inst of o.installments) {
        const late = inst.status !== 'Pago' && inst.due && inst.due < today;
        items.push({
          kind: 'shop_inst',
          key: `shop.${o.id}.${inst.n}`,
          title: `Lojinha #${o.code} • Parcela ${inst.n}/${o.installments.length}`,
          payer: o.buyer || o.customer || 'Cliente',
          phone: o.whatsapp || o.phone || '',
          code: o.code,
          amount: Number(inst.amount || 0),
          due: inst.due || today,
          status: inst.status === 'Pago' ? 'Pago' : inst.status === 'Em análise' ? 'Em análise' : late ? 'Atrasado' : 'A vencer',
          proof: inst.proof || '',
          paidAt: inst.paidAt || '',
          link: paymentLinkUrl(o.code),
          o, inst
        });
      }
    }
  }
  for (const lk of state.paymentLinks || []) {
    const late = lk.status !== 'Pago' && lk.due && lk.due < today;
    items.push({
      kind: 'pay_link',
      key: `link:${lk.code}`,
      title: lk.title,
      payer: lk.payerName || 'Link aberto',
      phone: lk.payerWhatsapp || '',
      code: lk.code,
      amount: Number(lk.amount || 0),
      due: lk.due || today,
      status: lk.status === 'Pago' ? 'Pago' : lk.status === 'Em análise' ? 'Em análise' : late ? 'Atrasado' : 'A vencer',
      proof: lk.proof || '',
      paidAt: lk.paidAt || '',
      link: paymentLinkUrl(lk.code),
      lk
    });
  }
  return items.sort((a, b) => (a.status === 'Em análise' ? -1 : 0) - (b.status === 'Em análise' ? -1 : 0) || String(a.due).localeCompare(String(b.due)));
}

export function renderFinanceiro(ctx) {
  const { state, navigate } = ctx;
  const subtab = ctx.subtab || 'extrato';
  const views = { extrato: viewLedger, receber: viewReceivables, conciliacao: viewRecon, reembolsos: viewReimb, relatorios: viewReports, contas: viewAccounts, config: viewConfig };
  const v = (views[subtab] || viewLedger)(ctx);
  const pendRec = (state.reconciliations || []).filter(r => r.status === 'Pendente').length;
  const pendRb = (state.reimbursements || []).filter(r => r.status === 'Pendente' || r.status === 'Aprovado').length;
  const rcvOpen = collectReceivables(state).filter(x => x.status !== 'Pago').length;
  const bal = totalBal(state);
  return {
    html: `<div class="page-hero"><div><h1>Gestão Financeira</h1><p>${canSeeBalance(state) ? `Saldo consolidado ${fmtBRL(bal)} • ` : ''}${state.accounts.filter(a => a.active !== false).length} contas${rcvOpen ? ` • ${rcvOpen} parcela(s)/cobrança(s) a receber` : ''}${pendRec ? ` • ${pendRec} p/ conciliar` : ''}</p></div><div class="hero-actions"><button class="btn btn-glass" id="finNewLink">🔗 Gerar link Pix</button><button class="btn btn-white" id="finNewTx">+ Nova transação</button></div></div>
    <div class="subtabs" style="overflow-x:auto;">${TABS.map(([id, l]) => `<button class="subtab-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}${id === 'receber' && rcvOpen ? ` (${rcvOpen})` : ''}${id === 'conciliacao' && pendRec ? ` (${pendRec})` : ''}${id === 'reembolsos' && pendRb ? ` (${pendRb})` : ''}</button>`).join('')}</div>${v.html}`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('financeiro', b.dataset.subtab)));
      root.querySelector('#finNewTx')?.addEventListener('click', () => txForm(ctx, null));
      root.querySelector('#finNewLink')?.addEventListener('click', () => openNewPayLinkModal(ctx));
      v.bind?.(root);
    }
  };
}

const totalBal = (state) => state.accounts.filter(a => a.active !== false).reduce((s, a) => s + Number(a.balance || 0), 0);
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const accOpts = (state, sel = '', excl = '') => state.accounts.filter(a => a.active !== false && a.id !== excl).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${accountType(a).icon} ${esc(a.name)}</option>`).join('');
const catOpts = (state, sel = '') => state.finCategories.map(c => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('');

function periodRange(p) {
  const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
  const d = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (p === 'month') return [d(new Date(y, m, 1)), d(new Date(y, m + 1, 0))];
  if (p === 'last') return [d(new Date(y, m - 1, 1)), d(new Date(y, m, 0))];
  if (p === '3m') return [d(new Date(y, m - 2, 1)), d(new Date(y, m + 1, 0))];
  if (p === 'year') return [`${y}-01-01`, `${y}-12-31`];
  if (p === 'custom') return [f.from || '0000-01-01', f.to || '9999-12-31'];
  return ['0000-01-01', '9999-12-31'];
}

/* ---------------- Extrato ---------------- */
function viewLedger(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const bal = totalBal(state); const accs = state.accounts.filter(a => a.active !== false);
  const series = monthlySeries(state, 2); const cur = series[1], prev = series[0];
  const CB = canSeeBalance(state);
  const [from, to] = periodRange(f.period);
  const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const ql = normalize(f.q);
  const list = (state.transactions || []).filter(t => {
    const d = txDate(t); if (d < from || d > to) return false;
    if (f.kind !== 'all' && txKind(t) !== f.kind) return false;
    if (f.acc && accOfTx(state, t)?.id !== f.acc && t.toAccountId !== f.acc) return false;
    if (f.cat && t.category !== f.cat) return false;
    return !ql || [t.desc, t.category, t.notes, t.account].some(x => normalize(x).includes(ql));
  }).sort((a, b) => txDate(b).localeCompare(txDate(a)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const inSum = list.filter(t => txKind(t) === 'in').reduce((s, t) => s + t.amount, 0);
  const outSum = list.filter(t => txKind(t) === 'out').reduce((s, t) => s - t.amount, 0);
  const pendRec = (state.reconciliations || []).filter(r => r.status === 'Pendente');
  const mpWarn = accs.filter(a => a.kind === 'mp' && (!a.connected || (a.tokenExpires && daysBetween(todayIso(), a.tokenExpires) <= 15)));
  const low = canSeeBalance(state) ? (state.finSettings?.lowBalanceAlert || 0) : 0;
  const diff = prev.net ? Math.round(((cur.net - prev.net) / Math.abs(prev.net)) * 100) : 0;
  return {
    html: `<div class="grid-2" style="margin-bottom:16px;">
      ${CB ? `<div class="kpi-card"><div class="kpi-label">Saldo total</div><div class="kpi-value tabular text-success">${fmtBRL(bal)}</div><div style="display:flex;height:7px;border-radius:999px;overflow:hidden;gap:2px;margin:6px 0;">${accs.map(a => `<div title="${esc(a.name)}" style="width:${Math.max(3, bal > 0 ? Math.max(0, a.balance) / bal * 100 : 0)}%;background:${a.color || '#888'};"></div>`).join('')}</div><div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;color:var(--text-secondary);">${accs.map(a => `<span><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${a.color || '#888'};margin-right:4px;"></span>${esc(a.name.split('—')[0].trim())}: <strong class="tabular">${fmtBRL(a.balance)}</strong></span>`).join('')}</div></div>` : '<div class="kpi-card"><div class="kpi-label">Saldo em caixa</div><div class="kpi-value" style="font-size:18px;">🔒 Restrito</div><div class="kpi-meta">Só Tesouraria e Presidência veem o saldo.</div></div>'}
      <div class="kpi-card"><div class="kpi-label">Resultado do mês</div><div class="kpi-value tabular ${cur.net >= 0 ? 'text-success' : 'text-danger'}">${fmtBRL(cur.net)}</div><div class="kpi-meta">Entradas ${fmtBRL(cur.revenue)} • Saídas ${fmtBRL(cur.expense)}${prev.net ? ` • ${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}% vs. mês passado` : ''}</div></div></div>
    ${pendRec.length ? `<div class="card" style="margin-bottom:12px;padding:12px 16px;border-color:rgba(245,208,24,.4);background:rgba(245,208,24,.08);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"><div><strong class="text-warning">Conciliação pendente</strong><div class="text-muted" style="font-size:12.5px;">${pendRec.length} movimento(s) do Mercado Pago / extrato aguardando revisão.</div></div><button class="btn btn-sm" style="background:var(--gold);color:#080b18;" data-go="conciliacao">Conciliar agora</button></div>` : ''}
    ${mpWarn.map(a => `<div class="card" style="margin-bottom:12px;padding:12px 16px;border-color:rgba(239,68,68,.4);background:rgba(239,68,68,.07);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"><div><strong class="text-danger">${esc(a.name)}: ${a.connected ? 'autorização vence em breve' : 'desconectado'}</strong><div class="text-muted" style="font-size:12.5px;">Reconecte para continuar recebendo Pix e cartão.</div></div><button class="btn btn-danger btn-sm" data-go="contas">Reconectar</button></div>`).join('')}
    ${low && accs.some(a => a.balance < low && a.kind !== 'cash') ? `<div class="card" style="margin-bottom:12px;padding:10px 16px;border-color:rgba(245,208,24,.3);"><span class="text-warning">⚠</span> Conta abaixo de ${fmtBRL(low)}: ${accs.filter(a => a.balance < low && a.kind !== 'cash').map(a => esc(a.name)).join(', ')}</div>` : ''}
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:8px;"><input class="input" id="fq" placeholder="Buscar descrição, categoria ou observação" value="${esc(f.q)}" style="max-width:280px;flex:1;"/>
        <div style="display:flex;gap:6px;flex-wrap:wrap;"><select class="select" id="fper" style="width:auto;">${[['month', 'Este mês'], ['last', 'Mês passado'], ['3m', 'Últimos 3 meses'], ['year', 'Este ano'], ['all', 'Tudo'], ['custom', 'Personalizado']].map(([v, l]) => `<option value="${v}" ${f.period === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${f.period === 'custom' ? `<input class="input" type="date" id="ffrom" value="${f.from}" style="width:auto;"/><input class="input" type="date" id="fto" value="${f.to}" style="width:auto;"/>` : ''}<select class="select" id="facc" style="width:auto;"><option value="">Todas as contas</option>${accOpts(state, f.acc)}</select><select class="select" id="fcat" style="width:auto;"><option value="">Todas as categorias</option>${catOpts(state, f.cat)}</select></div></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">${filterChips([{ id: 'all', label: 'Tudo' }, { id: 'in', label: 'Entradas' }, { id: 'out', label: 'Saídas' }, { id: 'transfer', label: 'Transferências' }], f.kind, 'data-fk')}<div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn btn-secondary btn-sm" id="fTransfer">⇄ Transferir</button><button class="btn btn-secondary btn-sm" id="fImport">Importar extrato</button><button class="btn btn-secondary btn-sm" id="fCsv">CSV</button><button class="btn btn-secondary btn-sm" id="fPdf">PDF</button></div></div>
      <div style="display:flex;gap:16px;font-size:12.5px;margin:10px 0;flex-wrap:wrap;"><span>${list.length} lançamento(s)</span><span class="text-success">Entradas <strong class="tabular">${fmtBRL(inSum)}</strong></span><span class="text-danger">Saídas <strong class="tabular">${fmtBRL(outSum)}</strong></span><span>Resultado <strong class="tabular">${fmtBRL(inSum - outSum)}</strong></span></div>
      ${list.length ? `<div class="table-wrap"><table class="data-table ledger-table"><thead><tr><th>Data</th><th>Descrição</th><th>Conta</th><th>Categoria</th><th style="text-align:right;">Valor</th><th></th></tr></thead><tbody>${list.map(t => { const k = txKind(t); return `<tr><td>${fmtDate(txDate(t))}</td><td><strong>${esc(t.desc)}</strong>${t.notes ? `<div class="text-dim" style="font-size:11.5px;">${esc(t.notes)}</div>` : ''}${t.attachment ? ` <button type="button" class="btn btn-ghost btn-xs" data-tx-proof="${t.id}" style="padding:2px 6px;font-size:11px;">📎 Ver anexo</button>` : ''}</td><td class="text-muted" style="font-size:12.5px;">${esc(accOfTx(state, t)?.name || t.account || '—')}${k === 'transfer' ? ` → ${esc(accById(state, t.toAccountId)?.name || t.toAccount || '')}` : ''}</td><td>${badge(t.category || '—', k === 'transfer' ? 'accent' : 'neutral')}</td><td class="tabular" style="text-align:right;"><strong class="${k === 'transfer' ? '' : t.amount >= 0 ? 'text-success' : 'text-danger'}">${k === 'transfer' ? '⇄ ' + fmtBRL(Math.abs(t.amount)) : (t.amount >= 0 ? '+' : '') + fmtBRL(t.amount)}</strong></td><td><div class="pill-btns"><button class="btn btn-ghost btn-xs" data-etx="${t.id}">Editar</button><button class="btn btn-ghost btn-xs" aria-label="Excluir lançamento" data-dtx="${t.id}">✕</button></div></td></tr>`; }).join('')}</tbody></table></div>` : emptyState('🧾', 'Nada no período', 'Mude os filtros ou lance uma transação.')}
    </div>`,
    bind(root) {
      const q = root.querySelector('#fq');
      let timer;
      function applySearch() {
        clearTimeout(timer);
        if (!q.isConnected) return;
        const focused = document.activeElement === q;
        const cursor = q.selectionStart;
        f.q = q.value;
        rerender();
        if (focused) {
          const field = root.querySelector('#fq');
          field.focus({ preventScroll: true });
          field.setSelectionRange(cursor, cursor);
        }
      }
      q.addEventListener('input', () => {
        clearTimeout(timer);
        f.q = q.value;
        timer = setTimeout(applySearch, 220);
      });
      q.addEventListener('keydown', event => {
        if (event.key === 'Enter') applySearch();
      });
      root.querySelector('#fper')?.addEventListener('change', (e) => { f.period = e.target.value; rerender(); });
      root.querySelector('#ffrom')?.addEventListener('change', (e) => { f.from = e.target.value; rerender(); });
      root.querySelector('#fto')?.addEventListener('change', (e) => { f.to = e.target.value; rerender(); });
      root.querySelector('#facc')?.addEventListener('change', (e) => { f.acc = e.target.value; rerender(); });
      root.querySelector('#fcat')?.addEventListener('change', (e) => { f.cat = e.target.value; rerender(); });
      root.querySelectorAll('[data-fk]').forEach(b => b.addEventListener('click', () => { f.kind = b.dataset.fk; rerender(); }));
      root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => ctx.navigate('financeiro', b.dataset.go)));
      root.querySelector('#fTransfer')?.addEventListener('click', () => txForm(ctx, null, 'transfer'));
      root.querySelector('#fImport')?.addEventListener('click', () => importForm(ctx));
      root.querySelectorAll('[data-tx-proof]').forEach(b => b.addEventListener('click', () => { const t = state.transactions.find(x => x.id === b.dataset.txProof); if (t?.attachment) openProofModal(openModal, t.attachment, { title: 'Comprovante do lançamento', subtitle: `${t.desc} • ${fmtBRL(t.amount)}` }); }));
      root.querySelectorAll('[data-etx]').forEach(b => b.addEventListener('click', () => txForm(ctx, state.transactions.find(t => t.id === b.dataset.etx))));
      root.querySelectorAll('[data-dtx]').forEach(b => b.addEventListener('click', () => { const t = state.transactions.find(x => x.id === b.dataset.dtx); confirmDialog(openModal, closeModal, 'Apagar transação', `Apagar "${t.desc}"? O saldo da conta volta ao que era.`, () => { undoTx(state, t); state.transactions = state.transactions.filter(x => x.id !== t.id); persist(); toast('Transação apagada e saldo ajustado.'); rerender(); }, 'Apagar'); }));
      const rows = list.map(t => [fmtDate(txDate(t)), t.desc, txKind(t) === 'transfer' ? 'Transferência' : t.amount >= 0 ? 'Entrada' : 'Saída', accOfTx(state, t)?.name || t.account || '', t.toAccount || '', t.category, String(t.amount).replace('.', ','), t.notes || '']);
      root.querySelector('#fCsv')?.addEventListener('click', () => { downloadCsvRows(`extrato-metralha-${todayIso()}.csv`, ['Data', 'Descrição', 'Tipo', 'Conta', 'Conta destino', 'Categoria', 'Valor', 'Observação'], rows); toast('CSV exportado.'); });
      root.querySelector('#fPdf')?.addEventListener('click', () => printDocument('Extrato — Atlética Metralha', `<h1>Extrato financeiro</h1><p>Atlética Metralha • A.A.A.P.H.K. • ${fmtDate(from === '0000-01-01' ? '' : from)} a ${fmtDate(to === '9999-12-31' ? todayIso() : to)}</p><p>Entradas ${fmtBRL(inSum)} • Saídas ${fmtBRL(outSum)} • Resultado ${fmtBRL(inSum - outSum)} • ${canSeeBalance(state) ? 'Saldo atual ' + fmtBRL(bal) : ''}</p><table><thead><tr><th>Data</th><th>Descrição</th><th>Conta</th><th>Categoria</th><th>Valor</th></tr></thead><tbody>${list.map(t => `<tr><td>${fmtDate(txDate(t))}</td><td>${esc(t.desc)}</td><td>${esc(accOfTx(state, t)?.name || '')}</td><td>${esc(t.category)}</td><td style="text-align:right">${fmtBRL(t.amount)}</td></tr>`).join('')}</tbody></table>`));
    }
  };
}

export function txForm(ctx, t, forceKind = '') {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  const k0 = forceKind || (t ? txKind(t) : 'out');
  let attach = t?.attachment || '';
  openModal(t ? 'Editar transação' : k0 === 'transfer' ? 'Transferir entre contas' : 'Nova transação', `<form id="txf">
    <div class="seg" data-seg="kind" style="margin-bottom:12px;">${[['in', 'Entrada'], ['out', 'Saída'], ['transfer', 'Transferência']].map(([v, l]) => `<button type="button" class="${k0 === v ? 'active' : ''}" data-v="${v}">${l}</button>`).join('')}</div><input type="hidden" name="kind" value="${k0}"/>
    <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="desc" value="${esc(t?.desc || '')}" required placeholder="Ex.: Compra de bolas para o futsal"/></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.01" name="amount" value="${t ? Math.abs(t.amount) : ''}" required/></div><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" value="${t ? txDate(t) : todayIso()}"/></div><div class="form-group" id="catBox"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state, t?.category)}</select></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label" id="accLbl">Conta</label><select class="select" name="accountId">${accOpts(state, t ? accOfTx(state, t)?.id : (state.storeConfig?.receivingAccountId || ''))}</select></div><div class="form-group" id="toBox"><label class="form-label">Conta de destino</label><select class="select" name="toAccountId">${accOpts(state, t?.toAccountId)}</select></div></div>
    <div class="form-group"><label class="form-label">Observação</label><input class="input" name="notes" value="${esc(t?.notes || '')}"/></div>
    <div class="form-group"><label class="form-label">Comprovante / nota fiscal</label><div style="display:flex;gap:8px;align-items:center;"><input type="file" id="txAtt" accept="image/*,application/pdf"/><span id="attInfo" class="text-dim" style="font-size:12px;">${attach ? 'anexo salvo' : ''}</span></div></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${t ? 'Salvar' : 'Lançar'}</button></div></form>`, (r) => {
    const sync = () => { const k = r.querySelector('[name=kind]').value; r.querySelector('#toBox').style.display = k === 'transfer' ? '' : 'none'; r.querySelector('#catBox').style.display = k === 'transfer' ? 'none' : ''; r.querySelector('#accLbl').textContent = k === 'transfer' ? 'Sai da conta' : k === 'in' ? 'Entra na conta' : 'Sai da conta'; };
    r.querySelectorAll('[data-seg] button').forEach(b => b.addEventListener('click', () => { r.querySelectorAll('[data-seg] button').forEach(x => x.classList.toggle('active', x === b)); r.querySelector('[name=kind]').value = b.dataset.v; sync(); }));
    sync();
    r.querySelector('#txAtt').addEventListener('change', async (e) => { const fl = e.target.files[0]; if (!fl) return; if (fl.size > 4 * 1048576) { toast('Arquivo acima de 4 MB.'); return; } attach = fl.type.startsWith('image/') ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl); r.querySelector('#attInfo').textContent = fl.name; });
    r.querySelector('#txf').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target); const kind = fd.get('kind'); const amount = Math.abs(Number(fd.get('amount')));
      if (kind === 'transfer' && fd.get('accountId') === fd.get('toAccountId')) { toast('Escolha contas diferentes.'); return; }
      const data = { date: fd.get('date') || todayIso(), desc: String(fd.get('desc')).trim(), category: fd.get('category'), accountId: fd.get('accountId'), toAccountId: kind === 'transfer' ? fd.get('toAccountId') : '', amount: kind === 'out' ? -amount : amount, kind, notes: fd.get('notes'), attachment: attach };
      if (t) { undoTx(state, t); const n = postTx(state, data); state.transactions.shift(); Object.assign(t, { ...n, id: t.id, createdAt: t.createdAt, origin: t.origin || '' }); }
      else postTx(state, data);
      persist(); closeModal(); toast(t ? 'Transação atualizada.' : kind === 'transfer' ? 'Transferência registrada.' : 'Lançado.'); rerender();
    });
  });
}

function importForm(ctx) {
  const { state, openModal, closeModal, persist, toast } = ctx;
  openModal('Importar extrato', `<form id="imf"><p class="text-muted" style="font-size:13px;margin-bottom:10px;">Envie o extrato do banco ou do Mercado Pago em <strong>OFX</strong> ou <strong>CSV</strong> (colunas data; descrição; valor). Os movimentos vão para a <strong>Conciliação</strong>, onde você revisa categoria e aprova.</p>
    <div class="form-group"><label class="form-label">Conta do extrato</label><select class="select" name="acc">${accOpts(state)}</select></div>
    <div class="form-group"><input type="file" name="file" accept=".ofx,.csv,.txt" required/></div><div id="imPrev"></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Importar</button></div></form>`, (r) => {
    r.querySelector('#imf').addEventListener('submit', async (e) => {
      e.preventDefault(); const fd = new FormData(e.target); const file = fd.get('file'); if (!file?.size) return;
      const text = await file.text(); const rows = parseStatement(text);
      if (!rows.length) { r.querySelector('#imPrev').innerHTML = '<p class="text-danger">Não reconheci nenhum lançamento neste arquivo.</p>'; return; }
      const existing = new Set([...(state.reconciliations || []), ...(state.transactions || [])].map(x => `${txDate(x)}|${round2(x.amount)}|${String(x.desc).slice(0, 20)}`));
      let added = 0, dup = 0;
      for (const p of rows) {
        const key = `${p.date}|${round2(p.amount)}|${String(p.desc).slice(0, 20)}`;
        if (existing.has(key) || (p.fitid && (state.reconciliations || []).some(x => x.fitid === p.fitid))) { dup++; continue; }
        (state.reconciliations = state.reconciliations || []).unshift({ id: uid('rec'), date: p.date, desc: p.desc, amount: p.amount, kind: p.amount >= 0 ? 'in' : 'out', category: guessCategory(p.desc, p.amount), accountId: fd.get('acc'), toAccountId: '', status: 'Pendente', fitid: p.fitid || '', source: file.name });
        added++;
      }
      persist(); closeModal(); toast(`${added} movimento(s) importado(s)${dup ? `, ${dup} repetido(s) ignorado(s)` : ''}.`); ctx.navigate('financeiro', 'conciliacao');
    });
  });
}

/* ---------------- A receber (Parcelas & Links de Cobrança Pix) ---------------- */
function openNewPayLinkModal(ctx) {
  const { state, openModal, closeModal, persist, toast, navigate, rerender } = ctx;
  openModal('🔗 Gerar Link de Cobrança Pix', `<form id="plForm">
    <p class="text-muted" style="font-size:12.5px;margin-bottom:12px;">Gera um link oficial da Atlética Metralha com <strong>QR Code Pix padrão Banco Central</strong>, Pix Copia e Cola e área para a pessoa anexar o comprovante.</p>
    <div class="form-group"><label class="form-label">Descrição da cobrança *</label><input class="input" name="title" required placeholder="Ex.: Cota Patrocínio Automotivo / Rateio Kit Bateria"/></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="amount" required/></div><div class="form-group"><label class="form-label">Vencimento</label><input class="input" type="date" name="due" value="${todayIso()}"/></div><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${catOpts(state, 'Eventos')}</select></div></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Nome do pagador</label><input class="input" name="payerName" placeholder="Ex.: João Silva"/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="payerWhatsapp" placeholder="(65) 99999-9999"/></div></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar link Pix</button></div></form>`, (m) => {
    m.querySelector('#plForm').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const code = 'PIX-' + shortCode().slice(0, 6);
      const lk = { id: uid('pl'), code, title: String(fd.get('title')).trim(), amount: round2(fd.get('amount')), due: fd.get('due') || todayIso(), category: fd.get('category') || 'Outras receitas', payerName: String(fd.get('payerName') || '').trim(), payerWhatsapp: String(fd.get('payerWhatsapp') || '').trim(), status: 'Pendente', proof: '', createdAt: new Date().toISOString() };
      (state.paymentLinks = state.paymentLinks || []).unshift(lk);
      persist(); closeModal();
      const url = paymentLinkUrl(code);
      openModal('Link Pix pronto! 🦁', `${pixCheckoutCardHtml(state, { amount: lk.amount, txid: code, description: lk.title })}
        <div class="form-group"><label class="form-label">Link público para enviar ao pagador</label><div style="display:flex;gap:6px;"><input class="input" readonly value="${esc(url)}" id="plOutUrl"/><button type="button" class="btn btn-primary btn-sm" id="plCopyBtn">🔗 Copiar link</button></div></div>
        <div class="modal-footer">${lk.payerWhatsapp ? `<a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${waLink(lk.payerWhatsapp, `Oi ${lk.payerName.split(' ')[0] || ''}! 🦁 Segue o link oficial da Atlética Metralha para pagamento via Pix (${lk.title} — ${fmtBRL(lk.amount)}) e envio do comprovante:\n${url}`)}">📲 Enviar no WhatsApp</a>` : ''}<button class="btn btn-primary btn-sm" data-close-modal>Concluir</button></div>`, (m2) => {
        bindPixCheckoutCard(m2, toast);
        m2.querySelector('#plCopyBtn')?.addEventListener('click', () => copyText(url, toast));
      });
      navigate('financeiro', 'receber'); rerender();
    });
  });
}

function viewReceivables(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const all = collectReceivables(state);
  const openItems = all.filter(x => x.status !== 'Pago');
  const reviewItems = all.filter(x => x.status === 'Em análise');
  const lateItems = all.filter(x => x.status === 'Atrasado');
  const paidItems = all.filter(x => x.status === 'Pago');
  const match = (x) => {
    if (rcvFilter === 'abertos') return x.status !== 'Pago';
    if (rcvFilter === 'analise') return x.status === 'Em análise';
    if (rcvFilter === 'atrasados') return x.status === 'Atrasado';
    if (rcvFilter === 'pagos') return x.status === 'Pago';
    return true;
  };
  const list = all.filter(match);
  return {
    html: `<div class="grid-4" style="margin-bottom:14px;">
      ${kpi('Total a receber', fmtBRL(sum(openItems, x => x.amount)), `${openItems.length} parcela(s) / link(s) em aberto`, 'warning')}
      ${kpi('Comprovantes em análise', reviewItems.length, reviewItems.length ? `${fmtBRL(sum(reviewItems, x => x.amount))} aguardando aprovação` : 'nenhum pendente agora', reviewItems.length ? 'accent' : '')}
      ${kpi('Em atraso', fmtBRL(sum(lateItems, x => x.amount)), `${lateItems.length} vencida(s)`, lateItems.length ? 'danger' : '')}
      ${kpi('Parcelas/links quitados', fmtBRL(sum(paidItems, x => x.amount)), `${paidItems.length} baixa(s) no caixa`, 'success')}
    </div>
    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:8px;">
        ${filterChips([
          { id: 'abertos', label: 'Em aberto', count: openItems.length },
          { id: 'analise', label: 'Comprovante enviado', count: reviewItems.length },
          { id: 'atrasados', label: 'Atrasados', count: lateItems.length },
          { id: 'pagos', label: 'Quitados', count: paidItems.length },
          { id: 'todos', label: 'Todos', count: all.length }
        ], rcvFilter, 'data-rcvf')}
        <div class="pill-btns">
          <button class="btn btn-secondary btn-sm" id="rcvSync">🔄 Buscar comprovantes enviados</button>
          <button class="btn btn-primary btn-sm" id="rcvNewLink">🔗 + Link de cobrança Pix</button>
        </div>
      </div>
      ${list.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Pagador</th><th>Origem / Parcela</th><th>Vencimento</th><th style="text-align:right;">Valor</th><th>Situação</th><th style="text-align:right;">Ações</th></tr></thead><tbody>
        ${list.map(it => `<tr style="${it.status === 'Em análise' ? 'background:rgba(56,189,248,.06);' : ''}">
          <td><strong>${esc(it.payer)}</strong><div class="text-dim" style="font-size:11.5px;">#${esc(it.code)}${it.phone ? ` • ${esc(it.phone)}` : ''}</div></td>
          <td><strong>${esc(it.title)}</strong>${it.proof ? `<div style="margin-top:4px;"><button type="button" class="btn btn-secondary btn-xs" data-rcv-view="${esc(it.key)}">👁️ Ver comprovante</button></div>` : ''}</td>
          <td style="white-space:nowrap;">${fmtDate(it.due)}</td>
          <td class="tabular" style="text-align:right;white-space:nowrap;"><strong>${fmtBRL(it.amount)}</strong></td>
          <td>${statusBadge(it.status === 'A vencer' ? 'A pagar' : it.status)}</td>
          <td><div class="pill-btns" style="justify-content:flex-end;flex-wrap:nowrap;">
            ${it.status === 'Pago'
              ? (it.proof ? `<button type="button" class="btn btn-ghost btn-xs" data-rcv-view="${esc(it.key)}">📎 Ver</button>` : '<span class="text-dim" style="font-size:11.5px;">Quitado</span>')
              : `${it.status === 'Em análise' ? `<button type="button" class="btn btn-success btn-xs" data-rcv-ok="${esc(it.key)}">✔ Aprovar</button><button type="button" class="btn btn-danger btn-xs" data-rcv-no="${esc(it.key)}" title="Recusar comprovante">✕</button>` : `<button type="button" class="btn btn-ghost btn-xs" data-rcv-copy="${esc(it.link)}" title="Copiar link de pagamento com QR Pix">🔗 Link</button><a class="btn btn-secondary btn-xs" target="_blank" rel="noopener" href="${waLink(it.phone, `Oi ${String(it.payer).split(' ')[0]}! 🦁 Segue o link oficial com QR Code Pix da Atlética Metralha referente a ${it.title} (${fmtBRL(it.amount)}, vencimento ${fmtDate(it.due)}):\n${it.link}`)}" style="text-decoration:none;">📲 Cobrar</a><button type="button" class="btn btn-success btn-xs" data-rcv-ok="${esc(it.key)}">✔ Baixa</button>`}
                 ${it.kind === 'pay_link' ? `<button type="button" class="btn btn-ghost btn-xs" data-rcv-edit="${esc(it.lk.id)}" title="Editar link">✏️</button><button type="button" class="btn btn-ghost btn-xs" data-rcv-del="${esc(it.lk.id)}" title="Apagar link">🗑</button>` : ''}`}
          </div></td>
        </tr>`).join('')}
      </tbody></table></div>` : emptyState('🏦', 'Nenhuma parcela ou cobrança neste filtro', 'Parcelas de Pix parcelado e links avulsos aparecem automaticamente aqui.')}
    </div>`,
    bind(root) {
      root.querySelectorAll('[data-rcvf]').forEach(b => b.addEventListener('click', () => { rcvFilter = b.dataset.rcvf; rerender(); }));
      root.querySelector('#rcvSync')?.addEventListener('click', () => ctx.syncIncomingProofs?.(false));
      root.querySelector('#rcvNewLink')?.addEventListener('click', () => openNewPayLinkModal(ctx));
      root.querySelectorAll('[data-rcv-view]').forEach(b => b.addEventListener('click', () => {
        const it = all.find(x => x.key === b.dataset.rcvView);
        if (it?.proof) openProofModal(openModal, it.proof, { title: `Comprovante — ${it.title}`, subtitle: `${it.payer} • ${fmtBRL(it.amount)}` });
      }));
      root.querySelectorAll('[data-rcv-copy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.rcvCopy, toast)));
      root.querySelectorAll('[data-rcv-edit]').forEach(b => b.addEventListener('click', () => {
        const lk = (state.paymentLinks || []).find(x => x.id === b.dataset.rcvEdit); if (!lk) return;
        openModal('Editar link de cobrança Pix', `<form id="plEditForm">
          <div class="form-group"><label class="form-label">Descrição *</label><input class="input" name="title" required value="${esc(lk.title || '')}"/></div>
          <div class="grid-2"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="amount" required value="${lk.amount}"/></div><div class="form-group"><label class="form-label">Vencimento</label><input class="input" type="date" name="due" value="${esc(lk.due || todayIso())}"/></div></div>
          <div class="grid-2"><div class="form-group"><label class="form-label">Nome do pagador</label><input class="input" name="payerName" value="${esc(lk.payerName || '')}"/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="payerWhatsapp" value="${esc(lk.payerWhatsapp || '')}"/></div></div>
          <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar alterações</button></div>
        </form>`, (m) => m.querySelector('#plEditForm').addEventListener('submit', (e) => {
          e.preventDefault(); const fd = new FormData(e.target);
          Object.assign(lk, { title: String(fd.get('title')).trim(), amount: round2(fd.get('amount')), due: String(fd.get('due') || todayIso()), payerName: String(fd.get('payerName') || '').trim(), payerWhatsapp: String(fd.get('payerWhatsapp') || '').trim() });
          persist(); closeModal(); toast('Link de cobrança atualizado!'); rerender();
        }));
      }));
      root.querySelectorAll('[data-rcv-del]').forEach(b => b.addEventListener('click', () => {
        const lk = (state.paymentLinks || []).find(x => x.id === b.dataset.rcvDel);
        confirmDialog(openModal, closeModal, 'Apagar link de cobrança', `Tem certeza que deseja apagar o link "${lk?.title || ''}" (${fmtBRL(lk?.amount || 0)})? Essa ação não pode ser desfeita.`, () => {
          state.paymentLinks = (state.paymentLinks || []).filter(x => x.id !== b.dataset.rcvDel);
          persist(); toast('Link apagado.'); rerender();
        }, 'Apagar');
      }));
      root.querySelectorAll('[data-rcv-no]').forEach(b => b.addEventListener('click', () => {
        const it = all.find(x => x.key === b.dataset.rcvNo); if (!it) return;
        if (it.kind === 'event_inst' || it.kind === 'shop_inst') { if (it.inst.proofId) updatePaymentProofStatus(it.inst.proofId, 'Recusado'); it.inst.status = 'Pendente'; }
        else if (it.lk) { if (it.lk.proofId) updatePaymentProofStatus(it.lk.proofId, 'Recusado'); it.lk.status = 'Pendente'; }
        persist(); toast('Comprovante recusado. Cobrança voltou para Em aberto.'); rerender();
      }));
      root.querySelectorAll('[data-rcv-ok]').forEach(b => b.addEventListener('click', () => {
        const it = all.find(x => x.key === b.dataset.rcvOk); if (!it) return;
        const doApprove = (proofData = '') => {
          if (it.kind === 'event_inst') {
            if (proofData) it.inst.proof = proofData;
            it.inst.status = 'Pago'; it.inst.paidAt = new Date().toISOString();
            recordSalePayment(state, { pay: 'Pix', amount: it.inst.amount, desc: `Parcela ${it.inst.n}/${it.o.installments.length} — ${it.ev.name} #${it.o.code} (${it.o.buyer})`, category: 'Eventos', origin: `ev:${it.ev.id}:${it.o.id}:p${it.inst.n}`, proof: it.inst.proof || '' });
            if (it.inst.n === 1 && it.o.status === 'Pendente') { it.o.status = 'Aprovado'; it.o.reason = ''; it.o.proof ||= it.inst.proof || ''; }
            if (it.inst.proofId) updatePaymentProofStatus(it.inst.proofId, 'Aprovado');
          } else if (it.kind === 'shop_inst') {
            if (proofData) it.inst.proof = proofData;
            it.inst.status = 'Pago'; it.inst.paidAt = new Date().toISOString();
            const nm = it.o.buyer || it.o.customer || 'Cliente';
            recordSalePayment(state, { pay: 'Pix', amount: it.inst.amount, desc: `Parcela ${it.inst.n}/${it.o.installments.length} — Lojinha #${it.o.code} (${nm})`, category: 'Vendas Lojinha', origin: `shop:${it.o.id}:p${it.inst.n}`, proof: it.inst.proof || '' });
            if (it.inst.n === 1 && it.o.status === 'Pendente') { it.o.status = 'Aprovado'; it.o.reason = ''; it.o.proof ||= it.inst.proof || ''; }
            if (it.inst.proofId) updatePaymentProofStatus(it.inst.proofId, 'Aprovado');
          } else if (it.lk) {
            if (proofData) it.lk.proof = proofData;
            it.lk.status = 'Pago'; it.lk.paidAt = new Date().toISOString();
            recordSalePayment(state, { pay: 'Pix', amount: it.lk.amount, desc: `Link Pix #${it.lk.code} — ${it.lk.title}${it.lk.payerName ? ` (${it.lk.payerName})` : ''}`, category: it.lk.category || 'Outras receitas', origin: `link:${it.lk.code}`, proof: it.lk.proof || '' });
            if (it.lk.proofId) updatePaymentProofStatus(it.lk.proofId, 'Aprovado');
          }
          persist(); closeModal(); toast(`Baixa confirmada: ${fmtBRL(it.amount)} creditado no Caixa e lançado no Extrato!`); rerender();
        };
        if (it.proof) {
          const isPdf = /^data:application\/pdf/i.test(it.proof) || /\.pdf(\?|$)/i.test(it.proof);
          openModal(`Confirmar recebimento — ${fmtBRL(it.amount)}`, `<p class="text-muted" style="font-size:13px;margin-bottom:10px;"><strong>${esc(it.payer)}</strong> • ${esc(it.title)}</p><div style="background:#0a0f1f;border:1px solid var(--border);border-radius:12px;padding:10px;text-align:center;margin-bottom:12px;">${isPdf ? `<div style="padding:18px;color:#cbd5e1;">📄 Arquivo PDF anexado</div>` : `<img src="${esc(it.proof)}" alt="Comprovante" style="max-height:320px;max-width:100%;border-radius:10px;object-fit:contain;background:#fff;"/>`}</div><div class="modal-footer" style="justify-content:space-between;"><button type="button" class="btn btn-ghost btn-sm" id="btnExpandProof">🔍 Ampliar / Baixar</button><div style="display:flex;gap:8px;"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="button" class="btn btn-success" id="btnConfirmProofNow">✔ Confirmar no Caixa e Extrato</button></div></div>`, (m) => {
            m.querySelector('#btnExpandProof')?.addEventListener('click', () => openProofModal(openModal, it.proof, { title: `Comprovante — ${it.title}`, subtitle: `${it.payer} • ${fmtBRL(it.amount)}` }));
            m.querySelector('#btnConfirmProofNow')?.addEventListener('click', () => doApprove());
          }, true);
        } else {
          openModal(`Dar baixa em ${esc(it.title)}`, `<form id="manualRcvForm"><p class="text-muted" style="font-size:13px;margin-bottom:10px;">Pagador: <strong>${esc(it.payer)}</strong> • Valor: <strong>${fmtBRL(it.amount)}</strong></p><div class="form-group"><label class="form-label">Anexar comprovante (opcional)</label><input class="input" type="file" id="rcvProofIn" accept="image/*,application/pdf"/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-success">✔ Confirmar recebimento e lançar no Extrato</button></div></form>`, (m) => {
            let pr = '';
            m.querySelector('#rcvProofIn')?.addEventListener('change', async (evIn) => { const fl = evIn.target.files[0]; if (fl) pr = fl.type.startsWith('image/') ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl); });
            m.querySelector('#manualRcvForm').addEventListener('submit', (e) => { e.preventDefault(); doApprove(pr); });
          });
        }
      }));
    }
  };
}

/* ---------------- Conciliação ---------------- */
function viewRecon(ctx) {
  const { state, persist, toast, rerender } = ctx;
  if (queueSalesRecon(state)) persist();
  const pend = (state.reconciliations || []).filter(r => r.status === 'Pendente').sort((a, b) => b.date.localeCompare(a.date));
  const done = (state.reconciliations || []).filter(r => r.status !== 'Pendente').slice(0, 20);
  const mp = state.accounts.find(a => a.kind === 'mp');
  return {
    html: `<div class="card" style="margin-bottom:14px;padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;"><div><strong>${mp ? `${accountType(mp).icon} ${esc(mp.name)}` : 'Sem conta Mercado Pago'}</strong><div class="text-dim" style="font-size:12.5px;">${mp?.connected ? `Conectado${mp.lastSync ? ` • última sincronização ${fmtDate(mp.lastSync, true)}` : ''}. Os movimentos (vendas, taxas, saques) chegam aqui para você revisar.` : 'Conecte na aba Contas para buscar os movimentos automaticamente.'}</div></div><div class="pill-btns">${mp?.connected ? '<button class="btn btn-secondary btn-sm" id="rcSync">Buscar movimentos</button>' : ''}<button class="btn btn-secondary btn-sm" id="rcImport">Importar extrato (OFX/CSV)</button></div></div>
    <div class="card"><div class="card-header"><div><div class="card-title">Para conciliar (${pend.length})</div><div class="card-subtitle">Vendas por Pix e cartão chegam aqui sozinhas. <strong>Confira no extrato do banco</strong> e confirme o recebimento (protege de Pix estornado ou leitor de extrato com falha). Linhas de extrato importado viram uma transação no extrato.</div></div>${pend.length ? `<div class="pill-btns"><button class="btn btn-ghost btn-sm" id="rcIgnore">Não recebi / ignorar</button><button class="btn btn-primary btn-sm" id="rcApprove">✔ Confirmar recebimento</button></div>` : ''}</div>
      ${pend.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th><input type="checkbox" id="rcAll"/></th><th>Data</th><th>Descrição</th><th>Tipo</th><th>Categoria / destino</th><th>Conta</th><th style="text-align:right;">Valor</th></tr></thead><tbody>${pend.map(r => `<tr data-rc="${r.id}"><td><input type="checkbox" data-rcsel="${r.id}" ${r.confirmOnly ? '' : 'checked'}/></td><td><input class="input input-sm" type="date" data-rcf="date" value="${esc(r.date)}" style="width:140px;"/></td><td><input class="input input-sm" data-rcf="desc" value="${esc(r.desc)}"/>${r.confirmOnly ? `<div class="text-dim" style="font-size:11px;margin-top:3px;">🛒 ${r.channel === 'PDV' ? 'Venda presencial' : r.channel === 'Externa' ? 'Venda externa' : 'Venda do site'} · já está no extrato · só falta você conferir no banco</div>${r.proof ? `<a href="${esc(r.proof)}" target="_blank" rel="noopener" style="font-size:12px;">📎 ver comprovante</a>` : (r.channel === 'PDV' || r.channel === 'Externa') && /pix|cart/i.test(r.payment || '') ? '<div class="text-warning" style="font-size:11.5px;">⚠️ sem comprovante anexado</div>' : ''}` : ''}</td><td><select class="select input-sm" data-rcf="kind" style="width:auto;">${[['in', 'Receita'], ['out', 'Despesa'], ['transfer', 'Transferência']].map(([v, l]) => `<option value="${v}" ${r.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td><td>${r.kind === 'transfer' ? `<select class="select input-sm" data-rcf="toAccountId">${accOpts(state, r.toAccountId, r.accountId)}</select>` : `<select class="select input-sm" data-rcf="category">${catOpts(state, r.category)}</select>`}</td><td><select class="select input-sm" data-rcf="accountId">${accOpts(state, r.accountId)}</select></td><td class="tabular" style="text-align:right;"><strong class="${r.amount >= 0 ? 'text-success' : 'text-danger'}">${fmtBRL(r.amount)}</strong></td></tr>`).join('')}</tbody></table></div>` : emptyState('✅', 'Tudo conciliado', 'Nenhum movimento esperando revisão.')}
    </div>
    ${done.length ? `<div class="card" style="margin-top:14px;"><div class="card-header"><div class="card-title">Histórico recente</div></div><div class="stack-16" style="gap:6px;">${done.map(r => `<div class="product-item" style="justify-content:space-between;padding:8px 12px;"><span>${fmtDate(r.date)} • ${esc(r.desc)}</span><span><strong class="tabular">${fmtBRL(r.amount)}</strong> ${statusBadge(r.status === 'Conciliado' ? 'Aprovado' : 'Encerrado')} <span class="text-dim" style="font-size:11px;">${esc(r.status)}</span> ${r.status === 'Ignorado' ? `<button class="btn btn-ghost btn-xs" data-rcback="${r.id}">Voltar</button>` : ''}</span></div>`).join('')}</div></div>` : ''}`,
    bind(root) {
      root.querySelector('#rcImport')?.addEventListener('click', () => importForm(ctx));
      root.querySelector('#rcSync')?.addEventListener('click', () => {
        /* Simulação: traz as vendas aprovadas da loja/eventos ainda não conciliadas + a taxa do gateway. */
        const recs = state.reconciliations = state.reconciliations || [];
        const seen = new Set(recs.map(r => r.ref).filter(Boolean));
        let n = 0;
        for (const o of (state.orders || []).filter(o => o.status === 'Aprovado' && !seen.has('ord:' + o.id) && /pix|cart|mercado/i.test(o.payment || o.paymentMethod || 'pix')).slice(0, 10)) {
          const fee = round2(Number(o.total || 0) * (/cart/i.test(o.payment || '') ? 0.0498 : 0.0099));
          if (fee > 0) { recs.unshift({ id: uid('rec'), ref: 'ord:' + o.id, date: todayIso(), desc: `Taxa Mercado Pago — Lojinha #${o.code || o.id}`, amount: -fee, kind: 'out', category: 'Taxas bancárias', accountId: mp.id, toAccountId: '', status: 'Pendente' }); n++; }
        }
        mp.lastSync = new Date().toISOString(); persist(); toast(n ? `${n} movimento(s) novo(s) do Mercado Pago (simulado).` : 'Nada novo no Mercado Pago.'); rerender();
      });
      const all = root.querySelector('#rcAll'); all?.addEventListener('change', () => root.querySelectorAll('[data-rcsel]').forEach(c => { c.checked = all.checked; }));
      root.querySelectorAll('[data-rc]').forEach(tr => tr.querySelectorAll('[data-rcf]').forEach(inp => inp.addEventListener('change', () => { const r = state.reconciliations.find(x => x.id === tr.dataset.rc); r[inp.dataset.rcf] = inp.value; persist(); if (inp.dataset.rcf === 'kind' || inp.dataset.rcf === 'accountId') rerender(); })));
      const sel = () => [...root.querySelectorAll('[data-rcsel]:checked')].map(c => state.reconciliations.find(x => x.id === c.dataset.rcsel)).filter(Boolean);
      root.querySelector('#rcApprove')?.addEventListener('click', () => {
        const list = sel(); if (!list.length) { toast('Marque pelo menos um.'); return; }
        for (const r of list) { if (r.confirmOnly) { r.status = 'Conciliado'; r.confirmedBy = state.user?.name || 'Diretoria'; r.confirmedAt = new Date().toISOString(); continue; } postTx(state, { date: r.date, desc: r.desc, category: r.category, accountId: r.accountId, toAccountId: r.kind === 'transfer' ? r.toAccountId : '', amount: r.amount, kind: r.kind, origin: 'conciliacao:' + r.id }); r.status = 'Conciliado'; r.approved = true; }
        persist(); toast(`${list.length} recebimento(s) confirmado(s).`); rerender();
      });
      root.querySelector('#rcIgnore')?.addEventListener('click', () => { const list = sel(); list.forEach(r => { r.status = 'Ignorado'; }); persist(); toast(`${list.length} ignorado(s).`); rerender(); });
      root.querySelectorAll('[data-rcback]').forEach(b => b.addEventListener('click', () => { const r = state.reconciliations.find(x => x.id === b.dataset.rcback); r.status = 'Pendente'; persist(); rerender(); }));
    }
  };
}

/* ---------------- Reembolsos ---------------- */
function viewReimb(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const all = state.reimbursements || [];
  const counts = Object.fromEntries(['Pendente', 'Aprovado', 'Pago', 'Recusado'].map(s => [s, all.filter(r => r.status === s).length]));
  const list = all.filter(r => rbFilter === 'Todos' || r.status === rbFilter).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const owed = all.filter(r => r.status === 'Pendente' || r.status === 'Aprovado').reduce((s, r) => s + r.amount, 0);
  return {
    html: `<div class="grid-3" style="margin-bottom:14px;">${kpi('A pagar', fmtBRL(owed), `${counts.Pendente + counts.Aprovado} pedido(s)`, 'warning')}${kpi('Pagos este mês', fmtBRL(all.filter(r => r.status === 'Pago' && (r.paidAt || '').startsWith(monthKey())).reduce((s, r) => s + r.amount, 0)), '', 'success')}${kpi('Recusados', counts.Recusado)}</div>
    <div class="card"><div class="card-header" style="flex-wrap:wrap;gap:8px;">${filterChips([{ id: 'Pendente', label: 'Pendentes', count: counts.Pendente }, { id: 'Aprovado', label: 'Aprovados', count: counts.Aprovado }, { id: 'Pago', label: 'Pagos', count: counts.Pago }, { id: 'Recusado', label: 'Recusados', count: counts.Recusado }, { id: 'Todos', label: 'Todos' }], rbFilter, 'data-rbf')}<button class="btn btn-primary btn-sm" id="rbNew">+ Solicitar reembolso</button></div>
      <div class="stack-16" style="margin-top:10px;">${list.map(r => `<div class="product-item" style="justify-content:space-between;flex-wrap:wrap;align-items:flex-start;"><div style="min-width:220px;flex:1;"><strong>${esc(r.requester)}</strong> <span class="text-dim" style="font-size:12px;">• ${fmtDate(r.date)} • ${esc(r.category || '')}</span><div class="text-muted" style="font-size:12.5px;">${esc(r.desc)}</div>${r.pixKey ? `<div class="text-dim" style="font-size:11.5px;">Pix: ${esc(r.pixKey)}</div>` : ''}${r.reason ? `<div class="text-danger" style="font-size:11.5px;">Motivo: ${esc(r.reason)}</div>` : ''}${r.status === 'Pago' ? `<div class="text-dim" style="font-size:11.5px;">Pago em ${fmtDate(r.paidAt)} de ${esc(accById(state, r.paidFromId)?.name || 'conta')}</div>` : ''}${r.attachment ? `<button type="button" class="btn btn-ghost btn-xs" data-rb-proof="${r.id}" style="padding:2px 6px;font-size:11.5px;margin-top:4px;">📎 Ver nota / comprovante</button>` : '<span class="text-warning" style="font-size:11.5px;">Sem nota anexada</span>'}</div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><strong class="tabular">${fmtBRL(r.amount)}</strong>${statusBadge(r.status)}${r.status === 'Pendente' ? `<button class="btn btn-secondary btn-xs" data-rbok="${r.id}">Aprovar</button><button class="btn btn-ghost btn-xs" data-rbno="${r.id}">Recusar</button>` : ''}${r.status === 'Pendente' || r.status === 'Aprovado' ? `<button class="btn btn-primary btn-xs" data-rbpay="${r.id}">Pagar</button>` : ''}${r.phone ? `<a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="${waLink(r.phone, `Oi! Sobre seu reembolso de ${fmtBRL(r.amount)} (${r.desc}): status ${r.status}.`)}">WhatsApp</a>` : ''}<button class="btn btn-ghost btn-xs" data-rbedit="${r.id}">Editar</button><button class="btn btn-ghost btn-xs" data-rbdel="${r.id}">✕</button></div></div>`).join('') || emptyState('🧾', 'Nada neste filtro', 'Diretores pedem reembolso de compras feitas para a Atlética.')}</div></div>`,
    bind(root) {
      root.querySelectorAll('[data-rbf]').forEach(b => b.addEventListener('click', () => { rbFilter = b.dataset.rbf; rerender(); }));
      root.querySelector('#rbNew')?.addEventListener('click', () => rbForm(ctx, null));
      root.querySelectorAll('[data-rb-proof]').forEach(b => b.addEventListener('click', () => { const r = all.find(x => x.id === b.dataset.rbProof); if (r?.attachment) openProofModal(openModal, r.attachment, { title: `Nota / Comprovante — ${r.requester}`, subtitle: `${r.desc} • ${fmtBRL(r.amount)}` }); }));
      root.querySelectorAll('[data-rbedit]').forEach(b => b.addEventListener('click', () => rbForm(ctx, all.find(x => x.id === b.dataset.rbedit))));
      root.querySelectorAll('[data-rbdel]').forEach(b => b.addEventListener('click', () => confirmDialog(openModal, closeModal, 'Apagar reembolso', 'Apagar este pedido? Se já foi pago, a transação continua no extrato.', () => { state.reimbursements = all.filter(x => x.id !== b.dataset.rbdel); persist(); rerender(); }, 'Apagar')));
      root.querySelectorAll('[data-rbok]').forEach(b => b.addEventListener('click', () => { const r = all.find(x => x.id === b.dataset.rbok); r.status = 'Aprovado'; r.approvedBy = state.user.name; persist(); toast('Reembolso aprovado.'); rerender(); }));
      root.querySelectorAll('[data-rbno]').forEach(b => b.addEventListener('click', () => { const r = all.find(x => x.id === b.dataset.rbno); openModal('Recusar reembolso', `<form id="rn"><div class="form-group"><label class="form-label">Motivo</label><textarea class="textarea" name="m" required rows="2">Sem nota fiscal</textarea></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger">Recusar</button></div></form>`, (m) => m.querySelector('#rn').addEventListener('submit', (e) => { e.preventDefault(); r.status = 'Recusado'; r.reason = new FormData(e.target).get('m'); persist(); closeModal(); toast('Recusado.'); rerender(); })); }));
      root.querySelectorAll('[data-rbpay]').forEach(b => b.addEventListener('click', () => { const r = all.find(x => x.id === b.dataset.rbpay); openModal(`Pagar ${fmtBRL(r.amount)} a ${esc(r.requester)}`, `<form id="pp"><div class="form-group"><label class="form-label">Pagar com a conta</label><select class="select" name="acc">${accOpts(state, state.accounts.find(a => a.kind === 'bank')?.id)}</select></div><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="d" value="${todayIso()}"/></div>${r.pixKey ? `<p class="text-muted" style="font-size:12.5px;">Chave Pix do solicitante: <strong>${esc(r.pixKey)}</strong></p>` : ''}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Registrar pagamento</button></div></form>`, (m) => m.querySelector('#pp').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); postTx(state, { date: fd.get('d'), desc: `Reembolso — ${r.requester}: ${r.desc}`, category: 'Reembolsos', accountId: fd.get('acc'), amount: -r.amount, attachment: r.attachment || '', origin: 'reembolso:' + r.id }); r.status = 'Pago'; r.paidAt = fd.get('d'); r.paidFromId = fd.get('acc'); persist(); closeModal(); toast('Reembolso pago e lançado no extrato.'); rerender(); })); }));
    }
  };
}
function rbForm(ctx, r) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  let attach = r?.attachment || '';
  openModal(r ? 'Editar reembolso' : 'Solicitar reembolso', `<form id="rbf"><div class="grid-2"><div class="form-group"><label class="form-label">Quem pagou *</label><input class="input" name="req" value="${esc(r?.requester || state.user.name)}" required/></div><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" value="${esc(r?.phone || '')}"/></div></div>
    <div class="form-group"><label class="form-label">O que foi comprado *</label><input class="input" name="desc" value="${esc(r?.desc || '')}" required/></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Valor (R$) *</label><input class="input" type="number" step="0.01" min="0.01" name="val" value="${r?.amount ?? ''}" required/></div><div class="form-group"><label class="form-label">Data da compra</label><input class="input" type="date" name="date" value="${r?.date || todayIso()}"/></div><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="cat">${catOpts(state, r?.category || 'Operacional')}</select></div></div>
    <div class="form-group"><label class="form-label">Chave Pix para receber</label><input class="input" name="pix" value="${esc(r?.pixKey || '')}"/></div>
    <div class="form-group"><label class="form-label">Nota fiscal / comprovante</label><input type="file" id="rbAtt" accept="image/*,application/pdf"/> <span id="rbInfo" class="text-dim" style="font-size:12px;">${attach ? 'anexo salvo' : ''}</span></div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">${r ? 'Salvar' : 'Enviar pedido'}</button></div></form>`, (m) => {
    m.querySelector('#rbAtt').addEventListener('change', async (e) => { const fl = e.target.files[0]; if (!fl) return; attach = fl.type.startsWith('image/') ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl); m.querySelector('#rbInfo').textContent = fl.name; });
    m.querySelector('#rbf').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const data = { requester: fd.get('req'), phone: fd.get('phone'), desc: fd.get('desc'), amount: Number(fd.get('val')), date: fd.get('date'), category: fd.get('cat'), pixKey: fd.get('pix'), attachment: attach };
      if (r) Object.assign(r, data); else (state.reimbursements = state.reimbursements || []).unshift({ id: uid('rb'), status: 'Pendente', reason: '', paidFromId: '', paidAt: '', ...data });
      persist(); closeModal(); toast(r ? 'Reembolso salvo.' : 'Pedido de reembolso enviado.'); rerender();
    });
  });
}

/* ---------------- Relatórios ---------------- */
function viewReports(ctx) {
  const { state, toast } = ctx;
  const s = monthlySeries(state, repMonths);
  const rev = s.reduce((a, m) => a + m.revenue, 0), exp = s.reduce((a, m) => a + m.expense, 0), net = rev - exp;
  const margin = rev ? Math.round(net / rev * 100) : 0;
  const start = s[0].key + '-01';
  const endMonth = s[s.length - 1].key;
  const txs = (state.transactions || []).filter(t => txKind(t) !== 'transfer' && txDate(t) >= start && txDate(t).slice(0, 7) <= endMonth);
  const group = (sign) => { const m = {}; txs.filter(t => sign > 0 ? t.amount > 0 : t.amount < 0).forEach(t => { m[t.category || 'Outros'] = (m[t.category || 'Outros'] || 0) + Math.abs(t.amount); }); return Object.entries(m).map(([label, value]) => ({ label, value: round2(value) })).sort((a, b) => b.value - a.value); };
  const revCats = group(1), expCats = group(-1);
  const revCatsSum = sum(revCats, c => c.value);
  const evRes = (state.events || []).map(ev => { const inc = (ev.orders || []).filter(o => o.status === 'Aprovado' || o.status === 'Pago').reduce((a, o) => a + Number(o.total || 0), 0) + (ev.transactions || []).filter(t => t.kind === 'in').reduce((a, t) => a + Number(t.amount || 0), 0); const out = (ev.transactions || []).filter(t => t.kind === 'out').reduce((a, t) => a + Number(t.amount || 0), 0); return { label: ev.name, value: round2(inc - out) }; }).filter(x => x.value).sort((a, b) => b.value - a.value).slice(0, 6);
  const best = s.slice().sort((a, b) => b.net - a.net)[0], worst = s.slice().sort((a, b) => a.net - b.net)[0];
  const last = s[s.length - 1], prev = s[s.length - 2];
  const insights = [
    revCats[0] && `Entre os lançamentos detalhados no extrato, a maior origem foi <strong>${esc(revCats[0].label)}</strong> (${Math.round(revCats[0].value / (revCatsSum || 1) * 100)}% das entradas categorizadas).`,
    expCats[0] && `O maior gasto foi com <strong>${esc(expCats[0].label)}</strong>: ${fmtBRL(expCats[0].value)}.`,
    best && `Melhor mês: <strong>${best.label}</strong> (${fmtBRL(best.net)}). ${worst && worst.net < 0 ? `Pior: <strong>${worst.label}</strong> fechou no vermelho (${fmtBRL(worst.net)}).` : ''}`,
    prev && prev.expense ? `Despesas de ${last.label} ${last.expense > prev.expense ? 'subiram' : 'caíram'} ${Math.abs(Math.round((last.expense - prev.expense) / prev.expense * 100))}% em relação a ${prev.label}.` : '',
    margin < 10 && rev ? 'A margem está apertada: vale revisar custos de eventos e fornecedores.' : ''
  ].filter(Boolean);
  return {
    html: `<div class="card-header" style="margin-bottom:12px;">${filterChips([{ id: '3', label: '3 meses' }, { id: '6', label: '6 meses' }, { id: '12', label: '12 meses' }], String(repMonths), 'data-rm')}<div class="pill-btns"><button class="btn btn-secondary btn-sm" id="repCsv">Exportar CSV</button><button class="btn btn-secondary btn-sm" id="repPdf">Exportar PDF</button></div></div>
    <div class="${canSeeBalance(state) ? 'grid-4' : 'grid-3'}" style="margin-bottom:14px;">${kpi('Receitas', fmtBRL(rev), '', 'success')}${kpi('Despesas', fmtBRL(exp), '', 'danger')}${kpi('Resultado', fmtBRL(net), `margem ${margin}%`, net >= 0 ? 'success' : 'danger')}${canSeeBalance(state) ? kpi('Patrimônio hoje', fmtBRL(totalBal(state))) : ''}</div>
    ${canSeeBalance(state) ? `<div class="card" style="margin-bottom:14px;"><div class="card-header"><div class="card-title">Evolução do patrimônio</div></div>${lineChart(s.map(m => ({ label: m.label, value: m.equity })), { color: '#10b981' })}</div>` : ''}
    <div class="card" style="margin-bottom:14px;"><div class="card-header"><div class="card-title">Receitas x despesas por mês</div><div class="text-dim" style="font-size:12px;"><span style="color:#10b981">■</span> receitas <span style="color:#ef4444">■</span> despesas</div></div>${barChart(s.map(m => ({ label: m.label, values: [m.revenue, m.expense] })))}</div>
    <div class="grid-2" style="margin-bottom:14px;"><div class="card"><div class="card-header"><div class="card-title">Origem das receitas</div></div>${donutChart(revCats, { colors: ['#10b981', '#38bdf8', '#f5d018', '#a78bfa', '#fb923c', '#14b8a6', '#ec4899'] })}</div><div class="card"><div class="card-header"><div class="card-title">Distribuição dos gastos</div></div>${donutChart(expCats)}</div></div>
    <div class="grid-2"><div class="card"><div class="card-header"><div class="card-title">Insights</div></div><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;">${insights.map(i => `<li>${i}</li>`).join('')}</ul></div><div class="card"><div class="card-header"><div class="card-title">Resultado por evento</div></div>${hbars(evRes.map(e => ({ ...e, color: e.value >= 0 ? '#10b981' : '#ef4444' })))}</div></div>`,
    bind(root) {
      root.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { repMonths = +b.dataset.rm; ctx.rerender(); }));
      root.querySelector('#repCsv')?.addEventListener('click', () => { downloadCsvRows('relatorio-financeiro-metralha.csv', ['Mês', 'Receitas', 'Despesas', 'Resultado', 'Patrimônio'], s.map(m => [m.key, m.revenue, m.expense, m.net, m.equity].map(v => String(v).replace('.', ',')))); toast('CSV exportado.'); });
      root.querySelector('#repPdf')?.addEventListener('click', () => printDocument('Relatório financeiro — Metralha', `<h1>Relatório financeiro</h1><p>Atlética Metralha • últimos ${repMonths} meses • gerado em ${fmtDate(todayIso())}</p><p>Receitas ${fmtBRL(rev)} • Despesas ${fmtBRL(exp)} • Resultado ${fmtBRL(net)} (margem ${margin}%) • ${canSeeBalance(state) ? 'Patrimônio ' + fmtBRL(totalBal(state)) : ''}</p><h2>Por mês</h2><table><thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Resultado</th></tr></thead><tbody>${s.map(m => `<tr><td>${m.label}</td><td>${fmtBRL(m.revenue)}</td><td>${fmtBRL(m.expense)}</td><td>${fmtBRL(m.net)}</td></tr>`).join('')}</tbody></table><h2>Receitas por origem</h2><table>${revCats.map(c => `<tr><td>${esc(c.label)}</td><td>${fmtBRL(c.value)}</td></tr>`).join('')}</table><h2>Gastos por categoria</h2><table>${expCats.map(c => `<tr><td>${esc(c.label)}</td><td>${fmtBRL(c.value)}</td></tr>`).join('')}</table><h2>Insights</h2><ul>${insights.map(i => `<li>${i}</li>`).join('')}</ul>`));
    }
  };
}

/* ---------------- Contas ---------------- */
function viewAccounts(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const recv = state.storeConfig?.receivingAccountId;
  return {
    html: `<div class="card-header" style="margin-bottom:12px;"><div><div class="card-title">Contas (${state.accounts.length})</div><div class="card-subtitle">${canSeeBalance(state) ? `Saldo consolidado <strong class="text-success tabular">${fmtBRL(totalBal(state))}</strong>` : '🔒 Saldos visíveis só para Tesouraria e Presidência'}</div></div><button class="btn btn-primary btn-sm" id="accNew">+ Nova conta</button></div>
    <div class="grid-2">${state.accounts.map(a => { const t = accountType(a); const n = (state.transactions || []).filter(x => accOfTx(state, x)?.id === a.id || x.toAccountId === a.id).length; const exp = a.kind === 'mp' && a.tokenExpires ? daysBetween(todayIso(), a.tokenExpires) : null; return `<div class="card" style="border-left:4px solid ${a.color || '#888'};${a.active === false ? 'opacity:.55;' : ''}"><div style="display:flex;justify-content:space-between;gap:10px;"><div><div style="font-size:22px;">${t.icon}</div><strong>${esc(a.name)}</strong><div class="text-dim" style="font-size:12px;">${esc(t.label)}${a.bank ? ' • ' + esc(a.bank) : ''}${a.pixKey ? ' • Pix ' + esc(a.pixKey) : ''}</div></div><div style="text-align:right;"><div class="tabular" style="font-size:22px;font-weight:800;color:${a.balance >= 0 ? '#34d399' : '#f87171'};">${canSeeBalance(state) ? fmtBRL(a.balance) : '🔒'}</div><div class="text-dim" style="font-size:11.5px;">${n} lançamento(s)</div></div></div>
      ${a.kind === 'mp' ? `<div style="margin-top:10px;padding:10px;border-radius:10px;background:var(--bg-elevated);font-size:12.5px;">${a.connected ? `<span class="text-success">● Conectado</span> como ${esc(a.mpUser || 'conta MP')}${exp !== null ? ` • autorização ${exp > 0 ? `vence em ${exp} dia(s)` : 'vencida'}` : ''}<div class="text-dim" style="font-size:11.5px;">Integração simulada: a conexão real com o Mercado Pago entra quando a conta da Atlética for autorizada.</div>` : '<span class="text-danger">● Desconectado</span> — vendas por Pix/cartão não entram automaticamente.'}</div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;gap:8px;flex-wrap:wrap;"><div>${recv === a.id ? badge('Recebe loja e eventos', 'success') : `<button class="btn btn-ghost btn-xs" data-recv="${a.id}">Usar para receber vendas</button>`}</div><div class="pill-btns">${a.kind === 'mp' ? `<button class="btn btn-secondary btn-xs" data-mp="${a.id}">${a.connected ? 'Reconectar' : 'Conectar'}</button>${a.connected ? `<button class="btn btn-ghost btn-xs" data-mpoff="${a.id}">Desconectar</button>` : ''}` : ''}<button class="btn btn-ghost btn-xs" data-adj="${a.id}">Ajustar saldo</button><button class="btn btn-secondary btn-xs" data-aedit="${a.id}">Editar</button>${state.accounts.length > 1 ? `<button class="btn btn-ghost btn-xs" data-adel="${a.id}">✕</button>` : ''}</div></div></div>`; }).join('')}</div>`,
    bind(root) {
      root.querySelector('#accNew')?.addEventListener('click', () => accForm(ctx, null));
      root.querySelectorAll('[data-aedit]').forEach(b => b.addEventListener('click', () => accForm(ctx, accById(state, b.dataset.aedit))));
      root.querySelectorAll('[data-recv]').forEach(b => b.addEventListener('click', () => { state.storeConfig.receivingAccountId = b.dataset.recv; persist(); toast('Loja e eventos passam a receber nesta conta.'); rerender(); }));
      root.querySelectorAll('[data-mp]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.mp); openModal('Conectar Mercado Pago', `<p class="text-muted" style="font-size:13px;">Na versão final, este botão abre a tela de autorização do Mercado Pago e a Atlética entra com a própria conta. Por enquanto a conexão é <strong>simulada</strong>: nada é cobrado e nenhum dado sai daqui.</p><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="mpOk">Simular autorização</button></div>`, (m) => m.querySelector('#mpOk').addEventListener('click', () => { a.connected = true; a.connectedAt = todayIso(); a.tokenExpires = addMonths(todayIso(), 6); a.mpUser = a.mpUser || 'A.A.A.P.H.K. (simulado)'; persist(); closeModal(); toast('Mercado Pago conectado (simulado) por 6 meses.'); rerender(); })); }));
      root.querySelectorAll('[data-mpoff]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.mpoff); a.connected = false; persist(); toast('Desconectado.'); rerender(); }));
      root.querySelectorAll('[data-adj]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.adj); openModal(`Ajustar saldo — ${esc(a.name)}`, `<form id="aj"><p class="text-muted" style="font-size:12.5px;">Informe o saldo real (do banco ou contado na caixinha). A diferença vira um lançamento de ajuste no extrato.</p><div class="form-group"><label class="form-label">Saldo real (R$)</label><input class="input" type="number" step="0.01" name="v" value="${a.balance}" required/></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Ajustar</button></div></form>`, (m) => m.querySelector('#aj').addEventListener('submit', (e) => { e.preventDefault(); const v = Number(new FormData(e.target).get('v')); const d = round2(v - a.balance); if (d) postTx(state, { desc: `Ajuste de saldo — ${a.name}`, category: 'Operacional', accountId: a.id, amount: d, notes: 'Conferência de saldo' }); persist(); closeModal(); toast(d ? `Ajuste de ${fmtBRL(d)} lançado.` : 'Saldo já estava certo.'); rerender(); })); }));
      root.querySelectorAll('[data-adel]').forEach(b => b.addEventListener('click', () => { const a = accById(state, b.dataset.adel); confirmDialog(openModal, closeModal, 'Apagar conta', a.balance ? `A conta tem ${fmtBRL(a.balance)}. Transfira o saldo antes, ou desative a conta em Editar.` : `Apagar ${a.name}? Os lançamentos antigos continuam no extrato.`, () => { if (a.balance) return; state.accounts = state.accounts.filter(x => x.id !== a.id); persist(); rerender(); }, 'Apagar'); }));
    }
  };
}
function accForm(ctx, a) {
  const { state, openModal, closeModal, persist, toast, rerender } = ctx;
  openModal(a ? 'Editar conta' : 'Nova conta', `<form id="af"><div class="form-group"><label class="form-label">Tipo</label><div class="grid-2" style="gap:8px;">${ACCOUNT_TYPES.map(t => `<label class="opt-chip" style="align-items:flex-start;"><input type="radio" name="kind" value="${t.id}" ${(a?.kind || 'bank') === t.id ? 'checked' : ''}/> <span><strong>${t.icon} ${t.label}</strong><br/><span class="text-dim" style="font-size:11px;">${t.hint}</span></span></label>`).join('')}</div></div>
    <div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" value="${esc(a?.name || '')}" required placeholder="Ex.: Sicredi — Atlética Metralha"/></div>
    <div class="grid-2"><div class="form-group"><label class="form-label">Banco / instituição</label><input class="input" name="bank" value="${esc(a?.bank || '')}"/></div><div class="form-group"><label class="form-label">Chave Pix</label><input class="input" name="pixKey" value="${esc(a?.pixKey || '')}"/></div></div>
    <div class="grid-2">${a ? '' : '<div class="form-group"><label class="form-label">Saldo inicial (R$)</label><input class="input" type="number" step="0.01" name="balance" value="0"/></div>'}<div class="form-group"><label class="form-label">Cor</label><input class="input" type="color" name="color" value="${a?.color || '#10b981'}" style="height:40px;"/></div></div>
    <div class="toggle-row"><strong>Conta ativa (entra no saldo total)</strong>${toggle('active', a ? a.active !== false : true)}</div>
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (r) => r.querySelector('#af').addEventListener('submit', (e) => {
    e.preventDefault(); const fd = new FormData(e.target);
    const data = { kind: fd.get('kind'), name: String(fd.get('name')).trim(), bank: fd.get('bank'), pixKey: fd.get('pixKey'), color: fd.get('color'), active: fd.has('active'), type: accountType({ kind: fd.get('kind') }).label };
    if (a) { const old = a.name; Object.assign(a, data); if (old !== a.name) (state.transactions || []).forEach(t => { if (t.account === old) t.account = a.name; if (t.toAccount === old) t.toAccount = a.name; }); }
    else state.accounts.push({ id: uid('acc'), balance: Number(fd.get('balance')) || 0, connected: false, ...data });
    persist(); closeModal(); toast('Conta salva.'); rerender();
  }), true);
}

/* ---------------- Categorias e ajustes ---------------- */
function viewConfig(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const used = (c) => (state.transactions || []).filter(t => t.category === c).length;
  const fs = state.finSettings;
  return {
    html: `<div class="grid-2"><div class="card"><div class="card-header"><div class="card-title">Categorias (${state.finCategories.length})</div></div><form id="cf" style="display:flex;gap:8px;margin-bottom:12px;"><input class="input" name="c" placeholder="Nova categoria (ex.: Bateria, Uniformes)" required/><button class="btn btn-primary btn-sm">Adicionar</button></form><div class="stack-16" style="gap:6px;">${state.finCategories.map(c => `<div class="product-item" style="justify-content:space-between;padding:8px 12px;"><span><strong>${esc(c)}</strong> <span class="text-dim" style="font-size:11.5px;">${used(c)} lançamento(s)</span></span><div class="pill-btns"><button class="btn btn-ghost btn-xs" data-cren="${esc(c)}">Renomear</button><button class="btn btn-ghost btn-xs" data-cdel="${esc(c)}">✕</button></div></div>`).join('')}</div></div>
      <div class="card"><div class="card-header"><div class="card-title">Ajustes</div></div><form id="sf" class="stack-16">
        <div class="toggle-row"><div><strong>Transparência financeira</strong><div class="text-dim" style="font-size:12px;">Libera o extrato e os relatórios (só leitura) para os cargos marcados.</div></div>${toggle('transparency', fs.transparency)}</div>
        <div class="opt-list">${Object.keys(state.rolePerms || {}).filter(r => r !== 'Presidência').map(r => `<label class="opt-chip"><input type="checkbox" name="roles" value="${esc(r)}" ${fs.transparencyRoles?.includes(r) ? 'checked' : ''}/> ${esc(r)}</label>`).join('')}</div>
        <div class="grid-2"><div class="form-group"><label class="form-label">Alerta de saldo baixo (R$)</label><input class="input" type="number" step="0.01" name="low" value="${fs.lowBalanceAlert || 0}"/></div><div class="form-group"><label class="form-label">Meta de resultado por mês (R$)</label><input class="input" type="number" step="0.01" name="goal" value="${fs.monthlyGoal || 0}"/></div></div>
        ${fs.monthlyGoal ? `<div><div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>Meta do mês</span><strong>${fmtBRL(monthlySeries(state, 1)[0].net)} de ${fmtBRL(fs.monthlyGoal)}</strong></div>${progress(Math.round(monthlySeries(state, 1)[0].net / fs.monthlyGoal * 100), 'green')}</div>` : ''}
        <div><button class="btn btn-primary btn-sm">Salvar ajustes</button></div></form></div></div>`,
    bind(root) {
      root.querySelector('#cf')?.addEventListener('submit', (e) => { e.preventDefault(); const c = String(new FormData(e.target).get('c')).trim(); if (!c || state.finCategories.includes(c)) return; state.finCategories.push(c); persist(); toast('Categoria criada.'); rerender(); });
      root.querySelectorAll('[data-cdel]').forEach(b => b.addEventListener('click', () => { const c = b.dataset.cdel; if (used(c)) { toast('Categoria em uso: renomeie ou mova os lançamentos antes.'); return; } state.finCategories = state.finCategories.filter(x => x !== c); persist(); rerender(); }));
      root.querySelectorAll('[data-cren]').forEach(b => b.addEventListener('click', () => { const old = b.dataset.cren; ctx.openModal('Renomear categoria', `<form id="rn"><input class="input" name="n" value="${esc(old)}" required/><p class="text-dim" style="font-size:12px;">Os lançamentos com esta categoria são atualizados juntos.</p><div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => m.querySelector('#rn').addEventListener('submit', (e) => { e.preventDefault(); const n = String(new FormData(e.target).get('n')).trim(); if (!n) return; state.finCategories = [...new Set(state.finCategories.map(x => x === old ? n : x))]; [...(state.transactions || []), ...(state.reconciliations || []), ...(state.reimbursements || [])].forEach(t => { if (t.category === old) t.category = n; }); persist(); ctx.closeModal(); rerender(); })); }));
      root.querySelector('#sf')?.addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); Object.assign(fs, { transparency: fd.has('transparency'), transparencyRoles: fd.getAll('roles'), lowBalanceAlert: Number(fd.get('low')) || 0, monthlyGoal: Number(fd.get('goal')) || 0 }); persist(); toast('Ajustes salvos.'); rerender(); });
    }
  };
}
