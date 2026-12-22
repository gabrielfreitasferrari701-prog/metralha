/* Viagens e competições (Intermed, jogos, congressos): pacotes com vagas e preço de sócio, adicionais,
   inscrições com documentos e parcelas, lista de espera, ônibus com mapa de assentos, quartos, programação,
   tarefas da comissão e financeiro da viagem. */
import { uid, todayIso, parseDate, shortCode, MONTHS_SHORT } from './ui.js';

export const TRIP_KINDS = ['Intermed', 'Jogos universitários', 'Congresso', 'Excursão', 'Outro'];
export const SHIRT_SIZES = ['PP', 'P', 'M', 'G', 'GG', 'XGG'];
export const TRIP_FIN_CATEGORIES = ['Inscrições', 'Ônibus / transporte', 'Taxa da comissão', 'Alimentação', 'Uniformes e kits', 'Seguro', 'Outros'];
export const COMMITTEE = ['Não enviado', 'Enviado', 'Confirmado pela comissão', 'Pendência'];

export const REG_LOTS = ['Promocional', '1º lote', '2º lote', '3º lote', 'Extra'];
export const REG_CATEGORIES = ['Poliatleta', 'Atleta', 'Ritmista', 'Associado', 'Convidado', 'Egresso'];
export const REBATE_TYPES = [['', 'Sem abatimento'], ['Desconto', 'Desconto no valor'], ['Reembolso', 'Reembolso a devolver']];
/* CPF guardado sempre como texto de 11 dígitos (preserva zeros à esquerda). */
export const cpfDigits = (v) => String(v ?? '').replace(/\D/g, '');
export const formatCpf = (v) => { const d = cpfDigits(v); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(v || ''); };
export const cpfDuplicate = (trip, cpf, exceptId = '') => { const d = cpfDigits(cpf); return d ? activeRegs(trip).find(r => r.id !== exceptId && cpfDigits(r.cpf) === d) || null : null; };
export const rebateOff = (r) => r.rebateType === 'Desconto' ? Math.max(0, Number(r.rebateAmount) || 0) : 0;
export const paymentFee = (pkg, method, amount) => { const pct = Number(method === 'Pix' ? pkg?.pixFeePct : method === 'Cartão' ? pkg?.cardFeePct : 0) || 0; return Math.round(Number(amount) * pct) / 100; };
export const regPaid = (r) => (r.payments || []).reduce((s, p) => s + Number(p.amount || 0), 0);
/* Valor da inscrição já descontada a restituição aplicada. */
export const regTotal = (r) => Math.max(0, Math.round((Number(r.amount || 0) - Number(r.restitution?.abatimentoApplied || 0)) * 100) / 100);
export const regDue = (r) => Math.max(0, Math.round((regTotal(r) - regPaid(r)) * 100) / 100);
export const regStatus = (r) => regDue(r) <= 0 ? 'Quitado' : regPaid(r) > 0 ? 'Parcial' : 'Em aberto';
export const pkgOf = (trip, r) => (trip.packages || []).find(p => p.id === r.packageId) || null;
export const activeRegs = (trip) => (trip.registrations || []).filter(r => r.status !== 'Cancelada');
export const confirmedRegs = (trip) => (trip.registrations || []).filter(r => r.status === 'Confirmada');

export function tripStatus(trip, today = todayIso()) {
  if (trip.cancelled) return 'Cancelada';
  if (trip.endDate && trip.endDate < today) return 'Já rolou';
  if (trip.startDate && trip.startDate <= today) return 'Acontecendo';
  return 'Próxima';
}
export function tripDateLabel(trip) {
  const a = parseDate(trip.startDate), b = parseDate(trip.endDate);
  if (!a) return trip.semester || 'Data a definir';
  const f = (d) => `${d.getDate()} ${MONTHS_SHORT[d.getMonth()].toLowerCase()}`;
  return b && b.getTime() !== a.getTime() ? `${f(a)} a ${f(b)} de ${b.getFullYear()}` : `${f(a)} de ${a.getFullYear()}`;
}
export function salesOpen(trip, today = todayIso()) {
  if (!trip.active || trip.cancelled) return false;
  if (trip.salesStart && today < trip.salesStart) return false;
  if (trip.salesEnd && today > trip.salesEnd) return false;
  return true;
}
export function pkgSold(trip, pkg) { return activeRegs(trip).filter(r => r.packageId === pkg.id && r.status !== 'Lista de espera').length; }
export function pkgLeft(trip, pkg) { return pkg.capacity ? Math.max(0, pkg.capacity - pkgSold(trip, pkg)) : Infinity; }
export function busSeatsTaken(trip, busId) { return activeRegs(trip).filter(r => r.busId === busId&&r.status!=='Lista de espera').length; }
export function needsBus(trip, r) { return !!pkgOf(trip, r)?.includesBus; }
/* Hospedagem e quartos saíram do módulo (cada um se organiza por fora). */
export function needsRoom(trip,r) { return !!trip.manageLodging && !!pkgOf(trip,r)?.includesLodging; }
export function seatIssue(trip,r) {
  if (!needsBus(trip,r)) return '';
  const b=(trip.buses||[]).find(b=>b.id===r.busId), n=Number(r.seat);
  if(!b || !Number.isInteger(n) || n<1 || n>Number(b.seats)) return 'Assento pendente';
  if(activeRegs(trip).some(x=>x!==r && x.status!=='Lista de espera' && x.busId===r.busId && Number(x.seat)===n)) return 'Assento duplicado';
  return '';
}
export function tripReadiness(trip,r) {
 const issues=[];
 if(r.status!=='Confirmada') issues.push('Inscrição não confirmada');
 if(regDue(r)>0) issues.push('Pagamento pendente');
 if(docStatus(trip,r)!=='Aprovado') issues.push('Documentos: '+docStatus(trip,r));
 if(trip.kind==='Intermed' && r.committeeStatus!=='Confirmado pela comissão') issues.push('Comissão pendente');
 const seat=seatIssue(trip,r); if(seat) issues.push(seat);
 if(needsRoom(trip,r)){const room=(trip.rooms||[]).find(x=>x.id===r.roomId);if(!room) issues.push('Quarto pendente');else if(activeRegs(trip).filter(x=>x.roomId===room.id).length>Number(room.capacity)) issues.push('Quarto lotado');}
 return {issues,ready:!issues.length};
}
export function addonPrice(trip, ids = []) { return ids.reduce((s, id) => s + Number((trip.addons || []).find(a => a.id === id)?.price || 0), 0); }
export function pkgPrice(pkg, isSocio) { return isSocio && Number(pkg.socioPrice) > 0 ? Number(pkg.socioPrice) : Number(pkg.price || 0); }

export function docStatus(trip, r) {
  const req = (trip.requiredDocs || []).filter(d => d.required);
  const docs = r.docs || {};
  if (req.some(d => docs[d.id]?.status === 'Recusado')) return 'Recusado';
  if (req.some(d => !docs[d.id])) return 'Faltando';
  if (req.some(d => docs[d.id]?.status !== 'Aprovado')) return 'Em análise';
  return 'Aprovado';
}

export function tripStats(trip) {
  const regs = activeRegs(trip);
  const conf = regs.filter(r => r.status === 'Confirmada');
  const revenue = regs.reduce((s, r) => s + regPaid(r), 0);
  const toReceive = regs.filter(r => r.status !== 'Lista de espera').reduce((s, r) => s + regDue(r), 0);
  const costs = (trip.transactions || []).filter(t => t.kind === 'out').reduce((s, t) => s + Number(t.amount || 0), 0);
  const otherIn = (trip.transactions || []).filter(t => t.kind === 'in').reduce((s, t) => s + Number(t.amount || 0), 0);
  const busNeed = regs.filter(r => r.status !== 'Lista de espera' && needsBus(trip, r));
  const roomNeed = regs.filter(r => r.status !== 'Lista de espera' && needsRoom(trip, r));
  const seats = (trip.buses || []).reduce((s, b) => s + Number(b.seats || 0), 0);
  const beds = (trip.rooms || []).reduce((s, b) => s + Number(b.capacity || 0), 0);
  return {
    total: regs.filter(r => r.status !== 'Lista de espera').length, confirmed: conf.length, pending: regs.filter(r => r.status === 'Pendente').length,
    waitlist: regs.filter(r => r.status === 'Lista de espera').length, cancelled: (trip.registrations || []).filter(r => r.status === 'Cancelada').length,
    revenue, toReceive, costs, otherIn, result: revenue + otherIn - costs,
    docsPending: regs.filter(r => r.status !== 'Lista de espera' && docStatus(trip, r) !== 'Aprovado').length,
    committeePending: conf.filter(r => r.committeeStatus === 'Não enviado' || r.committeeStatus === 'Pendência').length,
    busNeed: busNeed.length, busAssigned: busNeed.filter(r => r.busId && r.seat).length, seats,
    roomNeed: roomNeed.length, roomAssigned: roomNeed.filter(r => r.roomId).length, beds,
    checkGo: regs.filter(r => r.checkin?.go).length, checkBack: regs.filter(r => r.checkin?.back).length
  };
}

export function newRegCode(trip) { return `${(trip.slug || 'VG').slice(0, 4).toUpperCase()}-${shortCode().slice(0, 5)}`; }

/* Cria a inscrição. Se o pacote está lotado, entra na lista de espera. */
export function buildRegistration(trip, data, { isSocio = false, channel = 'Site' } = {}) {
  const pkg = (trip.packages || []).find(p => p.id === data.packageId);
  if(!pkg || pkg.active===false) throw new Error('Pacote indisponível.');
  const cpf=cpfDigits(data.cpf);
  if(cpf && cpf.length!==11) throw new Error('CPF precisa ter 11 dígitos.');
  if(cpfDuplicate(trip,cpf)) throw new Error('CPF já inscrito nesta viagem.');
  if(pkgLeft(trip,pkg)<=0 && trip.allowWaitlist===false) throw new Error('Pacote lotado.');
  const full = pkg && pkgLeft(trip, pkg) <= 0;
  const amount = pkg ? pkgPrice(pkg, isSocio) + addonPrice(trip, data.addons || []) : 0;
  return {
    id: uid('reg'), code: newRegCode(trip), createdAt: new Date().toISOString(), channel,
    name: '', cpf: '', rg: '', birth: '', email: '', whatsapp: '', turma: '', gender: '', shirtSize: '', emergencyName: '', emergencyPhone: '', healthNotes: '', modalities: [],
    ...data, cpf, packageId: pkg?.id || '', addons: data.addons || [], socio: !!isSocio, amount: Math.round(amount * 100) / 100,
    installments: Math.min(Math.max(1,Number(trip.maxInstallments)||1), Math.max(1, Math.floor(Number(data.installments)||1))), payments: data.payments || [], docs: data.docs || {},
    status: full ? 'Lista de espera' : (data.status || 'Pendente'), committeeStatus: 'Não enviado', busId: '', seat: '', roomId: '', checkin: {}, notes: data.notes || '', history: []
  };
}
export function addPayment(r, { amount, method = 'Pix', date = todayIso(), note = '' }) {
  const value=Math.round(Number(amount)*100)/100;
  if(['Cancelada','Lista de espera'].includes(r.status) || !Number.isFinite(value) || value<=0 || value>regDue(r)) throw new Error('Pagamento inválido ou acima do saldo da inscrição.');
  (r.payments = r.payments || []).push({ id: uid('pay'), amount: Math.round(Number(amount) * 100) / 100, method, date, note });
  if (regDue(r) <= 0.009 && r.status === 'Pendente') r.status = 'Confirmada';
}
export function logReg(r, text, by = '') { (r.history = r.history || []).unshift({ at: new Date().toISOString(), text, by }); }

/* Distribui automaticamente assentos (em ordem de inscrição) e quartos (por gênero e turma). */
export function autoSeats(trip) {
  const need = activeRegs(trip).filter(r => r.status !== 'Lista de espera' && needsBus(trip, r)).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  let n = 0;
  for (const r of need) {
    if (r.busId && r.seat) continue;
    for (const b of trip.buses || []) {
      const taken = new Set(activeRegs(trip).filter(x => x!==r&&x.status!=='Lista de espera'&&x.busId === b.id).map(x => Number(x.seat)));
      for (let s = 1; s <= Number(b.seats || 0); s++) if (!taken.has(s)) { r.busId = b.id; r.seat = String(s); n++; break; }
      if (r.busId && r.seat) break;
    }
  }
  return n;
}
export function autoRooms(trip) {
  const need = activeRegs(trip).filter(r => r.status !== 'Lista de espera' && needsRoom(trip, r) && !r.roomId).sort((a, b) => (a.gender || '').localeCompare(b.gender || '') || (a.turma || '').localeCompare(b.turma || ''));
  let n = 0;
  for (const r of need) {
    const fit = (trip.rooms || []).find(room => {
      const occ = activeRegs(trip).filter(x => x.roomId === room.id);
      if (occ.length >= Number(room.capacity || 0)) return false;
      if (room.gender && room.gender !== 'Misto' && r.gender && room.gender !== r.gender) return false;
      return true;
    });
    if (fit) { r.roomId = fit.id; n++; }
  }
  return n;
}

export function newTrip(name = 'Nova viagem') {
  const y = new Date().getFullYear();
  return {
    id: uid('trip'), name, slug: name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), kind: 'Intermed', semester: '', city: '', venue: '',
    startDate: '', endDate: '', departure: { date: '', time: '', place: 'Estacionamento da Faculdade de Medicina — UFMT' }, returnTrip: { date: '', time: '', place: '' },
    image: '', description: '', organizer: '', organizerEmail: '', active: false, published: false, salesStart: '', salesEnd: '', docsDeadline: '', committeeDeadline: '',
    requiredDocs: [{ id: uid('doc'), label: 'Comprovante de matrícula', required: true }, { id: uid('doc'), label: 'Documento com foto (RG ou CNH)', required: true }],
    packages: [{ id: uid('pk'), name: 'Pacote', desc: 'Inscrição nos jogos e festas', price: 0, socioPrice: 0, includesBus: false, includesLodging: false, capacity: 0, active: true }],
    addons: [], buses: [], rooms: [], schedule: [], tasks: [], notices: [], transactions: [], registrations: [],
    maxInstallments: 3, allowWaitlist: true, askShirt: true, askModalities: true, askHealth: true, refundPolicy: `Cancelamento com reembolso integral até 30 dias antes da viagem; depois disso, só se outra pessoa assumir a vaga.`,
    postPurchaseMsg: 'Inscrição recebida! A tesouraria da Metralha confere seus documentos e o pagamento e envia seus dados para a comissão organizadora.', createdAt: new Date().toISOString(), year: y
  };
}

export function migrateTrips(state) {
  for (const t of state.trips || []) {
    if (t.packages) continue;
    const base = newTrip(t.name);
    const pkA = { id: uid('pk'), name: 'Somente pacote', desc: 'Inscrição nos jogos, festas e kit do atleta. Transporte por conta própria.', price: Number(t.pricePackage || 0), socioPrice: Math.max(0, Number(t.pricePackage || 0) - 40), includesBus: false, includesLodging: true, capacity: 0, active: true };
    const pkB = { id: uid('pk'), name: 'Pacote + ônibus', desc: 'Tudo do pacote + ida e volta no ônibus da Metralha.', price: Number(t.pricePackageBus || 0), socioPrice: Math.max(0, Number(t.pricePackageBus || 0) - 40), includesBus: true, includesLodging: true, capacity: Number(t.busCapacity || 46), active: true };
    const docs = [{ id: uid('doc'), label: 'Comprovante de matrícula UFMT', required: true }, { id: uid('doc'), label: 'Documento oficial com foto (RG ou CNH)', required: true }];
    Object.assign(t, { ...base, ...t, published: t.published ?? true, id: t.id, name: t.name, slug: t.id.replace(/^trip-/, ''), packages: [pkA, pkB], requiredDocs: docs, organizer: t.organizer || '', postPurchaseMsg: base.postPurchaseMsg });
    if (t.id === 'trip-pantanal') Object.assign(t, { kind: 'Intermed', city: 'Campo Grande — MS', venue: 'Complexo esportivo da UFMS', startDate: '2027-05-01', endDate: '2027-05-04', salesEnd: '2027-04-10', docsDeadline: '2027-04-12', committeeDeadline: '2027-04-15', departure: { date: '2027-04-30', time: '22:00', place: 'Estacionamento da Faculdade de Medicina — UFMT Cuiabá' }, returnTrip: { date: '2027-05-04', time: '14:00', place: 'Alojamento dos atletas — Campo Grande' }, description: 'O maior encontro das atléticas de Medicina do Pantanal: **4 dias de jogos, festas e torcida**. A Metralha leva atletas, bateria e torcida.' });
    if (t.id === 'trip-co') Object.assign(t, { kind: 'Intermed', city: 'Goiânia — GO', startDate: '2027-10-08', endDate: '2027-10-11', description: 'Intermed Centro-Oeste: a competição regional que reúne as atléticas de Medicina do Centro-Oeste.' });
    t.buses = t.busCapacity ? [{ id: uid('bus'), name: 'Ônibus 1', seats: Number(t.busCapacity), company: '', plate: '', driver: '', phone: '', layout: '2+2' }] : [];
    t.rooms = []; t.schedule = t.id === 'trip-pantanal' ? [
      { id: uid('sc'), date: '2027-04-30', time: '22:00', title: 'Saída do ônibus', place: 'Faculdade de Medicina — UFMT' },
      { id: uid('sc'), date: '2027-05-01', time: '09:00', title: 'Chegada, credenciamento e abertura', place: 'Campo Grande' },
      { id: uid('sc'), date: '2027-05-02', time: '08:00', title: 'Jogos — fase de grupos', place: 'Complexo esportivo' },
      { id: uid('sc'), date: '2027-05-03', time: '23:00', title: 'Festa oficial', place: 'A definir pela comissão' },
      { id: uid('sc'), date: '2027-05-04', time: '14:00', title: 'Retorno para Cuiabá', place: 'Alojamento' }
    ] : [];
    t.tasks = t.id === 'trip-pantanal' ? [
      { id: uid('tk'), text: 'Fechar contrato do ônibus', due: '2027-03-20', owner: 'Eventos', done: true },
      { id: uid('tk'), text: 'Enviar lista de atletas para a comissão', due: t.committeeDeadline || '', owner: 'Tesouraria', done: false },
      { id: uid('tk'), text: 'Encomendar camisetas do Intermed', due: '2027-04-05', owner: 'Produtos', done: false }
    ] : [];
    t.addons = t.id === 'trip-pantanal' ? [{ id: uid('ad'), name: 'Camiseta oficial do Intermed', price: 60, capacity: 0 }, { id: uid('ad'), name: 'Abadá da festa', price: 35, capacity: 0 }] : [];
    for (const r of t.registrations || []) {
      const bus = r.option === 'pacote_onibus';
      r.packageId = bus ? pkB.id : pkA.id; r.code = r.code || newRegCode(t);
      r.createdAt = r.createdAt || (parseDate(r.date) || new Date()).toISOString(); r.whatsapp = r.whatsapp || '';
      r.payments = [{ id: uid('pay'), amount: Number(r.amount || 0), method: r.payment || 'Pix', date: (r.createdAt || '').slice(0, 10), note: '' }];
      r.installments = 1; r.addons = []; r.socio = false; r.status = 'Confirmada';
      r.docs = {}; if (r.docMatricula) r.docs[docs[0].id] = { name: r.docMatricula, data: '', status: 'Aprovado', at: r.createdAt }; if (r.docId) r.docs[docs[1].id] = { name: r.docId, data: '', status: 'Em análise', at: r.createdAt };
      r.committeeStatus = r.committeeStatus === 'Enviado à Comissão' ? 'Enviado' : 'Não enviado';
      r.busId = bus && t.buses[0] ? t.buses[0].id : ''; r.seat = ''; r.roomId = ''; r.checkin = {}; r.history = [];
      r.gender = r.gender || ''; r.shirtSize = r.shirtSize || ''; r.emergencyName = ''; r.emergencyPhone = ''; r.healthNotes = ''; r.modalities = [];
    }
    if (t.buses[0]) autoSeats(t);
  }
  state.activeTripId = state.activeTripId || state.trips?.[0]?.id || '';
}
