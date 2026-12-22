/* Frequência nos treinos e restituição (abatimento/estorno) das viagens. Só regras, sem tela. */
import { uid, todayIso } from './ui.js';
import { cpfDigits, pkgOf, pkgPrice, regPaid, regDue, logReg } from './trips-core.js';

export const TIERS = ['Poliatleta', 'Atleta/Ritmista', 'Associado', 'Convidado/Egresso'];
export const LOTES = ['Promocional', '1º lote', '2º lote', '3º lote', 'Extra'];
const RANK = { Poliatleta: 3, 'Atleta/Ritmista': 2, Associado: 1, 'Convidado/Egresso': 0, Nenhum: -1, '': -1 };
export const DEFAULT_CONFIG = Object.freeze({ enabled: false, dateFrom: '', dateTo: '', freqMode: 'pct', minPct: 75, minCount: 4, minTrainingsOccurred: 1, poliatletaMinTeams: 2, calcMode: 'package_diff', fixedAmounts: { 'Atleta/Ritmista': 0, Poliatleta: 0 }, teamIds: [] });
const DEAD_REFUND = ['Cancelado', 'Recusado'];
const cents = v => Math.round((Number(v) || 0) * 100);

export const configOf = trip => ({ ...DEFAULT_CONFIG, ...(trip?.restitutionConfig || {}), fixedAmounts: { ...DEFAULT_CONFIG.fixedAmounts, ...(trip?.restitutionConfig?.fixedAmounts || {}) }, teamIds: trip?.restitutionConfig?.teamIds || [], tripDate: trip?.startDate || '' });
export const normalizeCpf = v => { const d = cpfDigits(v); return d.length === 11 ? d : ''; };
export const normalizeName = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const normalizeEmail = v => String(v || '').trim().toLowerCase();

const phoneOf = a => String(a.phone || a.whatsapp || '').replace(/\D/g, '').slice(-8);
const IDENTITY = [a => normalizeCpf(a.cpf), a => normalizeEmail(a.email), a => normalizeName(a.turma), phoneOf];
const conflicts = (a, b) => IDENTITY.some(f => f(a) && f(b) && f(a) !== f(b));
const sharesId = (a, b) => { const c = normalizeCpf(a.cpf), e = normalizeEmail(a.email), other = normalizeCpf(b.cpf); return (c && c === other) || (!!e && e === normalizeEmail(b.email) && !(c && other && c !== other)); };
const sharesTeam = (a, b) => (a.teamIds || []).some(id => (b.teamIds || []).includes(id));

/* A mesma pessoa pode ter um cadastro por modalidade: junta os cadastros quando é seguro.
   Mesmo CPF ou e-mail junta; só o nome junta se nada diverge e as equipes não se repetem. */
export function personRecords(state, athlete) {
  const list = state.athletes || [], name = normalizeName(athlete.name);
  const group = [athlete, ...list.filter(a => a !== athlete && sharesId(a, athlete))];
  const namesakes = list.filter(a => normalizeName(a.name) === name);
  if (namesakes.some(a => namesakes.some(b => conflicts(a, b)))) return group;
  for (const a of namesakes) if (!group.includes(a) && !group.some(g => conflicts(g, a) || sharesTeam(g, a))) group.push(a);
  return group;
}

/* Vínculo salvo > CPF > e-mail > nome. Em dúvida (homônimos ou CPF divergente) não vincula. */
export function matchAthleteToRegistration(state, reg) {
  const list = state.athletes || [];
  const linked = reg.athleteId && list.find(a => a.id === reg.athleteId);
  if (linked) return { athlete: linked, records: personRecords(state, linked), matchType: 'manual', ambiguous: false };
  const cpf = normalizeCpf(reg.cpf);
  for (const [matchType, norm, mine] of [['cpf', a => normalizeCpf(a.cpf), cpf], ['email', a => normalizeEmail(a.email), normalizeEmail(reg.email)], ['name', a => normalizeName(a.name), normalizeName(reg.name)]]) {
    if (!mine) continue;
    const found = list.filter(a => norm(a) === mine);
    if (!found.length) continue;
    const records = personRecords(state, found[0]);
    const other = cpf && records.some(a => normalizeCpf(a.cpf) && normalizeCpf(a.cpf) !== cpf);
    if (other || !found.every(a => records.includes(a))) return { athlete: null, records: [], matchType, ambiguous: true };
    return { athlete: found[0], records, matchType, ambiguous: false };
  }
  return { athlete: null, records: [], matchType: 'none', ambiguous: false };
}

export function period(cfg, today = todayIso()) {
  const to = cfg.dateTo || (cfg.tripDate && cfg.tripDate < today ? cfg.tripDate : today);
  let from = cfg.dateFrom;
  if (!from) { const d = new Date(to + 'T12:00:00'); d.setDate(d.getDate() - 90); from = d.toISOString().slice(0, 10); }
  return { from, to };
}
export const countedTrainings = (team, from, to, today = todayIso()) => (team.trainings || []).filter(t => !t.cancelled && t.attendanceRecorded !== false && t.date >= from && t.date <= to && t.date <= today);

export function calcAthleteEligibility(state, athleteId, cfg = DEFAULT_CONFIG, today = todayIso()) {
  const athlete = (state.athletes || []).find(a => a.id === athleteId);
  const records = athlete ? personRecords(state, athlete) : [];
  const ids = records.map(a => a.id), teamIds = records.flatMap(a => a.teamIds || []);
  const { from, to } = period(cfg, today);
  const teams = (state.sports || []).filter(t => teamIds.includes(t.id) && (!cfg.teamIds?.length || cfg.teamIds.includes(t.id)));
  const teamsSummary = teams.map(team => {
    const trainings = countedTrainings(team, from, to, today), total = trainings.length;
    const present = trainings.filter(t => (t.presentIds || []).some(id => ids.includes(id))).length;
    const qualified = cfg.freqMode === 'count'
      ? present >= Math.max(1, Number(cfg.minCount) || 1)
      : total >= Math.max(1, Number(cfg.minTrainingsOccurred) || 1) && present * 100 >= (Number(cfg.minPct) || 0) * total && present > 0;
    return { teamId: team.id, teamName: team.name, total, present, pct: total ? Math.round(present / total * 100) : 0, qualified };
  });
  const qualifiedTeamsCount = teamsSummary.filter(t => t.qualified).length;
  const earnedTier = qualifiedTeamsCount >= (Number(cfg.poliatletaMinTeams) || 2) ? 'Poliatleta' : qualifiedTeamsCount >= 1 ? 'Atleta/Ritmista' : 'Nenhum';
  return { teamsSummary, qualifiedTeamsCount, earnedTier, from, to };
}

export function inferTier(text) {
  const s = normalizeName(text);
  if (!s) return '';
  if (/nao (socio|associad)|convidad|egress/.test(s)) return 'Convidado/Egresso';
  if (/poli/.test(s)) return 'Poliatleta';
  if (/atleta|ritmista/.test(s)) return 'Atleta/Ritmista';
  if (/associad|socio/.test(s)) return 'Associado';
  return '';
}
export const tierOfPackage = pkg => pkg?.tier || inferTier(`${pkg?.name || ''}`);

export const restitutionOrigin = (trip, reg) => `trip-restitution:${trip.id}:${reg.id}`;
export const liveReimbursement = (state, trip, reg) => (state.reimbursements || []).find(x => x.origin === restitutionOrigin(trip, reg) && !DEAD_REFUND.includes(x.status)) || null;

export function calcRegistrationRestitution(state, trip, reg, today = todayIso()) {
  const cfg = configOf(trip), saved = reg.restitution || {};
  const match = matchAthleteToRegistration(state, reg);
  const elig = match.athlete ? calcAthleteEligibility(state, match.athlete.id, cfg, today) : { teamsSummary: [], qualifiedTeamsCount: 0, earnedTier: 'Nenhum', ...period(cfg, today) };
  const pkg = pkgOf(trip, reg);
  const purchasedTier = pkg?.tier || inferTier(reg.category) || tierOfPackage(pkg);
  const lote = pkg?.lote || reg.lot || '';
  const autoTier = elig.earnedTier, finalTier = saved.overrideTier || autoTier;
  const notes = [];
  if (reg.rebateType) notes.push(`Já há ${reg.rebateType.toLowerCase()} manual nesta inscrição`);
  let amount = 0, blocked = '';
  const manualAmount = saved.overrideAmount != null && saved.overrideAmount !== '';
  if (manualAmount) amount = Number(saved.overrideAmount) || 0;
  else if (RANK[finalTier] >= 0) {
    if (!purchasedTier) blocked = 'Pacote sem categoria definida';
    else if (RANK[finalTier] > RANK[purchasedTier]) {
      if (cfg.calcMode === 'fixed') { amount = Number(cfg.fixedAmounts?.[finalTier] || 0); if (!amount) blocked = 'Valor fixo da categoria está zerado'; }
      else {
        const options = (trip.packages || []).filter(p => p.active !== false && tierOfPackage(p) === finalTier && (!lote || normalizeName(p.lote) === normalizeName(lote)));
        if (!options.length) blocked = lote ? `Sem pacote ${finalTier} no lote ${lote}` : `Sem pacote ${finalTier} ativo`;
        else amount = Math.max(0, (cents(pkgPrice(pkg || {}, reg.socio)) - Math.min(...options.map(p => cents(pkgPrice(p, reg.socio))))) / 100);
      }
    }
  }
  amount = Math.min(Math.max(0, cents(amount)), cents(reg.amount)) / 100;
  let abatimentoAmount = Math.min(cents(amount), cents(regDue(reg))) / 100;
  let estornoAmount = (cents(amount) - cents(abatimentoAmount)) / 100;
  const alreadyApplied = !!saved.appliedAt;
  const reimbursement = liveReimbursement(state, trip, reg);
  if (alreadyApplied) { abatimentoAmount = Number(saved.abatimentoApplied || 0); estornoAmount = Number(saved.estornoAmount || 0); amount = (cents(abatimentoAmount) + cents(estornoAmount)) / 100; }
  /* O mesmo atleta em duas inscrições da viagem pagaria a restituição em dobro. */
  const twice = !!match.athlete && (trip.registrations || []).some(r => r !== reg && r.id !== reg.id && r.status !== 'Cancelada' && matchAthleteToRegistration(state, r).records.some(a => match.records.includes(a)));
  if (twice && !alreadyApplied) notes.push('Este atleta está em outra inscrição da viagem: confira');
  const linked = !!match.athlete;
  let status;
  if (alreadyApplied) status = 'Aplicado';
  else if (!cfg.enabled) status = 'Sem direito';
  else if (!linked && !saved.overrideTier && !manualAmount) status = 'Sem vínculo';
  else if (twice && !saved.overrideReason) status = 'Pendente';
  else if (amount > 0) status = 'Elegível';
  else if (blocked) status = 'Pendente';
  else status = 'Sem direito';
  if (alreadyApplied && saved.reimbursementId && !reimbursement) notes.push('O reembolso foi cancelado ou recusado no Financeiro');
  if (blocked && !alreadyApplied) notes.push(blocked);
  if (match.ambiguous) notes.push('Mais de um atleta possível: vincule manualmente');
  if (match.records.length > 1 && !alreadyApplied) notes.push(`${match.records.length} cadastros desta pessoa somados`);
  return { reg, matchType: match.matchType, ambiguous: match.ambiguous, athlete: match.athlete, records: match.records, teamsSummary: elig.teamsSummary, qualifiedTeamsCount: elig.qualifiedTeamsCount, from: elig.from, to: elig.to, autoTier, finalTier, purchasedTier, lote, amount, abatimentoAmount, estornoAmount, status, alreadyApplied, reimbursement, notes, paid: regPaid(reg) };
}

export const frequencyText = calc => calc.teamsSummary.map(t => `${t.teamName} ${t.present}/${t.total} (${t.pct}%)`).join(', ');

/* Aplica o abatimento no saldo e, se já foi pago a mais, abre um único pedido de reembolso. */
export function applyRestitution(state, trip, reg, { by = '', today = todayIso() } = {}) {
  if (['Cancelada', 'Lista de espera'].includes(reg.status)) throw new Error('Inscrição cancelada ou em espera.');
  const calc = calcRegistrationRestitution(state, trip, reg, today);
  if (calc.alreadyApplied) throw new Error('Esta restituição já foi aplicada.');
  if (calc.status !== 'Elegível') throw new Error('Sem restituição a aplicar.');
  if (calc.estornoAmount > 0 && liveReimbursement(state, trip, reg)) throw new Error('Já existe um reembolso aberto para esta inscrição.');
  const now = new Date().toISOString(), money = v => 'R$ ' + v.toFixed(2).replace('.', ',');
  const data = { ...(reg.restitution || {}), abatimentoApplied: calc.abatimentoAmount, estornoAmount: calc.estornoAmount, appliedTier: calc.finalTier, appliedAt: now, appliedBy: by, prevStatus: reg.status, reimbursementId: '' };
  if (calc.estornoAmount > 0) {
    const reason = reg.restitution?.overrideReason ? `Exceção: ${reg.restitution.overrideReason}` : `Frequência ${frequencyText(calc) || 'não informada'}`;
    const item = { id: uid('rb'), requester: reg.name, desc: `Restituição ${trip.name} (${calc.finalTier === 'Nenhum' ? 'exceção' : calc.finalTier})`, amount: calc.estornoAmount, date: today, status: 'Pendente', phone: reg.whatsapp || '', pixKey: '', category: 'Viagens', origin: restitutionOrigin(trip, reg), reason, paidFromId: '', paidAt: '', history: [{ at: now, by, text: 'Gerado pela restituição da viagem' }] };
    (state.reimbursements ||= []).unshift(item);
    data.reimbursementId = item.id;
  }
  data.status = calc.estornoAmount > 0 ? 'Estorno gerado' : 'Abatido';
  reg.restitution = data;
  if (reg.status === 'Pendente' && regDue(reg) <= 0) reg.status = 'Confirmada';
  logReg(reg, `Restituição aplicada (${calc.finalTier}): abatimento ${money(calc.abatimentoAmount)}, estorno ${money(calc.estornoAmount)}`, by);
  return calc;
}

export function canRevert(state, reg) {
  if (!reg.restitution?.appliedAt) return false;
  const item = (state.reimbursements || []).find(x => x.id === reg.restitution.reimbursementId);
  return !item || item.status === 'Pendente' || DEAD_REFUND.includes(item.status);
}
export function revertRestitution(state, trip, reg, { by = '' } = {}) {
  if (!canRevert(state, reg)) throw new Error('O reembolso já foi aprovado ou pago: ajuste pelo Financeiro.');
  const item = (state.reimbursements || []).find(x => x.id === reg.restitution.reimbursementId);
  if (item?.status === 'Pendente') { item.status = 'Cancelado'; item.reason = 'Restituição revertida na viagem'; (item.history ||= []).unshift({ at: new Date().toISOString(), by, text: 'Cancelado pela reversão da restituição' }); }
  const { abatimentoApplied, estornoAmount, appliedTier, appliedAt, appliedBy, prevStatus, reimbursementId, status, ...keep } = reg.restitution;
  reg.restitution = keep;
  if (prevStatus === 'Pendente' && reg.status === 'Confirmada' && regDue(reg) > 0) reg.status = 'Pendente';
  logReg(reg, 'Restituição revertida', by);
}
