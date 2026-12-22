import { uploadProofFile } from './supabase.js';
import {openReceiptReview} from './receipt-review.js';
/* Venda presencial, externa, motor Pix EMV BRCode oficial do Banco Central, links de cobrança e controle bancário de parcelas.
   Usado pelo PDV, Venda externa, Pedidos, Gestão Financeira e página pública (?parcela= / ?pagar=). */
import { esc, fmtBRL, renderQrSvg } from './store.js';
import { waLink, printDocument, compressImage, readFileAsDataUrl, copyText, fmtDate, todayIso, badge, openProofModal } from './ui.js';
import { eventDateLabel, ticketUrl, ticketState, orderFinance, commitOrder } from './events-core.js';
import { addMonths, postTx, round2 } from './members-core.js';
import { updatePaymentProofStatus } from './supabase.js';

export const MAX_INSTALLMENTS = 6;
const first = (s) => String(s || '').trim().split(/\s+/)[0] || '';
const asciiClean = (s, max = 25) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ./-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* ---------- Motor Pix Padrão Banco Central (EMV® QRCPS-MPM + CRC16-CCITT) ---------- */
export function normalizePixKey(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes('@')) return s.toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return s.toLowerCase();
  const digits = s.replace(/\D/g, '');
  if (s.startsWith('+') && digits.length >= 12) return '+' + digits;
  if (/^\(\d{2}\)/.test(s) && (digits.length === 10 || digits.length === 11)) return '+55' + digits;
  if (digits.length === 14 || digits.length === 11) return digits;
  if (digits.length === 12 || digits.length === 13) return '+' + digits;
  return s;
}

export function crc16Ccitt(payload) {
  let crc = 0xFFFF;
  for (let i = 0; i < payload.length; i++) {
    crc ^= (payload.charCodeAt(i) & 0xFF) << 8;
    for (let b = 0; b < 8; b++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const tlv = (id, val) => {
  const v = String(val ?? '');
  return v ? `${String(id).padStart(2, '0')}${String(v.length).padStart(2, '0')}${v}` : '';
};

export function buildPixBrCode({ pixKey, merchantName = 'ATLETICA METRALHA', merchantCity = 'CUIABA', amount = 0, txid = '***', description = '' }) {
  const key = normalizePixKey(pixKey);
  if (!key) return '';
  const gui = tlv('00', 'br.gov.bcb.pix') + tlv('01', key) + (description ? tlv('02', asciiClean(description, 22)) : '');
  const cleanTx = String(txid || '***').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 25) || '***';
  const amt = Number(amount || 0) > 0 ? Number(amount).toFixed(2) : '';
  const body =
    tlv('00', '01') +
    tlv('26', gui) +
    tlv('52', '0000') +
    tlv('53', '986') +
    (amt ? tlv('54', amt) : '') +
    tlv('58', 'BR') +
    tlv('59', asciiClean(merchantName || 'ATLETICA METRALHA', 25).toUpperCase() || 'ATLETICA METRALHA') +
    tlv('60', asciiClean(merchantCity || 'CUIABA', 15).toUpperCase() || 'CUIABA') +
    tlv('62', tlv('05', cleanTx)) +
    '6304';
  return body + crc16Ccitt(body);
}

// Chave Pix de teste guardada só neste aparelho (fora do estado sincronizado e do código público).
export const DEVICE_PIX_KEY='metralha_pix_teste_v1';
export function devicePixKey(){try{return String(globalThis.localStorage?.getItem(DEVICE_PIX_KEY)||'').trim();}catch{return '';}}
export function setDevicePixKey(raw){const key=normalizePixKey(raw);if(raw&&!validPixKey(key))throw Error('Chave Pix inválida. Use CPF, CNPJ, e-mail, celular com DDD ou chave aleatória.');try{if(key)localStorage.setItem(DEVICE_PIX_KEY,key);else localStorage.removeItem(DEVICE_PIX_KEY);}catch{throw Error('Este navegador não deixou salvar a chave.');}return key;}
export function validPixKey(k){return /^\d{11}$/.test(k)||/^\d{14}$/.test(k)||/^\+55\d{10,11}$/.test(k)||/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(k)||/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k);}
export function resolveReceivingPixAccount(state) {
  const deviceKey=devicePixKey();
  const accs = (state?.accounts || []).filter(a => a.active !== false);
  const recvId = state?.storeConfig?.receivingAccountId;
  const primary = accs.find(a => a.id === recvId && a.pixKey) || accs.find(a => a.pixKey);
  if(deviceKey){const base=primary||accs.find(a=>a.id===recvId)||accs[0];return {id:base?.id||'acc-1',name:base?.name||'Conta de recebimento',bank:'Chave de teste deste aparelho',pixKey:deviceKey,device:true};}
  if (primary) return { id: primary.id, name: primary.name, bank: primary.bank || '', pixKey: primary.pixKey };
  const fallbackKey = state?.cnpj || '31.736.574/0001-56';
  const baseAcc = accs.find(a => a.id === recvId) || accs[0];
  return { id: baseAcc?.id || 'acc-1', name: baseAcc?.name || 'Atlética Metralha — A.A.A.P.H.K.', bank: baseAcc?.bank || 'CNPJ Oficial', pixKey: fallbackKey };
}

export function pixCheckoutCardHtml(state, { amount = 0, txid = 'METRALHA', description = '' } = {}) {
  const acc = resolveReceivingPixAccount(state);
  const brcode = buildPixBrCode({ pixKey: acc.pixKey, merchantName: 'ATLETICA METRALHA', merchantCity: 'CUIABA', amount, txid, description });
  return `
    <div class="pix-pay-box" style="background:#f8fafc;color:#0f172a;border:1px solid #e2e8f0;border-radius:14px;padding:16px;text-align:center;margin:12px 0;">
      <div style="font-size:11.5px;font-weight:700;color:#c01a1a;letter-spacing:.05em;text-transform:uppercase;">⚡ Pagamento via Pix Oficial • A.A.A.P.H.K.</div>
      <div style="font-size:28px;font-weight:800;margin:4px 0;color:#0f172a;" class="tabular">${fmtBRL(amount)}</div>
      <div style="font-size:12px;color:#475569;margin-bottom:10px;">${acc.device ? 'Recebedor: <strong>dono da chave de teste deste aparelho</strong> (o app do banco mostra o nome)' : `Favorecido: <strong>Atlética Metralha (A.A.A.P.H.K.)</strong>${acc.bank ? ` • ${esc(acc.bank)}` : ''}`}</div>
      <div style="display:inline-block;background:#fff;padding:10px;border-radius:12px;border:1px solid #cbd5e1;box-shadow:0 2px 8px rgba(15,23,42,.06);">${renderQrSvg(brcode, 204)}</div>
      <div style="font-size:11.5px;color:#64748b;margin:8px 0 10px;">Abra o app do seu banco e escolha <strong>Ler QR Code Pix</strong> ou use o <strong>Pix Copia e Cola</strong> abaixo:</div>
      <div style="display:flex;gap:6px;margin-bottom:8px;">
        <input readonly value="${esc(brcode)}" data-pix-brcode style="flex:1;padding:9px 10px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;font-size:11.5px;font-family:monospace;" />
        <button type="button" data-pix-copy-brcode style="padding:9px 14px;border-radius:8px;border:0;background:#150c3d;color:#fff;font-weight:700;font-size:12.5px;cursor:pointer;white-space:nowrap;">📋 Copiar Pix</button>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#475569;background:#fff;padding:7px 10px;border-radius:8px;border:1px dashed #cbd5e1;gap:8px;flex-wrap:wrap;">
        <span>Chave Pix: <strong style="color:#0f172a;">${esc(acc.pixKey)}</strong></span>
        <button type="button" data-pix-copy-key="${esc(acc.pixKey)}" style="border:0;background:transparent;color:#c01a1a;font-weight:700;cursor:pointer;font-size:11.5px;">Copiar chave</button>
      </div>
    </div>`;
}

export function bindPixCheckoutCard(root, toast) {
  root.querySelectorAll('[data-pix-copy-brcode]').forEach(btn => btn.addEventListener('click', () => {
    const inp = btn.parentElement?.querySelector('[data-pix-brcode]');
    if (!inp) return;
    copyText(inp.value, toast);
    const old = btn.textContent; btn.textContent = '✓ Pix copiado!';
    setTimeout(() => { btn.textContent = old; }, 2200);
  }));
  root.querySelectorAll('[data-pix-copy-key]').forEach(btn => btn.addEventListener('click', () => {
    copyText(btn.dataset.pixCopyKey, toast);
    const old = btn.textContent; btn.textContent = '✓ Copiada!';
    setTimeout(() => { btn.textContent = old; }, 2000);
  }));
}

/* ---------- Pix parcelado & Links ---------- */
export function makePlan(total, n, entryProof = '', firstPaid = true) {
  n = Math.max(2, Math.min(MAX_INSTALLMENTS, Math.floor(Number(n) || 2)));
  const each = Math.floor((total / n) * 100) / 100; const out = [];
  let left = Math.round(total * 100) / 100;
  for (let i = 0; i < n; i++) {
    const amount = i === n - 1 ? Math.round(left * 100) / 100 : each; left -= amount;
    const paid = i === 0 && firstPaid;
    out.push({ n: i + 1, amount, due: addMonths(todayIso(), i), status: paid ? 'Pago' : 'Pendente', paidAt: paid ? new Date().toISOString() : '', proof: i === 0 ? entryProof : '' });
  }
  return out;
}
export const paidSoFar = (o) => (o.installments?.length ? round2(o.installments.filter(i => i.status === 'Pago').reduce((s, i) => s + Number(i.amount || 0), 0)) : (o.status === 'Aprovado' ? Number(o.total || 0) : 0));
export const installmentLink = (ev, o, n) => `${location.origin}/?parcela=${encodeURIComponent(ev.id)}.${encodeURIComponent(o.id)}.${n}`;
export const paymentLinkUrl = (code) => `${location.origin}/?pagar=${encodeURIComponent(code)}`;

/* ---------- Livro-Razão Bancário Único (credita conta E grava transação real no Extrato sem duplicar) ---------- */
export function recordSalePayment(state, { pay = 'Pix', amount = 0, desc = 'Recebimento de venda', category = 'Eventos', origin = '', proof = '', date = todayIso(), notes = '', accountId = '' } = {}) {
  const val = round2(Math.abs(Number(amount || 0)));
  if (!(val > 0)) return null;
  if (origin) {
    const existing = (state.transactions || []).find(t => t.origin === origin);
    if (existing) {
      if (proof && !existing.attachment) existing.attachment = proof;
      return existing;
    }
  }
  const selected = accountId && state.accounts.find(a => a.id === accountId && a.active !== false);
  if (accountId && !selected) throw Error('Conta de recebimento indisponível.');
  const acc = selected || state.accounts.find(a => (pay === 'Dinheiro' ? /caixa/i.test(a.type + a.name) : a.id === (state.storeConfig?.receivingAccountId || 'acc-1'))) || state.accounts[0];
  return postTx(state, {
    date: date || todayIso(),
    desc,
    category,
    accountId: acc?.id || '',
    amount: val,
    kind: 'in',
    notes,
    attachment: proof || '',
    origin
  });
}

/* Mantém compatibilidade com chamadas legadas, registrando também no Extrato. */
export function creditAccount(state, pay, amount, meta = {}) {
  return recordSalePayment(state, {
    pay,
    amount,
    desc: meta.desc || `Venda recebida (${pay || 'Pix'})`,
    category: meta.category || 'Eventos',
    origin: meta.origin || '',
    proof: meta.proof || '',
    date: meta.date || todayIso(),
    notes: meta.notes || ''
  });
}

/* ---------- Comprovante ---------- */
export function attachProof(state, o, proof, { ev = null } = {}) {
  // Anexar evidência não equivale a confirmar dinheiro, mesmo no protótipo.
  if(!o||!proof||!['Pendente','Aprovado'].includes(o.status)||ev?.cancelled)return false;
  o.proof=proof;
  const first=o.installments?.[0];
  if(first){first.proof=proof;if(first.status!=='Pago')first.status='Em análise';}
  const origin=ev?'ev:'+ev.id+':'+o.id:'shop:'+o.id;
  const tx=(state.transactions||[]).find(t=>t.origin===origin+(first?':p1':''));
  if(tx)tx.attachment=proof;
  return true;
}

export const needsProof = (pay) => /pix|cart/i.test(pay || '');
export function proofBoxHtml(o) {
  const label = /cart/i.test(o.payment || '') ? 'Comprovante da maquininha' : 'Comprovante do Pix';
  const fin = orderFinance(o);
  const isImg = o.proof && /^data:image|^https?:.*\.(png|jpe?g|webp|gif)/i.test(o.proof);
  return `<div class="se-proof ${o.proof ? 'ok' : 'warn'}" style="border-radius:12px;padding:14px;">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
      <strong>${o.proof ? 'Comprovante anexado' : o.status === 'Pendente' ? `Aguardando ${label.toLowerCase()}` : `Anexe o ${label.toLowerCase()}`}</strong>
      ${fin.hasDebt ? badge(fin.finLabel, fin.finTone) : ''}
    </div>
    <div class="text-dim" style="font-size:12.5px;margin:4px 0 10px;">${o.proof ? (o.status==='Pendente'?'Comprovante recebido. Confirme o pagamento no pedido.':'Comprovante disponível para conferência.') : (o.status === 'Pendente' ? 'O ingresso já foi gerado, mas só vale na portaria depois da aprovação do pagamento.' : 'Anexe o comprovante para manter a conciliação bancária completa.')}</div>
    ${o.proof ? `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
      ${isImg ? `<button type="button" data-se-view-proof style="border:1px solid var(--border);background:#fff;padding:3px;border-radius:10px;cursor:pointer;line-height:0;"><img src="${esc(o.proof)}" alt="Comprovante" style="max-height:110px;max-width:160px;border-radius:8px;object-fit:cover;display:block;"/></button>` : ''}
      <button type="button" class="btn btn-sm btn-secondary" data-se-view-proof>Ver comprovante</button>
    </div>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;"><label class="btn btn-sm ${o.proof ? 'btn-ghost' : 'btn-primary'}">${o.proof ? 'Trocar comprovante' : '＋ Anexar comprovante'}<input type="file" accept="image/*,application/pdf" data-se-proof hidden/></label></div></div>`;
}
export function bindProof(root, o, { persist, toast, rerender, state, ev = null, openModal = null }) {
  root.querySelectorAll('[data-se-view-proof]').forEach(btn => btn.addEventListener('click', () => {
    if (openModal && o.proof) openProofModal(openModal, o.proof, { title: `Comprovante — #${o.code || ''}`, subtitle: `${o.buyer || ''} • ${fmtBRL(o.total || 0)}` });
  }));
  root.querySelector('[data-se-proof]')?.addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let pr; try { pr = await uploadProofFile(f, { scope: 'eventos' }); } catch (err) { toast(err.message); return; }
    if(!attachProof(state,o,pr,{ev})){toast('Pedido cancelado ou indisponível.');return;}
    if(persist()===false){toast('Não foi possível salvar o comprovante.');return;}toast(o.status==='Pendente'?'Comprovante anexado. Confirme o pagamento no pedido.':'Comprovante anexado à venda.');rerender();
  });
}

/* ---------- Ingresso pronto para enviar ---------- */
const waText = (ev, o, tks) => {
  const pend = o.status === 'Pendente'; const inst = (o.installments || []).filter(i => i.status !== 'Pago');
  return `🦁 Seus ingressos — ${ev.name}\n${eventDateLabel(ev)}${ev.location ? ' • ' + ev.location : ''}\n\n${tks.map(t => `🎟️ ${t.holder} — ${t.typeName} (${t.lotName})\nSeu ingresso (QR Code): ${ticketUrl(ev, t)}\nNúmero: ${t.code}`).join('\n\n')}\n\n`
    + (pend ? `⏳ O ingresso só vale na portaria depois que o pagamento for confirmado.\n\n` : '')
    + (inst.length ? `🗓️ Parcelas a pagar (QR Code Pix + envio de comprovante no link):\n${inst.map(i => `• Parcela ${i.n}/${o.installments.length} — ${fmtBRL(i.amount)} (vence ${fmtDate(i.due)}): ${installmentLink(ev, o, i.n)}`).join('\n')}\n\n` : '')
    + `Na portaria, mostre o QR Code (abra o link acima) ou diga o número do ingresso.`;
};
export async function ticketPng(ev, t) {
  const svg = renderQrSvg(ticketUrl(ev, t), 360).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  const c = document.createElement('canvas'); c.width = 760; c.height = 1040; const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, 0, 1040); bg.addColorStop(0, '#1b1060'); bg.addColorStop(1, '#0a0620'); g.fillStyle = bg; g.fillRect(0, 0, 760, 1040);
  g.fillStyle = '#f5d018'; g.fillRect(0, 0, 760, 12);
  g.textAlign = 'center'; g.fillStyle = '#f5d018'; g.font = '700 28px Arial'; g.fillText('🦁 ATLÉTICA METRALHA', 380, 78);
  g.fillStyle = '#fff'; g.font = '800 44px Arial';
  const words = String(ev.name).split(' '); let line = '', y = 150; for (const w of words) { const test = line + w + ' '; if (g.measureText(test).width > 640 && line) { g.fillText(line.trim(), 380, y); line = w + ' '; y += 54; } else line = test; } g.fillText(line.trim(), 380, y);
  g.font = '500 26px Arial'; g.fillStyle = '#c9c3ee'; g.fillText(eventDateLabel(ev), 380, y + 50); if (ev.location) g.fillText(String(ev.location).slice(0, 48), 380, y + 88);
  g.fillStyle = '#fff'; const bx = 190, by = 330; g.beginPath(); g.roundRect ? g.roundRect(bx, by, 380, 380, 24) : g.rect(bx, by, 380, 380); g.fill(); g.drawImage(img, bx + 10, by + 10, 360, 360);
  g.fillStyle = '#fff'; g.font = '800 34px Arial'; g.fillText(String(t.holder).slice(0, 30), 380, 790);
  g.font = '500 26px Arial'; g.fillStyle = '#c9c3ee'; g.fillText(`${t.typeName} • ${t.lotName}`, 380, 832);
  g.fillStyle = '#f5d018'; g.font = '700 40px Arial'; g.fillText(t.code, 380, 920);
  g.fillStyle = '#c9c3ee'; g.font = '400 22px Arial'; g.fillText('Número do ingresso • apresente o QR Code na portaria', 380, 970);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
async function shareTicket(ev, o, t, toast) {
  const blob = await ticketPng(ev, t); const file = new File([blob], `ingresso-${t.code}.png`, { type: 'image/png' });
  const text = waText(ev, o, [t]);
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  download(blob, file.name); toast('Imagem baixada. Anexe no WhatsApp (o texto já abre pronto).');
  window.open(waLink(o.phone || '', text), '_blank');
}
export function ticketKitHtml(ev, o) {
  const tks = o.tickets || [];
  return `<div class="se-kit"><div class="se-kit-head"><strong>🎟️ Ingressos prontos para enviar</strong><div class="pill-btns"><button class="btn btn-primary btn-sm" data-se-wa-all>📲 Enviar tudo no WhatsApp${o.phone ? '' : ' (escolher número)'}</button><button class="btn btn-secondary btn-sm" data-se-pdf>📄 PDF</button></div></div>
    <div class="se-tks">${tks.map(t => `<div class="se-tk" data-tk="${esc(t.id)}"><div class="se-qr">${renderQrSvg(ticketUrl(ev, t), 96)}</div><div class="se-tk-info"><strong>${esc(t.holder)}</strong><div class="text-dim" style="font-size:12px;">${esc(t.typeName)} • ${esc(t.lotName)}</div><div class="se-code">${esc(t.code)}</div><div class="text-dim" style="font-size:11.5px;">${esc(ticketState(o, t).label)}</div>
      <div class="se-tk-btns"><a class="btn btn-sm btn-ghost" target="_blank" rel="noopener" href="${esc(ticketUrl(ev, t))}">🔍 Ver como o cliente vê</a><button class="btn btn-sm btn-secondary" data-se-share>📲 Imagem no WhatsApp</button><button class="btn btn-sm btn-ghost" data-se-png>⬇️ PNG</button><button class="btn btn-sm btn-ghost" data-se-copy>Copiar número</button></div></div></div>`).join('')}</div></div>`;
}
export function bindTicketKit(root, ev, o, toast) {
  const find = (el) => o.tickets.find(t => t.id === el.closest('[data-tk]')?.dataset.tk);
  root.querySelectorAll('[data-se-share]').forEach(b => b.addEventListener('click', () => { const t = find(b); if (t) shareTicket(ev, o, t, toast); }));
  root.querySelectorAll('[data-se-png]').forEach(b => b.addEventListener('click', async () => { const t = find(b); if (t) { download(await ticketPng(ev, t), `ingresso-${t.code}.png`); toast('Imagem do ingresso baixada.'); } }));
  root.querySelectorAll('[data-se-copy]').forEach(b => b.addEventListener('click', () => { const t = find(b); if (t) copyText(t.code, toast); }));
  root.querySelector('[data-se-wa-all]')?.addEventListener('click', () => window.open(waLink(o.phone || '', waText(ev, o, o.tickets)), '_blank'));
  root.querySelector('[data-se-pdf]')?.addEventListener('click', () => printDocument(`Ingressos — ${ev.name}`, `<h1>${esc(ev.name)}</h1><p>${esc(eventDateLabel(ev))}${ev.location ? ' • ' + esc(ev.location) : ''}</p>${o.tickets.map(t => `<div style="display:flex;gap:18px;align-items:center;border:1px solid #ccc;border-radius:12px;padding:14px;margin:10px 0;page-break-inside:avoid;">${renderQrSvg(ticketUrl(ev, t), 150)}<div><div style="font-size:18px;font-weight:700;">${esc(t.holder)}</div><div>${esc(t.typeName)} • ${esc(t.lotName)}</div><div style="font-size:22px;font-weight:800;letter-spacing:1px;margin-top:6px;">${esc(t.code)}</div><div style="color:#666;font-size:12px;">Apresente o QR Code na portaria</div></div></div>`).join('')}`));
}

/* ---------- Parcelas (no pedido) ---------- */
export function installmentsHtml(ev, o) {
  if (!o.installments?.length) return '';
  const today = todayIso();
  const halted=ev.cancelled||!['Pendente','Aprovado'].includes(o.status);
  const fin = orderFinance(o, today);
  const pctPaid = fin.total > 0 ? Math.round((fin.paid / fin.total) * 100) : 0;
  return `<div class="drawer-section">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
      <h4 style="margin:0;">Pix parcelado (${fin.paidCount}/${fin.totalCount} pagas)</h4>
      ${badge(fin.finLabel, fin.finTone)}
    </div>
    <div style="padding:10px 12px;background:var(--bg-elevated);border-radius:10px;margin-bottom:10px;font-size:12.5px;">
      <div style="display:flex;justify-content:space-between;margin-bottom:6px;">
        <span>Em caixa: <strong class="text-success tabular">${fmtBRL(fin.paid)}</strong></span>
        <span>A pagar: <strong class="${fin.remaining > 0 ? 'text-warning' : 'text-muted'} tabular">${fmtBRL(fin.remaining)}</strong></span>
      </div>
      <div class="progress-bar"><div class="progress-fill green" style="width:${pctPaid}%"></div></div>
    </div>
    <div class="text-dim" style="font-size:12px;margin-bottom:8px;">Os links são parte da demonstração. Não efetue pagamentos reais. Só entra no Saldo/Extrato a baixa confirmada.</div>
    ${o.installments.map(i => {
      const isLate = i.status !== 'Pago' && i.due < today;
      const inReview = i.status === 'Em análise';
      return `<div class="se-inst ${i.status === 'Pago' ? 'ok' : isLate ? 'late' : ''}" data-inst="${i.n}" style="${inReview ? 'border:1px solid rgba(56,189,248,.55);background:rgba(56,189,248,.08);' : ''};display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding:10px 12px;border-radius:10px;">
        <div style="min-width:170px;flex:1;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong>Parcela ${i.n}/${o.installments.length} • ${fmtBRL(i.amount)}</strong>
            ${i.status === 'Pago' ? '<span class="badge badge-success">Quitada ✓</span>' : inReview ? '<span class="badge badge-accent">Comprovante enviado</span>' : isLate ? '<span class="badge badge-danger">Atrasada</span>' : ''}
          </div>
          <div class="text-dim" style="font-size:12px;margin-top:2px;">
            ${i.status === 'Pago'
              ? `Paga em ${fmtDate(i.paidAt)}`
              : inReview
                ? `Comprovante enviado pelo comprador • aguardando conferência`
                : `Vence ${fmtDate(i.due)}`}
          </div>
        </div>
        ${halted?(i.proof?'<button type="button" class="btn btn-xs btn-secondary" data-se-iview>Ver comprovante</button>':'') : i.status === 'Pago'
          ? (i.proof ? `<button type="button" class="btn btn-xs btn-secondary" data-se-iview>Ver comprovante</button>` : '')
          : inReview
            ? `<div class="pill-btns">
                <button type="button" class="btn btn-xs btn-secondary" data-se-iview>Ver comprovante</button>
                <button type="button" class="btn btn-xs btn-success" data-se-iapprove>Aprovar</button>
                <button type="button" class="btn btn-xs btn-danger" data-se-ireject>Recusar</button>
              </div>`
            : `<div class="pill-btns">
                <button type="button" class="btn btn-xs btn-ghost" data-se-ilink title="Copiar link de pagamento Pix">Link Pix</button>
                <button type="button" class="btn btn-xs btn-secondary" data-se-charge>Cobrar</button>
                <label class="btn btn-xs btn-primary">Dar baixa<input type="file" accept="image/*,application/pdf" data-se-ipay hidden/></label>
              </div>`}
      </div>`;
    }).join('')}</div>`;
}
export function bindInstallments(root, ctx, ev, o, reopen) {
  const { state, persist, toast } = ctx;
  const approveInst = (inst, proofData = '') => {
    openReceiptReview(ctx,{origin:'ev:'+ev.id+':'+o.id+':p'+inst.n,payer:o.buyer,amount:inst.amount,proof:proofData||inst.proof||'',desc:ev.name+' #'+o.code+' — parcela '+inst.n,category:'Eventos'},proof=>{
      if(ev.cancelled||!['Pendente','Aprovado'].includes(o.status)||inst.status==='Pago')throw Error('Parcela já paga ou pedido indisponível.');
      if(o.status==='Pendente'&&inst.n!==1)throw Error('Confirme a entrada antes das demais parcelas.');
      if(o.status==='Pendente')commitOrder(ev,o);
      inst.proof=proof;inst.status='Pago';inst.paidAt=new Date().toISOString();
      if(inst.n===1){o.proof ||= proof;if(o.status==='Pendente'){o.status='Aprovado';o.reason='';}}
    },async()=>{if(inst.proofId){const {error}=await updatePaymentProofStatus(inst.proofId,'Aprovado');if(error)toast('Baixa salva, mas não sincronizada.');}reopen();});
  };

  root.querySelectorAll('[data-inst]').forEach(row => {
    const inst = o.installments.find(i => i.n === Number(row.dataset.inst));
    if (!inst) return;
    row.querySelectorAll('[data-se-iview]').forEach(btn => btn.addEventListener('click', () => {
      if (inst.proof) openProofModal(ctx.openModal, inst.proof, {
        title: `Comprovante — Parcela ${inst.n}/${o.installments.length}`,
        subtitle: `${o.buyer} • ${ev.name} #${o.code} • ${fmtBRL(inst.amount)}`
      });
    }));
    row.querySelector('[data-se-ilink]')?.addEventListener('click', () => {
      copyText(installmentLink(ev, o, inst.n), toast);
    });
    row.querySelector('[data-se-charge]')?.addEventListener('click', () => {
      const link = installmentLink(ev, o, inst.n);
      const msg = `Oi ${first(o.buyer)}! Sua parcela ${inst.n}/${o.installments.length} (${fmtBRL(inst.amount)}) do ${ev.name} vence em ${fmtDate(inst.due)}.\nAbra o link oficial para pagar com QR Code Pix da Atlética e anexar seu comprovante:\n${link}`;
      window.open(waLink(o.phone || '', msg), '_blank');
    });
    row.querySelector('[data-se-iapprove]')?.addEventListener('click', () => {
      approveInst(inst);
    });
    row.querySelector('[data-se-ireject]')?.addEventListener('click', () => {
      if(ev.cancelled||!['Pendente','Aprovado'].includes(o.status)||inst.status==='Pago')return;
      inst.status = 'Pendente';
      if(persist()===false)return;
      if (inst.proofId) updatePaymentProofStatus(inst.proofId, 'Recusado');
      toast(`Comprovante da parcela ${inst.n} recusado. Ela voltou para Pendente.`);
      reopen();
    });
    row.querySelector('[data-se-ipay]')?.addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      let pr; try { pr = await uploadProofFile(f, { scope: 'eventos' }); } catch (err) { toast(err.message); return; }
      approveInst(inst, pr);
    });
  });
}
