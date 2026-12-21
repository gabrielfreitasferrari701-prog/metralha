/* Migrações do estado salvo (localStorage / Supabase) para o modelo novo.
   Cada área tem a sua versão em state._mig, então rodar de novo não estraga nada. */
import { MODALITIES, MODALITY_PHOTOS, SEED_MEDIA } from './content.js';
import { migrateEvent, newEvent } from './events-core.js';
import { shortCode } from './ui.js';
import { migrateShop, migrateInventory } from './shop-core.js';
import { migrateMembers, migrateFinance } from './members-core.js';
import { migrateTrips } from './trips-core.js';

const DEMO_ATHLETE_IDS = new Set(['at-b1', 'at-b2', 'at-1', 'at-2', 'at-3', 'at-6', 'at-7', 'at-vm1', 'at-bs1', 'at-fm1', 'at-ff1', 'at-hb1']);
const DEMO_COACHES = new Set(['Diego Ribeiro', 'Isabela Pizzol', 'Bruno Almeida', 'Samuel Araújo', 'Ana Santos', 'Carla Lima', 'Diretoria Esportes', 'Diretoria Bateria (@bateriametralha)']);
const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function scheduleLabel(schedule = []) {
  if (!schedule.length) return 'Horário a definir';
  return schedule.map(s => `${WD[s.weekday]} ${s.start}${s.end ? '–' + s.end : ''}`).join(' • ');
}

function migrateSports(state) {
  const old = state.sports || [];
  const byId = Object.fromEntries(old.map(s => [s.id, s]));
  const athletes = state.athletes || [];
  const teams = [];
  for (const m of MODALITIES) {
    const prev = byId[m.id];
    teams.push({
      id: m.id, name: m.name, modality: m.name, icon: m.icon, kind: m.kind, slug: m.slug,
      description: m.description, image: m.image || '', instagram: m.instagram || 'atleticametralha',
      directors: m.directors || [], coach: prev && !DEMO_COACHES.has(prev.coach) ? prev.coach : '',
      location: m.id === 'sp-bateria' ? 'Campus UFMT Cuiabá' : 'UFMT Cuiabá',
      schedule: m.schedule.map(s => ({ ...s })), published: true, publicSignup: true, requireAttestation: m.id !== 'sp-bateria' && m.id !== 'sp-sinuca',
      trainings: (prev?.trainings || []).filter(t => !/^tr-(b?\d)$/.test(t.id)).map(t => ({ ...t, presentIds: t.presentIds || [] }))
    });
    for (const a of (prev?.athletes || [])) {
      if (DEMO_ATHLETE_IDS.has(a.id)) continue;
      const ex = athletes.find(x => x.name === a.name);
      if (ex) { if (!ex.teamIds.includes(m.id)) ex.teamIds.push(m.id); }
      else athletes.push({ id: a.id, name: a.name, phone: '', email: '', turma: '', teamIds: [m.id], attestation: '', joinedAt: new Date().toISOString().slice(0, 10) });
    }
  }
  /* Times criados pela diretoria que não existem no site antigo continuam. */
  for (const s of old) {
    if (MODALITIES.some(m => m.id === s.id)) continue;
    teams.push({ id: s.id, name: s.name, modality: s.modality || s.name, icon: s.icon || '🏅', kind: s.kind || 'Misto', slug: s.id, description: s.description || '', image: '', instagram: 'atleticametralha', directors: [], coach: s.coach || '', location: 'UFMT Cuiabá', schedule: s.schedule || [], published: true, publicSignup: true, requireAttestation: true, trainings: (s.trainings || []).map(t => ({ ...t, presentIds: t.presentIds || [] })) });
    for (const a of (s.athletes || [])) athletes.push({ id: a.id, name: a.name, phone: '', email: '', turma: '', teamIds: [s.id], attestation: '', joinedAt: '' });
  }
  state.sports = teams;
  state.athletes = athletes;
  state.sportRequests = (state.sportRequests || []).filter(r => r.id !== 'sr-1' && r.id !== 'sr-2').map(r => ({ status: 'Pendente', ...r }));
}

/* Rodada 6: fotos reais (site antigo) onde estava vazio, "Fotos do rolê" e equipe de porta com link. */
function mediaSports(state) {
  for (const t of state.sports || []) {
    const ph = MODALITY_PHOTOS[t.id];
    if (!ph) { t.photos = t.photos || []; continue; }
    if (!t.image) t.image = ph[0];
    if (!t.photos || !t.photos.length) t.photos = ph.slice();
  }
}
export function doorStaffDefaults(s) {
  s.token = s.token || shortCode().toLowerCase() + shortCode().toLowerCase().slice(0, 4);
  s.kind = s.kind || 'Membro';
  s.status = s.status || (s.active === false ? 'Revogado' : 'Ativo');
  s.expiresAt = s.expiresAt || '';
  s.whatsapp = s.whatsapp || '';
  return s;
}
function mediaEvents(state) {
  state.events = state.events || [];
  if (!state.events.some(e => e.id === 'ev-baile-2023') && !state._seedBaileRemoved) {
    const ev = newEvent('Diretoria de Eventos');
    Object.assign(ev, { id: 'ev-baile-2023', name: 'Baile da Metralha — VOZZ', startAt: '2023-05-28T22:00', endAt: '2023-05-29T04:00', location: 'Cuiabá — MT', description: 'O **Baile da Metralha** com a banda VOZZ. Noite histórica da Medicina UFMT.', salesEnabled: false, showInStore: true, doorStaff: [] });
    ev.ticketTypes[0].lots.forEach(l => { l.active = false; });
    state.events.push(ev);
  }
  for (const ev of state.events) {
    if (!ev.image && SEED_MEDIA.events[ev.id]) ev.image = SEED_MEDIA.events[ev.id];
    ev.photos = ev.photos || [];
    ev.doorStaff = (ev.doorStaff || []).map(doorStaffDefaults);
  }
}
function mediaTrips(state) {
  for (const t of state.trips || []) {
    if (!t.image && SEED_MEDIA.trips[t.id]) t.image = SEED_MEDIA.trips[t.id];
    if (!t.photos || !t.photos.length) t.photos = (SEED_MEDIA.tripPhotos[t.id] || []).slice();
  }
}

function ensurePixAndBanking(state) {
  state.paymentLinks = state.paymentLinks || [];
  const accs = state.accounts || [];
  if (accs.length && !accs.some(a => String(a.pixKey || '').trim())) {
    const defKey = state.cnpj || '31.736.574/0001-56';
    const recv = accs.find(a => a.id === state.storeConfig?.receivingAccountId) || accs[0];
    if (recv) recv.pixKey = defKey;
    const bank = accs.find(a => a.kind === 'bank');
    if (bank && !bank.pixKey) bank.pixKey = defKey;
  }
  for (const ev of state.events || []) {
    for (const o of ev.orders || []) {
      if (o.status === 'Aprovado' && o.installments?.length && o.total > 0 && o.installments.every(i => i.status !== 'Pago')) {
        o.status = 'Pendente';
        o.reason = o.reason || 'Aguardando 1ª parcela';
      }
    }
  }
}

// Os totais de exemplo anteriores a dezembro já fazem parte dos saldos iniciais.
function expandDemoHistory(state) {
  const account = state.accounts?.find(a => a.id === 'acc-2');
  if (!account || !state.transactions?.some(t => t.id === 'tx-1')) return;
  const months = ['Jul', 'Ago', 'Set', 'Out', 'Nov'];
  for (const entry of state.financialHistory || []) {
    const index = months.indexOf(entry.month);
    if (index < 0) continue;
    const month = '2026-' + String(index + 7).padStart(2, '0');
    if (state.transactions.some(t => String(t.date).startsWith(month))) continue;
    for (const [kind, amount] of [['in', entry.revenue], ['out', -entry.expense]]) {
      if (!Number.isFinite(amount) || !amount) continue;
      const income = kind === 'in';
      state.transactions.push({
        id: 'demo-' + month + '-' + kind,
        date: month + '-28',
        accountId: account.id,
        account: account.name,
        kind,
        amount,
        type: income ? 'Receita' : 'Despesa',
        category: income ? 'Outras receitas' : 'Operacional',
        desc: (income ? 'Receitas' : 'Despesas') + ' de demonstração · ' + entry.month + '/2026'
      });
    }
  }
}

const STEPS = {
  sports: [migrateSports, mediaSports],
  events: [(st) => { (st.events || []).forEach(migrateEvent); }, mediaEvents],
  shop: [migrateShop, migrateInventory],
  members: [migrateMembers, st=>{for(const [role,p] of Object.entries(st.rolePerms||{}))if(p.gerencia===undefined)p.gerencia=['Presidência','Vice-presidência','Tesouraria'].includes(role);}, st => { if (st.rolePerms?.['Tesouraria']) st.rolePerms['Tesouraria'].viagens = true; }],
  trips: [migrateTrips, mediaTrips, (st) => { for (const t of st.trips || []) if (!t.imageFit && /\.png($|\?)|IntermedCO/i.test(t.image || '')) t.imageFit = 'contain'; }],
  site: [(st) => { st.siteContent = st.siteContent || {}; st.audit = st.audit || []; const rp = st.rolePerms || {}; for (const [r, p] of Object.entries(rp)) { if (p.site === undefined) p.site = ['Presidência', 'Vice-presidência', 'Marketing'].includes(r); if (p.historico === undefined) p.historico = ['Presidência', 'Vice-presidência'].includes(r); } }],
  finance: [migrateFinance, ensurePixAndBanking, expandDemoHistory]
};

export function migrateState(state) {
  if (!state || typeof state !== 'object') return state;
  state._mig = state._mig || {};
  for (const [area, fns] of Object.entries(STEPS)) {
    let v = state._mig[area] || 0;
    while (v < fns.length) { try { fns[v](state); } catch (e) { console.warn('migração', area, v, e); } v++; }
    state._mig[area] = v;
  }
  return state;
}
