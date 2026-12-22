import {renderSportOps} from './views-diretoria.js';
import {renderSportCosts} from './views-esportes-custos.js';
import { normalizeCpf, normalizeName } from './restitution-core.js';
import { formatCpf } from './trips-core.js';
/* Esportes: times, modalidades, atletas em vários times, treinos fixos e avulsos, chamada, frequência e inscrições. */
import { esc } from './store.js';
import { scheduleLabel } from './migrate.js';
import { BATERIA } from './content.js';
const NAIPES = BATERIA.instruments.map(i => i.name);
import { uid, todayIso, fmtDate, WEEKDAYS, WEEKDAYS_LONG, kpi, badge, toggleRow, emptyState, filterChips, waLink, downloadCsvRows, printDocument, pct, compressImage, confirmDialog, parseDate, openDrawer, closeDrawer, photoManagerHtml, bindPhotoManager } from './ui.js';

let activeTeamId = null;
export function setActiveTeam(id) { activeTeamId = id; }
let teamTab = 'atletas';
let athleteFilter = 'todos';
let athleteSearch = '';
let reportFrom = '';
let reportTo = '';

const teamAthletes = (state, team) => (state.athletes || []).filter(a => a.teamIds.includes(team.id));
const pastTrainings = (team) => (team.trainings || []).filter(t => !t.cancelled && t.date <= todayIso() && t.attendanceRecorded !== false);
function athleteFreq(team, athleteId, from = '', to = '') {
  const tr = pastTrainings(team).filter(t => (!from || t.date >= from) && (!to || t.date <= to));
  const present = tr.filter(t => (t.presentIds || []).includes(athleteId)).length;
  return { total: tr.length, present, pct: pct(present, tr.length) };
}
function teamFreq(state, team) {
  const ath = teamAthletes(state, team);
  if (!ath.length || !pastTrainings(team).length) return null;
  return Math.round(ath.reduce((s, a) => s + athleteFreq(team, a.id).pct, 0) / ath.length);
}
/* Próximas ocorrências dos horários fixos (datas reais). */
function upcomingSlots(team, count = 6) {
  const out = []; const d = new Date(); d.setHours(12, 0, 0, 0);
  for (let i = 0; i < 28 && out.length < count; i++) {
    const day = new Date(d); day.setDate(d.getDate() + i);
    for (const s of team.schedule || []) if (s.weekday === day.getDay()) {
      const date = day.toISOString().slice(0, 10);
      out.push({ date, start: s.start, end: s.end, existing: (team.trainings || []).find(t => t.date === date && t.start === s.start) });
    }
  }
  return out;
}

function subnav(active, pending) {
  const items = [['times', 'Times'], ['atletas', 'Atletas'], ['calendario', 'Calendário semanal'], ['operacao','Competições e materiais'], ['custos', 'Custos e Materiais'], ['solicitacoes', `Solicitações${pending ? ` (${pending})` : ''}`]];
  return `<nav class="trip-subnav spc-subnav" aria-label="Esportes">${items.map(([id, l]) => `<button class="trip-tab ${active === id ? 'active' : ''}" data-subtab="${id}">${l}</button>`).join('')}</nav>`;
}

export function renderEsportes(ctx) {
  const { state, navigate } = ctx;
  let subtab = ctx.subtab || 'times';
  if (subtab === 'painel') subtab = 'times';
  const pending = (state.sportRequests || []).filter(r => r.status === 'Pendente').length;
  if (activeTeamId && subtab === 'times') {
    const team = state.sports.find(s => s.id === activeTeamId);
    if (team) return renderTeam(ctx, team);
    activeTeamId = null;
  }
  const view = subtab === 'custos' ? renderSportCosts(ctx) : subtab === 'operacao' ? renderSportOps(ctx) : subtab === 'atletas' ? renderAthletes(ctx) : subtab === 'calendario' ? renderCalendar(ctx) : subtab === 'solicitacoes' ? renderRequests(ctx) : renderTeams(ctx);
  return {
    html: `<div class="trip-header spc-header"><div><h1>Esportes</h1><p>${state.sports.length} times e modalidades • ${(state.athletes || []).length} atletas</p></div><div class="trip-actions"><button class="btn btn-secondary btn-sm" id="btnNewTeam">+ Novo time</button></div></div>${subnav(subtab, pending)}${view.html}`,
    bind(root) {
      root.querySelectorAll('[data-subtab]').forEach(b => b.addEventListener('click', () => { activeTeamId = null; navigate('esportes', b.dataset.subtab); }));
      root.querySelector('#btnNewTeam')?.addEventListener('click', () => openTeamModal(ctx));
      view.bind(root);
    }
  };
}

/* ---------- Times ---------- */
function renderTeams(ctx) {
  const { state, persist, toast, rerender } = ctx;
  const modalities = [...new Set(state.sports.map(s => s.modality))];
  const totalPast = state.sports.reduce((s, t) => s + pastTrainings(t).length, 0);
  return {
    html: `<div class="grid-4" style="margin-bottom:18px;">${kpi('Times', state.sports.length, `${modalities.length} modalidades`)}${kpi('Atletas', (state.athletes || []).length, 'em pelo menos um time')}${kpi('Treinos registrados', totalPast, 'com chamada feita')}${kpi('Inscrições abertas', state.sports.filter(s => s.publicSignup && s.published).length, 'no site público')}</div>
    <div class="grid-3">${state.sports.map(s => { const f = teamFreq(state, s); const n = teamAthletes(state, s).length; return `<div class="card team-card">
      <div class="team-thumb ${s.image ? '' : 'ph-stripes'}" style="${s.image ? `background-image:url('${esc(s.image)}')` : ''}">${s.image ? '' : `<span class="ph-name">${esc(s.name)}</span>`}</div>
      <div class="card-header" style="margin-bottom:6px;"><div style="display:flex;gap:10px;align-items:center;"><span class="team-icon">${s.icon || '🏅'}</span><div><strong>${esc(s.name)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(s.modality)} • ${esc(s.kind || 'Misto')}</div></div></div>${s.published ? badge('No site', 'success') : badge('Oculto', 'neutral')}</div>
      <div class="text-muted" style="font-size:12.5px;margin:6px 0;">🕒 ${esc(scheduleLabel(s.schedule))}</div>
      <div class="text-dim" style="font-size:12px;margin-bottom:10px;">${n} atleta${n === 1 ? '' : 's'}${s.coach ? ` • Técnico(a): ${esc(s.coach)}` : ''}${f !== null ? ` • Frequência média ${f}%` : ''}</div>
      <div class="att-card-actions"><button class="btn btn-primary btn-xs" data-roll-today="${s.id}">Fazer chamada</button><button class="btn btn-secondary btn-xs" data-open-team="${s.id}">Abrir</button><button class="btn btn-secondary btn-xs" data-edit-team="${s.id}">Editar</button><button class="btn btn-danger btn-xs" data-del-team="${s.id}">Apagar</button></div>
    </div>`; }).join('')}</div>`,
    bind(root) {
      root.querySelectorAll('[data-roll-today]').forEach(b => b.addEventListener('click', () => rollToday(ctx, state.sports.find(x => x.id === b.dataset.rollToday))));
      root.querySelectorAll('[data-open-team]').forEach(b => b.addEventListener('click', () => { activeTeamId = b.dataset.openTeam; teamTab = 'atletas'; rerender(); }));
      root.querySelectorAll('[data-edit-team]').forEach(b => b.addEventListener('click', () => openTeamModal(ctx, state.sports.find(x => x.id === b.dataset.editTeam))));
      root.querySelectorAll('[data-del-team]').forEach(b => b.addEventListener('click', () => {
        const t = state.sports.find(x => x.id === b.dataset.delTeam);
        confirmDialog(ctx.openModal, ctx.closeModal, 'Apagar time', `Apagar "${t.name}"? Os atletas continuam cadastrados nos outros times.`, () => {
          state.sports = state.sports.filter(x => x.id !== t.id);
          (state.athletes || []).forEach(a => { a.teamIds = a.teamIds.filter(id => id !== t.id); });
          if(persist()===false)return; toast('Time apagado.'); rerender();
        }, 'Apagar');
      }));
    }
  };
}

function scheduleRows(schedule) {
  return schedule.map((s, i) => `<div class="sched-row" data-i="${i}"><select class="select" name="wd${i}">${WEEKDAYS_LONG.map((w, wi) => `<option value="${wi}" ${wi === s.weekday ? 'selected' : ''}>${w}</option>`).join('')}</select><input class="input" type="time" name="st${i}" value="${esc(s.start)}"/><input class="input" type="time" name="en${i}" value="${esc(s.end || '')}"/><button type="button" class="icon-btn" data-del-sched="${i}">✕</button></div>`).join('');
}

function openTeamModal(ctx, team = null) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const modalities = [...new Set(state.sports.map(s => s.modality))].sort();
  const draft = { schedule: (team?.schedule || []).map(s => ({ ...s })), image: team?.image || '' };
  const body = () => `<form id="teamForm">
    <div class="grid-2"><div class="form-group"><label class="form-label">Nome do time *</label><input class="input" name="name" required value="${esc(team?.name || '')}" placeholder="Ex.: Futsal Masculino"/></div>
    <div class="form-group"><label class="form-label">Modalidade</label><select class="select" name="modality">${modalities.map(m => `<option ${m === team?.modality ? 'selected' : ''}>${esc(m)}</option>`).join('')}<option value="__new">+ Criar nova modalidade…</option></select><input class="input hidden" name="newModality" placeholder="Nome da nova modalidade" style="margin-top:6px;"/></div></div>
    <div class="grid-3"><div class="form-group"><label class="form-label">Ícone</label><input class="input" name="icon" maxlength="4" value="${esc(team?.icon || '🏅')}"/></div><div class="form-group"><label class="form-label">Categoria</label><select class="select" name="kind">${['Misto', 'Masculino', 'Feminino', 'Cultura'].map(k => `<option ${k === (team?.kind || 'Misto') ? 'selected' : ''}>${k}</option>`).join('')}</select></div><div class="form-group"><label class="form-label">Técnico(a)</label><input class="input" name="coach" value="${esc(team?.coach || '')}" placeholder="Opcional"/></div></div>
    <div class="form-group"><label class="form-label">Local dos treinos</label><input class="input" name="location" value="${esc(team?.location || 'UFMT Cuiabá')}"/></div>
    <div class="form-group"><div style="display:flex;justify-content:space-between;align-items:center;"><label class="form-label">Treinos fixos semanais</label><button type="button" class="btn btn-ghost btn-xs" id="addSched">+ Horário</button></div><div id="schedBox">${scheduleRows(draft.schedule) || '<div class="text-dim" style="font-size:12px;">Sem horário fixo.</div>'}</div></div>
    <div class="form-group"><label class="form-label">Descrição (aparece no site)</label><textarea class="textarea" name="description" rows="4">${esc(team?.description || '')}</textarea></div>
    <div class="form-group"><label class="form-label">Diretores da modalidade (um por linha)</label><textarea class="textarea" name="directors" rows="3">${esc((team?.directors || []).join('\n'))}</textarea></div>
    <div class="form-group"><label class="form-label">Foto de capa</label><div style="display:flex;gap:10px;align-items:center;">${draft.image ? `<img src="${esc(draft.image)}" style="width:72px;height:48px;object-fit:cover;border-radius:8px;"/>` : ''}<input type="file" accept="image/*" id="teamImg" class="input"/></div></div>
    ${toggleRow('published', 'Mostrar no site público', 'Aparece na aba Esportes da loja.', team ? team.published : true)}
    ${toggleRow('publicSignup', 'Aceitar inscrições pelo site', 'Qualquer aluno pode pedir para entrar; você aprova em Solicitações.', team ? team.publicSignup : true)}
    ${toggleRow('requireAttestation', 'Exigir atestado médico na inscrição', 'O aluno anexa o atestado ao pedir a vaga.', team ? team.requireAttestation : true)}
    <div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button type="submit" class="btn btn-primary">${team ? 'Salvar' : 'Criar time'}</button></div></form>`;
  openModal(team ? `Editar ${esc(team.name)}` : 'Novo time', body(), (m) => {
    const form = m.querySelector('#teamForm');
    const readSched = () => { draft.schedule = [...m.querySelectorAll('.sched-row')].map(r => { const i = r.dataset.i; return { weekday: +form[`wd${i}`].value, start: form[`st${i}`].value, end: form[`en${i}`].value }; }); };
    const redrawSched = () => { m.querySelector('#schedBox').innerHTML = scheduleRows(draft.schedule) || '<div class="text-dim" style="font-size:12px;">Sem horário fixo.</div>'; bindDel(); };
    const bindDel = () => m.querySelectorAll('[data-del-sched]').forEach(b => b.addEventListener('click', () => { readSched(); draft.schedule.splice(+b.dataset.delSched, 1); redrawSched(); }));
    bindDel();
    m.querySelector('#addSched').addEventListener('click', () => { readSched(); draft.schedule.push({ weekday: 1, start: '19:00', end: '21:00' }); redrawSched(); });
    form.modality.addEventListener('change', () => form.newModality.classList.toggle('hidden', form.modality.value !== '__new'));
    m.querySelector('#teamImg').addEventListener('change', async (e) => { if (e.target.files[0]) draft.image = await compressImage(e.target.files[0], 1000); });
    form.addEventListener('submit', (e) => {
      e.preventDefault(); readSched();
      const fd = new FormData(form);
      const modality = fd.get('modality') === '__new' ? (fd.get('newModality') || fd.get('name')).trim() : fd.get('modality');
      const data = { name: fd.get('name').trim(), modality, icon: fd.get('icon') || '🏅', kind: fd.get('kind'), coach: fd.get('coach').trim(), location: fd.get('location'), schedule: draft.schedule.filter(s => s.start), description: fd.get('description'), directors: fd.get('directors').split('\n').map(x => x.trim()).filter(Boolean), image: draft.image, published: !!fd.get('published'), publicSignup: !!fd.get('publicSignup'), requireAttestation: !!fd.get('requireAttestation') };
      if (team) Object.assign(team, data);
      else state.sports.push({ id: uid('sp'), slug: '', instagram: 'atleticametralha', trainings: [], ...data });
      if(persist()===false)return; closeModal(); toast(team ? 'Time atualizado!' : 'Time criado!'); rerender();
    });
  }, true);
}

/* ---------- Detalhe do time ---------- */
function renderTeam(ctx, team) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const ath = teamAthletes(state, team);
  const tabs = [['atletas', `Atletas (${ath.length})`], ['treinos', 'Treinos e chamada'], ['planilha', 'Planilha'], ['relatorio', 'Relatório de frequência'], ['fotos', `Fotos (${(team.photos || []).length})`]];
  let body = '';
  const isBat = team.id === 'sp-bateria';
  if (teamTab === 'atletas') {
    body = `${isBat ? naipeBoard(team, ath) : ''}<div class="card"><div class="card-header"><div><div class="card-title">Atletas</div><div class="card-subtitle">Um atleta pode estar em vários times. A frequência é calculada pelas chamadas.</div></div><div style="display:flex;gap:6px;"><button class="btn btn-secondary btn-sm" id="addExisting">Adicionar atleta existente</button><button class="btn btn-primary btn-sm" id="addNew">+ Novo atleta</button></div></div>
    ${ath.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Atleta</th><th>Turma</th><th>Outros times</th><th>Frequência</th><th>Atestado</th><th></th></tr></thead><tbody>${ath.map(a => { const f = athleteFreq(team, a.id); const others = a.teamIds.filter(id => id !== team.id).map(id => state.sports.find(s => s.id === id)?.name).filter(Boolean); return `<tr><td><strong>${esc(a.name)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(a.email || '')}</div></td><td>${esc(a.turma || '—')}${isBat && a.naipe ? `<div style="margin-top:3px;">${badge('🥁 ' + a.naipe, 'accent')}</div>` : ''}</td><td>${others.length ? others.map(o => badge(o, 'neutral')).join(' ') : '<span class="text-dim">—</span>'}</td><td class="tabular">${f.total ? `${f.present}/${f.total} • <strong>${f.pct}%</strong>` : '<span class="text-dim">sem chamadas</span>'}</td><td>${a.attestation ? `<a href="${esc(a.attestation)}" target="_blank" class="text-accent">Ver</a>` : '<span class="text-dim">—</span>'}</td><td style="white-space:nowrap;">${a.phone ? `<a class="btn btn-ghost btn-xs" target="_blank" href="${waLink(a.phone, `Oi ${a.name.split(' ')[0]}! Aqui é da Metralha (${team.name}).`)}">WhatsApp</a>` : ''}<button class="btn btn-ghost btn-xs" data-edit-ath="${a.id}">Editar</button><button class="btn btn-danger btn-xs" data-rm-ath="${a.id}">Tirar do time</button></td></tr>`; }).join('')}</tbody></table></div>` : emptyState('🏃', 'Nenhum atleta ainda', 'Adicione atletas ou aprove inscrições feitas pelo site.')}</div>`;
  } else if (teamTab === 'treinos') {
    const slots = upcomingSlots(team);
    const done = (team.trainings || []).slice().sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
    body = `<div class="grid-2" style="align-items:start;">
      <div class="card"><div class="card-header"><div><div class="card-title">Próximos treinos fixos</div><div class="card-subtitle">${esc(scheduleLabel(team.schedule))}</div></div></div>
        ${slots.length ? `<div class="stack-16">${slots.map(s => `<div class="product-item" style="justify-content:space-between;"><div><strong>${WEEKDAYS[parseDate(s.date).getDay()]} ${fmtDate(s.date)}</strong><div class="text-dim" style="font-size:12px;">${esc(s.start)}${s.end ? '–' + esc(s.end) : ''} • ${esc(team.location || '')}</div></div>${s.existing ? `<button class="btn btn-secondary btn-xs" data-roll="${s.existing.id}">Chamada (${(s.existing.presentIds || []).length})</button>` : `<button class="btn btn-primary btn-xs" data-roll-slot="${s.date}|${s.start}|${s.end}">Fazer chamada</button>`}</div>`).join('')}</div>` : '<div class="text-dim">Este time não tem horário fixo. Use treinos avulsos.</div>'}
      </div>
      <div class="card"><div class="card-header"><div><div class="card-title">Histórico de treinos (${done.length})</div><div class="card-subtitle">Fixos e avulsos, amistosos e preparatórios</div></div><button class="btn btn-primary btn-sm" id="newAvulso">+ Treino avulso</button></div>
        ${done.length ? `<div class="stack-16">${done.map(t => `<div class="product-item" style="justify-content:space-between;"><div><strong>${fmtDate(t.date)} • ${esc(t.start)}${t.end ? '–' + esc(t.end) : ''}</strong> ${badge(t.kind || 'Fixo', t.kind === 'Avulso' ? 'warning' : 'accent')}${t.cancelled ? ' ' + badge('Cancelado', 'danger') : ''}<div class="text-dim" style="font-size:12px;">${esc(t.location || '')}${t.notes ? ' — ' + esc(t.notes) : ''} • ${(t.presentIds || []).length}/${ath.length} presentes</div></div><div style="display:flex;gap:4px;"><button class="btn btn-secondary btn-xs" data-roll="${t.id}">Chamada</button><button class="btn btn-ghost btn-xs" data-del-tr="${t.id}">✕</button></div></div>`).join('')}</div>` : '<div class="text-dim">Nenhuma chamada feita ainda.</div>'}
      </div></div>`;
  } else if (teamTab === 'planilha') {
    body = sheetHtml(team, ath);
  } else if (teamTab === 'fotos') {
    body = photoManagerHtml(team.photos || [], { cover: team.image || '-', title: '📸 Fotos do time', hint: 'Aparecem na página da modalidade no site. Use ⇤ para trazer uma foto para o começo e ★ para virar a capa do card.' });
  } else {
    const rows = ath.map(a => ({ a, f: athleteFreq(team, a.id, reportFrom, reportTo) })).sort((x, y) => y.f.pct - x.f.pct);
    body = `<div class="card"><div class="card-header"><div><div class="card-title">Relatório de frequência</div><div class="card-subtitle">Presenças nas chamadas de ${esc(team.name)}</div></div><div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;"><input type="date" class="input" id="repFrom" value="${reportFrom}" style="width:150px;"/><span class="text-dim">até</span><input type="date" class="input" id="repTo" value="${reportTo}" style="width:150px;"/><button class="btn btn-secondary btn-sm" id="repCsv">CSV</button><button class="btn btn-secondary btn-sm" id="repPdf">PDF</button></div></div>
    ${rows.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Atleta</th><th>Treinos</th><th>Presenças</th><th>Faltas</th><th style="width:30%;">Frequência</th></tr></thead><tbody>${rows.map(({ a, f }, i) => `<tr><td>${i + 1}</td><td><strong>${esc(a.name)}</strong></td><td class="tabular">${f.total}</td><td class="tabular">${f.present}</td><td class="tabular">${f.total - f.present}</td><td><div style="display:flex;align-items:center;gap:8px;"><div class="progress-bar" style="flex:1;"><div class="progress-fill ${f.pct >= 75 ? 'green' : ''}" style="width:${f.pct}%"></div></div><strong class="tabular">${f.pct}%</strong></div></td></tr>`).join('')}</tbody></table></div>` : emptyState('📋', 'Sem atletas', 'Adicione atletas e faça chamadas para ver o relatório.')}</div>`;
  }
  return {
    html: `<div class="page-hero" ${team.image ? `style="background-image:linear-gradient(90deg,rgba(8,10,14,.92),rgba(8,10,14,.45)),url('${esc(team.image)}');background-size:cover;background-position:center;"` : ''}><div><h1>${team.icon || ''} ${esc(team.name)}</h1><p>${esc(scheduleLabel(team.schedule))} • ${ath.length} atletas${team.coach ? ' • Técnico(a): ' + esc(team.coach) : ''}</p></div><div class="hero-actions"><button class="btn btn-glass" id="backTeams">← Todos os times</button><button class="btn btn-white" id="editTeam">Editar time</button></div></div>
    <div class="subtabs">${tabs.map(([id, l]) => `<button class="subtab-btn ${teamTab === id ? 'active' : ''}" data-ttab="${id}">${l}</button>`).join('')}</div>${body}`,
    bind(root) {
      if (teamTab === 'planilha') bindSheet(root, ctx, team, ath);
      root.querySelector('#backTeams').addEventListener('click', () => { activeTeamId = null; rerender(); });
      root.querySelector('#editTeam').addEventListener('click', () => openTeamModal(ctx, team));
      root.querySelectorAll('[data-ttab]').forEach(b => b.addEventListener('click', () => { teamTab = b.dataset.ttab; rerender(); }));
      if (teamTab === 'fotos') { team.photos = team.photos || []; bindPhotoManager(root, team.photos, () => { if(persist()===false)return; toast('Fotos do time atualizadas.'); rerender(); }, { toast, onCover: (u) => { team.image = u; } }); }
      root.querySelector('#addNew')?.addEventListener('click', () => openAthleteModal(ctx, null, team));
      root.querySelector('#addExisting')?.addEventListener('click', () => {
        const others = (state.athletes || []).filter(a => !a.teamIds.includes(team.id));
        openModal('Adicionar atleta existente', others.length ? `<input class="input" id="athSearch" placeholder="Buscar pelo nome" style="margin-bottom:10px;"/><div class="stack-16" id="athList" style="max-height:340px;overflow:auto;">${others.map(a => `<label class="product-item" data-name="${esc(a.name.toLowerCase())}" style="cursor:pointer;"><input type="checkbox" value="${a.id}"/> <span><strong>${esc(a.name)}</strong> <span class="text-dim" style="font-size:12px;">${a.teamIds.map(id => state.sports.find(s => s.id === id)?.name).filter(Boolean).join(', ')}</span></span></label>`).join('')}</div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary" id="addSel">Adicionar</button></div>` : '<p class="text-muted">Todos os atletas cadastrados já estão neste time.</p>', (m) => {
          m.querySelector('#athSearch')?.addEventListener('input', (e) => m.querySelectorAll('#athList [data-name]').forEach(l => { l.style.display = l.dataset.name.includes(e.target.value.toLowerCase()) ? '' : 'none'; }));
          m.querySelector('#addSel')?.addEventListener('click', () => { const ids = [...m.querySelectorAll('input[type=checkbox]:checked')].map(c => c.value); ids.forEach(id => state.athletes.find(a => a.id === id).teamIds.push(team.id)); if(persist()===false)return; closeModal(); toast(`${ids.length} atleta(s) adicionados.`); rerender(); });
        });
      });
      root.querySelectorAll('[data-edit-ath]').forEach(b => b.addEventListener('click', () => openAthleteModal(ctx, state.athletes.find(a => a.id === b.dataset.editAth), team)));
      root.querySelectorAll('[data-rm-ath]').forEach(b => b.addEventListener('click', () => { const a = state.athletes.find(x => x.id === b.dataset.rmAth); a.teamIds = a.teamIds.filter(id => id !== team.id); if(persist()===false)return; toast(`${a.name} saiu de ${team.name}.`); rerender(); }));
      root.querySelectorAll('[data-roll-slot]').forEach(b => b.addEventListener('click', () => { const [date, start, end] = b.dataset.rollSlot.split('|'); const t = { id: uid('tr'), date, start, end, location: team.location || '', notes: '', kind: 'Fixo', presentIds: [] }; openRollCall(ctx, team, t, true); }));
      root.querySelectorAll('[data-roll]').forEach(b => b.addEventListener('click', () => openRollCall(ctx, team, team.trainings.find(t => t.id === b.dataset.roll), false)));
      root.querySelectorAll('[data-del-tr]').forEach(b => b.addEventListener('click', () => { team.trainings = team.trainings.filter(t => t.id !== b.dataset.delTr); if(persist()===false)return; toast('Treino removido.'); rerender(); }));
      root.querySelector('#newAvulso')?.addEventListener('click', () => openModal('Novo treino avulso', `<form id="avForm"><div class="grid-3"><div class="form-group"><label class="form-label">Data</label><input class="input" type="date" name="date" required value="${todayIso()}"/></div><div class="form-group"><label class="form-label">Início</label><input class="input" type="time" name="start" required value="19:00"/></div><div class="form-group"><label class="form-label">Fim</label><input class="input" type="time" name="end" value="21:00"/></div></div><div class="form-group"><label class="form-label">Local</label><input class="input" name="location" value="${esc(team.location || '')}"/></div><div class="form-group"><label class="form-label">Observação</label><input class="input" name="notes" placeholder="Ex.: Amistoso, coletivo, preparação Intermed"/></div>${toggleRow('agenda', 'Colocar na agenda da atlética', '', true)}<div class="modal-footer"><button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Criar</button></div></form>`, (m) => {
        m.querySelector('#avForm').addEventListener('submit', (e) => { e.preventDefault(); const fd = new FormData(e.target); const t = { id: uid('tr'), date: fd.get('date'), start: fd.get('start'), end: fd.get('end'), location: fd.get('location'), notes: fd.get('notes'), kind: 'Avulso', presentIds: [], attendanceRecorded:false }; team.trainings.push(t); if (fd.get('agenda')) (state.agenda = state.agenda || []).push({ id: uid('ag'), date: t.date, time: t.start, endTime: t.end, title: `Treino ${team.name}${t.notes ? ' — ' + t.notes : ''}`, category: 'Esportes', location: t.location, visibility: 'Toda a turma' }); if(persist()===false)return; closeModal(); toast('Treino criado!'); rerender(); });
      }));
      root.querySelector('#repFrom')?.addEventListener('change', (e) => { reportFrom = e.target.value; rerender(); });
      root.querySelector('#repTo')?.addEventListener('change', (e) => { reportTo = e.target.value; rerender(); });
      const repRows = () => teamAthletes(state, team).map(a => { const f = athleteFreq(team, a.id, reportFrom, reportTo); return [a.name, a.turma || '', f.total, f.present, f.total - f.present, f.pct + '%']; });
      root.querySelector('#repCsv')?.addEventListener('click', () => downloadCsvRows(`frequencia-${team.name}.csv`, ['Atleta', 'Turma', 'Treinos', 'Presenças', 'Faltas', 'Frequência'], repRows()));
      root.querySelector('#repPdf')?.addEventListener('click', () => printDocument(`Frequência — ${team.name}`, `<p class="muted">${reportFrom || reportTo ? `Período: ${reportFrom ? fmtDate(reportFrom) : 'início'} a ${reportTo ? fmtDate(reportTo) : 'hoje'}` : 'Todo o período'}</p><table><thead><tr><th>Atleta</th><th>Turma</th><th>Treinos</th><th>Presenças</th><th>Faltas</th><th>Frequência</th></tr></thead><tbody>${repRows().map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`));
    }
  };
}

function openRollCall(ctx, team, training, isNew) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const isBat = team.id === 'sp-bateria';
  const ath = teamAthletes(state, team).slice().sort((x, y) => isBat ? ((NAIPES.indexOf(x.naipe) + 99) % 99 - (NAIPES.indexOf(y.naipe) + 99) % 99) || x.name.localeCompare(y.name) : x.name.localeCompare(y.name));
  const present = new Set(training.presentIds || []);
  let lastNaipe = null;
  const naipeHead = (a) => { if (!isBat || a.naipe === lastNaipe) return ''; lastNaipe = a.naipe; return `<div class="roll-group">🥁 ${esc(a.naipe || 'Sem naipe')}</div>`; };
  openModal(`Chamada — ${fmtDate(training.date)} ${esc(training.start)}`, `<input class="input att-search" id="rcSearch" aria-label="Buscar atleta" placeholder="Buscar por nome ou turma"/><button type="button" class="btn btn-ghost btn-xs" id="rcQuick">+ Atleta rápido</button><div class="att-quick hidden" id="rcQuickBox"><input class="input" id="qaName" placeholder="Nome"/><input class="input" id="qaTurma" placeholder="Turma"/><input class="input" id="qaCpf" inputmode="numeric" placeholder="CPF (opcional)"/><button type="button" class="btn btn-secondary btn-sm" id="qaAdd">Adicionar e marcar presente</button></div>` + `<div style="display:flex;justify-content:space-between;margin-bottom:10px;"><span class="text-dim" id="rcCount">${present.size}/${ath.length} presentes</span><div style="display:flex;gap:6px;"><button class="btn btn-ghost btn-xs" id="rcAll">Todos</button><button class="btn btn-ghost btn-xs" id="rcNone">Ninguém</button></div></div><div class="stack-16 att-list" id="rcList">${ath.map(a => `${naipeHead(a)}<label class="product-item roll-item att-item" data-q="${esc(normalizeName(a.name + ' ' + (a.turma || '')))}"><span><strong>${esc(a.name)}</strong> <span class="text-dim" style="font-size:12px;">${esc(a.turma || '')}</span></span><input type="checkbox" value="${a.id}" ${present.has(a.id) ? 'checked' : ''}/></label>`).join('')}</div><div class="form-group" style="margin-top:12px;"><label class="form-label">Observação</label><input class="input" id="rcNotes" value="${esc(training.notes || '')}"/></div>${toggleRow('cancelled', 'Treino cancelado', 'Não conta para a frequência.', !!training.cancelled)}<div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Fechar</button><button class="btn btn-primary" id="rcSave">Salvar chamada</button></div>`, (m) => {
    const boxes = () => [...m.querySelectorAll('input[type=checkbox][value]')];
    const upd = () => { m.querySelector('#rcCount').textContent = `${boxes().filter(b => b.checked).length}/${boxes().length} presentes`; };
    m.querySelector('#rcSearch').addEventListener('input', e => { const q = normalizeName(e.target.value); m.querySelectorAll('.att-item').forEach(l => l.classList.toggle('hidden', !!q && !l.dataset.q.includes(q))); });
    m.querySelector('#rcQuick').addEventListener('click', () => { m.querySelector('#rcQuickBox').classList.toggle('hidden'); m.querySelector('#qaName').focus(); });
    m.querySelector('#qaAdd').addEventListener('click', () => {
      const name = m.querySelector('#qaName').value.trim(), turma = m.querySelector('#qaTurma').value.trim(), raw = m.querySelector('#qaCpf').value.trim(), cpf = normalizeCpf(raw);
      if (!name) return toast('Informe o nome.');
      if (raw && !cpf) return toast('CPF precisa ter 11 dígitos.');
      /* Quem já joga em outra modalidade ganha este time no mesmo cadastro. */
      const same = (state.athletes || []).filter(a => (cpf && normalizeCpf(a.cpf) === cpf) || (normalizeName(a.name) === normalizeName(name) && !(cpf && normalizeCpf(a.cpf)) && !(turma && a.turma && normalizeName(a.turma) !== normalizeName(turma))));
      if (same.some(a => a.teamIds.includes(team.id))) return toast('Essa pessoa já está neste time. Se for outra com o mesmo nome, informe a turma ou o CPF.');
      if (same.length > 1) return toast('Há mais de um cadastro com esse nome. Informe a turma ou o CPF.');
      let a = same[0];
      if (a) { a.teamIds.push(team.id); a.cpf ||= cpf; a.turma ||= turma; }
      else { a = { id: uid('at'), name, turma, cpf, phone: '', email: '', teamIds: [team.id], joinedAt: todayIso() }; (state.athletes ||= []).push(a); }
      if (persist() === false) return closeModal();
      const label = document.createElement('label');
      label.className = 'product-item roll-item att-item'; label.dataset.q = normalizeName(name + ' ' + turma);
      label.innerHTML = `<span><strong>${esc(a.name)}</strong> <span class="text-dim att-turma">${esc(a.turma || '')}</span></span><input type="checkbox" value="${a.id}" checked/>`;
      label.querySelector('input').addEventListener('change', upd);
      m.querySelector('#rcList').prepend(label);
      ['#qaName', '#qaTurma', '#qaCpf'].forEach(s => { m.querySelector(s).value = ''; });
      upd(); toast('Atleta adicionado.');
    });
    boxes().forEach(b => b.addEventListener('change', upd));
    m.querySelector('#rcAll')?.addEventListener('click', () => { boxes().forEach(b => { b.checked = true; }); upd(); });
    m.querySelector('#rcNone')?.addEventListener('click', () => { boxes().forEach(b => { b.checked = false; }); upd(); });
    m.querySelector('#rcSave')?.addEventListener('click', () => {
      training.attendanceRecorded = true;
      training.presentIds = boxes().filter(b => b.checked).map(b => b.value);
      training.notes = m.querySelector('#rcNotes').value;
      training.cancelled = !!m.querySelector('input[name=cancelled]').checked;
      if (isNew) team.trainings.push(training);
      if(persist()===false)return; closeModal(); toast('Chamada salva!'); rerender();
    });
  });
}

function openAthleteModal(ctx, athlete, team) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  let attestation = athlete?.attestation || '';
  openModal(athlete ? 'Editar atleta' : 'Novo atleta', `<form id="athForm"><div class="grid-2"><div class="form-group"><label class="form-label">Nome *</label><input class="input" name="name" required value="${esc(athlete?.name || '')}"/></div><div class="form-group"><label class="form-label">Turma</label><input class="input" name="turma" value="${esc(athlete?.turma || '')}" placeholder="Ex.: Turma 79"/></div></div><div class="grid-2"><div class="form-group"><label class="form-label">WhatsApp</label><input class="input" name="phone" value="${esc(athlete?.phone || '')}"/></div><div class="form-group"><label class="form-label">E-mail</label><input class="input" name="email" type="email" value="${esc(athlete?.email || '')}"/></div></div>
  <div class="form-group"><label class="form-label">CPF (opcional)</label><input class="input" name="cpf" inputmode="numeric" value="${esc(athlete?.cpf ? formatCpf(athlete.cpf) : '')}"/>${athlete?.cpf ? '' : '<span class="att-hint">Sem CPF, o vínculo com as viagens depende do e-mail ou do nome.</span>'}</div>
  <div class="form-group"><label class="form-label">Times</label><div class="chip-row">${state.sports.map(s => `<label class="chip"><input type="checkbox" name="teams" value="${s.id}" ${(athlete ? athlete.teamIds.includes(s.id) : s.id === team?.id) ? 'checked' : ''}/> ${esc(s.name)}</label>`).join('')}</div></div>
  <div class="form-group naipe-field"><label class="form-label">Naipe na Bateria</label><select class="select" name="naipe"><option value="">— Não toca na Bateria —</option>${NAIPES.map(n => `<option ${athlete?.naipe === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><div class="text-dim" style="font-size:11.5px;margin-top:4px;">Usado no quadro de naipes e na chamada dos ensaios.</div></div>
  <div class="form-group"><label class="form-label">Atestado médico</label><input type="file" class="input" id="athAtt" accept="image/*,application/pdf"/>${attestation ? '<div class="text-dim" style="font-size:12px;margin-top:4px;">Já existe um atestado anexado.</div>' : ''}</div>
  <div class="modal-footer">${athlete ? '<button type="button" class="btn btn-danger" id="athDel" style="margin-right:auto;">Excluir atleta</button>' : ''}<button type="button" class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-primary">Salvar</button></div></form>`, (m) => {
    m.querySelector('#athAtt').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 3 * 1048576) { toast('Arquivo acima de 3 MB.'); return; } attestation = await compressImage(f, 1400); });
    m.querySelector('#athDel')?.addEventListener('click', () => { state.athletes = state.athletes.filter(a => a.id !== athlete.id); if(persist()===false)return; closeModal(); toast('Atleta excluído.'); rerender(); });
    m.querySelector('#athForm').addEventListener('submit', (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      const rawCpf = String(fd.get('cpf') || '').trim(), cpf = normalizeCpf(rawCpf);
      if (rawCpf && !cpf) return toast('CPF precisa ter 11 dígitos.','error');
      if (cpf && state.athletes.some(a => a !== athlete && normalizeCpf(a.cpf) === cpf)) return toast('CPF já cadastrado em outro atleta.','error');
      const data = { cpf, name: fd.get('name').trim(), turma: fd.get('turma'), phone: fd.get('phone'), email: fd.get('email'), teamIds: fd.getAll('teams'), attestation, naipe: fd.getAll('teams').includes('sp-bateria') ? (fd.get('naipe') || '') : '' };
      if (!data.name || state.athletes.some(a=>a!==athlete && data.email && String(a.email||'').trim().toLowerCase()===String(data.email).trim().toLowerCase())) return toast('Nome inválido ou e-mail já cadastrado.','error');
      if (athlete) Object.assign(athlete, data); else (state.athletes = state.athletes || []).push({ id: uid('at'), joinedAt: todayIso(), ...data });
      if(persist()===false)return; closeModal(); toast('Atleta salvo!'); rerender();
    });
  });
}

/* ---------- Atletas (todos) ---------- */
function renderAthletes(ctx) {
  const { state, rerender } = ctx;
  const all = state.athletes || [];
  let list = all.filter(a => athleteFilter === 'todos' || (athleteFilter === 'multi' ? a.teamIds.length > 1 : a.teamIds.includes(athleteFilter)));
  if (athleteSearch) list = list.filter(a => a.name.toLowerCase().includes(athleteSearch.toLowerCase()));
  const chips = [{ id: 'todos', label: 'Todos', count: all.length }, { id: 'multi', label: 'Em 2+ times', count: all.filter(a => a.teamIds.length > 1).length }, ...state.sports.filter(s => all.some(a => a.teamIds.includes(s.id))).map(s => ({ id: s.id, label: s.name, count: all.filter(a => a.teamIds.includes(s.id)).length }))];
  return {
    html: `<div class="card"><div class="card-header"><div><div class="card-title">Todos os atletas (${all.length})</div><div class="card-subtitle">Cadastro único: o mesmo atleta pode jogar em vários times</div></div><div style="display:flex;gap:6px;"><input class="input" id="athQ" placeholder="Buscar…" value="${esc(athleteSearch)}" style="width:200px;"/><button class="btn btn-secondary btn-sm" id="athCsv">Exportar</button><button class="btn btn-primary btn-sm" id="athNew">+ Atleta</button></div></div>${filterChips(chips, athleteFilter)}
    ${list.length ? `<div class="table-wrap"><table class="data-table ath-table"><thead><tr><th>Atleta</th><th>Turma</th><th>Times</th><th>Contato</th><th></th></tr></thead><tbody>${list.map(a => `<tr><td data-label="Atleta"><strong>${esc(a.name)}</strong></td><td data-label="Turma">${esc(a.turma || '—')}</td><td data-label="Times">${a.teamIds.map(id => state.sports.find(s => s.id === id)).filter(Boolean).map(s => badge(`${s.icon || ''} ${s.name}`, 'neutral')).join(' ')}</td><td data-label="Contato">${a.phone ? `<a target="_blank" class="text-accent" href="${waLink(a.phone)}">${esc(a.phone)}</a>` : '<span class="text-dim">—</span>'}</td><td data-label=""><button class="btn btn-ghost btn-xs" data-edit-ath="${a.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('🏅', 'Nenhum atleta encontrado', 'Cadastre atletas aqui ou aprove as inscrições do site.')}</div>`,
    bind(root) {
      root.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => { athleteFilter = b.dataset.filter; rerender(); }));
      const q = root.querySelector('#athQ'); q.addEventListener('change', () => { athleteSearch = q.value; rerender(); });
      root.querySelector('#athNew').addEventListener('click', () => openAthleteModal(ctx, null, null));
      root.querySelectorAll('[data-edit-ath]').forEach(b => b.addEventListener('click', () => openAthleteModal(ctx, all.find(a => a.id === b.dataset.editAth), null)));
      root.querySelector('#athCsv').addEventListener('click', () => downloadCsvRows('atletas-metralha.csv', ['Nome', 'Turma', 'WhatsApp', 'E-mail', 'Times'], list.map(a => [a.name, a.turma, a.phone, a.email, a.teamIds.map(id => state.sports.find(s => s.id === id)?.name).filter(Boolean).join(', ')])));
    }
  };
}

/* ---------- Calendário semanal ---------- */
function renderCalendar(ctx) {
  const { state } = ctx;
  const order = [1, 2, 3, 4, 5, 6, 0];
  return {
    html: `<div class="card"><div class="card-header"><div><div class="card-title">Grade semanal de treinos e ensaios</div><div class="card-subtitle">Horários fixos de todos os times (os mesmos do site oficial)</div></div><button class="btn btn-secondary btn-sm" id="calPdf">Imprimir grade</button></div>
    <div class="week-grid">${order.map(wd => { const slots = state.sports.flatMap(s => (s.schedule || []).filter(x => x.weekday === wd).map(x => ({ s, x }))).sort((a, b) => a.x.start.localeCompare(b.x.start)); return `<div class="week-col"><div class="week-day">${WEEKDAYS_LONG[wd]}</div>${slots.length ? slots.map(({ s, x }) => `<div class="week-slot"><strong>${esc(x.start)}${x.end ? '–' + esc(x.end) : ''}</strong><span>${s.icon || ''} ${esc(s.name)}</span></div>`).join('') : '<div class="text-dim" style="font-size:12px;">—</div>'}</div>`; }).join('')}</div>
    <div class="text-dim" style="font-size:12px;margin-top:12px;">Sem horário fixo: ${state.sports.filter(s => !(s.schedule || []).length).map(s => esc(s.name)).join(', ') || 'nenhum'}.</div></div>`,
    bind(root) {
      root.querySelector('#calPdf').addEventListener('click', () => printDocument('Grade de treinos — Atlética Metralha', `<table><thead><tr><th>Dia</th><th>Horário</th><th>Time</th></tr></thead><tbody>${order.flatMap(wd => state.sports.flatMap(s => (s.schedule || []).filter(x => x.weekday === wd).map(x => `<tr><td>${WEEKDAYS_LONG[wd]}</td><td>${esc(x.start)}${x.end ? '–' + esc(x.end) : ''}</td><td>${esc(s.name)}</td></tr>`))).join('')}</tbody></table>`));
    }
  };
}

/* ---------- Solicitações ---------- */
function renderRequests(ctx) {
  const { state, persist, toast, openModal, closeModal, rerender } = ctx;
  const reqs = state.sportRequests || [];
  const pending = reqs.filter(r => r.status === 'Pendente');
  const done = reqs.filter(r => r.status !== 'Pendente');
  const row = (r, actions) => { const sp = state.sports.find(s => s.id === r.sportId); return `<tr><td><strong>${esc(r.name || r.athleteName)}</strong><div class="text-dim" style="font-size:11.5px;">${esc(r.turma || '')}${r.email ? ' • ' + esc(r.email) : ''}</div></td><td>${sp ? `${sp.icon || ''} ${esc(sp.name)}` : esc(r.sportName || '')}</td><td>${esc(r.date || '')}</td><td style="max-width:220px;">${esc(r.note || '')}</td><td>${r.attestation ? `<a href="${esc(r.attestation)}" target="_blank" class="text-accent">Ver atestado</a>` : '<span class="text-dim">—</span>'}</td><td style="white-space:nowrap;">${actions ? `${r.phone ? `<a class="btn btn-ghost btn-xs" target="_blank" href="${waLink(r.phone, `Oi ${(r.name || '').split(' ')[0]}! Recebemos sua inscrição em ${sp?.name || 'nosso time'} na Metralha.`)}">WhatsApp</a>` : ''}<button class="btn btn-success btn-xs" data-acc="${r.id}">Aprovar</button><button class="btn btn-danger btn-xs" data-deny="${r.id}">Recusar</button>` : `${r.status === 'Aprovado' ? badge('Aprovado', 'success') : badge('Recusado', 'danger')}${r.reason ? `<div class="text-dim" style="font-size:11px;">${esc(r.reason)}</div>` : ''}`}</td></tr>`; };
  return {
    html: `<div class="card" style="margin-bottom:16px;"><div class="card-header"><div><div class="card-title">Pedidos pendentes (${pending.length})</div><div class="card-subtitle">Inscrições feitas no site público, aba Esportes</div></div></div>${pending.length ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Aluno</th><th>Time</th><th>Data</th><th>Mensagem</th><th>Atestado</th><th></th></tr></thead><tbody>${pending.map(r => row(r, true)).join('')}</tbody></table></div>` : emptyState('📥', 'Nenhum pedido pendente', 'Quando alguém pedir para entrar num time pelo site, o pedido aparece aqui.')}</div>
    ${done.length ? `<div class="card"><div class="card-header"><div class="card-title">Histórico (${done.length})</div></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Aluno</th><th>Time</th><th>Data</th><th>Mensagem</th><th>Atestado</th><th>Situação</th></tr></thead><tbody>${done.slice(0, 50).map(r => row(r, false)).join('')}</tbody></table></div></div>` : ''}`,
    bind(root) {
      root.querySelectorAll('[data-acc]').forEach(b => b.addEventListener('click', () => {
        const r = reqs.find(x => x.id === b.dataset.acc); const name = (r.name || r.athleteName).trim();
        state.athletes = state.athletes || [];
        let a = state.athletes.find(x => x.name.toLowerCase() === name.toLowerCase() || (r.email && x.email === r.email));
        if (!a) { a = { id: uid('at'), name, turma: r.turma || '', phone: r.phone || '', email: r.email || '', teamIds: [], attestation: r.attestation || '', joinedAt: todayIso() }; state.athletes.push(a); }
        if (!a.teamIds.includes(r.sportId)) a.teamIds.push(r.sportId);
        if (r.attestation && !a.attestation) a.attestation = r.attestation;
        r.status = 'Aprovado'; if(persist()===false)return; toast(`${name} entrou no time!`); rerender();
      }));
      root.querySelectorAll('[data-deny]').forEach(b => b.addEventListener('click', () => {
        const r = reqs.find(x => x.id === b.dataset.deny);
        openModal('Recusar inscrição', `<div class="form-group"><label class="form-label">Motivo (opcional, fica no histórico)</label><input class="input" id="denyReason" placeholder="Ex.: atestado ilegível, time completo"/></div><div class="modal-footer"><button class="btn btn-secondary" data-close-modal>Cancelar</button><button class="btn btn-danger" id="denyOk">Recusar</button></div>`, (m) => {
          m.querySelector('#denyOk').addEventListener('click', () => { r.status = 'Recusado'; r.reason = m.querySelector('#denyReason').value; if(persist()===false)return; closeModal(); toast('Inscrição recusada.'); rerender(); });
        });
      }));
    }
  };
}

export { openDrawer, closeDrawer };

/* Quadro de naipes da Bateria: quantos ritmistas por instrumento e a presença média nos ensaios. */
function naipeBoard(team, ath) {
  const rows = NAIPES.map(n => { const list = ath.filter(a => a.naipe === n); const fs = list.map(a => athleteFreq(team, a.id)).filter(f => f.total); return { n, count: list.length, freq: fs.length ? Math.round(fs.reduce((x, f) => x + f.pct, 0) / fs.length) : null, img: (BATERIA.instruments.find(i => i.name === n) || {}).img }; });
  const sem = ath.filter(a => !a.naipe).length;
  const max = Math.max(1, ...rows.map(r => r.count));
  return `<div class="card" style="margin-bottom:16px;"><div class="card-header"><div><div class="card-title">🥁 Naipes da Bateria</div><div class="card-subtitle">${ath.length} ritmista${ath.length === 1 ? "" : "s"}${sem ? ` • ${sem} sem naipe definido (edite o atleta para escolher)` : ''}</div></div></div>
    <div class="naipe-grid">${rows.map(r => `<div class="naipe-card ${r.count ? '' : 'empty'}"><div class="naipe-img" style="background-image:url('${esc(r.img || '')}')"></div><div class="naipe-body"><strong>${esc(r.n)}</strong><span class="tabular">${r.count} ritmista${r.count === 1 ? '' : 's'}</span><div class="progress-bar"><div class="progress-fill" style="width:${Math.round(r.count / max * 100)}%"></div></div><span class="text-dim" style="font-size:11.5px;">${r.freq === null ? 'sem chamadas ainda' : `presença média ${r.freq}%`}</span></div></div>`).join('')}</div></div>`;
}

/* ---------- Chamada de hoje em um toque ---------- */
function rollToday(ctx, team) {
  const today = todayIso();
  const found = (team.trainings || []).find(t => t.date === today && !t.cancelled);
  if (found) return openRollCall(ctx, team, found, false);
  const slot = (team.schedule || []).find(s => s.weekday === parseDate(today).getDay());
  openRollCall(ctx, team, { id: uid('tr'), date: today, start: slot?.start || new Date().toTimeString().slice(0, 5), end: slot?.end || '', location: team.location || '', notes: '', kind: slot ? 'Fixo' : 'Avulso', presentIds: [] }, true);
}

/* ---------- Planilha atletas x treinos ---------- */
let sheetFrom = '';
let sheetTo = '';
const SHEET_MIN = 75;
const sheetTrainings = team => (team.trainings || []).filter(t => !t.cancelled && t.date <= todayIso() && (!sheetFrom || t.date >= sheetFrom) && (!sheetTo || t.date <= sheetTo)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
function sheetSummary(trainings, athleteId) {
  const rec = trainings.filter(t => t.attendanceRecorded !== false);
  const present = rec.filter(t => (t.presentIds || []).includes(athleteId)).length;
  return { present, total: rec.length, pct: pct(present, rec.length) };
}
const sheetSum = s => s.total ? `<span class="tabular">${s.present}/${s.total} · ${s.pct}%</span> ${badge(s.pct >= SHEET_MIN ? 'Apto' : 'Abaixo', s.pct >= SHEET_MIN ? 'success' : 'warning')}` : '<span class="text-dim">sem chamadas</span>';
const sheetMark = (t, id) => t.attendanceRecorded === false ? '-' : (t.presentIds || []).includes(id) ? 'P' : 'F';
const sheetClass = mark => mark === 'P' ? 'att-cell att-p' : mark === 'F' ? 'att-cell att-f' : 'att-cell';
function sheetHtml(team, ath) {
  const trainings = sheetTrainings(team);
  const list = ath.slice().sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="card"><div class="att-bar"><label>De<input type="date" class="input" id="attFrom" value="${sheetFrom}"/></label><label>Até<input type="date" class="input" id="attTo" value="${sheetTo}"/></label><button class="btn btn-secondary btn-sm" id="attCsv">Exportar CSV</button></div>
    <div class="card-subtitle">Toque na célula para marcar presença (P) ou falta (F). Apto a partir de ${SHEET_MIN}%.</div>
    ${list.length && trainings.length ? `<div class="att-scroll"><table class="att-table"><thead><tr><th class="att-name">Atleta</th>${trainings.map(t => `<th>${fmtDate(t.date).slice(0, 5)}</th>`).join('')}<th>Frequência</th></tr></thead><tbody>${list.map(a => `<tr data-att-row="${esc(a.id)}"><th class="att-name">${esc(a.name)}</th>${trainings.map(t => { const k = sheetMark(t, a.id); return `<td><button type="button" class="${sheetClass(k)}" data-att="${esc(t.id)}" aria-label="${esc(a.name)} em ${fmtDate(t.date)}">${k}</button></td>`; }).join('')}<td class="att-sum">${sheetSum(sheetSummary(trainings, a.id))}</td></tr>`).join('')}</tbody></table></div>` : emptyState('', 'Nada para mostrar', 'Cadastre atletas e registre treinos neste período.')}</div>`;
}
function bindSheet(root, ctx, team, ath) {
  const { persist, rerender } = ctx;
  root.querySelector('#attFrom')?.addEventListener('change', e => { sheetFrom = e.target.value; rerender(); });
  root.querySelector('#attTo')?.addEventListener('change', e => { sheetTo = e.target.value; rerender(); });
  root.querySelector('#attCsv')?.addEventListener('click', () => {
    const trainings = sheetTrainings(team);
    downloadCsvRows(`planilha-${team.name}.csv`, ['Atleta', 'Turma', ...trainings.map(t => fmtDate(t.date)), 'Presenças', 'Treinos', 'Frequência'], ath.map(a => { const s = sheetSummary(trainings, a.id); return [a.name, a.turma || '', ...trainings.map(t => sheetMark(t, a.id)), s.present, s.total, s.total ? s.pct + '%' : '']; }));
  });
  root.querySelectorAll('[data-att]').forEach(cell => cell.addEventListener('click', () => {
    const id = cell.closest('[data-att-row]').dataset.attRow;
    const training = team.trainings.find(t => t.id === cell.dataset.att);
    const present = new Set(training.attendanceRecorded === false ? [] : training.presentIds || []);
    present.has(id) ? present.delete(id) : present.add(id);
    training.presentIds = [...present]; training.attendanceRecorded = true;
    if (persist() === false) return rerender();
    const trainings = sheetTrainings(team);
    root.querySelectorAll('[data-att-row]').forEach(row => {
      const who = row.dataset.attRow, button = row.querySelector(`[data-att="${training.id}"]`), mark = sheetMark(training, who);
      button.textContent = mark; button.className = sheetClass(mark);
      row.querySelector('.att-sum').innerHTML = sheetSum(sheetSummary(trainings, who));
    });
  }));
}
