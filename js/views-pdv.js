/* Maquininha (aba própria com catálogo de produtos, contato direto WhatsApp, cálculo de taxa MDR e fechamento)
   + Motores de Ponto de Venda usados dentro de Eventos (viewPdvEventos) e Lojinha (viewPdvLojinha). */
import { visibleEvents, round2 } from './members-core.js';
import { fmtBRL, esc, renderQrSvg } from './store.js';
import { uid, shortCode, todayIso, fmtDate, kpi, badge, statusBadge, emptyState, waLink, compressImage, readFileAsDataUrl, copyText, sum, money, openProofModal, confirmDialog } from './ui.js';
import { makePlan, recordSalePayment, buildPixBrCode, resolveReceivingPixAccount, proofBoxHtml, bindProof, needsProof, ticketKitHtml, bindTicketKit, installmentsHtml, bindInstallments, paidSoFar, paymentLinkUrl, pixCheckoutCardHtml, bindPixCheckoutCard, MAX_INSTALLMENTS } from './sales-extras.js';
import { currentLot, lotPrice, buildOrder, commitOrder } from './events-core.js';
import { priceInfo, optionList, stockOf, totalStock, hasVariantStock, buildShopOrder, commitShopOrder, hasOptions } from './shop-core.js';
import { PAGBANK_WEBHOOK_URL, getPagBankStatus, fetchPagBankEvents, syncPagBankSales, createPagBankOrder, markPagBankReconciled, savePagBankConfig, clearPagBankConfig, testPagBankConnection } from './supabase.js';

const MAQ_TABS = [
  ['vendas', '📡 Vendas & Conciliação PagBank'],
  ['cobrar', '⚡ Ponto de Venda Unificado'],
  ['config', '⚙️ Configurar PagBank & Moderninhas']
];

const DEFAULT_RATES = { debito: 1.99, credito1x: 4.98, creditoParc: 9.9, pixMaq: 0.99 };
const DEFAULT_MAQ_PRODUCTS = [
  { id: 'mp-1', name: 'Cerveja Lata', category: 'Bar / Bebidas', price: 8, active: true, sold: 0 },
  { id: 'mp-2', name: 'Água Mineral', category: 'Bar / Bebidas', price: 5, active: true, sold: 0 },
  { id: 'mp-3', name: 'Refrigerante / Suco', category: 'Bar / Bebidas', price: 6, active: true, sold: 0 },
  { id: 'mp-4', name: 'Combo Drink / Dose', category: 'Bar / Bebidas', price: 20, active: true, sold: 0 }
];
const DEFAULT_TERMINALS = [
  { id: 'tm-1', name: 'Moderninha Smart — Bar 01', serial: '', model: 'Moderninha Smart 2', active: true },
  { id: 'tm-2', name: 'Moderninha Pro — Portaria / Lojinha', serial: '', model: 'Moderninha Pro 2', active: true }
];

// Estado local — PDV Eventos (usado dentro de Eventos -> Ponto de venda)
let evSelectedId = '';
let evChannel = 'PDV';
let evCart = {};
let evDraft = { buyer: '', cpf: '', phone: '', isSocio: false, promoterId: '', pay: 'Pix', instN: 2, cashIn: '' };
let evProof = '';
let evDone = null;

// Estado local — PDV Lojinha (usado dentro de Lojinha -> Ponto de venda)
let shopSearch = '';
let shopSocio = false;
let shopCart = [];
let shopDraft = { buyer: '', phone: '', pay: 'Pix', deliveredNow: true, cashIn: '' };
let shopDone = null;

// Estado local — Central PagBank
let pbStatus = { loaded: false, configured: false, env: 'production', webhookUrl: PAGBANK_WEBHOOK_URL };
let pbCloudRows = [];
let pbLoadedOnce = false;
let pbFilter = 'pendentes';
let pbChargeDraft = { desc: '', amount: '', eventId: '', category: 'Eventos', buyer: '', phone: '' };
let pbChargeResult = null;
let pbCatalogTab = 'maq'; // 'maq' | 'lojinha' | 'eventos'
let pbCart = []; // [{ key, name, unit, qty }]

function getMaqRates(state) { return { ...DEFAULT_RATES, ...(state.posConfig?.rates || {}) }; }
function ensureMaqProducts(state) {
  if (!Array.isArray(state.posMachineProducts)) state.posMachineProducts = DEFAULT_MAQ_PRODUCTS.map(p => ({ ...p }));
  return state.posMachineProducts;
}
function ensureTerminals(state) {
  if (!Array.isArray(state.pagbankTerminals)) state.pagbankTerminals = DEFAULT_TERMINALS.map(t => ({ ...t }));
  return state.pagbankTerminals;
}
function parseBrNum(v) {
  const s = String(v || '').replace(/[R$\s]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) return Number(s.replace(/\./g, '').replace(',', '.')) || 0;
  if (s.includes(',')) return Number(s.replace(',', '.')) || 0;
  return Number(s) || 0;
}

function parsePagBankCsv(text, rates) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const splitRow = (line) => line.split(sep).map(c => c.replace(/^"|"$/g, '').trim());
  const head = splitRow(lines[0]).map(h => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const col = (...names) => head.findIndex(h => names.some(n => h.includes(n)));
  const iDate = col('data', 'criacao', 'date');
  const iDesc = col('descri', 'item', 'produto', 'referencia', 'origem');
  const iType = col('forma', 'tipo', 'pagamento', 'meio', 'bandeira');
  const iGross = col('bruto', 'valor total', 'valor', 'amount');
  const iFee = col('taxa', 'tarifa', 'desconto');
  const iNet = col('liquido', 'receber', 'net');
  const iStatus = col('status', 'situacao');
  const iCode = col('codigo', 'transacao', 'nsu', 'id');
  const iBuyer = col('cliente', 'comprador', 'pagador', 'nome');

  const out = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = splitRow(lines[r]);
    if (cols.length < 2) continue;
    const st = iStatus >= 0 ? cols[iStatus] : 'Paga';
    if (/cancel|estorn|recus|negad/i.test(st)) continue;
    const gross = Math.abs(parseBrNum(iGross >= 0 ? cols[iGross] : cols[cols.length - 1]));
    if (!(gross > 0)) continue;
    const payRaw = iType >= 0 ? cols[iType] : 'Cartão';
    const isPix = /pix/i.test(payRaw);
    const isDeb = /deb/i.test(payRaw);
    const feeFromCsv = iFee >= 0 ? Math.abs(parseBrNum(cols[iFee])) : 0;
    const netFromCsv = iNet >= 0 ? Math.abs(parseBrNum(cols[iNet])) : 0;
    const rate = isPix ? rates.pixMaq : isDeb ? rates.debito : rates.credito1x;
    const fee = feeFromCsv > 0 ? round2(feeFromCsv) : (netFromCsv > 0 && netFromCsv <= gross ? round2(gross - netFromCsv) : round2(gross * (rate / 100)));
    const net = netFromCsv > 0 && netFromCsv <= gross ? round2(netFromCsv) : round2(Math.max(0, gross - fee));
    const code = (iCode >= 0 && cols[iCode]) ? cols[iCode] : `CSV-${r}-${gross.toFixed(2)}`;
    const dateRaw = iDate >= 0 ? cols[iDate] : todayIso();
    let isoDate = todayIso();
    const mBr = dateRaw.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (mBr) isoDate = `${mBr[3]}-${mBr[2]}-${mBr[1]}`;
    else if (/^\d{4}-\d{2}-\d{2}/.test(dateRaw)) isoDate = dateRaw.slice(0, 10);

    out.push({
      id: 'csv-' + code.replace(/[^a-zA-Z0-9_-]/g, ''),
      external_id: code,
      source: 'csv',
      terminal_name: 'Moderninha PagBank (CSV)',
      description: (iDesc >= 0 && cols[iDesc]) ? cols[iDesc] : `Venda PagBank (${payRaw || 'Cartão'})`,
      payment_method: isPix ? 'Pix PagBank' : isDeb ? 'Débito' : 'Crédito',
      gross_amount: gross,
      fee_amount: fee,
      net_amount: net,
      status: 'PAID',
      buyer_name: iBuyer >= 0 ? (cols[iBuyer] || '') : '',
      buyer_phone: '',
      nsu: code,
      occurred_at: isoDate + 'T12:00:00.000Z',
      reconciled: false
    });
  }
  return out;
}

export function renderMaquininha(ctx) {
  const { state, navigate, rerender } = ctx;
  const subtab = MAQ_TABS.some(([id]) => id === ctx.subtab) ? ctx.subtab : 'vendas';
  ensureTerminals(state);
  if (!pbLoadedOnce) {
    pbLoadedOnce = true;
    Promise.all([getPagBankStatus(), fetchPagBankEvents(100)]).then(([st, evs]) => {
      pbStatus = { loaded: true, configured: Boolean(st?.configured), env: st?.env || 'production', webhookUrl: st?.webhookUrl || PAGBANK_WEBHOOK_URL };
      pbCloudRows = evs.data || [];
      rerender();
    });
  }

  const localImports = state.pagbankImported || [];
  const allRows = mergePagBankRows(pbCloudRows, localImports);
  const pendCount = allRows.filter(r => !r.reconciled && r.status === 'PAID').length;

  const views = { vendas: viewPbVendas, cobrar: viewPbCobrar, config: viewPbConfig };
  const v = (views[subtab] || viewPbVendas)(ctx, allRows);

  const hero = `<div class="page-hero">
    <div>
      <h1>Maquininha • PagBank</h1>
      <p>Moderninha, Webhook em tempo real, CSV e conciliação direta no Extrato.</p>
    </div>
    <div class="hero-actions">
      <button class="btn btn-glass" id="pbTopClose">🧾 Fechar turno</button>
      <button class="btn btn-white" id="pbTopSync">🔄 Sincronizar PagBank</button>
    </div>
  </div>`;

  return {
    html: `${hero}
    <div class="subtabs" style="overflow-x:auto;">
      ${MAQ_TABS.map(([id, l]) => `<button class="subtab-btn ${subtab === id ? 'active' : ''}" data-subtab="${id}">${l}${id === 'vendas' && pendCount ? ` (${pendCount})` : ''}</button>`).join('')}
    </div>
    ${v.html}`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => navigate('maquininha', b.dataset.subtab)));
      root.querySelector('#pbTopClose')?.addEventListener('click', () => openMaqCloseModal(ctx, allRows));
      root.querySelector('#pbTopSync')?.addEventListener('click', () => runPagBankSync(ctx));
      v.bind?.(root);
    }
  };
}
export const renderPdv = renderMaquininha;

function mergePagBankRows(cloud, local) {
  const map = new Map();
  for (const r of [...(cloud || []), ...(local || [])]) {
    const key = r.external_id || r.id;
    const prev = map.get(key);
    if (!prev) map.set(key, { ...r });
    else map.set(key, { ...prev, ...r, reconciled: Boolean(prev.reconciled || r.reconciled) });
  }
  return [...map.values()].sort((a, b) => String(b.occurred_at || '').localeCompare(String(a.occurred_at || '')));
}

async function runPagBankSync(ctx) {
  const { toast, rerender } = ctx;
  toast('Sincronizando com PagBank...');
  const [st, res, evs] = await Promise.all([getPagBankStatus(), syncPagBankSales(), fetchPagBankEvents(100)]);
  pbStatus = { loaded: true, configured: Boolean(st?.configured), env: st?.env || 'production', webhookUrl: st?.webhookUrl || PAGBANK_WEBHOOK_URL };
  pbCloudRows = evs.data || [];
  if (res?.configured) toast(`PagBank sincronizado! ${res.synced || 0} atualização(ões) e ${pbCloudRows.length} venda(s) na nuvem.`);
  else toast('Webhook PagBank ativo. Para puxar vendas via API, adicione o PAGBANK_TOKEN em Configurar ou importe o CSV da Moderninha.');
  rerender();
}

function openMaqCloseModal(ctx, rows) {
  const { openModal } = ctx;
  const today = todayIso();
  const todayRows = rows.filter(r => String(r.occurred_at || '').startsWith(today) && r.status === 'PAID');
  const totGross = round2(sum(todayRows, r => Number(r.gross_amount || 0)));
  const totFee = round2(sum(todayRows, r => Number(r.fee_amount || 0)));
  const totNet = round2(sum(todayRows, r => Number(r.net_amount || 0)));
  openModal('🧾 Fechamento de Turno — Moderninha PagBank', `<div style="background:var(--bg-elevated);border-radius:12px;padding:12px 14px;margin-bottom:12px;font-size:13px;">
    <div style="display:flex;justify-content:space-between;"><span>Vendas PagBank hoje (${todayRows.length})</span><strong class="tabular">${fmtBRL(totGross)}</strong></div>
    <div style="display:flex;justify-content:space-between;margin-top:4px;"><span>Taxas PagBank</span><strong class="tabular text-warning">− ${fmtBRL(totFee)}</strong></div>
    <div style="display:flex;justify-content:space-between;margin-top:6px;padding-top:6px;border-top:1px solid var(--border);"><span>Líquido na conta PagBank</span><strong class="tabular text-success">${fmtBRL(totNet)}</strong></div>
  </div>
  <div class="form-group"><label class="form-label">Total impresso no resumo Z da Moderninha física (R$)</label><input class="input" type="number" step="0.01" id="maqPhysical" placeholder="Digite o bruto que saiu na Moderninha"/></div>
  <div id="maqDiffOut" style="font-size:13px;margin-bottom:12px;"></div>
  <div class="modal-footer"><button type="button" class="btn btn-primary" data-close-modal>Fechar</button></div>`, (m) => {
    m.querySelector('#maqPhysical')?.addEventListener('input', (e) => {
      const phys = round2(money(e.target.value));
      const diff = round2(phys - totGross);
      const box = m.querySelector('#maqDiffOut');
      if (!e.target.value) { box.innerHTML = ''; return; }
      box.innerHTML = Math.abs(diff) < 0.01
        ? `<div style="padding:10px;border-radius:10px;background:rgba(16,185,129,.12);color:#34d399;font-weight:700;">✅ Fechamento exato! A Moderninha bate 100% com o sistema.</div>`
        : `<div style="padding:10px;border-radius:10px;background:rgba(245,158,11,.12);color:#fbbf24;font-weight:700;">⚠ Diferença de ${diff > 0 ? '+' : ''}${fmtBRL(diff)} entre o resumo físico e o sistema.</div>`;
    });
  });
}

/* ---------------- 1. Vendas & Conciliação PagBank ---------------- */
function viewPbVendas(ctx, allRows) {
  const { state, persist, toast, rerender, navigate } = ctx;
  const events = visibleEvents(state).filter(e => !e.cancelled);
  const rates = getMaqRates(state);

  const paidRows = allRows.filter(r => r.status === 'PAID');
  const pendRows = paidRows.filter(r => !r.reconciled);
  const waitRows = allRows.filter(r => r.status === 'WAITING');
  const doneRows = allRows.filter(r => r.reconciled);

  const filtered = pbFilter === 'pendentes' ? pendRows : pbFilter === 'aguardando' ? waitRows : pbFilter === 'conciliadas' ? doneRows : allRows;
  const totGross = round2(sum(paidRows, r => Number(r.gross_amount || 0)));
  const totFee = round2(sum(paidRows, r => Number(r.fee_amount || 0)));
  const totNet = round2(sum(paidRows, r => Number(r.net_amount || 0)));

  return {
    html: `<div class="card" style="margin-bottom:14px;padding:12px 16px;border-color:${pbStatus.configured ? 'rgba(16,185,129,.45)' : 'rgba(245,208,24,.4)'};background:${pbStatus.configured ? 'rgba(16,185,129,.07)' : 'rgba(245,208,24,.07)'};display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div>
        <strong>${pbStatus.configured ? '🟢 Integração PagBank Ativa (Tempo Real)' : '🟡 Webhook PagBank pronto • Conecte seu Token ou importe o CSV da Moderninha'}</strong>
        <div class="text-muted" style="font-size:12px;margin-top:2px;">
          ${pbStatus.configured
            ? `Ambiente: ${esc(pbStatus.env)} • Cobranças criadas aqui notificam automaticamente via Webhook e entram para conciliação.`
            : 'Sem digitação manual venda por venda: importe o relatório CSV da Moderninha em 1 clique ou conecte o Token PagBank em Configurar.'}
        </div>
      </div>
      <div class="pill-btns">
        <label class="btn btn-primary btn-sm" style="cursor:pointer;">📥 Importar CSV PagBank<input type="file" accept=".csv,.txt" id="pbCsvIn" hidden/></label>
        <button type="button" class="btn btn-secondary btn-sm" id="pbGoConfig">⚙️ Configurar Token</button>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:16px;">
      ${kpi('Aprovado PagBank (bruto)', fmtBRL(totGross), `${paidRows.length} venda(s)`)}
      ${kpi('Taxas PagBank', fmtBRL(totFee), 'MDR descontado', totFee ? 'warning' : '')}
      ${kpi('Líquido na conta', fmtBRL(totNet), 'pronto para o Extrato', 'success')}
      ${kpi('Aguardando lançar no caixa', pendRows.length, pendRows.length ? `${fmtBRL(sum(pendRows, r => Number(r.net_amount || 0)))} líquido` : 'tudo conciliado', pendRows.length ? 'accent' : '')}
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:8px;">
        <div class="pill-btns">
          ${[
            ['pendentes', `Para lançar no caixa (${pendRows.length})`],
            ['aguardando', `Aguardando pagamento (${waitRows.length})`],
            ['conciliadas', `No Extrato (${doneRows.length})`],
            ['todas', `Todas (${allRows.length})`]
          ].map(([id, l]) => `<button type="button" class="btn btn-xs ${pbFilter === id ? 'btn-primary' : 'btn-ghost'}" data-pbf="${id}">${l}</button>`).join('')}
        </div>
        ${pendRows.length ? `<button type="button" class="btn btn-success btn-sm" id="pbApproveAll">✔ Lançar todas (${pendRows.length}) no Extrato</button>` : ''}
      </div>

      ${filtered.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Origem / Descrição</th><th>Modalidade</th><th>Vincular Evento</th><th style="text-align:right;">Líquido</th><th>Status</th><th style="text-align:right;">Ações</th></tr></thead><tbody>
        ${filtered.map(r => `<tr>
          <td style="white-space:nowrap;">${fmtDate(r.occurred_at, true)}</td>
          <td>
            <strong>${esc(r.description || 'Venda PagBank')}</strong>
            <div class="text-dim" style="font-size:11.5px;">${esc(r.terminal_name || 'Moderninha PagBank')}${r.buyer_name ? ` • ${esc(r.buyer_name)}` : ''}${r.nsu ? ` • #${esc(r.nsu)}` : ''}</div>
          </td>
          <td>${badge(r.payment_method || 'Cartão', 'neutral')}</td>
          <td>
            <select class="select" data-pb-ev="${esc(r.external_id)}" style="padding:4px 8px;font-size:12px;min-width:140px;" ${r.reconciled ? 'disabled' : ''}>
              <option value="">Geral</option>
              ${events.map(e => `<option value="${e.id}" ${r.event_id === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}
            </select>
          </td>
          <td class="tabular" style="text-align:right;white-space:nowrap;">
            <strong class="text-success">${fmtBRL(r.net_amount)}</strong>
            <div class="text-dim" style="font-size:11px;">bruto ${fmtBRL(r.gross_amount)} (−${fmtBRL(r.fee_amount)})</div>
          </td>
          <td>${r.reconciled ? badge('No Extrato ✓', 'success') : r.status === 'PAID' ? badge('Pago PagBank', 'accent') : badge('Aguardando', 'warning')}</td>
          <td><div class="pill-btns" style="justify-content:flex-end;">
            ${r.buyer_phone ? `<a class="btn btn-ghost btn-xs" target="_blank" rel="noopener" href="${waLink(r.buyer_phone, `Oi${r.buyer_name ? ' ' + r.buyer_name.split(' ')[0] : ''}! 🦁 Comprovante PagBank da Atlética Metralha (${r.description} — ${fmtBRL(r.gross_amount)}).`)}" style="text-decoration:none;">📲</a>` : ''}
            ${!r.reconciled && r.status === 'PAID' ? `<button type="button" class="btn btn-success btn-xs" data-pb-post="${esc(r.external_id)}">✔ Lançar</button>` : ''}
          </div></td>
        </tr>`).join('')}
      </tbody></table></div>` : emptyState('📡', 'Nenhuma venda PagBank neste filtro', 'Importe o CSV exportado do app PagBank/PagVendas ou gere uma cobrança em "Cobrar via PagBank".')}
    </div>`,
    bind(root) {
      root.querySelector('#pbGoConfig')?.addEventListener('click', () => navigate('maquininha', 'config'));
      root.querySelectorAll('[data-pbf]').forEach(b => b.addEventListener('click', () => { pbFilter = b.dataset.pbf; rerender(); }));

      root.querySelector('#pbCsvIn')?.addEventListener('change', async (e) => {
        const fl = e.target.files[0]; if (!fl) return;
        const txt = await fl.text();
        const parsed = parsePagBankCsv(txt, rates);
        if (!parsed.length) { toast('Nenhuma venda paga encontrada nesse CSV PagBank.'); return; }
        const list = (state.pagbankImported = state.pagbankImported || []);
        const seen = new Set(list.map(x => x.external_id));
        let added = 0;
        for (const item of parsed) {
          if (!seen.has(item.external_id)) { list.unshift(item); seen.add(item.external_id); added++; }
        }
        persist();
        toast(`${added} venda(s) da Moderninha PagBank importada(s)! Revise e clique em Lançar no Extrato.`);
        rerender();
      });

      const postRow = async (r) => {
        if (!r || r.reconciled) return false;
        const evObj = r.event_id ? state.events.find(x => x.id === r.event_id) : null;
        recordSalePayment(state, {
          pay: /pix/i.test(r.payment_method || '') ? 'Pix' : 'Cartão',
          amount: Number(r.net_amount || 0),
          desc: `PagBank (${r.payment_method}) — ${r.description}${evObj ? ` [${evObj.name}]` : ''}`,
          category: evObj ? 'Eventos' : 'Outras receitas',
          origin: `pb:${r.external_id}`
        });
        if (evObj) {
          (evObj.transactions = evObj.transactions || []).unshift({
            id: uid('et'), date: String(r.occurred_at || todayIso()).slice(0, 10),
            desc: `PagBank — ${r.description} (${r.payment_method})`,
            category: 'Bar / Bebidas', kind: 'in',
            accountId: state.storeConfig?.receivingAccountId || 'acc-1',
            toAccountId: '', amount: Number(r.net_amount || 0), attachment: ''
          });
        }
        r.reconciled = true;
        const loc = (state.pagbankImported || []).find(x => x.external_id === r.external_id);
        if (loc) { loc.reconciled = true; loc.event_id = r.event_id || ''; }
        const cl = pbCloudRows.find(x => x.external_id === r.external_id);
        if (cl) { cl.reconciled = true; await markPagBankReconciled(cl.id, r.event_id || ''); }
        return true;
      };

      root.querySelectorAll('[data-pb-ev]').forEach(sel => sel.addEventListener('change', () => {
        const key = sel.dataset.pbEv;
        const loc = (state.pagbankImported || []).find(x => x.external_id === key);
        if (loc) loc.event_id = sel.value;
        const cl = pbCloudRows.find(x => x.external_id === key);
        if (cl) cl.event_id = sel.value;
        persist();
      }));

      root.querySelectorAll('[data-pb-post]').forEach(b => b.addEventListener('click', async () => {
        const r = allRows.find(x => x.external_id === b.dataset.pbPost);
        if (await postRow(r)) { persist(); toast(`Líquido ${fmtBRL(r.net_amount)} lançado no Extrato!`); rerender(); }
      }));

      root.querySelector('#pbApproveAll')?.addEventListener('click', async () => {
        let n = 0;
        for (const r of pendRows) { if (await postRow(r)) n++; }
        persist(); toast(`${n} venda(s) PagBank lançada(s) no Extrato!`); rerender();
      });
    }
  };
}

/* ---------------- 2. Ponto de Venda Unificado (mesmo motor de Eventos e Lojinha) ---------------- */
function viewPbCobrar(ctx) {
  return renderUnifiedPdv(ctx, { defaultCatalog: 'maq' });
}

/* ---------------- 3. Configurar PagBank & Terminais (Moderninhas) ---------------- */
function viewPbConfig(ctx) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const terms = ensureTerminals(state);
  const maqProds = ensureMaqProducts(state);
  const rates = getMaqRates(state);
  const recvAcc = resolveReceivingPixAccount(state);

  const openProdModal = (p) => {
    openModal(p ? 'Editar produto da Maquininha' : '+ Novo produto da Maquininha', `<form id="cfgMpForm">
      <div class="form-group"><label class="form-label">Nome do produto *</label><input class="input" name="name" required value="${esc(p?.name || '')}" placeholder="Ex.: Cerveja Lata, Combo Gin, Ficha Bar"/></div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="price" required value="${p?.price ?? ''}"/></div>
        <div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${['Bar / Bebidas', 'Fichas', 'Combos', 'Lojinha', 'Eventos', 'Outras receitas'].map(c => `<option value="${c}" ${(p?.category || 'Bar / Bebidas') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      </div>
      <label class="chip" style="cursor:pointer;"><input type="checkbox" name="active" ${p ? (p.active !== false ? 'checked' : '') : 'checked'}/> Ativo na cobrança</label>
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar produto</button></div>
    </form>`, (m) => {
      m.querySelector('#cfgMpForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        const data = { name: String(fd.get('name')).trim(), price: round2(fd.get('price')), category: String(fd.get('category') || 'Bar / Bebidas'), active: fd.has('active') };
        if (p) Object.assign(p, data);
        else maqProds.unshift({ id: uid('mp'), sold: 0, ...data });
        persist(); closeModal(); toast('Produto salvo!'); rerender();
      });
    });
  };

  const openTermModal = (t) => {
    openModal(t ? 'Editar Moderninha PagBank' : '+ Cadastrar Moderninha PagBank', `<form id="tmForm">
      <div class="form-group"><label class="form-label">Nome / Ponto *</label><input class="input" name="name" required value="${esc(t?.name || '')}" placeholder="Ex.: Moderninha Smart — Bar 02"/></div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Modelo</label><select class="select" name="model">${['Moderninha Smart 2', 'Moderninha Pro 2', 'Moderninha Plus 2', 'Moderninha X'].map(m => `<option ${(t?.model || 'Moderninha Smart 2') === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
        <div class="form-group"><label class="form-label">Nº de série</label><input class="input" name="serial" value="${esc(t?.serial || '')}" placeholder="Número atrás da máquina"/></div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div>
    </form>`, (m) => {
      m.querySelector('#tmForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        const data = { name: String(fd.get('name')).trim(), model: String(fd.get('model')), serial: String(fd.get('serial') || '').trim(), active: true };
        if (t) Object.assign(t, data); else terms.push({ id: uid('tm'), ...data });
        persist(); closeModal(); toast('Moderninha salva!'); rerender();
      });
    });
  };

  return {
    html: `<div class="grid-2" style="align-items:start;gap:16px;">
      <div class="stack-16">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">🔐 Conectar Token PagBank (Autonomia total)</div>
              <div class="card-subtitle">Status: ${pbStatus.configured ? `<strong class="text-success">🟢 Conectado (${esc(pbStatus.env)} • ${esc(pbStatus.maskedToken || 'ativo')})</strong>` : '<strong class="text-warning">🟡 Aguardando Token PagBank</strong>'}</div>
            </div>
          </div>
          <p class="text-muted" style="font-size:12.5px;margin:0 0 12px;">Você mesmo conecta, troca ou desconecta o PagBank direto por aqui — sem precisar de suporte técnico. O token fica protegido no servidor (nunca exposto no navegador).</p>
          <form id="pbTokenForm">
            <div class="form-group">
              <label class="form-label">Bearer Token do PagBank</label>
              <input class="input" type="password" name="token" placeholder="${pbStatus.configured ? 'Cole um novo token apenas se quiser trocar' : 'Cole aqui o Token de Produção do PagBank'}" autocomplete="off"/>
            </div>
            <div class="form-group">
              <label class="form-label">Ambiente</label>
              <select class="select" name="env">
                <option value="production" ${(pbStatus.env || 'production') === 'production' ? 'selected' : ''}>Produção (vendas reais)</option>
                <option value="sandbox" ${pbStatus.env === 'sandbox' ? 'selected' : ''}>Sandbox (testes)</option>
              </select>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" id="pbSaveTokenBtn">💾 Salvar Token PagBank</button>
              <button type="button" class="btn btn-secondary btn-sm" id="pbTestBtn">🧪 Testar conexão</button>
              ${pbStatus.configured ? '<button type="button" class="btn btn-ghost btn-sm text-danger" id="pbClearBtn">Desconectar</button>' : ''}
            </div>
          </form>
          <div class="form-group" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);">
            <label class="form-label">URL do Webhook PagBank (copie e cole nas notificações do PagBank)</label>
            <div style="display:flex;gap:6px;">
              <input class="input" readonly value="${esc(pbStatus.webhookUrl || PAGBANK_WEBHOOK_URL)}" style="font-family:monospace;font-size:11.5px;"/>
              <button type="button" class="btn btn-secondary btn-sm" id="pbCopyWh">Copiar</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><div><div class="card-title">⚡ Chave Pix oficial da Atlética</div><div class="card-subtitle">Usada em todos os QR Codes Pix do site (?parcela=, ?pagar=, PDV)</div></div></div>
          <form id="pbPixKeyForm">
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Chave Pix (CNPJ, e-mail, celular ou aleatória) *</label><input class="input" name="pixKey" required value="${esc(recvAcc.pixKey || '')}" placeholder="31.736.574/0001-56"/></div>
              <div class="form-group"><label class="form-label">Banco / Instituição</label><input class="input" name="bank" value="${esc(recvAcc.bank || '')}" placeholder="PagBank / Sicredi"/></div>
            </div>
            <button class="btn btn-secondary btn-sm">💾 Salvar Chave Pix</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><div class="card-title">⚙️ Taxas PagBank (%)</div><div class="card-subtitle">Você edita sempre que negociar taxas novas com o PagBank</div></div>
          <form id="pbRatesForm">
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Débito (%)</label><input class="input" type="number" step="0.01" name="debito" value="${rates.debito}"/></div>
              <div class="form-group"><label class="form-label">Crédito 1x (%)</label><input class="input" type="number" step="0.01" name="credito1x" value="${rates.credito1x}"/></div>
              <div class="form-group"><label class="form-label">Crédito parcelado (%)</label><input class="input" type="number" step="0.01" name="creditoParc" value="${rates.creditoParc}"/></div>
              <div class="form-group"><label class="form-label">Pix PagBank (%)</label><input class="input" type="number" step="0.01" name="pixMaq" value="${rates.pixMaq}"/></div>
            </div>
            <button class="btn btn-secondary btn-sm">💾 Salvar taxas</button>
          </form>
        </div>
      </div>

      <div class="stack-16">
        <div class="card">
          <div class="card-header">
            <div><div class="card-title">📦 Produtos da Maquininha (${maqProds.length})</div><div class="card-subtitle">Crie, edite preço, pause ou apague qualquer item do bar/caixa</div></div>
            <button type="button" class="btn btn-primary btn-xs" id="cfgMpNew">+ Produto</button>
          </div>
          <div class="stack-16" style="gap:8px;">
            ${maqProds.length ? maqProds.map(p => `<div class="product-item" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div><strong>${esc(p.name)}</strong> ${p.active !== false ? badge('Ativo', 'success') : badge('Pausado', 'neutral')}<div class="text-dim" style="font-size:12px;">${esc(p.category || 'Bar')} • <strong class="text-accent tabular">${fmtBRL(p.price)}</strong></div></div>
              <div class="pill-btns">
                <button type="button" class="btn btn-secondary btn-xs" data-cfg-mp-edit="${p.id}">Editar</button>
                <button type="button" class="btn btn-ghost btn-xs" data-cfg-mp-del="${p.id}">✕</button>
              </div>
            </div>`).join('') : '<div class="text-dim" style="font-size:12.5px;">Nenhum produto cadastrado.</div>'}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div><div class="card-title">💳 Moderninhas cadastradas (${terms.length})</div><div class="card-subtitle">Identifique cada maquininha por ponto (Bar, Portaria, Lojinha)</div></div>
            <button type="button" class="btn btn-primary btn-xs" id="tmNew">+ Moderninha</button>
          </div>
          <div class="stack-16" style="gap:8px;">
            ${terms.map(t => `<div class="product-item" style="justify-content:space-between;align-items:center;gap:8px;">
              <div><strong>${esc(t.name)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(t.model || 'Moderninha')}${t.serial ? ` • Série ${esc(t.serial)}` : ''}</div></div>
              <div class="pill-btns">
                <button type="button" class="btn btn-secondary btn-xs" data-tm-edit="${t.id}">Editar</button>
                <button type="button" class="btn btn-ghost btn-xs" data-tm-del="${t.id}">✕</button>
              </div>
            </div>`).join('')}
          </div>
        </div>
      </div>
    </div>`,
    bind(root) {
      root.querySelector('#pbCopyWh')?.addEventListener('click', () => copyText(pbStatus.webhookUrl || PAGBANK_WEBHOOK_URL, toast));
      root.querySelector('#pbTokenForm')?.addEventListener('submit', async (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        const token = String(fd.get('token') || '').trim();
        const env = String(fd.get('env') || 'production');
        if (!token) { toast('Cole o Bearer Token do PagBank antes de salvar.'); return; }
        const btn = root.querySelector('#pbSaveTokenBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Salvando...'; }
        const res = await savePagBankConfig({ token, env });
        if (res?.ok) {
          pbStatus = { loaded: true, configured: true, env: res.env, maskedToken: res.maskedToken, webhookUrl: res.webhookUrl || PAGBANK_WEBHOOK_URL };
          toast('Token PagBank salvo com segurança no servidor! Clique em Testar conexão.');
        } else {
          toast(res?.error || 'Não foi possível salvar o token.');
        }
        rerender();
      });
      root.querySelector('#pbTestBtn')?.addEventListener('click', async () => {
        toast('Testando conexão com a API do PagBank...');
        const res = await testPagBankConnection();
        toast(res?.ok ? `✅ ${res.message}` : `⚠ ${res?.error || 'Falha ao conectar no PagBank.'}`);
      });
      root.querySelector('#pbClearBtn')?.addEventListener('click', () => {
        confirmDialog(openModal, closeModal, 'Desconectar PagBank', 'Tem certeza que deseja remover o Token PagBank salvo no servidor? Você poderá conectar outro token quando quiser.', async () => {
          await clearPagBankConfig();
          pbStatus = { loaded: true, configured: false, env: 'production', maskedToken: '', webhookUrl: PAGBANK_WEBHOOK_URL };
          toast('Token PagBank desconectado.');
          rerender();
        }, 'Desconectar');
      });
      root.querySelector('#pbPixKeyForm')?.addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        const key = String(fd.get('pixKey') || '').trim();
        const bank = String(fd.get('bank') || '').trim();
        const acc = (state.accounts || []).find(a => a.id === recvAcc.id) || (state.accounts || [])[0];
        if (acc) { acc.pixKey = key; if (bank) acc.bank = bank; }
        persist(); toast('Chave Pix oficial atualizada em todo o site!'); rerender();
      });
      root.querySelector('#pbRatesForm')?.addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        state.posConfig = { ...(state.posConfig || {}), rates: { debito: Number(fd.get('debito')) || 0, credito1x: Number(fd.get('credito1x')) || 0, creditoParc: Number(fd.get('creditoParc')) || 0, pixMaq: Number(fd.get('pixMaq')) || 0 } };
        persist(); toast('Taxas PagBank salvas!'); rerender();
      });
      root.querySelector('#cfgMpNew')?.addEventListener('click', () => openProdModal(null));
      root.querySelectorAll('[data-cfg-mp-edit]').forEach(b => b.addEventListener('click', () => openProdModal(maqProds.find(x => x.id === b.dataset.cfgMpEdit))));
      root.querySelectorAll('[data-cfg-mp-del]').forEach(b => b.addEventListener('click', () => {
        const p = maqProds.find(x => x.id === b.dataset.cfgMpDel);
        confirmDialog(openModal, closeModal, 'Apagar produto', `Tem certeza que deseja apagar "${p?.name || 'este produto'}" da Maquininha? Essa ação não pode ser desfeita.`, () => {
          state.posMachineProducts = maqProds.filter(x => x.id !== b.dataset.cfgMpDel);
          persist(); toast('Produto apagado.'); rerender();
        }, 'Apagar');
      }));
      root.querySelector('#tmNew')?.addEventListener('click', () => openTermModal(null));
      root.querySelectorAll('[data-tm-edit]').forEach(b => b.addEventListener('click', () => openTermModal(terms.find(x => x.id === b.dataset.tmEdit))));
      root.querySelectorAll('[data-tm-del]').forEach(b => b.addEventListener('click', () => {
        const t = terms.find(x => x.id === b.dataset.tmDel);
        confirmDialog(openModal, closeModal, 'Remover Moderninha', `Tem certeza que deseja remover "${t?.name || 'esta maquininha'}" da lista?`, () => {
          state.pagbankTerminals = terms.filter(x => x.id !== b.dataset.tmDel);
          persist(); toast('Moderninha removida.'); rerender();
        }, 'Remover');
      }));
    }
  };
}

/* ============================================================================
   MOTOR ÚNICO DE PONTO DE VENDA (UNIFICADO: EVENTOS + LOJINHA + MAQUININHA)
   Usado identicamente em:
   - Eventos & Ingressos -> Ponto de venda (viewPdvEventos)
   - Lojinha da Metralha -> Ponto de venda (viewPdvLojinha)
   - Maquininha • PagBank -> Ponto de Venda Unificado (viewPbCobrar)
   ============================================================================ */
let uPdv = {
  lastCtx: '',
  catalog: 'eventos', // 'eventos' | 'lojinha' | 'maq'
  evId: '',
  channel: 'PDV', // 'PDV' | 'Externa'
  search: '',
  isSocio: false,
  items: [], // [{ key, kind: 'ev_lot'|'ev_combo'|'shop'|'maq', evId?, typeId?, comboId?, productId?, option?, prodId?, name, sub, unit, qty }]
  customDesc: '',
  customAmt: '',
  discount: '',
  buyer: '',
  cpf: '',
  phone: '',
  promoterId: '',
  pay: 'Pix',
  instN: 2,
  terminalId: '',
  deliveredNow: true,
  cashIn: '',
  proof: '',
  done: null
};

const PAY_METHODS = [
  { id: 'Pix', label: '⚡ Pix', hint: 'À vista / QR' },
  { id: 'Pix parcelado', label: '🗓️ Pix parcelado', hint: '2x a 4x + link' },
  { id: 'Débito', label: '💳 Débito', hint: 'Maquininha' },
  { id: 'Crédito 1x', label: '💳 Crédito 1x', hint: 'Maquininha' },
  { id: 'Crédito 2x+', label: '💳 Crédito parc.', hint: 'Maquininha' },
  { id: 'Dinheiro', label: '💵 Dinheiro', hint: 'Com troco' }
];

function pdvFeeRate(rates, pay) {
  if (pay === 'Débito') return Number(rates.debito || 0);
  if (pay === 'Crédito 1x') return Number(rates.credito1x || 0);
  if (pay === 'Crédito 2x+') return Number(rates.creditoParc || 0);
  return 0;
}

function renderUnifiedPdv(ctx, opts = {}) {
  const { state, persist, toast, rerender, openModal, closeModal } = ctx;
  const ctxKey = `${opts.defaultCatalog || 'maq'}:${opts.forcedEvId || ''}`;
  if (uPdv.lastCtx !== ctxKey) {
    uPdv.lastCtx = ctxKey;
    uPdv.catalog = opts.defaultCatalog || 'maq';
    if (opts.forcedEvId) uPdv.evId = opts.forcedEvId;
    uPdv.done = null;
  }

  const events = visibleEvents(state).filter(e => !e.cancelled);
  const maqProds = ensureMaqProducts(state);
  const terms = ensureTerminals(state).filter(t => t.active !== false);
  const rates = getMaqRates(state);
  const shopAll = (state.products || []).filter(p => p.published !== false);

  const activeEv = events.find(e => e.id === (uPdv.evId || opts.forcedEvId || state.activeEventId)) || events[0] || null;
  if (activeEv) uPdv.evId = activeEv.id;
  if (!uPdv.terminalId && terms[0]) uPdv.terminalId = terms[0].id;

  // ---------- TELA DE CONCLUSÃO UNIFICADA ----------
  if (uPdv.done) {
    const d = uPdv.done;
    const doneEv = d.evId ? state.events.find(e => e.id === d.evId) : null;
    const doneEvOrder = doneEv && d.evOrderId ? doneEv.orders.find(o => o.id === d.evOrderId) : null;
    const doneShopOrder = d.shopOrderId ? (state.orders || []).find(o => o.id === d.shopOrderId) : null;
    const receiptText = [
      `Oi${d.buyer ? ' ' + d.buyer.split(' ')[0] : ''}! 🦁`,
      `Resumo da sua compra na Atlética Metralha:`,
      ...(d.summaryItems || []).map(i => `• ${i.qty}x ${i.name} — ${fmtBRL(i.sub)}`),
      `Total: ${fmtBRL(d.total)} (${d.pay})`,
      d.pbResult?.url ? `\nPague ou envie o comprovante aqui:\n${d.pbResult.url}` : '',
      d.pbResult?.qrText ? `\nPix Copia e Cola:\n${d.pbResult.qrText}` : ''
    ].filter(Boolean).join('\n');

    return {
      html: `<div class="card" style="max-width:760px;margin:0 auto;">
        <div class="card-header" style="border-bottom:1px solid var(--border-subtle);padding-bottom:14px;margin-bottom:14px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:24px;">${d.pending ? '📲' : '✅'}</span>
              <h3 style="margin:0;">${d.pending ? 'Pedido gerado — Aguardando pagamento' : 'Venda registrada com sucesso'}</h3>
            </div>
            <div class="text-dim" style="font-size:13px;margin-top:4px;">
              ${esc(d.buyer || 'Cliente balcão')} • ${esc(d.channel === 'Externa' ? 'Venda externa' : 'Caixa presencial')} • ${esc(d.pay)}
              ${d.fee > 0 ? ` • Taxa ${fmtBRL(d.fee)} (Líquido ${fmtBRL(d.net)})` : ''}
              ${d.change > 0 ? ` • Troco ${fmtBRL(d.change)}` : ''}
            </div>
          </div>
          <strong class="tabular text-success" style="font-size:22px;">${fmtBRL(d.total)}</strong>
        </div>

        <div style="background:var(--bg-elevated);border-radius:10px;padding:12px;margin-bottom:14px;font-size:13px;">
          ${(d.summaryItems || []).map(i => `<div style="display:flex;justify-content:space-between;padding:3px 0;"><span>${i.qty}x ${esc(i.name)}</span><strong class="tabular">${fmtBRL(i.sub)}</strong></div>`).join('')}
          ${d.discount > 0 ? `<div style="display:flex;justify-content:space-between;padding:3px 0;color:var(--success);"><span>Desconto</span><strong class="tabular">− ${fmtBRL(d.discount)}</strong></div>` : ''}
        </div>

        ${d.pbResult ? (
          d.pbResult.mode === 'pagbank_api'
            ? `<div style="text-align:center;background:#f8fafc;color:#0f172a;border-radius:14px;padding:16px;border:1px solid #cbd5e1;margin-bottom:14px;">
                <div style="font-size:11.5px;font-weight:700;color:#059669;text-transform:uppercase;">🟢 Pedido PagBank API #${esc(d.pbResult.referenceId)}</div>
                <div style="font-size:24px;font-weight:800;margin:4px 0;" class="tabular">${fmtBRL(d.pbResult.amount)}</div>
                <div style="display:inline-block;background:#fff;padding:8px;border-radius:12px;margin:6px 0;">${renderQrSvg(d.pbResult.qrText, 180)}</div>
                <div style="display:flex;gap:6px;margin-top:8px;">
                  <input readonly class="input" value="${esc(d.pbResult.qrText)}" style="font-family:monospace;font-size:11px;background:#fff;color:#0f172a;"/>
                  <button type="button" class="btn btn-primary btn-sm" id="uPdvCopyQr">Copiar Pix</button>
                </div>
              </div>`
            : `<div style="margin-bottom:14px;">
                ${pixCheckoutCardHtml(state, { amount: d.pbResult.amount, txid: d.pbResult.code, description: d.pbResult.desc })}
                <div class="form-group" style="margin-top:10px;"><label class="form-label">Link público com QR Pix + envio de comprovante</label>
                  <div style="display:flex;gap:6px;"><input class="input" readonly value="${esc(d.pbResult.url)}"/><button type="button" class="btn btn-secondary btn-sm" id="uPdvCopyUrl">🔗 Copiar link</button></div>
                </div>
              </div>`
        ) : ''}

        ${doneEv && doneEvOrder ? `<div style="margin-bottom:14px;">
          ${ticketKitHtml(state, doneEv, doneEvOrder)}
          ${doneEvOrder.installments ? `<div style="margin-top:12px;">${installmentsHtml(state, doneEvOrder, doneEv)}</div>` : ''}
        </div>` : ''}

        ${doneShopOrder && doneShopOrder.installments ? `<div style="margin-bottom:14px;">${installmentsHtml(state, doneShopOrder, null)}</div>` : ''}

        <div class="pdv-bar" style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${d.phone ? `<a class="btn btn-secondary" target="_blank" rel="noopener" href="${waLink(d.phone, receiptText)}">📲 Enviar no WhatsApp</a>` : ''}
            ${d.proof ? `<button type="button" class="btn btn-secondary" id="uPdvViewProof">📎 Ver comprovante</button>` : ''}
          </div>
          <button type="button" class="btn btn-primary" id="uPdvNewSale">＋ Nova venda</button>
        </div>
      </div>`,
      bind(root) {
        bindPixCheckoutCard(root, toast);
        if (doneEv && doneEvOrder) {
          bindTicketKit(root, state, doneEv, doneEvOrder, toast);
          if (doneEvOrder.installments) bindInstallments(root, ctx, doneEvOrder, doneEv);
        }
        if (doneShopOrder && doneShopOrder.installments) bindInstallments(root, ctx, doneShopOrder, null);
        root.querySelector('#uPdvCopyQr')?.addEventListener('click', () => copyText(d.pbResult?.qrText || '', toast));
        root.querySelector('#uPdvCopyUrl')?.addEventListener('click', () => copyText(d.pbResult?.url || '', toast));
        root.querySelector('#uPdvViewProof')?.addEventListener('click', () => openProofModal(openModal, d.proof, `Comprovante — ${d.buyer || 'Venda'}`));
        root.querySelector('#uPdvNewSale')?.addEventListener('click', () => { uPdv.done = null; rerender(); });
      }
    };
  }

  // ---------- CÁLCULO DE PREÇOS & CARRINHO UNIFICADO ----------
  const resolvedItems = uPdv.items.map(it => {
    let unit = Number(it.unit || 0);
    if (it.kind === 'ev_lot') {
      const evObj = state.events.find(e => e.id === it.evId);
      const t = evObj?.ticketTypes.find(x => x.id === it.typeId);
      const l = t && (currentLot(t, 'presencial') || currentLot(t, 'online'));
      if (l) unit = lotPrice(l, uPdv.isSocio);
    } else if (it.kind === 'shop') {
      const p = (state.products || []).find(x => x.id === it.productId);
      if(p)unit=priceInfo(p,uPdv.isSocio).final;
    }
    return { ...it, unit, sub: round2(unit * it.qty) };
  });

  const extraAmt = Math.max(0, money(uPdv.customAmt));
  const rawSubtotal = round2(sum(resolvedItems, i => i.sub) + extraAmt);
  const discVal = Math.min(rawSubtotal, Math.max(0, money(uPdv.discount)));
  const total = round2(Math.max(0, rawSubtotal - discVal));
  const feePct = pdvFeeRate(rates, uPdv.pay);
  const feeAmt = round2(total * (feePct / 100));
  const netAmt = round2(total - feeAmt);
  const cashInNum = Math.max(0, money(uPdv.cashIn));
  const changeAmt = uPdv.pay === 'Dinheiro' && cashInNum > total ? round2(cashInNum - total) : 0;

  const hasEvItems = resolvedItems.some(i => i.kind === 'ev_lot' || i.kind === 'ev_combo');
  const hasShopItems = resolvedItems.some(i => i.kind === 'shop');
  const isCardPay = ['Débito', 'Crédito 1x', 'Crédito 2x+'].includes(uPdv.pay);
  const totalQty = sum(resolvedItems, i => i.qty) + (extraAmt > 0 ? 1 : 0);
  const qtyOf = (key) => uPdv.items.find(i => i.key === key)?.qty || 0;

  const openNewMaqProd = () => {
    openModal('+ Novo produto da Maquininha', `<form id="uMpForm">
      <div class="form-group"><label class="form-label">Nome do produto *</label><input class="input" name="name" required placeholder="Ex.: Cerveja Lata, Combo Vodka, Ficha Bar"/></div>
      <div class="grid-2">
        <div class="form-group"><label class="form-label">Preço (R$) *</label><input class="input" type="number" step="0.01" min="0.5" name="price" required/></div>
        <div class="form-group"><label class="form-label">Categoria</label><select class="select" name="category">${['Bar / Bebidas', 'Fichas', 'Combos', 'Lojinha', 'Eventos'].map(c => `<option>${c}</option>`).join('')}</select></div>
      </div>
      <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar produto</button></div>
    </form>`, (m) => {
      m.querySelector('#uMpForm').addEventListener('submit', (e) => {
        e.preventDefault(); const fd = new FormData(e.target);
        maqProds.unshift({ id: uid('mp'), name: String(fd.get('name')).trim(), price: round2(fd.get('price')), category: String(fd.get('category') || 'Bar / Bebidas'), active: true, sold: 0 });
        persist(); closeModal(); toast('Produto adicionado!'); rerender();
      });
    });
  };

  // ---------- CATÁLOGO ESQUERDO ----------
  const qLower = uPdv.search.trim().toLowerCase();
  let catalogHtml = '';

  if (uPdv.catalog === 'eventos') {
    if (!activeEv) {
      catalogHtml = emptyState('🎟️', 'Nenhum evento ativo', 'Crie um evento em Eventos & Ingressos para vender aqui.');
    } else {
      const lotsHtml = (activeEv.ticketTypes || []).map(t => {
        if (qLower && !t.name.toLowerCase().includes(qLower)) return '';
        const l = currentLot(t, 'presencial') || currentLot(t, 'online');
        const k = `evl:${activeEv.id}:${t.id}`;
        const q = qtyOf(k);
        const price = l ? lotPrice(l, uPdv.isSocio) : 0;
        const left = l ? Math.max(0, (l.qty || 0) - (l.sold || 0)) : 0;
        return `<div class="pdv-tile ${l ? '' : 'disabled'}" style="${q > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
          <strong>${esc(t.name)}</strong>
          <div class="text-dim" style="font-size:12px;">${l ? `${esc(l.name)} • ${left} disp.` : 'Esgotado'}</div>
          <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${l ? fmtBRL(price) : '—'}</div>
          ${l ? `<div class="qty-ctrl">
            <button type="button" data-u-evl="${esc(activeEv.id)}|${esc(t.id)}|-1">−</button>
            <span>${q}</span>
            <button type="button" data-u-evl="${esc(activeEv.id)}|${esc(t.id)}|1">+</button>
          </div>` : ''}
        </div>`;
      }).join('');
      const combosHtml = (activeEv.combos || []).filter(c => c.active !== false && (!qLower || c.name.toLowerCase().includes(qLower))).map(c => {
        const k = `evc:${activeEv.id}:${c.id}`;
        const q = qtyOf(k);
        return `<div class="pdv-tile" style="${q > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
          <strong>🎁 ${esc(c.name)}</strong>
          <div class="text-dim" style="font-size:12px;">Combo promocional</div>
          <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${fmtBRL(c.price)}</div>
          <div class="qty-ctrl">
            <button type="button" data-u-evc="${esc(activeEv.id)}|${esc(c.id)}|-1">−</button>
            <span>${q}</span>
            <button type="button" data-u-evc="${esc(activeEv.id)}|${esc(c.id)}|1">+</button>
          </div>
        </div>`;
      }).join('');
      catalogHtml = `
        <div class="form-group" style="margin-bottom:10px;">
          <select class="select" id="uPdvEvSel">${events.map(e => `<option value="${e.id}" ${e.id === activeEv.id ? 'selected' : ''}>🎉 ${esc(e.name)} (${fmtDate(e.date)})</option>`).join('')}</select>
        </div>
        <div class="pdv-grid">${lotsHtml}${combosHtml}</div>`;
    }
  } else if (uPdv.catalog === 'lojinha') {
    const filteredShop = shopAll.filter(p => !qLower || p.name.toLowerCase().includes(qLower) || (p.category || '').toLowerCase().includes(qLower));
    catalogHtml = filteredShop.length ? `<div class="pdv-grid">${filteredShop.map(p => {
      const pi = priceInfo(p);
      const price = priceInfo(p,uPdv.isSocio).final;
      const opts = optionList(p);
      const stk = totalStock(p);
      const totalProdQ = sum(uPdv.items.filter(i => i.kind === 'shop' && i.productId === p.id), i => i.qty);
      return `<div class="pdv-tile ${stk <= 0 ? 'disabled' : ''}" style="${totalProdQ > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
        <strong>${esc(p.name)}</strong>
        <div class="text-dim" style="font-size:11.5px;">${esc(p.category || 'Lojinha')} • ${stk === Infinity ? 'Sob encomenda' : stk + ' est.'}</div>
        <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${fmtBRL(price)}</div>
        ${opts.length>1 || opts[0]!=='Único' ? `<select class="select" data-u-shop-opt="${p.id}" style="min-height:32px;padding:4px 8px;font-size:12px;margin-bottom:6px;">
          ${opts.map(o => `<option value="${esc(o)}">${esc(o)} (${stockOf(p, o)})</option>`).join('')}
        </select>` : ''}
        ${p.colors?.length>1?`<select class="select" data-u-shop-color="${p.id}" aria-label="Cor de ${esc(p.name)}" style="min-height:32px;padding:4px 8px;font-size:12px;margin-bottom:6px;">${p.colors.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>`:''}
        <div class="qty-ctrl">
          <button type="button" data-u-shop="${p.id}|-1">−</button>
          <span>${totalProdQ}</span>
          <button type="button" data-u-shop="${p.id}|1">+</button>
        </div>
      </div>`;
    }).join('')}</div>` : emptyState('👕', 'Nenhum produto encontrado', 'Limpe a busca ou cadastre produtos na Lojinha.');
  } else {
    const filteredMaq = maqProds.filter(p => p.active !== false && (!qLower || p.name.toLowerCase().includes(qLower) || (p.category || '').toLowerCase().includes(qLower)));
    catalogHtml = filteredMaq.length ? `<div class="pdv-grid">${filteredMaq.map(p => {
      const k = `maq:${p.id}`;
      const q = qtyOf(k);
      return `<div class="pdv-tile" style="${q > 0 ? 'border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);' : ''}">
        <strong>${esc(p.name)}</strong>
        <div class="text-dim" style="font-size:11.5px;">${esc(p.category || 'Bar')}</div>
        <div class="tabular" style="font-weight:700;font-size:15px;margin:4px 0;">${fmtBRL(p.price)}</div>
        <div class="qty-ctrl">
          <button type="button" data-u-maq="${p.id}|-1">−</button>
          <span>${q}</span>
          <button type="button" data-u-maq="${p.id}|1">+</button>
        </div>
      </div>`;
    }).join('')}</div>` : emptyState('📦', 'Nenhum produto da Maquininha', 'Clique em + Novo produto para adicionar.');
  }

  return {
    html: `<div class="grid-2" style="grid-template-columns:1.3fr 1fr;align-items:start;gap:16px;">
      <!-- ESQUERDA: CATÁLOGO UNIFICADO -->
      <div class="card">
        <div class="card-header" style="gap:8px;margin-bottom:12px;">
          <div>
            <div class="card-title">🛒 Ponto de Venda Unificado</div>
            <div class="card-subtitle">Mesmo caixa completo em Eventos, Lojinha e Maquininha</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <label class="chip" style="cursor:pointer;margin:0;"><input type="checkbox" id="uPdvSocio" ${uPdv.isSocio ? 'checked' : ''}/> Preço de sócio</label>
            <button type="button" class="btn btn-secondary btn-xs" id="uPdvAddProd">+ Novo produto</button>
          </div>
        </div>

        <div class="seg" style="margin-bottom:10px;">
          <button type="button" class="${uPdv.catalog === 'eventos' ? 'active' : ''}" data-u-cat="eventos">🎟️ Ingressos</button>
          <button type="button" class="${uPdv.catalog === 'lojinha' ? 'active' : ''}" data-u-cat="lojinha">👕 Lojinha (${shopAll.length})</button>
          <button type="button" class="${uPdv.catalog === 'maq' ? 'active' : ''}" data-u-cat="maq">📦 Maquininha (${maqProds.length})</button>
        </div>

        <div style="margin-bottom:12px;">
          <input class="input" id="uPdvSearch" value="${esc(uPdv.search)}" placeholder="Buscar ingresso, camiseta, caneca, bebida..."/>
        </div>

        ${catalogHtml}

        <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);">
          <div class="form-label" style="margin-bottom:6px;">Somar valor avulso (opcional)</div>
          <div class="grid-2">
            <input class="input" id="uPdvCustomDesc" value="${esc(uPdv.customDesc)}" placeholder="Descrição (ex.: Combo especial)"/>
            <input class="input" type="number" step="0.01" min="0" id="uPdvCustomAmt" value="${esc(uPdv.customAmt)}" placeholder="Valor (R$)"/>
          </div>
        </div>
      </div>

      <!-- DIREITA: FECHAMENTO COMPLETO -->
      <div class="card">
        <div class="card-header" style="margin-bottom:10px;">
          <div>
            <div class="card-title">${uPdv.channel === 'Externa' ? '📲 Fechar Venda Externa' : '⚡ Fechar Caixa'}</div>
            <div class="card-subtitle">${totalQty} item(ns) no carrinho</div>
          </div>
          <strong class="tabular text-success" style="font-size:22px;">${fmtBRL(total)}</strong>
        </div>

        <div class="seg" style="margin-bottom:12px;">
          <button type="button" class="${uPdv.channel === 'PDV' ? 'active' : ''}" data-u-ch="PDV">⚡ Caixa presencial</button>
          <button type="button" class="${uPdv.channel === 'Externa' ? 'active' : ''}" data-u-ch="Externa">📲 Venda externa (WhatsApp)</button>
        </div>

        ${(resolvedItems.length || extraAmt > 0) ? `<div style="background:var(--bg-elevated);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12.5px;">
          ${resolvedItems.map(i => `<div style="display:flex;justify-content:space-between;gap:8px;padding:2px 0;">
            <span>${i.qty}x ${esc(i.name)}${i.option ? ` (${esc(i.option)})` : ''}</span>
            <strong class="tabular">${fmtBRL(i.sub)}</strong>
          </div>`).join('')}
          ${extraAmt > 0 ? `<div style="display:flex;justify-content:space-between;padding:2px 0;"><span>${esc(uPdv.customDesc || 'Valor avulso')}</span><strong class="tabular">${fmtBRL(extraAmt)}</strong></div>` : ''}
          ${discVal > 0 ? `<div style="display:flex;justify-content:space-between;padding:2px 0;color:var(--success);"><span>Desconto</span><strong class="tabular">− ${fmtBRL(discVal)}</strong></div>` : ''}
          <div style="text-align:right;margin-top:6px;"><button type="button" class="btn btn-ghost btn-xs" id="uPdvClear">Limpar carrinho</button></div>
        </div>` : ''}

        <form id="uPdvForm">
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Comprador ${hasEvItems || uPdv.channel === 'Externa' ? '*' : ''}</label><input class="input" name="buyer" ${hasEvItems || uPdv.channel === 'Externa' ? 'required' : ''} value="${esc(uPdv.buyer)}" placeholder="Nome completo"/></div>
            <div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" value="${esc(uPdv.phone)}" placeholder="(65) 99999-9999"/></div>
          </div>

          <div class="grid-2">
            ${hasEvItems ? `<div class="form-group"><label class="form-label">CPF do comprador</label><input class="input" name="cpf" value="${esc(uPdv.cpf)}" placeholder="000.000.000-00"/></div>` : `<div class="form-group"><label class="form-label">Desconto (R$)</label><input class="input" type="number" step="0.01" min="0" name="discount" value="${esc(uPdv.discount)}" placeholder="0,00"/></div>`}
            ${hasEvItems ? `<div class="form-group"><label class="form-label">Desconto (R$)</label><input class="input" type="number" step="0.01" min="0" name="discount" value="${esc(uPdv.discount)}" placeholder="0,00"/></div>` : (hasShopItems ? `<div class="form-group" style="display:flex;align-items:flex-end;padding-bottom:6px;"><label class="chip" style="cursor:pointer;margin:0;"><input type="checkbox" name="deliveredNow" ${uPdv.deliveredNow ? 'checked' : ''}/> Entregue agora no balcão</label></div>` : '<div></div>')}
          </div>

          ${hasEvItems && uPdv.channel === 'Externa' && (activeEv?.promoters || []).length ? `<div class="form-group">
            <label class="form-label">Promoter responsável</label>
            <select class="select" name="promoterId"><option value="">Diretoria / Caixa</option>${activeEv.promoters.map(pr => `<option value="${pr.id}" ${uPdv.promoterId === pr.id ? 'selected' : ''}>${esc(pr.name)}</option>`).join('')}</select>
          </div>` : ''}

          <div class="form-group">
            <label class="form-label">Forma de pagamento</label>
            <div class="pay-opts">
              ${PAY_METHODS.map(m => `<label class="pay-opt ${uPdv.pay === m.id ? 'active' : ''}" style="cursor:pointer;">
                <input type="radio" name="pay" value="${m.id}" ${uPdv.pay === m.id ? 'checked' : ''} style="display:none;"/>
                <strong>${m.label}</strong>
                <span class="text-dim" style="font-size:11px;">${m.hint}</span>
              </label>`).join('')}
            </div>
          </div>

          ${uPdv.pay === 'Pix parcelado' ? `<div class="form-group" style="background:var(--bg-elevated);padding:10px 12px;border-radius:10px;">
            <label class="form-label">Número de parcelas Pix</label>
            <select class="select" name="instN">${[2, 3, 4].filter(n => n <= MAX_INSTALLMENTS).map(n => `<option value="${n}" ${Number(uPdv.instN) === n ? 'selected' : ''}>${n}x de ${fmtBRL(round2(total / n))}</option>`).join('')}</select>
            <div class="text-dim" style="font-size:11.5px;margin-top:4px;">A 1ª parcela entra agora e as restantes vão automaticamente para Financeiro → A receber.</div>
          </div>` : ''}

          ${isCardPay ? `<div class="form-group" style="background:var(--bg-elevated);padding:10px 12px;border-radius:10px;">
            <div class="grid-2">
              <div>
                <label class="form-label">Moderninha PagBank</label>
                <select class="select" name="terminalId">${terms.map(t => `<option value="${t.id}" ${uPdv.terminalId === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
              </div>
              <div style="display:flex;flex-direction:column;justify-content:center;">
                <div class="text-dim" style="font-size:11.5px;">Taxa MDR (${feePct.toFixed(2)}%): <strong>− ${fmtBRL(feeAmt)}</strong></div>
                <div style="font-size:13px;color:var(--success);font-weight:700;">Líquido na conta: ${fmtBRL(netAmt)}</div>
              </div>
            </div>
          </div>` : ''}

          ${uPdv.pay === 'Dinheiro' ? `<div class="grid-2" style="background:var(--bg-elevated);padding:10px 12px;border-radius:10px;margin-bottom:12px;">
            <div class="form-group" style="margin:0;"><label class="form-label">Valor recebido (R$)</label><input class="input" type="number" step="0.01" name="cashIn" value="${esc(uPdv.cashIn)}" placeholder="${total.toFixed(2)}"/></div>
            <div style="display:flex;flex-direction:column;justify-content:center;"><span class="text-dim" style="font-size:11.5px;">Troco a devolver</span><strong class="tabular" style="font-size:18px;color:var(--success);">${fmtBRL(changeAmt)}</strong></div>
          </div>` : ''}

          <div class="form-group">
            <label class="form-label">Comprovante ${uPdv.channel === 'Externa' && needsProof(uPdv.pay) ? '(sem comprovante, gera link Pix para o cliente enviar)' : '(anexo opcional)'}</label>
            <input class="input" type="file" accept="image/*,application/pdf" id="uPdvProofIn"/>
            ${uPdv.proof ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;font-size:12px;color:var(--success);">
              <span>📎 Comprovante anexado</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-secondary btn-xs" id="uPdvPreviewProof">Ver</button>
                <button type="button" class="btn btn-ghost btn-xs" id="uPdvRemoveProof">Remover</button>
              </div>
            </div>` : ''}
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
            <button type="submit" class="btn btn-primary" style="width:100%;" id="uPdvSubmitBtn" ${total > 0 ? '' : 'disabled'}>
              ${uPdv.channel === 'Externa' && needsProof(uPdv.pay) && !uPdv.proof ? `📲 Gerar pedido + Link Pix • ${fmtBRL(total)}` : `✅ Confirmar venda • ${fmtBRL(total)}`}
            </button>
            ${uPdv.pay === 'Pix' ? `<button type="button" class="btn btn-secondary" style="width:100%;" id="uPdvPagBankQrBtn" ${total > 0 ? '' : 'disabled'}>⚡ Gerar QR Pix PagBank ao vivo • ${fmtBRL(total)}</button>` : ''}
          </div>
        </form>
      </div>
    </div>`,
    bind(root) {
      root.querySelector('#uPdvSocio')?.addEventListener('change', (e) => { uPdv.isSocio = e.target.checked; rerender(); });
      root.querySelector('#uPdvAddProd')?.addEventListener('click', openNewMaqProd);
      root.querySelectorAll('[data-u-cat]').forEach(b => b.addEventListener('click', () => { uPdv.catalog = b.dataset.uCat; rerender(); }));
      root.querySelectorAll('[data-u-ch]').forEach(b => b.addEventListener('click', () => { uPdv.channel = b.dataset.uCh; rerender(); }));
      root.querySelector('#uPdvEvSel')?.addEventListener('change', (e) => { uPdv.evId = e.target.value; rerender(); });
      root.querySelector('#uPdvSearch')?.addEventListener('input', (e) => { uPdv.search = e.target.value; rerender(); });
      root.querySelector('#uPdvCustomDesc')?.addEventListener('input', (e) => { uPdv.customDesc = e.target.value; });
      root.querySelector('#uPdvCustomAmt')?.addEventListener('change', (e) => { uPdv.customAmt = e.target.value; rerender(); });
      root.querySelector('#uPdvClear')?.addEventListener('click', () => { uPdv.items = []; uPdv.customDesc = ''; uPdv.customAmt = ''; uPdv.discount = ''; rerender(); });

      const addDelta = (itemObj, delta) => {
        const ex = uPdv.items.find(x => x.key === itemObj.key);
        if (ex) {
          ex.qty += delta;
          if (ex.qty <= 0) uPdv.items = uPdv.items.filter(x => x.key !== itemObj.key);
        } else if (delta > 0) {
          uPdv.items.push({ ...itemObj, qty: 1 });
        }
        rerender();
      };

      root.querySelectorAll('[data-u-evl]').forEach(b => b.addEventListener('click', () => {
        const [evId, typeId, dStr] = b.dataset.uEvl.split('|');
        const evObj = state.events.find(e => e.id === evId);
        const t = evObj?.ticketTypes.find(x => x.id === typeId);
        const l = t && (currentLot(t, 'presencial') || currentLot(t, 'online'));
        if (!l) return;
        addDelta({ key: `evl:${evId}:${typeId}`, kind: 'ev_lot', evId, typeId, name: `${t.name} (${evObj.name})`, unit: lotPrice(l, uPdv.isSocio) }, Number(dStr));
      }));

      root.querySelectorAll('[data-u-evc]').forEach(b => b.addEventListener('click', () => {
        const [evId, comboId, dStr] = b.dataset.uEvc.split('|');
        const evObj = state.events.find(e => e.id === evId);
        const c = evObj?.combos?.find(x => x.id === comboId);
        if (!c) return;
        addDelta({ key: `evc:${evId}:${comboId}`, kind: 'ev_combo', evId, comboId, name: `${c.name} (${evObj.name})`, unit: c.price }, Number(dStr));
      }));

      root.querySelectorAll('[data-u-shop]').forEach(b => b.addEventListener('click', () => {
        const [prodId, dStr] = b.dataset.uShop.split('|');
        const p = (state.products || []).find(x => x.id === prodId);
        if (!p) return;
        const optEl = root.querySelector(`[data-u-shop-opt="${prodId}"]`);
        const opt = optEl ? optEl.value : (optionList(p)[0] || '');
        const pi = priceInfo(p);
        const unit=priceInfo(p,uPdv.isSocio).final,color=root.querySelector(`[data-u-shop-color="${prodId}"]`)?.value||p.colors?.[0]||'';const key=JSON.stringify(['shop',prodId,opt,color]);const count=sum(uPdv.items.filter(i=>i.kind==='shop'&&i.productId===prodId&&i.option===opt&&(!hasVariantStock(p)||i.color===color)),i=>i.qty);if(Number(dStr)>0&&count>=stockOf(p,opt,hasVariantStock(p)?color:undefined)){toast('Variante sem estoque suficiente.');return;}addDelta({key,kind:'shop',productId:prodId,option:opt,color,name:p.name+(color?' · '+color:''),unit},Number(dStr));
      }));

      root.querySelectorAll('[data-u-maq]').forEach(b => b.addEventListener('click', () => {
        const [prodId, dStr] = b.dataset.uMaq.split('|');
        const p = maqProds.find(x => x.id === prodId);
        if (!p) return;
        addDelta({ key: `maq:${prodId}`, kind: 'maq', prodId, name: p.name, unit: p.price }, Number(dStr));
      }));

      const f = root.querySelector('#uPdvForm');
      const syncForm = () => {
        if (!f) return;
        const fd = new FormData(f);
        uPdv.buyer = String(fd.get('buyer') || '');
        uPdv.phone = String(fd.get('phone') || '');
        if (fd.has('cpf')) uPdv.cpf = String(fd.get('cpf') || '');
        if (fd.has('discount')) uPdv.discount = String(fd.get('discount') || '');
        if (fd.has('promoterId')) uPdv.promoterId = String(fd.get('promoterId') || '');
        if (fd.has('pay')) uPdv.pay = String(fd.get('pay') || 'Pix');
        if (fd.has('instN')) uPdv.instN = Number(fd.get('instN') || 2);
        if (fd.has('terminalId')) uPdv.terminalId = String(fd.get('terminalId') || '');
        if (fd.has('cashIn')) uPdv.cashIn = String(fd.get('cashIn') || '');
        const delChk = f.querySelector('[name="deliveredNow"]');
        if (delChk) uPdv.deliveredNow = delChk.checked;
      };
      f?.addEventListener('input', syncForm);
      f?.addEventListener('change', (e) => {
        syncForm();
        if (['pay', 'instN', 'discount', 'cashIn'].includes(e.target.name)) rerender();
      });

      root.querySelector('#uPdvProofIn')?.addEventListener('change', async (e) => {
        const fl = e.target.files[0]; if (!fl) return;
        syncForm();
        uPdv.proof = /^image\//.test(fl.type) ? await compressImage(fl, 1200) : await readFileAsDataUrl(fl);
        rerender();
      });
      root.querySelector('#uPdvPreviewProof')?.addEventListener('click', () => openProofModal(openModal, uPdv.proof, 'Comprovante anexado'));
      root.querySelector('#uPdvRemoveProof')?.addEventListener('click', () => { uPdv.proof = ''; rerender(); });

      const buildDesc = () => [
        ...resolvedItems.map(i => `${i.qty}x ${i.name}${i.option ? ` (${i.option})` : ''}`),
        ...(extraAmt > 0 ? [uPdv.customDesc.trim() || 'Valor avulso'] : [])
      ].join(' + ') || 'Venda PDV Metralha';

      // Botão: Gerar QR Pix PagBank ao vivo (API real ou Pix EMV + Link público)
      root.querySelector('#uPdvPagBankQrBtn')?.addEventListener('click', async () => {
        syncForm();
        if (total <= 0) { toast('Adicione itens ou informe um valor.'); return; }
        const btn = root.querySelector('#uPdvPagBankQrBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Gerando QR Pix...'; }
        const desc = buildDesc();
        const res = await createPagBankOrder({ description: desc, amount: total, eventId: activeEv?.id || '', buyerName: uPdv.buyer.trim(), buyerPhone: uPdv.phone.trim() });
        let pbResult;
        if (res?.ok && res?.qrText) {
          pbResult = { mode: 'pagbank_api', amount: total, desc, referenceId: res.referenceId, qrText: res.qrText };
          const evs = await fetchPagBankEvents(100);
          pbCloudRows = evs.data || [];
          toast('QR Code gerado na API real do PagBank!');
        } else {
          const code = 'PDV-' + shortCode().slice(0, 6);
          const lk = { id: uid('pl'), code, title: desc, amount: total, due: todayIso(), category: hasEvItems ? 'Eventos' : (hasShopItems ? 'Vendas Lojinha' : 'Outras receitas'), payerName: uPdv.buyer.trim(), payerWhatsapp: uPdv.phone.trim(), status: 'Pendente', proof: '', createdAt: new Date().toISOString() };
          (state.paymentLinks = state.paymentLinks || []).unshift(lk);
          pbResult = { mode: 'local_pix', amount: total, desc, code, url: paymentLinkUrl(code) };
          toast('QR Code Pix + link de cobrança gerado!');
        }
        const summaryItems = [...resolvedItems, ...(extraAmt > 0 ? [{ qty: 1, name: uPdv.customDesc.trim() || 'Valor avulso', sub: extraAmt }] : [])];
        uPdv.done = { pending: true, total, net: total, fee: 0, discount: discVal, pay: 'Pix', channel: 'Externa', buyer: uPdv.buyer.trim(), phone: uPdv.phone.trim(), change: 0, proof: uPdv.proof, pbResult, summaryItems };
        uPdv.items = []; uPdv.customDesc = ''; uPdv.customAmt = ''; uPdv.discount = ''; uPdv.proof = '';
        persist(); rerender();
      });

      // Submit principal: registra venda completa em Eventos, Lojinha e/ou Maquininha + Financeiro
      f?.addEventListener('submit', (e) => {
        e.preventDefault(); syncForm();
        if (total <= 0) { toast('Selecione pelo menos 1 item ou informe um valor.'); return; }
        try {
          const pay = uPdv.pay || 'Pix';
          const pendingExternal = uPdv.channel === 'Externa' && needsProof(pay) && !uPdv.proof;
          const buyer = uPdv.buyer.trim() || 'Cliente balcão';
          const phone = uPdv.phone.trim();
          const summaryItems = [...resolvedItems, ...(extraAmt > 0 ? [{ qty: 1, name: uPdv.customDesc.trim() || 'Valor avulso', sub: extraAmt }] : [])];

          let evOrderId = '';
          let usedEvId = '';
          let shopOrderId = '';
          let pbResult = null;

          // 1) Itens de Eventos -> pedido real com ingressos + QR Code + parcelamento
          const evItems = resolvedItems.filter(i => i.kind === 'ev_lot' || i.kind === 'ev_combo');
          if (evItems.length) {
            const targetEv = state.events.find(evX => evX.id === evItems[0].evId) || activeEv;
            if (targetEv) {
              usedEvId = targetEv.id;
              const o = buildOrder(targetEv, {
                items: evItems.map(i => i.kind === 'ev_combo' ? { kind: 'combo', comboId: i.comboId, qty: i.qty } : { kind: 'lot', typeId: i.typeId, qty: i.qty }),
                buyer, cpf: uPdv.cpf.trim(), phone,
                isSocio: uPdv.isSocio, channel: uPdv.channel, payment: pay,
                promoterId: uPdv.channel === 'Externa' ? uPdv.promoterId : '', sellerName: state.user.name
              });
              if (discVal > 0 && !hasShopItems && extraAmt === 0) o.total = round2(Math.max(0, o.total - discVal));
              o.reserved = true;
              o.proof = uPdv.proof || '';
              if (pay === 'Pix parcelado') o.installments = makePlan(o.total, Number(uPdv.instN) || 2, uPdv.proof, !pendingExternal);
              if (pendingExternal) {
                o.status = 'Pendente'; o.reason = 'Aguardando comprovante';
                if (!o.installments) o.awaitingCredit = true;
              }
              targetEv.orders.unshift(o); commitOrder(targetEv, o);
              evOrderId = o.id;
              if (!pendingExternal) {
                const paidNow = o.installments ? paidSoFar(o) : round2(o.total * (1 - feePct / 100));
                recordSalePayment(state, {
                  pay, amount: paidNow,
                  desc: o.installments ? `Parcela 1/${o.installments.length} (${uPdv.channel}) — ${targetEv.name} #${o.code} (${buyer})` : `${uPdv.channel} — ${targetEv.name} #${o.code} (${buyer})`,
                  category: 'Eventos', origin: o.installments ? `ev:${targetEv.id}:${o.id}:p1` : `ev:${targetEv.id}:${o.id}`, proof: uPdv.proof || ''
                });
              }
            }
          }

          // 2) Itens da Lojinha -> pedido real com baixa de estoque + parcelamento + extrato
          const shopItems = resolvedItems.filter(i => i.kind === 'shop');
          if (shopItems.length) {
            const so = buildShopOrder(state, {
              items: shopItems.map(i => ({ productId: i.productId, option: i.option || '', color:i.color||'', qty: i.qty })),
              customer: buyer, phone, isSocio: uPdv.isSocio, payment: pay,
              channel: uPdv.channel === 'Externa' ? 'Externa' : 'PDV',
              sellerName: state.user.name, deliveredNow: !pendingExternal && uPdv.channel === 'PDV' && uPdv.deliveredNow
            });
            if (discVal > 0 && !evItems.length && extraAmt === 0) so.total = round2(Math.max(0, so.total - discVal));
            so.proof = uPdv.proof || '';
            if (pay === 'Pix parcelado') so.installments = makePlan(so.total, Number(uPdv.instN) || 2, uPdv.proof, !pendingExternal);
            if (pendingExternal) {
              so.status = 'Pendente'; so.reason = 'Aguardando comprovante';
            }
            commitShopOrder(state,so);
            (state.orders = state.orders || []).unshift(so);
            shopOrderId = so.id;
            if (!pendingExternal) {
              const paidNow = so.installments ? paidSoFar(so) : round2(so.total * (1 - feePct / 100));
              recordSalePayment(state, {
                pay, amount: paidNow,
                desc: so.installments ? `Parcela 1/${so.installments.length} Lojinha #${so.code} (${buyer})` : `Lojinha (${uPdv.channel}) #${so.code} — ${buyer}`,
                category: 'Vendas Lojinha', origin: so.installments ? `shop:${so.id}:p1` : `shop:${so.id}`, proof: uPdv.proof || ''
              });
            }
          }

          // 3) Itens de Maquininha / Valor Avulso
          const maqItems = resolvedItems.filter(i => i.kind === 'maq');
          const maqSum = round2(sum(maqItems, i => i.sub) + extraAmt);
          if (maqSum > 0) {
            maqItems.forEach(mi => { const mp = maqProds.find(x => x.id === mi.prodId); if (mp) mp.sold = (mp.sold || 0) + mi.qty; });
            const adjAmt = !evItems.length && !shopItems.length ? total : maqSum;
            const adjNet = round2(adjAmt * (1 - feePct / 100));
            const desc = buildDesc();
            if (pendingExternal) {
              const code = 'PDV-' + shortCode().slice(0, 6);
              const lk = { id: uid('pl'), code, title: desc, amount: adjAmt, due: todayIso(), category: 'Outras receitas', payerName: buyer, payerWhatsapp: phone, status: 'Pendente', proof: '', createdAt: new Date().toISOString() };
              (state.paymentLinks = state.paymentLinks || []).unshift(lk);
              pbResult = { mode: 'local_pix', amount: adjAmt, desc, code, url: paymentLinkUrl(code) };
            } else {
              const term = terms.find(t => t.id === uPdv.terminalId);
              recordSalePayment(state, {
                pay, amount: adjNet,
                desc: `PDV ${term && isCardPay ? term.name : uPdv.channel} — ${desc} (${buyer})`,
                category: 'Outras receitas', origin: `pdv:${uid('s')}`, proof: uPdv.proof || ''
              });
            }
          }

          // Se foi Venda Externa pendente de Lojinha/Eventos sem Pix parcelado, gera link ?pagar= também
          if (pendingExternal && !pbResult && pay !== 'Pix parcelado') {
            const code = 'PDV-' + shortCode().slice(0, 6);
            const desc = buildDesc();
            const lk = { id: uid('pl'), code, title: desc, amount: total, due: todayIso(), category: hasEvItems ? 'Eventos' : 'Vendas Lojinha', payerName: buyer, payerWhatsapp: phone, status: 'Pendente', proof: '', createdAt: new Date().toISOString() };
            (state.paymentLinks = state.paymentLinks || []).unshift(lk);
            pbResult = { mode: 'local_pix', amount: total, desc, code, url: paymentLinkUrl(code) };
          }

          uPdv.done = {
            pending: pendingExternal, total, net: netAmt, fee: feeAmt, discount: discVal,
            pay, channel: uPdv.channel, buyer, phone, change: changeAmt, proof: uPdv.proof,
            evId: usedEvId, evOrderId, shopOrderId, pbResult, summaryItems
          };
          uPdv.items = []; uPdv.customDesc = ''; uPdv.customAmt = ''; uPdv.discount = ''; uPdv.proof = ''; uPdv.cashIn = '';
          persist();
          toast(pendingExternal ? 'Pedido gerado! Envie o link Pix ao cliente.' : `Venda confirmada: ${fmtBRL(total)}!`);
          rerender();
        } catch (err) { toast(err.message || 'Erro ao registrar venda.'); }
      });
    }
  };
}

export function viewPdvEventos(ctx, forcedEvId = '') {
  return renderUnifiedPdv(ctx, { defaultCatalog: 'eventos', forcedEvId });
}

export function viewPdvLojinha(ctx) {
  return renderUnifiedPdv(ctx, { defaultCatalog: 'lojinha' });
}
