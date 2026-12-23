import { migrateState } from './migrate.js';
export { migrateState };
const STORAGE_KEY = 'metralha_gestao_v4';

export const BRAND = {
  name: 'Atlética Metralha',
  legalName: 'Associação Atlética Acadêmica Paulo Henrique Kohatsu (A.A.A.P.H.K.)',
  cnpj: '31.736.574/0001-56',
  address: 'Rua Singapura, nº 427, Casa 12, Jardim Shangri-La, CEP 78070-215, Cuiabá-MT',
  whatsapp: '(65) 9964-6528',
  whatsappLink: 'https://wa.me/556599646528',
  supportWhatsapp: '(65) 99806-8880',
  email: 'contato@atleticametralha.com.br',
  pickupContact: 'Isabela Pizzol - T75',
  logoSvg: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/03/logo-atletica-metralha-otimizado.svg',
  favicon: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/01/cropped-favicon-duas-estrelas-180x180.png',
  paymentBadgesSvg: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/logo-formas-de-pagamento-pix-pagbank-paypal.svg',
  banners: {
    heroAssoc: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/Metralha-2026-370x444.jpeg',
    heroLoja: 'https://www.atleticametralha.com.br/wp-content/uploads/2024/11/jersey-banner-370x444.jpeg',
    heroBateria: 'https://www.atleticametralha.com.br/wp-content/uploads/2022/01/bateria-500px-370x444.jpg',
    catBandana: 'https://www.atleticametralha.com.br/wp-content/uploads/2023/08/bandana-vermelha-azul-02-pagina-inicial.png',
    catBucket: 'https://www.atleticametralha.com.br/wp-content/uploads/2023/08/bucket-azul-2-fundo-transparente-2.png',
    catCamiseta: 'https://www.atleticametralha.com.br/wp-content/uploads/2023/08/camiseta-dry-fit-nova-02-pagina-inicial.png',
    catCropped: 'https://www.atleticametralha.com.br/wp-content/uploads/2023/08/bucket-azul-02-pagina-inicial.png'
  },
  socials: {
    instagram: 'https://www.instagram.com/atleticametralha/',
    bateriaInstagram: 'https://www.instagram.com/bateriametralha/',
    tiktok: 'https://www.tiktok.com/@atleticametralha',
    youtube: 'https://www.youtube.com/channel/UC0XohoRCMhGqWdoNMshHK8Q',
    x: 'https://x.com/tweetralha',
    facebook: 'https://www.facebook.com/atleticametralha'
  }
};

export const DEFAULT_STATE = {
  activeOrgId: 'org-metralha',
  activeEventId: '',
  user: { name: '', initials: '', email: '', phone: '', role: '', isSocio: false },
  orgs: [
    { id: 'org-metralha', initials: '🦁', name: 'Atlética Metralha', subtitle: 'Medicina UFMT • A.A.A.P.H.K.', role: 'Administrador', institution: 'Universidade Federal de Mato Grosso (UFMT — Cuiabá)', cnpj: '31.736.574/0001-56' },
    { id: 'org-bateria', initials: '🥁', name: 'Bateria Metralha', subtitle: '@bateriametralha • ~80 ritmistas', role: 'Coordenador', institution: 'Medicina UFMT — Cuiabá', cnpj: '31.736.574/0001-56' }
  ],
  orgDocs: [],
  storeConfig: {
    primaryColor: '#C01A1A',
    slug: 'metralha.vercel.app',
    tagline: 'Agora os produtos Metralha podem ser adquiridos na nossa loja virtual e os associados ganham desconto ao fazerem login no site e concluírem a compra.',
    pickupInstructions: 'Combine a retirada ou troca dos produtos diretamente pelo WhatsApp com Isabela Pizzol - T75 ou pelo atendimento oficial (65) 9964-6528.',
    sellerEmail: 'contato@atleticametralha.com.br',
    sellerPhone: '(65) 9964-6528',
    receivingAccountId: '',
    autoPix: true,
    acceptCard: true,
    isOnline: true,
    publicLinks: [
      { id: 'l1', title: 'Instagram @atleticametralha', url: 'https://www.instagram.com/atleticametralha/' },
      { id: 'l2', title: 'Bateria @bateriametralha', url: 'https://www.instagram.com/bateriametralha/' },
      { id: 'l3', title: 'WhatsApp Oficial (65) 9964-6528', url: 'https://wa.me/556599646528' },
      { id: 'l4', title: 'TikTok @atleticametralha', url: 'https://www.tiktok.com/@atleticametralha' }
    ]
  },
  polls: [],
  agenda: [],
  /* ==================== CATÁLOGO REAL OFICIAL (27 PRODUTOS DE ATLETICAMETRALHA.COM.BR) ==================== */
  products: [
    {
      id: 'p1', name: 'CANECA METRALHA 2026', category: 'Caneca', price: 40.00, socioPrice: 30.00, stock: 50,
      emoji: '🍺', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/09/WhatsApp-Image-2026-09-19-at-19.46.12.jpeg',
      published: true, promo: false, isKit: false, options: ['Único'], colors: ['Azul escuro'], note: 'Disponível por encomenda'
    },
    {
      id: 'p2', name: 'TIRANTE METRALHA 2026', category: 'Acessórios', price: 25.00, socioPrice: 20.00, stock: 60,
      emoji: '🎗️', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/09/WhatsApp-Image-2026-09-19-at-19.46.7.jpeg',
      published: true, promo: false, isKit: false, options: ['Único'], colors: ['Azul escuro'], note: 'Disponível por encomenda'
    },
    {
      id: 'p3', name: 'BIQUÍNI COLEÇÃO SUMMER – COM BOJO', category: 'Kit Tardezinha', price: 95.00, socioPrice: 70.00, stock: 25,
      emoji: '👙', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/07/WhatsApp-Image-2026-07-21-at-12.45.46.jpeg',
      published: true, promo: false, isKit: false, options: ['P', 'M', 'G', 'GG'], colors: ['Azul', 'Vermelho']
    },
    {
      id: 'p4', name: 'BIQUÍNI COLEÇÃO SUMMER – SEM BOJO', category: 'Kit Tardezinha', price: 90.00, socioPrice: 65.00, stock: 25,
      emoji: '👙', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/07/WhatsApp-Image-2026-07-20-at-16.44.51.jpeg',
      published: true, promo: false, isKit: false, options: ['P', 'M', 'G', 'GG'], colors: ['Azul', 'Vermelho']
    },
    {
      id: 'p5', name: 'LEQUE COLEÇÃO SUMMER', category: 'Kit Tardezinha', price: 75.00, socioPrice: 50.00, stock: 14,
      emoji: '🪭', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/07/WhatsApp-Image-2026-07-21-at-13.19.19.jpeg',
      published: true, promo: false, isKit: false, options: ['Único'], colors: ['Azul', 'Vermelho']
    },
    {
      id: 'p6', name: 'SHORT DOLL FEMININO COLEÇÃO SUMMER', category: 'Kit Tardezinha', price: 95.00, socioPrice: 70.00, stock: 30,
      emoji: '🩳', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/07/WhatsApp-Image-2026-07-21-at-12.45.45h.jpeg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XG'], colors: ['Azul'], note: 'Tecido Dry'
    },
    {
      id: 'p7', name: 'SHORT MASCULINO COLEÇÃO SUMMER', category: 'Kit Tardezinha', price: 100.00, socioPrice: 75.00, stock: 30,
      emoji: '🩳', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/07/WhatsApp-Image-2026-07-21-at-12.45.45.jpeg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XG'], colors: ['Azul'], note: 'Tecido Tectel'
    },
    {
      id: 'p8', name: 'CAMISETA OVERSIZED', category: 'Camiseta e abadá', price: 120.00, socioPrice: 95.00, stock: 40,
      emoji: '👕', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/WhatsApp-Image-2026-01-18-at-09.51.40.jpeg',
      published: true, promo: true, isKit: false, options: ['P', 'M', 'G', 'GG'], colors: ['Azul escuro', 'Branco'], note: 'Limite: 1 por associado'
    },
    {
      id: 'p9', name: 'CROPPED BABYTEE', category: 'Cropped', price: 100.00, socioPrice: 75.00, stock: 35,
      emoji: '👚', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/WhatsApp-Image-2026-01-18-at-09.51.39.jpeg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', '3G', '4G'], colors: ['Azul escuro', 'Branco']
    },
    {
      id: 'p10', name: 'SHORT MOLETOM COM BOLSO', category: 'Short', price: 110.00, socioPrice: 85.00, stock: 28,
      emoji: '🩳', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/03/Captura-de-tela-2026-03-20-145929.png',
      published: true, promo: false, isKit: false, options: ['P', 'M', 'G', 'GG', 'XG'], colors: ['Azul escuro']
    },
    {
      id: 'p11', name: 'SHORT SAIA CHEERS', category: 'Short', price: 115.00, socioPrice: 90.00, stock: 22,
      emoji: '👗', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/03/Captura-de-tela-2026-03-20-150742.png',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG'], colors: ['Azul escuro']
    },
    {
      id: 'p12', name: 'SHORTS MASCULINO COLEÇÃO RUNAWAY', category: 'Short', price: 90.00, socioPrice: 70.00, stock: 30,
      emoji: '🩳', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/02/Gemini_Generated_Image_7snv3t7snv3t7snv.jpg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XGG', 'EXGG'], colors: ['Azul escuro']
    },
    {
      id: 'p13', name: 'TOP MULA MANCA CHEERS', category: 'Top', price: 115.00, socioPrice: 90.00, stock: 24,
      emoji: '👚', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/03/Colecao-Kit-Intermed.jpg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'XG', 'XGG'], colors: ['Azul escuro']
    },
    {
      id: 'p14', name: 'TUBE TOP', category: 'Top', price: 110.00, socioPrice: 85.00, stock: 24,
      emoji: '👚', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/03/tube.jpeg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XGG'], colors: ['Azul escuro']
    },
    {
      id: 'p15', name: 'Adesivo Metralha – Medicina UFMT', category: 'Adesivo', price: 15.00, socioPrice: 10.00, stock: 93,
      emoji: '🦁', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/09/adesivo-metralha-sem-nome.jpg',
      published: true, promo: false, isKit: false, options: ['12,5 x 14,5 cm'], colors: ['Azul', 'Vermelho'], note: 'Vinil com proteção UV'
    },
    {
      id: 'p16', name: 'Body Metralha', category: 'Body', price: 115.00, socioPrice: 95.00, stock: 26,
      emoji: '👚', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/10/METRALHA-46.jpg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XGG', 'XXGG'], colors: ['Azul', 'Branco']
    },
    {
      id: 'p17', name: 'ABADÁ – VIII INTERMED PANTANAL', category: 'Intermed', price: 70.00, socioPrice: 60.00, stock: 1,
      emoji: '🎽', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/03/Design-sem-nome-1.jpg',
      published: true, promo: false, isKit: false, options: ['P (Baby Look)', 'M (Baby Look)', 'G (Baby Look)', 'P', 'M', 'G', 'GG'], colors: ['Azul']
    },
    {
      id: 'p18', name: 'Bandana Metralha', category: 'Bandana', price: 60.00, socioPrice: 50.00, stock: 30,
      emoji: '🧣', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/05/WhatsApp-Image-2025-05-16-at-15.12.18.jpeg',
      published: true, promo: false, isKit: false, options: ['60x60cm'], colors: ['Azul', 'Vermelho']
    },
    {
      id: 'p19', name: 'Moletinho Metralha 2025', category: 'Moletom', price: 210.00, socioPrice: 185.00, stock: 18,
      emoji: '🧥', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/08/row-1-column-3-1.jpg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XGG', 'EXGG'], colors: ['Azul', 'Off white'], note: 'Gola alta'
    },
    {
      id: 'p20', name: 'Moletom Medicina 1980 – 2025', category: 'Moletom', price: 210.00, socioPrice: 185.00, stock: 20,
      emoji: '🧥', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/08/row-1-column-2-1.jpg',
      published: true, promo: true, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', 'XGG', 'EXGG'], colors: ['Azul', 'Branco'], note: 'Estampa bordada'
    },
    {
      id: 'p21', name: 'PAR DE MEIAS METRALHA 2025', category: 'Meias', price: 30.00, socioPrice: 20.00, stock: 45,
      emoji: '🧦', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/06/IMG_2800.jpg',
      published: true, promo: false, isKit: false, options: ['Único'], colors: ['Branco', 'Preto']
    },
    {
      id: 'p22', name: 'TIRANTE 20 ANOS – VIII INTERMED PANTANAL', category: 'Intermed', price: 15.00, socioPrice: 12.00, stock: 26,
      emoji: '🎗️', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/03/3.jpg',
      published: true, promo: false, isKit: false, options: ['35mm'], colors: ['Azul'], note: 'Abridor + meia-argola'
    },
    {
      id: 'p23', name: 'Top Dupla Face', category: 'Top', price: 90.00, socioPrice: 75.00, stock: 19,
      emoji: '👚', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/03/TOP-5-1.jpg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG'], colors: ['Branco']
    },
    {
      id: 'p24', name: 'CALÇA CARGO – METRALHA', category: 'Calças', price: 150.00, socioPrice: 125.00, stock: 16,
      emoji: '👖', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2024/09/calca-cargo-01.jpeg',
      published: true, promo: false, isKit: false, options: ['3P', 'PP', 'P', 'M', 'G', 'GG', '3G'], colors: ['Azul escuro'], note: 'Microfibra'
    },
    {
      id: 'p25', name: 'ÓCULOS – VII INTERMED PANTANAL', category: 'Óculos', price: 30.00, socioPrice: 20.00, stock: 37,
      emoji: '🕶️', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2024/04/Oculos-Metralha-1.jpg',
      published: true, promo: false, isKit: false, options: ['Único'], colors: ['Azul']
    },
    {
      id: 'p26', name: 'CROPPED OVERSIZED – METRALHA', category: 'Cropped', price: 70.00, socioPrice: 55.00, stock: 24,
      emoji: '👚', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2024/07/cropped-oversized-preto.jpeg',
      published: true, promo: false, isKit: false, options: ['PP', 'P', 'M', 'G', 'GG', '3G', '4G'], colors: ['Preto', 'Branco'], note: '100% algodão'
    },
    {
      id: 'p27', name: 'SHOULDER BAG', category: 'ShoulderBag', price: 85.00, socioPrice: 70.00, stock: 5,
      emoji: '🎒', img: 'https://www.atleticametralha.com.br/wp-content/uploads/2025/01/Imagem-do-WhatsApp-de-2025-01-21-as-19.39.00_b3c1504c.jpg',
      published: true, promo: false, isKit: false, options: ['20x14x6cm'], colors: ['Azul escuro']
    }
  ],
  coupons: [],
  orders: [],
  forms: [],
  events: [],
  members: [],
  /* ==================== PLANOS REAIS 2026 DE ATLETICAMETRALHA.COM.BR ==================== */
  plans: [
    {
      id: 'pl-1', name: 'ASSOCIAÇÃO 2026', category: 'Acadêmico', price: 190.00, period: 'ano (até 31/12/2026)', published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/academico-associacao-2026.jpeg',
      perks: 'Grupo de Associados no WhatsApp • Desconto na loja Metralha • Desconto nos parceiros do leão • Produtos exclusivos • Desconto em eventos • Pacote Intermed'
    },
    {
      id: 'pl-2', name: 'REASSOCIAÇÃO 2026', category: 'Acadêmico', price: 165.00, period: 'ano (até 31/12/2026)', published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/academico-reassociacao-2026.jpeg',
      perks: 'Para quem já foi associado em 2025 (verificação de cadastro) • Todos os 6 benefícios de associado Metralha 2026'
    },
    {
      id: 'pl-3', name: 'TURMA 79 – ASSOCIAÇÃO 2026', category: 'Acadêmico', price: 79.00, period: 'ano (promocional calouros)', published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/academico-associacao-2026.jpeg',
      perks: 'Plano promocional exclusivo para calouros da Turma 79 • Todos os descontos na loja, eventos, parceiros e pacote Intermed'
    },
    {
      id: 'pl-4', name: 'FORMANDOS (TURMA 66) – ASSOCIAÇÃO 2026', category: 'Acadêmico', price: 85.00, period: 'ano (até 31/12/2026)', published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/associacao-formandos.jpeg',
      perks: 'Condição especial para formandos da Turma 66 (mediante verificação de matrícula) • Todos os benefícios de associado'
    },
    {
      id: 'pl-5', name: 'EGRESSO (ASSINATURA MENSAL) – ASSOCIADO 2026', category: 'Egresso', price: 40.00, period: 'mês (recorrente)', published: true, recurring: true,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/associacao-mensal-egressos.jpeg',
      perks: 'Renovação automática mensal no cartão de crédito • Apoie a Metralha e tenha descontos exclusivos na loja, eventos e parceiros'
    },
    {
      id: 'pl-6', name: 'EGRESSO (ANUIDADE) – ASSOCIADO 2026', category: 'Egresso', price: 480.00, period: 'ano (pagamento único)', published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/associacao-mensal-egressos.jpeg',
      perks: 'Anuidade única para médicos egressos da UFMT • Todos os benefícios do clube de associados e apoio direto às modalidades'
    }
  ],
  partners: [],
  accounts: [],
  transactions: [],
  reconciliations: [],
  financialHistory: [],
  /* Modalidades: preenchidas pela migração a partir de content.js (horários reais do site antigo). */
  sports: [],
  athletes: [],
  sportRequests: [],
  trips: []
};

function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }
let lastSnapshot;
let readFailed = false;

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || (event.key !== STORAGE_KEY && event.key !== null)) return;
    if (event.newValue === lastSnapshot) return;
    storageWarning('Outra aba atualizou os dados. Copie edições em andamento e recarregue para continuar.');
  });
}

function storageWarning(message) {
  if (typeof document === 'undefined') return;
  let notice = document.getElementById('storageWarning');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'storageWarning';
    notice.setAttribute('role', 'alert');
    notice.style.cssText = 'position:fixed;bottom:12px;left:4%;right:4%;z-index:100000;background:#802128;color:white;padding:12px;border-radius:10px;font:14px/1.45 sans-serif';
    document.body.appendChild(notice);
  }
  notice.textContent = message;
}

export function loadState() {
  try {
    lastSnapshot = localStorage.getItem(STORAGE_KEY);
    const stored = lastSnapshot === null ? {} : JSON.parse(lastSnapshot);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) throw new Error('Formato inválido');
    return migrateState({ ...deepClone(DEFAULT_STATE), ...stored });
  } catch {
    readFailed = true;
    storageWarning('Falha ao ler os dados locais. A cópia anterior foi preservada. Recarregue antes de editar.');
    return migrateState(deepClone(DEFAULT_STATE));
  }
}

export function saveState(state) {
  if (readFailed) return false;
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    const next = JSON.stringify(state);
    if (current !== lastSnapshot && current !== next) {
      storageWarning('Dados modificados em outra aba. Alterações desta aba não foram salvas. Copie suas edições e recarregue.');
      return false;
    }
    if (current !== next) localStorage.setItem(STORAGE_KEY, next);
    lastSnapshot = next;
    if (typeof document !== 'undefined') document.getElementById('storageWarning')?.remove();
    return true;
  } catch {
    storageWarning('Não foi possível salvar neste aparelho. Verifique o espaço disponível e as permissões do navegador.');
    return false;
  }
}

export function resetState() {
  const initial = migrateState(deepClone(DEFAULT_STATE));
  const snapshot = JSON.stringify(initial);
  localStorage.setItem(STORAGE_KEY, snapshot);
  lastSnapshot = snapshot;
  readFailed = false;
  return initial;
}
/* Endereço da loja. No endereço da diretoria a raiz "/" volta para o painel, por isso os links públicos usam este. */
export const siteUrl = () => typeof location !== 'undefined' && /^(localhost|127\.|\[::1\])/.test(location.hostname) ? location.origin : 'https://metralha.vercel.app';
export function fmtBRL(val) { return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
export function totalBalance(state) { return state.accounts.filter(a => a.active).reduce((s, a) => s + Number(a.balance || 0), 0); }
export function esc(str) { return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
export function downloadCsv(filename, rows) {
  const csv = rows.join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

export function getOptionStock(p) {
  const opts = (p.options && p.options.length) ? p.options : ['Único'];
  if (p.stockByOption && typeof p.stockByOption === 'object') {
    const out = {};
    opts.forEach(o => { out[o] = Number(p.stockByOption[o] ?? 0); });
    return out;
  }
  const base = Math.floor((p.stock || 0) / opts.length);
  let rem = (p.stock || 0) - base * opts.length;
  const out = {};
  opts.forEach(o => { out[o] = base + (rem > 0 ? 1 : 0); if (rem > 0) rem--; });
  return out;
}

import { qrSvg } from './qr.js';
export function renderQrSvg(code, size = 104) {
  const raw = String(code || 'METRALHA');
  try { return qrSvg(raw, size); } catch {
    return qrSvg(raw.slice(0, 500), size);
  }
}

export const DEFAULT_ROLE_PERMS = {
  'Presidência': { lojinha: true, eventos: true, viagens: true, membros: true, esportes: true, agenda: true, portaria: true },
  'Produtos': { lojinha: true, eventos: false, viagens: false, membros: false, esportes: false, agenda: true, portaria: false },
  'Eventos': { lojinha: false, eventos: true, viagens: true, membros: false, esportes: false, agenda: true, portaria: true },
  'Esportes': { lojinha: false, eventos: false, viagens: true, membros: false, esportes: true, agenda: true, portaria: false },
  'Bateria': { lojinha: false, eventos: true, viagens: true, membros: false, esportes: true, agenda: true, portaria: false }
};
