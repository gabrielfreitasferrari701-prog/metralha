import {commitLocal} from './local-commit.js';
/* Viagens no site público: lista, página da viagem (pacotes com vagas, programação, documentos), inscrição em
   4 passos (pacote → dados → documentos → pagamento simulado com parcelas) e "Minhas inscrições" com status,
   reenvio de documento recusado, próxima parcela, assento, quarto e QR de embarque. */
import { esc, fmtBRL, renderQrSvg } from './store.js';
import { compressImage, readFileAsDataUrl, sum } from './ui.js';
import { emk } from './site-content.js';
import { tripStatus, tripDateLabel, salesOpen, pkgLeft, pkgPrice, addonPrice, buildRegistration, addPayment, logReg, regPaid, regDue, regTotal, pkgOf, docStatus, SHIRT_SIZES } from './trips-core.js';
import { memberStatus, findMemberByCard, postTx } from './members-core.js';

const richText = (s) => esc(s || '').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>');
const MY_KEY = 'metralha_my_trip_regs';
export const myTripRegs = () => { try { return JSON.parse(localStorage.getItem(MY_KEY) || '[]'); } catch { return []; } };
const saveMine = (l) => localStorage.setItem(MY_KEY, JSON.stringify(l.slice(0, 50)));
const fmtD = (iso) => iso ? iso.slice(0, 10).split('-').reverse().join('/') : '';
const STATUS_TXT = { Confirmada: ['✓ Inscrição confirmada', '#047857', '#ecfdf5'], Pendente: ['Aguardando pagamento', '#b45309', '#fffbeb'], 'Lista de espera': ['Na lista de espera', '#1d4ed8', '#eff6ff'], Cancelada: ['Inscrição cancelada', '#b91c1c', '#fef2f2'] };

let view = 'Próximas';
export function getTripFromUrl() { return new URLSearchParams(location.search).get('viagem') || ''; }

function findMine(state) {
  return myTripRegs().map(m => { const t = (state.trips || []).find(x => x.id === m.tripId); const r = t?.registrations?.find(x => x.id === m.regId); return t && r ? { t, r } : null; }).filter(Boolean);
}

export function tripsHtml(state, openId, isSocio) {
  const visible = (state.trips || []).filter(t => t.published !== false);
  const open = openId && visible.find(t => t.id === openId);
  if (open) return tripPageHtml(state, open, isSocio);
  const groups = { Próximas: visible.filter(t => !t.cancelled && tripStatus(t) !== 'Já rolou'), 'Já rolaram': visible.filter(t => tripStatus(t) === 'Já rolou') };
  const mine = findMine(state);
  const list = groups[view] || [];
  return `<section class="sf-section"><div class="sf-container">
    <div class="sf-heading"><div class="sf-eyebrow">VIAGENS &amp; COMPETIÇÕES</div><h2>Bora viajar com a Metralha</h2><p>Intermed, jogos e congressos: escolha o pacote, envie seus documentos e acompanhe tudo por aqui. Sócio paga menos.</p></div>
    <div class="sf-pills">${Object.entries(groups).map(([k, v]) => `<button class="sf-pill ${view === k ? 'active' : ''}" data-trip-view="${k}">${k} (${v.length})</button>`).join('')}${mine.length ? `<button class="sf-pill" data-my-trips>🧳 Minhas inscrições (${mine.length})</button>` : ''}</div>
    ${list.length ? `<div class="sf-grid-3">${list.map(t => { const pk = (t.packages || []).filter(p => p.active !== false); const min = pk.length ? Math.min(...pk.map(p => pkgPrice(p, isSocio))) : 0; const left = sum(pk.filter(p => p.capacity), p => pkgLeft(t, p)); const hasCap = pk.some(p => p.capacity); return `<article class="sf-card sf-ev-card" data-open-trip="${t.id}"${emk('trip', t.id)}><div class="sf-ev-img sf-trip-img ${t.image ? '' : 'ph-stripes'} ${t.image && t.imageFit === 'contain' ? 'img-contain' : ''}" style="${t.image ? `background-image:url('${esc(t.image)}')${t.imagePos && t.imageFit !== 'contain' ? `;background-position:${esc(t.imagePos)}` : ''}` : ''}">${t.image ? '' : `<span class="ph-name">${esc(t.name)}</span>`}<span class="sf-trip-kind">${esc(t.kind || 'Viagem')}</span></div><div class="sf-ev-body"><div class="sf-ev-date">${esc(tripDateLabel(t))}</div><h3>${esc(t.name)}</h3><div class="sf-small">📍 ${esc(t.city || 'Destino a definir')}</div><div class="sf-ev-foot">${view !== 'Próximas' ? '<span class="sf-small">Viagem encerrada</span>' : !salesOpen(t) ? '<span class="sf-small">Inscrições em breve</span>' : `<span>a partir de <strong>${fmtBRL(min)}</strong>${hasCap && left <= 10 ? ` <span class="sf-hot">${left ? `últimas ${left} vagas` : 'esgotado'}</span>` : ''}</span>`}<span class="sf-link">Ver viagem →</span></div></div></article>`; }).join('')}</div>` : `<div class="sf-card" style="text-align:center;padding:40px;">${view === 'Próximas' ? 'Nenhuma viagem com inscrições agora. Fique de olho no @atleticametralha!' : 'Nenhuma viagem passada.'}</div>`}
  </div></section>`;
}

function myRegPanel(t, r) {
  const [txt, color, bg] = STATUS_TXT[r.status] || STATUS_TXT.Pendente;
  const due = regDue(r); const pkg = pkgOf(t, r);
  const bus = t.buses?.find(b => b.id === r.busId); const room = t.rooms?.find(x => x.id === r.roomId);
  const parcela = r.installments > 1 ? Math.min(due, Math.round(r.amount / r.installments * 100) / 100) : due;
  return `<div class="sf-trip-mine" style="border-color:${color};background:${bg};">
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;"><div><span class="sf-trip-badge" style="background:${color};">${txt}</span><h3 style="margin:8px 0 2px;">${esc(r.name)}</h3><div class="sf-small">${esc(pkg?.name || '')} • código <strong>${esc(r.code)}</strong></div></div><div class="sf-qr" style="background:#fff;padding:6px;border-radius:10px;">${renderQrSvg(r.code, 92)}</div></div>
    <div class="sf-trip-progress"><div style="width:${Math.min(100, Math.round(regPaid(r) / (regTotal(r) || 1) * 100))}%"></div></div>
    <div class="sf-small" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;"><span>Pago ${fmtBRL(regPaid(r))} de ${fmtBRL(regTotal(r))}${r.installments > 1 ? ` • ${(r.payments || []).length}/${r.installments} parcelas` : ''}</span>${due > 0 ? `<strong style="color:#b45309;">Falta ${fmtBRL(due)}</strong>` : '<strong style="color:#047857;">Quitado ✓</strong>'}</div>
    ${due > 0 && r.status !== 'Lista de espera' && r.status !== 'Cancelada' ? `<button class="sf-btn sf-btn-primary sf-btn-sm" style="margin-top:10px;" data-pay-next="${t.id}:${r.id}" data-amount="${parcela}">Pagar ${r.installments > 1 ? 'próxima parcela' : 'agora'} (${fmtBRL(parcela)})</button>` : ''}
    <div class="sf-trip-docs">${(t.requiredDocs || []).map(d => { const f = r.docs?.[d.id]; const st = f?.status || 'Faltando'; const c = st === 'Aprovado' ? '#047857' : st === 'Recusado' ? '#b91c1c' : st === 'Em análise' ? '#b45309' : '#64748b'; return `<div class="sf-trip-doc"><div><strong>${esc(d.label)}</strong>${!d.required ? ' <span class="sf-small">(opcional)</span>' : ''}<div class="sf-small" style="color:${c};">${st === 'Aprovado' ? '✓ Aprovado' : st === 'Recusado' ? `✕ Recusado: ${esc(f.reason || '')}` : st === 'Em análise' ? '⏳ Em análise pela diretoria' : 'Não enviado'}</div></div>${st !== 'Aprovado' && r.status !== 'Cancelada' ? `<label class="sf-btn sf-btn-outline sf-btn-sm" style="cursor:pointer;">${f ? 'Reenviar' : 'Enviar'}<input type="file" hidden accept="image/*,application/pdf" data-redoc="${t.id}:${r.id}:${d.id}"/></label>` : ''}</div>`; }).join('')}</div>
    <div class="sf-grid-3" style="margin-top:12px;font-size:13px;">
      <div class="sf-trip-info"><span>Comissão</span><strong>${esc(r.committeeStatus === 'Não enviado' ? 'Ainda não enviado' : r.committeeStatus)}</strong></div>
      <div class="sf-trip-info"><span>Ônibus e assento</span><strong>${pkg?.includesBus ? (bus ? `${esc(bus.name)}${r.seat ? ` • poltrona ${esc(r.seat)}` : ''}` : 'A definir') : 'Sem ônibus'}</strong></div>
    </div>
    ${t.postPurchaseMsg ? `<div class="sf-small" style="margin-top:12px;">📢 ${esc(t.postPurchaseMsg)}</div>` : ''}
  </div>`;
}

function tripPageHtml(state, t, isSocio) {
  const past = tripStatus(t) === 'Já rolou';
  const open = salesOpen(t) && !past;
  const mine = findMine(state).filter(x => x.t.id === t.id);
  const sched = (t.schedule || []).slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const pk = (t.packages || []).filter(p => p.active !== false);
  return `<section class="sf-section"><div class="sf-container">
    <button class="sf-back" data-open-trip="">← Todas as viagens</button>
    <div${emk('trip', t.id)} class="sf-trip-hero ${t.image && t.imageFit === 'contain' ? 'img-contain' : ''}" style="${t.image ? `background-image:linear-gradient(180deg,rgba(21,12,61,.25),rgba(21,12,61,.92)),url('${esc(t.image)}')${t.imagePos && t.imageFit !== 'contain' ? `;background-position:center, ${esc(t.imagePos)}` : ''}` : ''}"><span class="sf-trip-kind">${esc(t.kind || 'Viagem')}</span><h1>${esc(t.name)}</h1><div>${esc(tripDateLabel(t))}${t.city ? ` • 📍 ${esc(t.city)}` : ''}${t.venue ? ` • ${esc(t.venue)}` : ''}</div></div>
    <div class="sf-trip-layout">
      <div>
        ${mine.length ? `<h2 class="sf-trip-h">Minha inscrição</h2>${mine.map(({ r }) => myRegPanel(t, r)).join('')}` : ''}
        <div class="sf-ev-desc" style="margin:18px 0;">${richText(t.description)}</div>
        <div class="sf-grid-2" style="margin-bottom:20px;">
          <div class="sf-trip-info big"><span>🚌 Saída</span><strong>${t.departure?.date ? `${fmtD(t.departure.date)} às ${esc(t.departure.time || '--:--')}` : 'A definir'}</strong><div class="sf-small">${esc(t.departure?.place || '')}</div></div>
          <div class="sf-trip-info big"><span>🏁 Retorno</span><strong>${t.returnTrip?.date ? `${fmtD(t.returnTrip.date)} às ${esc(t.returnTrip.time || '--:--')}` : 'A definir'}</strong><div class="sf-small">${esc(t.returnTrip?.place || '')}</div></div>
        </div>
        ${sched.length ? `<h2 class="sf-trip-h">Programação</h2><div class="sf-timeline">${sched.map(x => `<div class="sf-tl-item"><div class="sf-tl-date">${fmtD(x.date).slice(0, 5)}<small>${esc(x.time || '')}</small></div><div><strong>${esc(x.title)}</strong>${x.place ? `<div class="sf-small">📍 ${esc(x.place)}</div>` : ''}</div></div>`).join('')}</div>` : ''}
        <h2 class="sf-trip-h">Documentos necessários</h2><ul class="sf-perks">${(t.requiredDocs || []).map(d => `<li>${esc(d.label)}${d.required ? '' : ' (opcional)'}</li>`).join('')}</ul>${t.docsDeadline ? `<p class="sf-small">Prazo para enviar: <strong>${fmtD(t.docsDeadline)}</strong>. Você pode enviar agora ou depois, pela sua inscrição.</p>` : ''}
        ${t.refundPolicy ? `<h2 class="sf-trip-h">Cancelamento</h2><p class="sf-small">${esc(t.refundPolicy)}</p>` : ''}
        ${t.organizer ? `<p class="sf-small" style="margin-top:14px;">Organização: <strong>${esc(t.organizer)}</strong></p>` : ''}
      </div>
      <aside class="sf-tk-box sf-trip-aside">
        <h3>Pacotes</h3>
        ${pk.map(p => { const left = pkgLeft(t, p); const full = p.capacity && left === 0; const soc = Number(p.socioPrice) > 0 && Number(p.socioPrice) < Number(p.price); return `<div class="sf-trip-pkg ${full ? 'full' : ''}"><div style="display:flex;justify-content:space-between;gap:8px;"><strong>${esc(p.name)}</strong><span class="sf-tk-price">${isSocio && soc ? `<s>${fmtBRL(p.price)}</s> <strong>${fmtBRL(p.socioPrice)}</strong>` : `<strong>${fmtBRL(p.price)}</strong>`}</span></div><div class="sf-small">${esc(p.desc || '')}</div><div class="sf-trip-tags">${p.includesBus ? '<span>🚌 Ônibus</span>' : ''}${soc && !isSocio ? `<span class="soc">Sócio: ${fmtBRL(p.socioPrice)}</span>` : ''}${t.maxInstallments > 1 ? `<span>até ${t.maxInstallments}x</span>` : ''}${p.capacity ? `<span class="${left <= 5 ? 'hot' : ''}">${full ? 'Esgotado' : `${left} vagas`}</span>` : ''}</div>${open ? `<button class="sf-btn ${full ? 'sf-btn-outline' : 'sf-btn-primary'}" style="width:100%;margin-top:10px;" data-trip-signup="${t.id}:${p.id}">${full ? (t.allowWaitlist !== false ? 'Entrar na lista de espera' : 'Esgotado') : 'Quero esse'}</button>` : ''}</div>`; }).join('')}
        ${!open ? `<div class="sf-small" style="margin-top:10px;">${past ? 'Essa viagem já aconteceu. Valeu, Metralha! 🦁' : t.cancelled ? 'Viagem cancelada.' : t.salesStart ? `Inscrições abrem em ${fmtD(t.salesStart)}.` : 'Inscrições ainda não abriram.'}</div>` : t.salesEnd ? `<div class="sf-small" style="margin-top:10px;">Inscrições até ${fmtD(t.salesEnd)}.</div>` : ''}
        ${(t.addons || []).length ? `<div class="sf-small" style="margin-top:12px;"><strong>Adicionais:</strong> ${t.addons.map(a => `${esc(a.name)} (${fmtBRL(a.price)})`).join(' • ')}</div>` : ''}
      </aside>
    </div>
    ${(t.photos || []).length ? `<div class="sf-heading" style="margin-top:40px;text-align:left;"><div class="sf-eyebrow">📸 ${past ? 'FOTOS DA VIAGEM' : 'EDIÇÕES ANTERIORES'}</div><h2>${past ? 'Como foi' : 'Clima do'} ${esc(t.name)}</h2></div><div class="sf-gallery sf-gallery-src" data-gallery="${esc(JSON.stringify(t.photos))}">${t.photos.map((p, i) => `<button style="background-image:url('${esc(p)}')" data-lb="${i}" aria-label="Foto ${i + 1}"></button>`).join('')}</div>` : ''}
  </div></section>`;
}

function signupModal(api, t, pkgId) {
  const { state, openModal, closeModal, toast, saveState, render, logPublicOrder } = api;
  const mem = api.member?.() || null;
  const d = { packageId: pkgId, addons: [], installments: 1, docs: {}, card: '', socio: api.isSocio(), ...(mem ? { name: mem.name || '', email: mem.email || '', whatsapp: mem.phone || '', cpf: mem.cpf || '', turma: mem.turma || '' } : {}) };
  let step = 1;
  const draw = (root) => {
    const pkg = t.packages.find(p => p.id === d.packageId);
    const total = pkgPrice(pkg, d.socio) + addonPrice(t, d.addons);
    const full = pkg.capacity && pkgLeft(t, pkg) <= 0;
    const steps = ['Pacote', 'Seus dados', 'Documentos', full ? 'Confirmar' : 'Pagamento'];
    const head = `<div class="sf-steps">${steps.map((s, i) => `<div class="sf-step ${i + 1 === step ? 'on' : i + 1 < step ? 'done' : ''}"><span>${i + 1 < step ? '✓' : i + 1}</span>${s}</div>`).join('')}</div>`;
    const totalBar = `<div class="sf-tk-sum" style="margin-top:14px;"><div><span>${esc(pkg.name)}${d.socio && Number(pkg.socioPrice) ? ' (sócio)' : ''}</span><span>${fmtBRL(pkgPrice(pkg, d.socio))}</span></div>${d.addons.map(id => { const a = t.addons.find(x => x.id === id); return `<div class="sf-small"><span>${esc(a.name)}</span><span>${fmtBRL(a.price)}</span></div>`; }).join('')}<div class="sf-tk-total"><span>Total</span><span>${fmtBRL(total)}</span></div></div>`;
    let body = '';
    if (step === 1) body = `<div class="sf-form-group"><label>Pacote</label>${t.packages.filter(p => p.active !== false).map(p => { const l = pkgLeft(t, p); return `<label class="sf-radio-card ${p.id === d.packageId ? 'on' : ''}"><input type="radio" name="pk" value="${p.id}" ${p.id === d.packageId ? 'checked' : ''}/><div style="flex:1;"><strong>${esc(p.name)}</strong><div class="sf-small">${esc(p.desc || '')}${p.capacity ? ` • ${l ? `${l} vagas` : 'lotado: lista de espera'}` : ''}</div></div><strong>${fmtBRL(pkgPrice(p, d.socio))}</strong></label>`; }).join('')}</div>
      ${(t.addons || []).length ? `<div class="sf-form-group"><label>Adicionais</label>${t.addons.map(a => `<label class="sf-radio-card ${d.addons.includes(a.id) ? 'on' : ''}"><input type="checkbox" name="ad" value="${a.id}" ${d.addons.includes(a.id) ? 'checked' : ''}/><span style="flex:1;">${esc(a.name)}</span><strong>+ ${fmtBRL(a.price)}</strong></label>`).join('')}</div>` : ''}
      <div class="sf-form-group"><label>É sócio? Digite o código da carteirinha para o preço de sócio</label><div style="display:flex;gap:8px;"><input class="sf-input" name="card" value="${esc(d.card)}" placeholder="AAAPHK-2026-…"/><button type="button" class="sf-btn sf-btn-outline" id="tsCard">Validar</button></div>${d.socio ? '<div class="sf-small" style="color:#047857;margin-top:4px;">✓ Preço de sócio aplicado</div>' : ''}</div>${totalBar}`;
    if (step === 2) body = `<div class="sf-grid-2"><div class="sf-form-group" style="grid-column:1/-1;"><label>Nome completo *</label><input class="sf-input" name="name" required value="${esc(d.name || '')}"/></div><div class="sf-form-group"><label>CPF *</label><input class="sf-input" name="cpf" required value="${esc(d.cpf || '')}" inputmode="numeric"/></div><div class="sf-form-group"><label>RG</label><input class="sf-input" name="rg" value="${esc(d.rg || '')}"/></div><div class="sf-form-group"><label>Nascimento *</label><input class="sf-input" type="date" name="birth" required value="${esc(d.birth || '')}"/></div><div class="sf-form-group"><label>Turma *</label><input class="sf-input" name="turma" required value="${esc(d.turma || '')}" placeholder="ex.: Turma 64"/></div><div class="sf-form-group"><label>WhatsApp *</label><input class="sf-input" name="whatsapp" required value="${esc(d.whatsapp || '')}" inputmode="tel"/></div><div class="sf-form-group"><label>E-mail *</label><input class="sf-input" type="email" name="email" required value="${esc(d.email || '')}"/></div><div class="sf-form-group"><label>Gênero (para dividir quartos)</label><select class="sf-input" name="gender">${['', 'Feminino', 'Masculino', 'Outro'].map(g => `<option ${d.gender === g ? 'selected' : ''} value="${g}">${g || 'Prefiro não dizer'}</option>`).join('')}</select></div>
      ${t.askShirt !== false ? `<div class="sf-form-group"><label>Camiseta</label><select class="sf-input" name="shirtSize"><option value="">—</option>${SHIRT_SIZES.map(z => `<option ${d.shirtSize === z ? 'selected' : ''}>${z}</option>`).join('')}</select></div>` : ''}
      ${t.askModalities !== false ? `<div class="sf-form-group" style="grid-column:1/-1;"><label>Vai jogar? Quais modalidades</label><input class="sf-input" name="modalities" value="${esc((d.modalities || []).join(', '))}" placeholder="ex.: Futsal, Vôlei (ou só torcida/bateria)"/></div>` : ''}
      ${t.askHealth !== false ? `<div class="sf-form-group"><label>Contato de emergência *</label><input class="sf-input" name="emergencyName" required value="${esc(d.emergencyName || '')}"/></div><div class="sf-form-group"><label>Telefone dele(a) *</label><input class="sf-input" name="emergencyPhone" required value="${esc(d.emergencyPhone || '')}"/></div><div class="sf-form-group" style="grid-column:1/-1;"><label>Alergias, remédios ou algo que a gente precise saber</label><input class="sf-input" name="healthNotes" value="${esc(d.healthNotes || '')}"/></div>` : ''}</div>`;
    if (step === 3) body = `<p class="sf-small" style="margin-bottom:10px;">Envie foto ou PDF. A diretoria confere e você acompanha em “Minhas inscrições”. Se preferir, envie depois${t.docsDeadline ? ` (até ${fmtD(t.docsDeadline)})` : ''}.</p>${(t.requiredDocs || []).map(doc => `<div class="sf-trip-doc"><div><strong>${esc(doc.label)}</strong>${doc.required ? '' : ' <span class="sf-small">(opcional)</span>'}<div class="sf-small">${d.docs[doc.id] ? `✓ ${esc(d.docs[doc.id].name)}` : 'Nenhum arquivo'}</div></div><label class="sf-btn sf-btn-outline sf-btn-sm" style="cursor:pointer;">${d.docs[doc.id] ? 'Trocar' : 'Escolher'}<input type="file" hidden accept="image/*,application/pdf" data-doc="${doc.id}"/></label></div>`).join('')}`;
    if (step === 4) body = full ? `<p>O pacote <strong>${esc(pkg.name)}</strong> está lotado. Você entra na <strong>lista de espera</strong> sem pagar nada agora: se abrir vaga, a gente te chama no WhatsApp.</p>${totalBar}` : `${totalBar}
      ${t.maxInstallments > 1 ? `<div class="sf-form-group" style="margin-top:12px;"><label>Parcelas</label><select class="sf-input" name="inst">${Array.from({ length: t.maxInstallments }, (_, i) => `<option value="${i + 1}" ${d.installments === i + 1 ? 'selected' : ''}>${i + 1}x de ${fmtBRL(total / (i + 1))}${i ? ' (a 1ª agora, as outras pela sua inscrição)' : ' à vista'}</option>`).join('')}</select></div>` : ''}
      <div class="sf-form-group"><label>Forma de pagamento</label><div style="display:flex;gap:8px;"><label class="sf-radio-card on" style="flex:1;"><input type="radio" name="pay" value="Pix" checked/> Pix</label><label class="sf-radio-card" style="flex:1;"><input type="radio" name="pay" value="Cartão"/> Cartão</label></div></div>
      <p class="sf-small">Pagamento de demonstração (PagBank simulado). Valor agora: <strong>${fmtBRL(Math.round(total / d.installments * 100) / 100)}</strong>.</p>
      <label class="sf-small" style="display:flex;gap:8px;align-items:flex-start;"><input type="checkbox" name="agree" required/> Li e aceito a política de cancelamento${t.refundPolicy ? `: ${esc(t.refundPolicy)}` : ''}</label>`;
    root.innerHTML = `<form id="tsForm">${head}${body}<div style="display:flex;justify-content:space-between;gap:8px;margin-top:16px;">${step > 1 ? '<button type="button" class="sf-btn sf-btn-outline" id="tsBack">Voltar</button>' : '<span></span>'}<button class="sf-btn sf-btn-primary">${step < 4 ? 'Continuar' : full ? 'Entrar na lista de espera' : 'Pagar e confirmar'}</button></div></form>`;
    const f = root.querySelector('#tsForm');
    f.querySelectorAll('input[name=pk]').forEach(i => i.addEventListener('change', () => { d.packageId = i.value; draw(root); }));
    f.querySelectorAll('input[name=ad]').forEach(i => i.addEventListener('change', () => { d.addons = [...f.querySelectorAll('input[name=ad]:checked')].map(x => x.value); draw(root); }));
    f.querySelector('select[name=inst]')?.addEventListener('change', (e) => { d.installments = Number(e.target.value); draw(root); });
    f.querySelectorAll('input[name=pay]').forEach(i => i.addEventListener('change', () => f.querySelectorAll('input[name=pay]').forEach(x => x.closest('label').classList.toggle('on', x.checked))));
    f.querySelector('#tsCard')?.addEventListener('click', () => { d.card = f.querySelector('[name=card]').value.trim(); const m = findMemberByCard(state, d.card); if (m && memberStatus(m) === 'Ativo') { d.socio = true; d.name = d.name || m.name; d.email = d.email || m.email; d.whatsapp = d.whatsapp || m.phone || ''; d.turma = d.turma || m.turma || ''; toast(`Olá, ${m.name.split(' ')[0]}! Preço de sócio aplicado.`); } else toast(m ? `Carteirinha ${memberStatus(m).toLowerCase()}.` : 'Carteirinha não encontrada.', 'error'); draw(root); });
    f.querySelectorAll('[data-doc]').forEach(inp => inp.addEventListener('change', async () => { const file = inp.files[0]; if (!file) return; if (file.size > 8 * 1048576) return toast('Arquivo muito grande (máx. 8 MB).', 'error'); const data = file.type.startsWith('image/') ? await compressImage(file, 1400, 0.8) : await readFileAsDataUrl(file); d.docs[inp.dataset.doc] = { name: file.name, data, status: 'Em análise', at: new Date().toISOString() }; draw(root); }));
    f.querySelector('#tsBack')?.addEventListener('click', () => { if (step === 2) Object.assign(d, readData(f)); step--; draw(root); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (step === 2) { Object.assign(d, readData(f)); if (String(d.cpf).replace(/\D/g, '').length !== 11) return toast('CPF precisa ter 11 números.', 'error'); if ((t.registrations || []).some(r => r.status !== 'Cancelada' && String(r.cpf).replace(/\D/g, '') === String(d.cpf).replace(/\D/g, ''))) return toast('Já existe uma inscrição com esse CPF nesta viagem. Veja em “Minhas inscrições” ou fale com a diretoria.', 'error'); }
      if (step === 3 && (t.requiredDocs || []).some(doc => doc.required && !d.docs[doc.id]) && !f.dataset.warned) { f.dataset.warned = '1'; return toast('Faltam documentos obrigatórios. Clique em Continuar de novo para enviar depois.', 'error'); }
      if (step < 4) { step++; return draw(root); }
      const pay = f.querySelector('input[name=pay]:checked')?.value || 'Pix';
      let r; try {if(!salesOpen(t)) throw new Error('Inscrições fechadas.'); r = buildRegistration(t, { ...d, card: undefined }, { isSocio: d.socio, channel: 'Site' });}catch(err){return toast(err.message,'error');}
      delete r.card; delete r.socio; r.socio = !!d.socio;
      logReg(r, r.status === 'Lista de espera' ? 'Entrou na lista de espera pelo site' : 'Inscrição feita pelo site');
      try{commitLocal(state,()=>saveState(state),()=>{if (r.status !== 'Lista de espera') {
        const now = Math.round(r.amount / r.installments * 100) / 100;
        if(now>0) addPayment(r, { amount: now, method: pay, note: r.installments > 1 ? `Parcela 1/${r.installments}` : '' });
        if (r.installments > 1) r.status = 'Pendente';
        logReg(r, `Pagamento de ${fmtBRL(now)} via ${pay} (simulado)`);
        const acc = state.storeConfig?.receivingAccountId || state.accounts?.[0]?.id; if (acc) postTx(state, { desc: `Viagem ${t.name} — ${r.name}`, category: 'Viagens', accountId: acc, amount: now, kind: 'in', origin: `trip:${t.id}` });
      }
      t.registrations.push(r);});}catch(err){return toast(err.message,'error');}
      if(r.status!=='Lista de espera')try{logPublicOrder?.({id:r.id,buyer:r.name,whatsapp:r.whatsapp,items:t.name,total:regPaid(r),payment:pay,status:'Aprovado'});}catch{}
      try{const mine=myTripRegs();mine.unshift({tripId:t.id,regId:r.id,code:r.code});saveMine(mine);}catch{toast('Inscrição salva. Anote o código: '+r.code);}
      closeModal(); render();
      openModal(r.status === 'Lista de espera' ? 'Você está na lista de espera' : 'Inscrição feita! 🎉', `<div style="text-align:center;"><div style="display:inline-block;background:#fff;padding:8px;border-radius:12px;">${renderQrSvg(r.code, 140)}</div><h3 style="margin:10px 0 4px;">${esc(r.code)}</h3><p class="sf-small">${r.status === 'Lista de espera' ? 'Se abrir vaga, a diretoria te chama no WhatsApp.' : regDue(r) > 0 ? `Falta ${fmtBRL(regDue(r))}: pague as próximas parcelas pela sua inscrição.` : 'Pagamento aprovado.'} ${docStatus(t, r) === 'Faltando' ? 'Não esqueça de enviar os documentos que faltam.' : ''}</p><p class="sf-small">${esc(t.postPurchaseMsg || '')}</p><button class="sf-btn sf-btn-primary" id="tsDone">Ver minha inscrição</button></div>`, (m) => m.querySelector('#tsDone').addEventListener('click', () => { closeModal(); api.setOpenTrip(t.id); }));
    });
  };
  openModal(`Inscrição — ${t.name}`, '<div id="tsRoot"></div>', (m) => draw(m.querySelector('#tsRoot')));
}
function readData(f) {
  const fd = new FormData(f); const o = {};
  ['name', 'cpf', 'rg', 'birth', 'turma', 'whatsapp', 'email', 'gender', 'shirtSize', 'emergencyName', 'emergencyPhone', 'healthNotes'].forEach(k => { if (fd.has(k)) o[k] = String(fd.get(k)).trim(); });
  if (fd.has('modalities')) o.modalities = String(fd.get('modalities')).split(',').map(x => x.trim()).filter(Boolean);
  return o;
}

export function bindTrips(main, api) {
  const { state, openModal, closeModal, toast, saveState, render } = api;
  main.querySelectorAll('[data-trip-view]').forEach(b => b.addEventListener('click', () => { view = b.dataset.tripView; render(); }));
  main.querySelectorAll('[data-open-trip]').forEach(b => b.addEventListener('click', () => { api.setOpenTrip(b.dataset.openTrip); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  main.querySelectorAll('[data-trip-signup]').forEach(b => b.addEventListener('click', () => { const [tid, pid] = b.dataset.tripSignup.split(':'); const t = state.trips.find(x => x.id === tid); if (!t) return; const p = t.packages.find(x => x.id === pid); if (p.capacity && pkgLeft(t, p) <= 0 && t.allowWaitlist === false) return toast('Esgotado.', 'error'); signupModal(api, t, pid); }));
  main.querySelector('[data-my-trips]')?.addEventListener('click', () => {
    const mine = findMine(state);
    openModal('Minhas inscrições', mine.map(({ t, r }) => `<div style="margin-bottom:14px;"><div class="sf-eyebrow">${esc(tripDateLabel(t))}</div><strong>${esc(t.name)}</strong>${myRegPanel(t, r)}</div>`).join('') + '<p class="sf-small">As inscrições ficam salvas neste aparelho.</p>', (m) => bindMine(m, api));
  });
  bindMine(main, api);
}
function bindMine(root, api) {
  const { state, toast, saveState, render, openModal, closeModal } = api;
  root.querySelectorAll('[data-redoc]').forEach(inp => inp.addEventListener('change', async () => {
    const [tid, rid, did] = inp.dataset.redoc.split(':'); const t = state.trips.find(x => x.id === tid); const r = t?.registrations.find(x => x.id === rid); const file = inp.files[0]; if (!r || !file) return;
    const data = file.type.startsWith('image/') ? await compressImage(file, 1400, 0.8) : await readFileAsDataUrl(file);
    try{commitLocal(state,()=>saveState(state),()=>{r.docs = r.docs || {}; r.docs[did] = { name: file.name, data, status: 'Em análise', at: new Date().toISOString() }; logReg(r, `Documento enviado pelo site: ${file.name}`);
    });}catch(err){return toast(err.message,'error');} toast('Documento enviado! A diretoria vai conferir.'); closeModal?.(); render();
  }));
  root.querySelectorAll('[data-pay-next]').forEach(b => b.addEventListener('click', () => {
    const [tid, rid] = b.dataset.payNext.split(':'); const t = state.trips.find(x => x.id === tid); const r = t?.registrations.find(x => x.id === rid); const v = Number(b.dataset.amount);
    openModal('Pagar parcela', `<p>Valor: <strong>${fmtBRL(v)}</strong></p><div style="display:flex;gap:8px;"><button class="sf-btn sf-btn-primary" data-m="Pix" style="flex:1;">Pagar com Pix</button><button class="sf-btn sf-btn-outline" data-m="Cartão" style="flex:1;">Cartão</button></div><p class="sf-small" style="margin-top:8px;">Pagamento de demonstração (PagBank simulado).</p>`, (m) => m.querySelectorAll('[data-m]').forEach(x => x.addEventListener('click', () => {
      const n = (r.payments || []).length + 1; try{commitLocal(state,()=>saveState(state),()=>{addPayment(r, { amount: v, method: x.dataset.m, note: r.installments > 1 ? `Parcela ${n}/${r.installments}` : '' }); logReg(r, `Pagamento de ${fmtBRL(v)} via ${x.dataset.m} (simulado)`);
      const acc = state.storeConfig?.receivingAccountId || state.accounts?.[0]?.id; if (acc) postTx(state, { desc: `Viagem ${t.name} — ${r.name}`, category: 'Viagens', accountId: acc, amount: v, kind: 'in', origin: `trip:${t.id}` });
      });}catch(err){return toast(err.message,'error');} closeModal(); toast(regDue(r) <= 0 ? 'Quitado! Inscrição confirmada ✓' : 'Parcela paga!'); render();
    })));
  }));
}
