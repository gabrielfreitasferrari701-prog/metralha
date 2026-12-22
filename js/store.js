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
  activeEventId: 'ev-1',
  user: {
    name: 'Gabriel Ferrari',
    initials: 'GF',
    email: 'gabriel@atleticametralha.com.br',
    phone: '(65) 99999-0001',
    role: 'Tesouraria • Medicina UFMT',
    isSocio: true,
    socioPlan: 'ASSOCIAÇÃO 2026',
    socioSince: '10/01/2026',
    socioCode: 'AAAPHK-2026-0042'
  },
  orgs: [
    { id: 'org-metralha', initials: '🦁', name: 'Atlética Metralha', subtitle: 'Medicina UFMT • A.A.A.P.H.K.', members: 214, role: 'Administrador', code: 'METRALHA-2026', institution: 'Universidade Federal de Mato Grosso (UFMT — Cuiabá)', cnpj: '31.736.574/0001-56' },
    { id: 'org-bateria', initials: '🥁', name: 'Bateria Metralha', subtitle: '@bateriametralha • ~80 ritmistas', members: 80, role: 'Coordenador', code: 'BATERIA-2026', institution: 'Medicina UFMT — Cuiabá', cnpj: '31.736.574/0001-56' },
    { id: 'org-formatura', initials: '🎓', name: 'Comissão Medicina UFMT', subtitle: 'Turmas Cuiabá', members: 92, role: 'Tesoureiro', code: 'MEDUFMT-2026', institution: 'Faculdade de Medicina — UFMT', cnpj: '31.736.574/0001-56' }
  ],
  orgDocs: [
    { id: 'doc-1', name: 'Estatuto Social A.A.A.P.H.K. (Atualizado 2026).pdf', type: 'Estatuto', date: '12/01/2026' },
    { id: 'doc-2', name: 'Ata de Posse Diretoria 2026.pdf', type: 'Ata', date: '05/02/2026' },
    { id: 'doc-3', name: 'Regulamento Interno — Intermed CO & Pantanal.pdf', type: 'Regulamento', date: '18/03/2026' }
  ],
  storeConfig: {
    primaryColor: '#C01A1A',
    slug: 'metralha.vercel.app',
    tagline: 'Agora os produtos Metralha podem ser adquiridos na nossa loja virtual e os associados ganham desconto ao fazerem login no site e concluírem a compra.',
    pickupInstructions: 'Combine a retirada ou troca dos produtos diretamente pelo WhatsApp com Isabela Pizzol - T75 ou pelo atendimento oficial (65) 9964-6528.',
    sellerEmail: 'contato@atleticametralha.com.br',
    sellerPhone: '(65) 9964-6528',
    receivingAccountId: 'acc-1',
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
  polls: [
    {
      id: 'poll-1',
      question: 'Qual será o destaque da próxima edição do Automotivo da Metralha?',
      votedOptionId: null,
      options: [
        { id: 'o1', label: 'Abertura com Bateria Metralha + Open Bar Tricolor', votes: 54 },
        { id: 'o2', label: 'Palco 360° Selva (Eletrônica & Funk)', votes: 38 },
        { id: 'o3', label: 'Esquenta Oficial Intermed CO', votes: 46 }
      ]
    }
  ],
  agenda: [
    { id: 'ag1', date: '2026-12-05', time: '19:00', title: 'Treino Futsal Masculino', category: 'Esportes', location: 'Ginásio UFMT Cuiabá', visibility: 'Toda a turma' },
    { id: 'ag2', date: '2026-12-12', time: '14:00', title: 'Reunião Diretoria A.A.A.P.H.K.', category: 'Gestão', location: 'FCM / UFMT', visibility: 'Privado (Diretoria)' },
    { id: 'ag3', date: '2026-12-16', time: '18:00', title: 'Ensaio Bateria Metralha (Ter/Sex)', category: 'Esportes', location: 'Campus Cuiabá', visibility: 'Toda a turma' },
    { id: 'ag4', date: '2026-12-20', time: '22:00', title: 'Automotivo da Metralha', category: 'Evento', location: 'Cuiabá — MT', visibility: 'Público' },
    { id: 'ag5', date: '2026-12-27', time: '16:00', title: 'Retirada Coleção Summer & 2026', category: 'Lojinha', location: 'Sede Metralha — UFMT', visibility: 'Toda a turma' }
  ],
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
  coupons: [
    { id: 'c1', code: 'SELVA15', discountPct: 15, uses: 27, unlimited: true, onePerPerson: false, active: true },
    { id: 'c2', code: 'TURMA79', discountPct: 10, uses: 14, unlimited: false, onePerPerson: true, active: true }
  ],
  orders: [
    {
      id: 'ord-101', buyer: 'Lucas Mendes', whatsapp: '(65) 99812-3344', items: '1x CAMISETA OVERSIZED (G), 1x CANECA METRALHA 2026',
      lineItems: [{ name: 'CAMISETA OVERSIZED (G)', qty: 1, pickedUp: true }, { name: 'CANECA METRALHA 2026', qty: 1, pickedUp: false }],
      pickedUpByOther: false, otherPersonName: '', total: 125.00, payment: 'Pix', status: 'Aprovado', date: '16/12/2026 14:12'
    },
    {
      id: 'ord-102', buyer: 'Marina Costa', whatsapp: '(65) 98765-1100', items: '1x Moletom Medicina 1980 – 2025 (M)',
      lineItems: [{ name: 'Moletom Medicina 1980 – 2025 (M)', qty: 1, pickedUp: true }],
      pickedUpByOther: false, otherPersonName: '', total: 185.00, payment: 'PagSeguro', status: 'Aprovado', date: '16/12/2026 11:40'
    },
    {
      id: 'ord-103', buyer: 'Pedro Oliveira', whatsapp: '(65) 99123-7788', items: '2x CANECA METRALHA 2026, 2x TIRANTE METRALHA 2026',
      lineItems: [{ name: 'CANECA METRALHA 2026', qty: 2, pickedUp: false }, { name: 'TIRANTE METRALHA 2026', qty: 2, pickedUp: false }],
      pickedUpByOther: false, otherPersonName: '', total: 130.00, payment: 'Pix', status: 'Pendente', date: '15/12/2026 20:05'
    },
    {
      id: 'ord-104', buyer: 'Ana Beatriz', whatsapp: '(65) 98444-5566', items: '1x BIQUÍNI COLEÇÃO SUMMER – COM BOJO (P), 1x LEQUE COLEÇÃO SUMMER',
      lineItems: [{ name: 'BIQUÍNI COLEÇÃO SUMMER – COM BOJO (P)', qty: 1, pickedUp: false }, { name: 'LEQUE COLEÇÃO SUMMER', qty: 1, pickedUp: false }],
      pickedUpByOther: false, otherPersonName: '', total: 120.00, payment: 'Cartão', status: 'Aprovado', date: '15/12/2026 16:30'
    }
  ],
  forms: [
    {
      id: 'frm-1',
      title: 'Processo Seletivo Diretoria Metralha 2026',
      description: 'Inscreva-se para fazer parte da gestão da A.A.A. Paulo Henrique Kohatsu — Medicina UFMT.',
      active: true,
      responsesCount: 31,
      fields: [
        { id: 'f1', label: 'Semestre / Turma', type: 'Texto curto', required: true },
        { id: 'f2', label: 'Diretoria de interesse (Eventos, Produtos, Esportes, Financeiro)', type: 'Texto curto', required: true },
        { id: 'f3', label: 'Por que você quer entrar na Metralha?', type: 'Texto longo', required: true }
      ]
    },
    {
      id: 'frm-2',
      title: 'Inscrição Oficina Bateria Metralha',
      description: 'Ensaios terças e sextas das 18h às 20h! Escolha seu instrumento e venha tocar com a @bateriametralha.',
      active: true,
      responsesCount: 19,
      fields: [
        { id: 'f4', label: 'Instrumento desejado (Surdo, Caixa, Repique, Tamborim, Chocalho)', type: 'Texto curto', required: true },
        { id: 'f5', label: 'Já tocou antes?', type: 'Texto curto', required: false }
      ]
    }
  ],
  events: [
    {
      id: 'ev-1',
      name: 'Automotivo da Metralha',
      date: '20 de Dezembro de 2026 • 22:00',
      location: 'Cuiabá — MT',
      description: 'Edição especial da A.A.A. Paulo Henrique Kohatsu (Medicina UFMT) com Bateria Metralha, DJs convidados e open bar tricolor. SELVA! 🦁',
      salesEnabled: true,
      showInStore: true,
      mpAutoReceive: true,
      passFeeToBuyer: true,
      absorbPdvFee: true,
      serviceFeePct: 8,
      goalRevenue: 15000,
      lots: [
        { id: 'lot-1', sector: 'Pista', name: '1º Lote (Associado)', price: 40.00, sold: 100, capacity: 100, status: 'ESGOTADO' },
        { id: 'lot-2', sector: 'Pista', name: '2º Lote (Geral)', price: 60.00, sold: 64, capacity: 150, status: 'EM VENDA' },
        { id: 'lot-3', sector: 'Camarote', name: 'Camarote Open Bar Tricolor', price: 120.00, sold: 38, capacity: 60, status: 'EM VENDA' },
        { id: 'lot-4', sector: 'Pista', name: 'Lote Presencial / PDV', price: 50.00, sold: 12, capacity: 50, status: 'PRESENCIAL' }
      ],
      combos: [
        { id: 'cb-1', name: 'Combo Selva: 2x Pista + 2 Canecas 2026', price: 169.90, sold: 16 }
      ],
      ticketSales: [
        { id: 'ts1', buyer: 'João Victor', cpf: '041.298.111-02', sector: 'Pista', lot: '1º Lote (Associado)', qty: 2, total: 80.00, channel: 'PDV', promoter: 'Diretoria', time: 'Hoje 14:30', checkedIn: true, checkInTime: '22:14' },
        { id: 'ts2', buyer: 'Camila Rocha', cpf: '052.881.441-90', sector: 'Camarote', lot: 'Camarote Open Bar Tricolor', qty: 1, total: 120.00, channel: 'Online', promoter: 'Ana Santos', time: 'Hoje 12:10', checkedIn: true, checkInTime: '22:28' },
        { id: 'ts3', buyer: 'Matheus Silva', cpf: '064.112.909-11', sector: 'Pista', lot: '2º Lote (Geral)', qty: 3, total: 180.00, channel: 'Online', promoter: 'Bruno Almeida', time: 'Ontem 21:45', checkedIn: false, checkInTime: '' },
        { id: 'ts4', buyer: 'Fernanda Santos', cpf: '033.774.202-55', sector: 'Camarote', lot: 'Camarote Open Bar Tricolor', qty: 1, total: 120.00, channel: 'Online', promoter: 'Ana Santos', time: 'Ontem 19:20', checkedIn: true, checkInTime: '22:40' },
        { id: 'ts5', buyer: 'Gustavo Costa', cpf: '078.445.321-88', sector: 'Pista', lot: '2º Lote (Geral)', qty: 1, total: 60.00, channel: 'PDV', promoter: 'Diretoria', time: 'Ontem 17:10', checkedIn: false, checkInTime: '' }
      ],
      doorStaff: [
        { id: 'ds1', name: 'Gabriel Ferrari', role: 'Coordenador de Porta', active: true },
        { id: 'ds2', name: 'Bruno Almeida', role: 'Leitor QR Code — Pista', active: true },
        { id: 'ds3', name: 'Carla Lima', role: 'Leitor QR Code — Camarote', active: true }
      ],
      promoters: [
        { id: 'pr1', name: 'Ana Santos', code: 'ANA-SELVA', tickets: 24, orders: 16, revenue: 1840.00, active: true },
        { id: 'pr2', name: 'Bruno Almeida', code: 'BRUNO-MT', tickets: 18, orders: 11, revenue: 1140.00, active: true },
        { id: 'pr3', name: 'Diego Ribeiro', code: 'DIEGO-20', tickets: 9, orders: 7, revenue: 540.00, active: true }
      ],
      eventTransactions: [
        { id: 'et1', date: '16/12/2026', desc: 'Bilheteria Online — Lote 2 & Camarote', category: 'Bilheteria', type: 'Receita', amount: 12400.00 },
        { id: 'et2', date: '15/12/2026', desc: 'Patrocínio Grupo MedCof', category: 'Bar & Patrocínio', type: 'Receita', amount: 2500.00 },
        { id: 'et3', date: '14/12/2026', desc: 'Som, Iluminação e Palco', category: 'Estrutura', type: 'Despesa', amount: -3200.00 },
        { id: 'et4', date: '13/12/2026', desc: 'Bebidas Open Bar (Fornecedor)', category: 'Bar', type: 'Despesa', amount: -2850.00 },
        { id: 'et5', date: '12/12/2026', desc: 'Segurança e Bombeiros Civis', category: 'Operação', type: 'Despesa', amount: -1400.00 }
      ]
    },
    {
      id: 'ev-2',
      name: 'Pacote Oficial XV Intermed CO & Pantanal',
      date: '15 de Janeiro de 2027 • 16:00',
      location: 'Cuiabá — MT',
      description: 'Integração dos atletas, bateria e torcida antes dos jogos da Liga do Intermed Pantanal e Intermed CO!',
      salesEnabled: true,
      showInStore: true,
      mpAutoReceive: true,
      passFeeToBuyer: true,
      absorbPdvFee: true,
      serviceFeePct: 8,
      goalRevenue: 8000,
      lots: [
        { id: 'lot-21', sector: 'Geral', name: 'Lote Promocional Atletas', price: 30.00, sold: 45, capacity: 80, status: 'EM VENDA' },
        { id: 'lot-22', sector: 'Geral', name: '1º Lote Geral', price: 45.00, sold: 18, capacity: 120, status: 'EM VENDA' }
      ],
      combos: [],
      ticketSales: [
        { id: 'ts21', buyer: 'Diego Ribeiro', cpf: '012.333.444-55', sector: 'Geral', lot: 'Lote Promocional Atletas', qty: 1, total: 30.00, channel: 'Online', promoter: 'Diretoria', time: 'Hoje 10:00', checkedIn: false, checkInTime: '' }
      ],
      doorStaff: [{ id: 'ds21', name: 'Diego Ribeiro', role: 'Portaria', active: true }],
      promoters: [{ id: 'pr21', name: 'Larissa Gomes', code: 'LARI-INTER', tickets: 12, orders: 9, revenue: 420.00, active: true }],
      eventTransactions: [
        { id: 'et21', date: '16/12/2026', desc: 'Bilheteria Inicial Intermed', category: 'Bilheteria', type: 'Receita', amount: 2160.00 },
        { id: 'et22', date: '15/12/2026', desc: 'Reserva Chácara / Espaço', category: 'Estrutura', type: 'Despesa', amount: -800.00 }
      ]
    }
  ],
  members: [
    { id: 'm1', name: 'Gabriel Ferrari', email: 'gabriel@atleticametralha.com.br', phone: '(65) 99999-0001', role: 'Tesouraria', socio: true, plan: 'ASSOCIAÇÃO 2026', status: 'Ativo', validUntil: '31/12/2026' },
    { id: 'm2', name: 'Isabela Pizzol - T75', email: 'isabela.pizzol@ufmt.br', phone: '(65) 9964-6528', role: 'Produtos', socio: true, plan: 'REASSOCIAÇÃO 2026', status: 'Ativo', validUntil: '31/12/2026' },
    { id: 'm3', name: 'Ana Santos', email: 'ana.santos@ufmt.br', phone: '(65) 98812-1122', role: 'Tesouraria', socio: true, plan: 'ASSOCIAÇÃO 2026', status: 'Ativo', validUntil: '31/12/2026' },
    { id: 'm4', name: 'Bruno Almeida', email: 'bruno.a@ufmt.br', phone: '(65) 98765-3344', role: 'Eventos', socio: true, plan: 'REASSOCIAÇÃO 2026', status: 'Ativo', validUntil: '31/12/2026' },
    { id: 'm5', name: 'Diego Ribeiro', email: 'diego.r@ufmt.br', phone: '(65) 96543-7788', role: 'Esportes', socio: true, plan: 'ASSOCIAÇÃO 2026', status: 'Ativo', validUntil: '31/12/2026' },
    { id: 'm6', name: 'Larissa Gomes', email: 'larissa.g@ufmt.br', phone: '(65) 95432-9900', role: 'Bateria', socio: false, plan: '—', status: 'Não sócio', validUntil: '—' },
    { id: 'm7', name: 'Samuel Araújo', email: 'samuel.a@ufmt.br', phone: '(65) 94321-2233', role: 'Membro', socio: true, plan: 'TURMA 79 – ASSOCIAÇÃO 2026', status: 'Pendente', validUntil: 'Aguardando' }
  ],
  /* ==================== PLANOS REAIS 2026 DE ATLETICAMETRALHA.COM.BR ==================== */
  plans: [
    {
      id: 'pl-1', name: 'ASSOCIAÇÃO 2026', category: 'Acadêmico', price: 190.00, period: 'ano (até 31/12/2026)', membersCount: 84, published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/academico-associacao-2026.jpeg',
      perks: 'Grupo de Associados no WhatsApp • Desconto na loja Metralha • Desconto nos parceiros do leão • Produtos exclusivos • Desconto em eventos • Pacote Intermed'
    },
    {
      id: 'pl-2', name: 'REASSOCIAÇÃO 2026', category: 'Acadêmico', price: 165.00, period: 'ano (até 31/12/2026)', membersCount: 62, published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/academico-reassociacao-2026.jpeg',
      perks: 'Para quem já foi associado em 2025 (verificação de cadastro) • Todos os 6 benefícios de associado Metralha 2026'
    },
    {
      id: 'pl-3', name: 'TURMA 79 – ASSOCIAÇÃO 2026', category: 'Acadêmico', price: 79.00, period: 'ano (promocional calouros)', membersCount: 41, published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/academico-associacao-2026.jpeg',
      perks: 'Plano promocional exclusivo para calouros da Turma 79 • Todos os descontos na loja, eventos, parceiros e pacote Intermed'
    },
    {
      id: 'pl-4', name: 'FORMANDOS (TURMA 66) – ASSOCIAÇÃO 2026', category: 'Acadêmico', price: 85.00, period: 'ano (até 31/12/2026)', membersCount: 28, published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/associacao-formandos.jpeg',
      perks: 'Condição especial para formandos da Turma 66 (mediante verificação de matrícula) • Todos os benefícios de associado'
    },
    {
      id: 'pl-5', name: 'EGRESSO (ASSINATURA MENSAL) – ASSOCIADO 2026', category: 'Egresso', price: 40.00, period: 'mês (recorrente)', membersCount: 19, published: true, recurring: true,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/associacao-mensal-egressos.jpeg',
      perks: 'Renovação automática mensal no cartão de crédito • Apoie a Metralha e tenha descontos exclusivos na loja, eventos e parceiros'
    },
    {
      id: 'pl-6', name: 'EGRESSO (ANUIDADE) – ASSOCIADO 2026', category: 'Egresso', price: 480.00, period: 'ano (pagamento único)', membersCount: 12, published: true, recurring: false,
      img: 'https://www.atleticametralha.com.br/wp-content/uploads/2026/01/associacao-mensal-egressos.jpeg',
      perks: 'Anuidade única para médicos egressos da UFMT • Todos os benefícios do clube de associados e apoio direto às modalidades'
    }
  ],
  partners: [
    { id: 'par-1', name: 'Grupo MedCof', category: 'Educação / Residência', benefit: 'Desconto exclusivo para associados Metralha nos cursos Extensivo e HIIT 2026', coupon: 'METRALHAMEDCOF', active: true },
    { id: 'par-2', name: 'ECG Fácil', category: 'Medicina / Estudo', benefit: '30% OFF na assinatura anual + acesso a simulados', coupon: 'SELVAECG', active: true },
    { id: 'par-3', name: 'Academia Arena Cuiabá', category: 'Esporte & Saúde', benefit: 'Isenção de matrícula + 20% na mensalidade para atletas UFMT', coupon: 'METRALHAFIT', active: true },
    { id: 'par-4', name: 'Parceiros do Leão (Restaurantes & Serviços)', category: 'Alimentação & Lazer', benefit: 'Descontos exclusivos apresentando a carteirinha digital de associado 2026', coupon: 'CARTEIRINHA', active: true }
  ],
  accounts: [
    { id: 'acc-1', name: 'Mercado Pago / PagSeguro — A.A.A.P.H.K.', type: 'Gateway / Digital', balance: 8420.40, active: true },
    { id: 'acc-2', name: 'Conta Banco — Atlética Metralha', type: 'Conta Corrente', balance: 9150.50, active: true },
    { id: 'acc-3', name: 'Caixinha Sede UFMT', type: 'Caixa Físico', balance: 1430.00, active: true }
  ],
  transactions: [
    { id: 'tx-1', date: '16/12/2026', desc: 'Venda Lojinha #102 — Marina Costa (Moletom 1980-2025)', account: 'Mercado Pago / PagSeguro — A.A.A.P.H.K.', category: 'Vendas Lojinha', type: 'Receita', amount: 185.00 },
    { id: 'tx-2', date: '16/12/2026', desc: 'Bilheteria Automotivo — Lote 2', account: 'Mercado Pago / PagSeguro — A.A.A.P.H.K.', category: 'Eventos', type: 'Receita', amount: 1840.00 },
    { id: 'tx-3', date: '15/12/2026', desc: 'Patrocínio Grupo MedCof (Parcela Dez)', account: 'Conta Banco — Atlética Metralha', category: 'Patrocínios', type: 'Receita', amount: 2500.00 },
    { id: 'tx-4', date: '14/12/2026', desc: 'Confecção Coleção Summer & Oversized', account: 'Conta Banco — Atlética Metralha', category: 'Fornecedores', type: 'Despesa', amount: -1950.00 },
    { id: 'tx-5', date: '13/12/2026', desc: 'Repasse Caixinha — Água/Gelo Treinos UFMT', account: 'Caixinha Sede UFMT', category: 'Esportes', type: 'Despesa', amount: -145.00 }
  ],
  reconciliations: [
    { id: 'rec-1', date: '16/12/2026', desc: 'Repasse PagSeguro — Lojinha #102', amount: 185.00, category: 'Vendas Lojinha', approved: false },
    { id: 'rec-2', date: '15/12/2026', desc: 'Repasse Mercado Pago — Automotivo Lote 2', amount: 360.00, category: 'Eventos', approved: false },
    { id: 'rec-3', date: '14/12/2026', desc: 'Associação 2026 — Turma 79', amount: 79.00, category: 'Sócios', approved: false },
    { id: 'rec-4', date: '13/12/2026', desc: 'Taxa Gateway PagSeguro/Pix', amount: -24.50, category: 'Taxas Bancárias', approved: false }
  ],
  financialHistory: [
    { month: 'Jul', revenue: 4600, expense: 2100, equity: 9500 },
    { month: 'Ago', revenue: 6100, expense: 3200, equity: 12400 },
    { month: 'Set', revenue: 6800, expense: 4100, equity: 15100 },
    { month: 'Out', revenue: 5400, expense: 3900, equity: 16600 },
    { month: 'Nov', revenue: 7200, expense: 5800, equity: 18000 },
    { month: 'Dez', revenue: 5100, expense: 4099, equity: 19001 }
  ],
  /* Modalidades: preenchidas pela migração a partir de content.js (horários reais do site antigo). */
  sports: [],
  athletes: [],
  sportRequests: [],
  /* ==================== VIAGENS & COMPETIÇÕES (INTERMED PANTANAL + INTERMED CO) ==================== */
  trips: [
    {
      id: 'trip-pantanal',
      name: 'Intermed Pantanal',
      semester: '1º Semestre 2026 • Liga do Intermed Pantanal (LIP)',
      active: true,
      pricePackage: 480.00,
      pricePackageBus: 720.00,
      busCapacity: 46,
      organizer: 'Comissão Organizadora — Intermed Pantanal',
      requiredDocs: 'Comprovante de Matrícula UFMT + Documento Oficial com Foto (RG ou CNH)',
      postPurchaseMsg: 'Seu pagamento foi realizado com sucesso! Seus documentos foram recebidos pela Tesouraria da Atlética Metralha. Assim que enviarmos o seu cadastro, aguarde o retorno no seu e-mail da Comissão Organizadora do Intermed Pantanal para confirmar seus dados nos jogos.',
      registrations: [
        { id: 'reg-1', name: 'Lucas Mendes', cpf: '041.298.111-02', email: 'lucas.mendes@ufmt.br', whatsapp: '(65) 99812-3344', turma: 'Turma 76', option: 'pacote_onibus', amount: 720.00, payment: 'Pix', docMatricula: 'matricula-lucas-2026.pdf', docId: 'cnh-lucas.jpg', committeeStatus: 'Enviado à Comissão', date: '15/12/2026' },
        { id: 'reg-2', name: 'Marina Costa', cpf: '052.881.441-90', email: 'marina.costa@ufmt.br', whatsapp: '(65) 98765-1100', turma: 'Turma 77', option: 'pacote', amount: 480.00, payment: 'PagSeguro', docMatricula: 'atestado-matricula-marina.pdf', docId: 'rg-marina.pdf', committeeStatus: 'Pago — Aguardando envio', date: '16/12/2026' },
        { id: 'reg-3', name: 'Pedro Oliveira', cpf: '064.112.909-11', email: 'pedro.o@ufmt.br', whatsapp: '(65) 99123-7788', turma: 'Turma 79', option: 'pacote_onibus', amount: 720.00, payment: 'Pix', docMatricula: 'comprovante-t79-pedro.pdf', docId: 'rg-pedro.jpg', committeeStatus: 'Pago — Aguardando envio', date: '16/12/2026' }
      ]
    },
    {
      id: 'trip-co',
      name: 'Intermed CO',
      semester: '2º Semestre 2026 • Liga do Intermed Centro-Oeste',
      active: false,
      pricePackage: 550.00,
      pricePackageBus: 840.00,
      busCapacity: 46,
      organizer: 'Comissão Organizadora — Intermed Centro-Oeste',
      requiredDocs: 'Comprovante de Matrícula UFMT + Documento Oficial com Foto (RG ou CNH)',
      postPurchaseMsg: 'Seu pagamento foi realizado com sucesso! Assim que a Tesouraria da Atlética Metralha enviar seu cadastro, aguarde o retorno por e-mail da Comissão Organizadora do Intermed CO para confirmar seus dados.',
      registrations: []
    }
  ]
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
