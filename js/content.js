/* Conteúdo institucional migrado de atleticametralha.com.br (dez/2026). */
const WP = 'https://www.atleticametralha.com.br/wp-content/uploads';

const FUTEBOL_TXT = 'As modalidades de futsal e futebol society são, tradicionalmente, um dos carros-chefes da atlética, com um histórico vitorioso nas competições que participamos. Somos os atuais campeões do society tanto no Intermed Pantanal quanto no Intermed CO. Já no futsal, fomos campeões do Intermed CO em 2018 e sempre chegamos com condições de brigar pelo título. Por isso, calouro, venha fazer parte da renovação dos nossos times e entre pra essa história grandiosa como muitos já entraram.';

/* Horários oficiais publicados no site antigo. weekday: 0=Dom … 6=Sáb */
export const MODALITIES = [
  { id: 'sp-bateria', slug: 'bateria', name: 'Bateria Metralha', icon: '🥁', kind: 'Cultura', instagram: 'bateriametralha',
    schedule: [{ weekday: 2, start: '18:00', end: '20:00' }, { weekday: 5, start: '18:00', end: '20:00' }],
    description: 'A Bateria Metralha é um dos mais importantes departamentos da A.A.A.P.H.K., com uma história tão longa quanto a da Atlética, cheia de vitórias, apresentações inesquecíveis e um legado eterno. Fundada em 2005, junto à instituição, tem como objetivo estimular, através da música, a convivência, a cultura e a diversão dos associados e acadêmicos. Tamanha é sua importância que o próprio nome da Bateria se mistura com o da Atlética, resultando dessa união nosso apelido popularmente conhecido: Atlética Metralha! Formada pelos próprios acadêmicos, participam desse grupo, todos os anos, cerca de 80 pessoas que se tornam, com o passar do tempo, verdadeiros ritmistas. Os ensaios são semanais e abertos ao público, com pequenas apresentações ao longo do ano em colégios, praças, eventos esportivos e comemorativos. O grand finale sempre ocorre no INTERMED-CO, evento no qual se apresentam todas as baterias dos cursos de Medicina do Centro-Oeste em uma saudável disputa de charangas!',
    image: `${WP}/2022/01/bateria-500px.jpg`,
    directors: ['Regentes: João Rafael 62 e Davi Fantinato 64', 'Surdo: Gabi Moraes 63 e Higor Rafael 63', 'Repique: Cadu Oliveira 63 e Rafael Takakura 63', 'Agogô: Ernando 64', 'Caixa: Isaque Franco 64', 'Tamborim: Vinícius Zorman 63', 'Rocar: Stephannie 64'] },
  { id: 'sp-atletismo', slug: 'atletismo', name: 'Atletismo', icon: '🏃', kind: 'Misto',
    schedule: [{ weekday: 2, start: '20:30', end: '' }, { weekday: 0, start: '07:30', end: '' }],
    description: 'Nossa equipe é composta por um time feminino e um masculino, e todos os treinos são feitos em conjunto, com uma treinadora que nos ajuda nos preparos para os campeonatos de que participamos: o Intermed Pantanal e o do Centro-Oeste. Concorremos nas provas de 100 m, 200 m, 400 m e 800 m rasos, revezamento 4 x 100 m, maratona (a distância varia conforme o campeonato) e salto em distância. Participar do atletismo é ter disciplina e superar barreiras, não só pela dedicação individual, mas também pela ajuda dos colegas e pelo espírito coletivo. Se você quer fazer parte dessa história, venha para o atletismo também!' },
  { id: 'sp-basquete', slug: 'basquete-2', name: 'Basquete', icon: '🏀', kind: 'Misto', schedule: [{ weekday: 1, start: '19:00', end: '21:00' }], description: '' },
  { id: 'sp-fut-f', slug: 'futebol-feminino', name: 'Futsal Feminino', icon: '⚽', kind: 'Feminino', schedule: [{ weekday: 4, start: '20:00', end: '22:00' }],
    description: 'O futsal feminino é um esporte com grande adesão de mulheres e que cresce cada dia mais dentro da atlética. Conta com diversas posições (goleira, ala, pivô e fixo), cada uma com funções próprias, mas na hora do jogo ter o time sincronizado, pensando como um só, é o que traz a vitória para casa. Contamos com um treinador e cerca de 15 atletas que jogam com raça e dão o máximo nos treinos. Nosso futsal feminino ganhou prata no Intermed Pantanal 2019 e busca o ouro nos próximos anos.' },
  { id: 'sp-fut-m', slug: 'futebol-masculino', name: 'Futebol Masculino (Society)', icon: '⚽', kind: 'Masculino', schedule: [], description: FUTEBOL_TXT },
  { id: 'sp-futsal', slug: 'futsal-masculino-2', name: 'Futsal Masculino', icon: '⚽', kind: 'Masculino', schedule: [{ weekday: 2, start: '21:00', end: '23:00' }], description: FUTEBOL_TXT },
  { id: 'sp-handebol', slug: 'handebol-2', name: 'Handebol', icon: '🤾', kind: 'Misto', schedule: [{ weekday: 3, start: '21:30', end: '23:00' }], description: '' },
  { id: 'sp-natacao', slug: 'natacao-2', name: 'Natação', icon: '🏊', kind: 'Misto', schedule: [],
    description: 'Somos a equipe de natação da Medicina UFMT! Treinamos de forma mista, com um treinador capacitado que conduz os treinos de forma bem profissional, visando sempre a construção de uma equipe forte. Fazemos também treinos extras, tomadas de tempo e amistosos entre as atléticas. Muitos atletas começaram a nadar na faculdade, então fique tranquilo se você se considera inexperiente: sempre há colegas dispostos a ajudar e uma comissão técnica para auxiliar.' },
  { id: 'sp-peteca', slug: 'peteca-2', name: 'Peteca', icon: '🏸', kind: 'Misto', schedule: [{ weekday: 6, start: '14:00', end: '17:00' }], description: '' },
  { id: 'sp-sinuca', slug: 'sinuca-2', name: 'Sinuca', icon: '🎱', kind: 'Misto', schedule: [], description: '' },
  { id: 'sp-tm', slug: 'tenis-de-mesa-2', name: 'Tênis de Mesa', icon: '🏓', kind: 'Misto', schedule: [{ weekday: 3, start: '19:00', end: '21:00' }], description: '' },
  { id: 'sp-tq', slug: 'tenis-de-quadra-2', name: 'Tênis de Quadra', icon: '🎾', kind: 'Misto', schedule: [], description: '' },
  { id: 'sp-volei-f', slug: 'volei-feminino-2', name: 'Vôlei Feminino', icon: '🏐', kind: 'Feminino', schedule: [{ weekday: 6, start: '09:00', end: '11:00' }],
    description: 'O vôlei é um dos esportes mais praticados no Brasil. Cada time tem 6 jogadoras nas posições de levantadora, líbero, pontas, central e oposta, e os fundamentos são saque, recepção, levantamento, ataque e bloqueio. Trabalhamos sempre a união e o entrosamento dentro e fora de quadra. Hoje a equipe tem cerca de 15 mulheres que treinam e jogam com determinação, disciplina, foco e garra. Os únicos pré-requisitos são vontade de aprender e sangue no olho!' },
  { id: 'sp-volei-m', slug: 'volei-masculino-2', name: 'Vôlei Masculino', icon: '🏐', kind: 'Masculino', schedule: [{ weekday: 4, start: '19:00', end: '21:00' }],
    description: 'Fazer parte da família do Vôlei é incrível. Sim, família! Desde o primeiro dia em quadra você vai encontrar uma válvula de escape para a rotina da graduação e amizades para a vida toda. Em poucos anos saímos de um esporte com pouca tradição na atlética para um time que atrai novos atletas logo nos primeiros contatos. Vem ser vôlei Metralha! Calouros são sempre bem-vindos.' }
];

/* Fotos reais das modalidades (biblioteca de mídia do site antigo). */
const P = (f) => `${WP}/2022/01/${f}`;
export const MODALITY_PHOTOS = {
  'sp-bateria': [`${WP}/2022/01/bateria-500px.jpg`, `${WP}/2022/02/bateria-todos.jpg`, `${WP}/2022/02/bateria-apresentacao.jpg`],
  'sp-atletismo': [P('atletismo-1.jpg'), P('atletismo-2.jpg'), P('atletismo-3.jpg')],
  'sp-basquete': [P('basquete-1.jpg'), P('basquete-2.jpg'), P('basquete-3.jpg')],
  'sp-fut-f': [P('futebol-feminino-1.jpg'), P('futebol-feminino-2.jpg'), P('futebol-feminino-3.jpg')],
  'sp-fut-m': [P('society-masculino-1.jpg'), P('society-masculino-2.jpg'), P('society-masculino-3.jpg')],
  'sp-futsal': [P('futsal-masculino-1.jpg'), P('futsal-masculino-2.jpg'), P('futsal-masculino-3.jpg')],
  'sp-handebol': [P('handebol-masculino-1.jpg'), P('handebol-feminino.jpg'), P('handebol-masculino-2.jpg')],
  'sp-natacao': [P('natacao-1.jpg'), P('natacao-2.jpg'), P('natacao-3.jpg')],
  'sp-peteca': [P('peteca-1.jpg'), P('peteca-2.jpg'), P('peteca-3.jpg')],
  'sp-sinuca': [P('sinuca-1.jpg'), P('sinuca-2.jpg'), P('sinuca-3.jpg')],
  'sp-tm': [P('tenis-de-mesa-1.jpg'), P('tenis-de-mesa-2.jpg')],
  'sp-tq': [P('tenis-de-quadra-1.jpeg'), P('tenis-de-quadra-2.jpeg'), P('tenis-de-quadra-3.jpeg')],
  'sp-volei-f': [P('volei-feminino-1.jpg'), P('volei-feminino-2.jpg'), P('volei-feminino-3.jpg')],
  'sp-volei-m': [P('volei-masculino-1.jpg'), P('volei-masculino-2.jpg'), P('volei-masculino-3.jpg')]
};

/* Capas reais para eventos e viagens já cadastrados. */
export const SEED_MEDIA = {
  events: {
    'ev-1': `${WP}/2026/01/Metralha-2026.jpeg`,
    'ev-2': `${WP}/2024/04/Intermed-Pantanal-6-Premiacao.jpg`,
    'ev-baile-2023': `${WP}/2023/05/baile-da-metralha-VOZZ.jpg`
  },
  trips: {
    'trip-pantanal': `${WP}/2022/08/banner-premiacao-intermed-pantanal.jpg`,
    'trip-co': `${WP}/2022/08/IntermedCO-XVII.png`
  },
  tripPhotos: {
    'trip-pantanal': [`${WP}/2024/04/Intermed-Pantanal-6-Premiacao.jpg`, `${WP}/2022/08/banner-premiacao-intermed-pantanal.jpg`, `${WP}/2022/08/banner-segundo-lugar-no-quinto-intermed-pantanal-2022.jpg`, `${WP}/2026/03/Colecao-Kit-Intermed.jpg`]
  }
};

export const BATERIA = {
  instruments: [
    { name: 'Regente (Apito)', img: `${WP}/2022/02/bateria-regente-2019-isadora-rocha_800_533.jpg` },
    { name: 'Agogô', img: `${WP}/2022/02/bateria-agogo_800_533.jpg` },
    { name: 'Caixa', img: `${WP}/2022/02/bateria-caixa_800_533.jpg` },
    { name: 'Lira', img: `${WP}/2022/02/bateria-lira_800_533.jpg` },
    { name: 'Repique', img: `${WP}/2022/02/bateria-repique_800_533.jpg` },
    { name: 'Rocar', img: `${WP}/2022/02/bateria-rocar_800_533.jpg` },
    { name: 'Surdo', img: `${WP}/2022/02/bateria-surdo_800_533.jpg` },
    { name: 'Tamborim', img: `${WP}/2022/02/bateria-tamborim_800_533.jpg` }
  ],
  hinos: [
    { name: 'Sai da Frente + Louco Louco', src: `${WP}/2022/06/Sai-da-Frente-e-Louco-Louco.mp3` },
    { name: 'Pra Cima Deles Metralha', src: `${WP}/2022/06/Pra-Cima-Deles-Metralha.mp3` },
    { name: 'Nunca Vou te Abandonar', src: `${WP}/2022/06/Nunca-Vou-Te-Abandonar.mp3` }
  ],
  gallery: ['apresentacoes-1-300x200', 'apresentacoes-2-300x200', 'apresentacoes-3-300x200', 'apresentacoes-4-300x200', 'apresentacoes-5-300x200', 'apresentacoes-6-300x200', 'apresentacoes-8-300x200', '02-300x200', 'apresentacao-2-300x200', 'apresentacao-3-300x200', 'apresentacao-5-300x200', 'apresentacao-7-300x200'].map(n => `${WP}/2022/02/bateria-${n}.jpg`)
};

export const DIRETORIA_IMAGES = ['01', '02', '03', '04', '05', '06', '08', '09', '10'].map(n => `${WP}/2025/01/Carrossel-Diretoria_${n}-768x768.jpg`);

export const ABOUT = {
  history: [
    'Em 2005, a Atlética Metralha foi fundada por acadêmicos de Medicina da Turma 38 da Universidade Federal de Mato Grosso, idealizada por Paulo Henrique Kohatsu.',
    'Desenvolvemos um ambiente acolhedor aos estudantes, que promove práticas esportivas e musicais e proporciona momentos inesquecíveis aos membros, por meio da integração entre turmas, outras faculdades e eventos realizados pela A.A.A.P.H.K.',
    'Foi a partir dessa iniciativa que os alunos da Faculdade de Medicina da UFMT puderam construir juntos uma versão de família capaz de amparar os inúmeros alunos de diversas regiões do país.',
    'A Atlética é constituída por uma diretoria que movimenta as ações, os esportes, a bateria, a loja e a parte social. Hoje nossas atividades se estendem à comunidade, com eventos de grande proporção e diversas parcerias em Cuiabá.',
    'Participamos da Liga do Intermed Pantanal, da Liga do Intermed Centro-Oeste e da Liga da UFMT, responsáveis pelos Intermeds e pelo InterUFMT, nossas principais competições.'
  ],
  competitions: [
    { name: 'Intermed Pantanal', when: '1º semestre', text: 'Reúne as atléticas da LIP (Liga do Intermed Pantanal), com faculdades de Mato Grosso, Mato Grosso do Sul e convidadas.', img: `${WP}/2022/01/logo_Intermed_Pantanal_transparente-274x300.png` },
    { name: 'Intermed CO', when: '2º semestre', text: 'A maior competição do ano: reúne diversas faculdades de Medicina do Centro-Oeste, com disputa de charangas entre as baterias.', img: `${WP}/2022/08/IntermedCO-XVII.png` },
    { name: 'Interclasse', when: '1º semestre', text: 'Competição entre as turmas da Faculdade de Medicina da UFMT.', ico: '🥇' },
    { name: 'InterUFMT', when: '2º semestre', text: 'Reúne as atléticas de todos os cursos do Campus Cuiabá.', ico: '🏟️' }
  ],
  socialActions: [
    { name: 'Campanha Corrente Sanguínea', text: 'Idealizada por diversos projetos da Medicina UFMT, estimula a doação de sangue e de medula óssea para o Hemocentro de Cuiabá. A turma com mais doadores ganha uma premiação.', img: `${WP}/2022/01/corrente-sanguinea-370x444.png` },
    { name: 'Ação Juba Solidária', text: 'Arrecada mechas de cabelo doadas por voluntários para o Hospital de Câncer de MT (HCAN-MT), geralmente em outubro, com salões parceiros que dão desconto no corte. A verba é usada integralmente no tratamento de pacientes oncológicos.', img: `${WP}/2022/01/campanha-juba-solidaria-1-670x583.jpg` },
    { name: 'Ação Nós por Nós', text: 'Integrantes do Staff ficam atentos a situações de assédio ou preconceito nos eventos, acolhem a vítima e a levam para um lugar seguro. Acontece nas calouradas, no CarnaMetralha e no Intermed.', img: `${WP}/2022/01/nos-por-nos-370x444.jpeg` }
  ]
};

export const POLICIES = {
  entrega: { title: 'Formas de entrega', body: ['A retirada dos produtos é combinada diretamente com a responsável pela loja.', 'Para combinar a entrega, fale com Isabela Pizzol (T75) pelo WhatsApp de atendimento.'] },
  pagamento: { title: 'Formas de pagamento', body: ['Pix da Associação (forma preferida): o Pix expira em 24 h; faça a transferência pelo código ou QR Code e envie o comprovante.', 'Mercado Pago: Pix, cartão de crédito em até 12x e cartão de débito.', 'Observação: as formas de pagamento estão sujeitas a mudanças e podem variar.'] },
  trocas: { title: 'Trocas e devoluções', body: ['Para combinar a troca ou devolução, fale com Isabela Pizzol (T75) pelo WhatsApp de atendimento.', 'Pelo Código de Defesa do Consumidor, compras on-line podem ser canceladas em até 7 dias após o recebimento.'] },
  reembolso: { title: 'Política de reembolso de sócios', body: ['A assinatura pode ser cancelada em até 7 dias após o pagamento, com reembolso integral.', 'Depois disso, o plano segue válido até o fim do período contratado e não é renovado.', 'Planos com verificação (Reassociação, Turma 79, Formandos) podem ser recusados pela equipe; nesse caso o valor é devolvido integralmente.'] },
  privacidade: { title: 'Política de privacidade', body: ['Usamos seus dados (nome, CPF, e-mail, WhatsApp e turma) só para processar compras, associação, inscrições em eventos e viagens.', 'Não vendemos nem compartilhamos dados com terceiros, exceto com as comissões organizadoras de competições quando você se inscreve.', 'Você pode pedir a exclusão dos seus dados pelo e-mail contato@atleticametralha.com.br.'] },
  termos: { title: 'Termos e condições', body: ['Ao comprar ou se associar, você concorda com as políticas de pagamento, entrega, trocas e reembolso desta página.', 'Ingressos são pessoais e o QR Code só pode ser usado uma vez na portaria.', 'Benefícios de sócio valem enquanto a associação estiver ativa.'] }
};
