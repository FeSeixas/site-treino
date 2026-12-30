/**
 * FernwehTrack — Dados iniciais (Equipamento, Regras da Coluna, Biblioteca de Exercícios e Rotinas)
 * Nenhum link de vídeo inventado: vídeos são buscados no YouTube ou salvos pelo próprio usuário.
 */

export const EQUIPMENT_INFO = {
  kitName: 'Kit Fernweh 6 em 1',
  totalPlatesKg: 14,
  inventory: [
    { label: '4 anilhas de 1,5 kg', detail: '6 kg no total (usadas em halteres, barra curta e kettlebell)' },
    { label: '4 anilhas de 2 kg', detail: '8 kg no total (usadas em halteres e barra curta)' },
    { label: '2 hastes de halter', detail: 'Com roscas/travas laterais (até 3 anilhas por lado)' },
    { label: '1 barra conectora de 40 cm', detail: 'Une as 2 hastes para formar barra curta (supino no chão, remadas)' },
    { label: '1 haste de kettlebell', detail: 'Base + pegada para 3 kg (2x1,5), 4,5 kg (3x1,5) ou 6 kg (4x1,5)' },
    { label: '2 suportes de flexão', detail: 'Pegada neutra, maior amplitude e conforto para punhos' }
  ],
  spineRulesTitle: 'Regras de Proteção da Coluna (1,93 m · Escoliose · Sensibilidade Lombar)',
  spineRules: [
    'Priorize sempre estabilidade: apoie a mão livre em parede/cadeira/batente ou use encosto/chão.',
    'Zero carga axial pesada em pé (sem agachamento com barra nas costas, desenvolvimento em pé pesado ou terra tradicional pesado).',
    'Mantenha o bracing abdominal (costelas baixas, abdômen firme) e evite hiperextensão lombar em flexões, pontes e desenvolvimentos.',
    'Interrompa imediatamente qualquer exercício se sentir pontada ou fisgada na lombar — use o Plano B ou registre no relatório final.',
    'Controle a fase excêntrica (descida) sem trancos e respeite o RIR (repetições na reserva), especialmente em exercícios de cadeia posterior (RDL).'
  ]
};

export const MUSCLE_GROUPS = [
  'Peito',
  'Costas',
  'Quadríceps',
  'Posterior/Glúteos',
  'Ombros',
  'Bíceps',
  'Tríceps',
  'Core/Lombar'
];

export const EQUIPMENT_TYPES = [
  '1 Halter',
  '2 Halteres',
  'Barra curta',
  'Kettlebell',
  'Suporte de flexões',
  'Peso corporal'
];

/**
 * Biblioteca base:
 * - 15 exercícios usados diretamente nas 3 rotinas pré-carregadas
 * - 35 exercícios extras adequados para treino em casa com o Kit Fernweh (total: 50 exercícios)
 */
export const DEFAULT_EXERCISES = [
  // =========================================================
  // EXERCÍCIOS DAS ROTINAS PRÉ-CARREGADAS (15)
  // =========================================================
  {
    id: 'ex-goblet-squat',
    name: 'Agachamento Goblet',
    muscle: 'Quadríceps',
    equipment: 'Kettlebell',
    plateMode: 'kettlebell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 6,
    tips: 'Segure junto ao peito como contrapeso. Pés um pouco mais abertos que os ombros e pontas levemente para fora para manter o tronco ereto.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-pushup',
    name: 'Flexão de Braços',
    muscle: 'Peito',
    equipment: 'Suporte de flexões',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Cotovelos a ~45° do corpo; abdômen e glúteos travados para a lombar não arquear. Se pesar, apoie os joelhos ou eleve as mãos na cama/cadeira.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-row-supported',
    name: 'Remada Unilateral Apoiada',
    muscle: 'Costas',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Mão e joelho livres apoiados em cama ou cadeira firme, coluna neutra. Puxe o halter em direção ao quadril sem girar o tronco.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-bstance-rdl',
    name: 'B-Stance RDL com Apoio',
    muscle: 'Posterior/Glúteos',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: '~85% do peso na perna da frente (pé inteiro no chão) e ponta do pé de trás só para equilíbrio. Halter na mão oposta à perna da frente; apoie levemente a mão livre em cadeira/parede se precisar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-bird-dog',
    name: 'Bird-Dog',
    muscle: 'Core/Lombar',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Em quatro apoios, estenda braço e perna opostos mantendo o abdômen firme por 3s no topo sem girar o quadril.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-split-squat',
    name: 'Split Squat (ou Búlgaro) com Apoio',
    muscle: 'Quadríceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Halter de um lado e mão livre apoiada na parede/cadeira para zerar o desequilíbrio. Tronco mais vertical para poupar a lombar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-floor-press-bar',
    name: 'Supino no Chão com Barra',
    muscle: 'Peito',
    equipment: 'Barra curta',
    plateMode: 'short_bar',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Joelhos flexionados e lombar totalmente encaixada no chão. Desça em 3s até os tríceps tocarem levemente o solo, pause 1-2s e empurre.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-pushup-dropset',
    name: 'Drop Set Mecânico de Flexões',
    muscle: 'Peito',
    equipment: 'Suporte de flexões',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Comece com os pés elevados (cama/cadeira) até 1 RIR; imediatamente apoie os pés no chão (plana) e siga até 0-1 RIR. Abdômen firme o tempo todo.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-lateral-raise-leaning',
    name: 'Elevação Lateral Unilateral Inclinada',
    muscle: 'Ombros',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Segure no batente da porta com a mão livre e incline o corpo levemente. Eleve o halter ~30° à frente da linha do tronco até a altura do ombro.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-dead-bug',
    name: 'Dead Bug',
    muscle: 'Core/Lombar',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Deitado de costas, lombar colada no chão o tempo inteiro. Estenda braço e perna alternadamente de forma lenta.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-single-glute-bridge',
    name: 'Ponte de Glúteo Unilateral no Chão',
    muscle: 'Posterior/Glúteos',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Costas inteiras apoiadas no chão. Suba o quadril contraindo o glúteo por 1s no topo sem hiperextender a lombar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-seated-ohp-uni',
    name: 'Desenvolvimento Unilateral Sentado com Encosto',
    muscle: 'Ombros',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Sentado em cadeira firme com costas totalmente apoiadas no encosto e pés no chão. Plano B (se houver desconforto lombar): trocar por Elevação Lateral Unilateral no batente (3-4 kg).',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-row-open-uni',
    name: 'Remada Unilateral Aberta',
    muscle: 'Costas',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Mão e joelho livres apoiados; puxe o halter com o cotovelo mais aberto (~45°-60° do tronco) para focar costas superiores e posterior de ombro.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-seated-curl',
    name: 'Rosca Alternada / Martelo Sentado',
    muscle: 'Bíceps',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Sentado (ou encostado na parede) para evitar balanço da lombar. Controle 3s na descida.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-floor-skullcrusher',
    name: 'Tríceps Testa no Chão',
    muscle: 'Tríceps',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Deitado no chão com joelhos flexionados e lombar apoiada. Desça os halteres ao lado da cabeça dobrando só os cotovelos e estenda completo.',
    videoUrl: '',
    isCustom: false
  },

  // =========================================================
  // BIBLIOTECA EXTRA — 35+ EXERCÍCIOS PARA TREINO EM CASA
  // =========================================================
  // PEITO (6 extras)
  {
    id: 'ex-floor-press-db',
    name: 'Supino no Chão com 2 Halteres',
    muscle: 'Peito',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 7,
    tips: 'Deitado no chão com joelhos dobrados e lombar colada ao solo. Empurre com pegada neutra ou pronada leve, pausando 1s quando os tríceps encostam no chão.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-floor-fly-db',
    name: 'Crucifixo no Chão com Halteres',
    muscle: 'Peito',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Cotovelos levemente flexionados e fixos; abra os braços até os cotovelos tocarem suavemente o chão (segurança para ombros) e feche contraindo o peito.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-pushup-incline',
    name: 'Flexão Inclinada (Mãos Elevadas)',
    muscle: 'Peito',
    equipment: 'Suporte de flexões',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Apoie os suportes ou mãos numa superfície firme elevada. Ótima para aquecimento, maior volume ou dias de lombar sensível.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-pushup-decline',
    name: 'Flexão Declinada (Pés Elevados)',
    muscle: 'Peito',
    equipment: 'Suporte de flexões',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Pés na cama ou cadeira firme, abdômen bem contraído para não deixar o quadril cair. Enfatiza porção clavicular (superior) do peitoral.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-squeeze-press-floor',
    name: 'Squeeze Press no Chão',
    muscle: 'Peito',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 7,
    tips: 'Pressione os dois halteres um contra o outro durante toda a subida e descida para aumentar a tensão no peitoral mesmo com cargas leves.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-pullover-floor',
    name: 'Pullover no Chão com Halter',
    muscle: 'Peito',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Deitado com joelhos dobrados e costelas presas para baixo. Leve o halter atrás da cabeça até onde a lombar não descolar do chão.',
    videoUrl: '',
    isCustom: false
  },

  // COSTAS (6 extras)
  {
    id: 'ex-meadows-row-supported',
    name: 'Remada Curvada com Barra Curta (Apoio no Peito/Cadeira)',
    muscle: 'Costas',
    equipment: 'Barra curta',
    plateMode: 'short_bar',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Apoie a testa ou o peito numa superfície inclinada ou mantenha tronco apoiado para eliminar sobrecarga lombar. Puxe a barra em direção ao umbigo.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-kb-row-supported',
    name: 'Remada Unilateral com Kettlebell Apoiada',
    muscle: 'Costas',
    equipment: 'Kettlebell',
    plateMode: 'kettlebell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 6,
    tips: 'Mão livre apoiada na cadeira ou cama. Puxe o kettlebell com cadência lenta (3s descida) e pause 1s contraindo a escápula.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-prone-y-t-w',
    name: 'Y-T-W Escapular no Chão',
    muscle: 'Costas',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Deitado de bruços (pode colocar uma almofada fina sob o quadril), eleve os braços formando Y, T e W sem estender a lombar. Excelente para postura e escoliose.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-reverse-fly-supported',
    name: 'Crucifixo Inverso Unilateral Apoiado',
    muscle: 'Costas',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 3,
    tips: 'Mão livre apoiada em cadeira firme, tronco inclinado com coluna neutra. Abra o braço lateralmente focando posterior de ombro e trapézio médio.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-shrug-seated',
    name: 'Encolhimento Sentado com 2 Halteres',
    muscle: 'Costas',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 7,
    tips: 'Sentado com encosto, eleve os ombros em direção às orelhas, segure 2 segundos no topo e desça devagar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-floor-pull-towel',
    name: 'Remada Deslizante no Chão (Superman Pull)',
    muscle: 'Costas',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Deitado de bruços, deslize os cotovelos para trás apertando as escápulas sem tirar o peito alto do chão para não comprimir a lombar.',
    videoUrl: '',
    isCustom: false
  },

  // QUADRÍCEPS (5 extras)
  {
    id: 'ex-wall-sit',
    name: 'Cadeira Isométrica na Parede (Wall Sit)',
    muscle: 'Quadríceps',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'time_seconds',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Costas totalmente apoiadas na parede, joelhos próximos de 90°. Pode apoiar um halter/kettlebell sobre as coxas quando ficar fácil.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-reverse-lunge-supported',
    name: 'Afundo Reverso com Apoio',
    muscle: 'Quadríceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Dê o passo para trás mantendo a mão livre apoiada em parede ou cadeira. Mais amigável para os joelhos e lombar do que o avanço para frente.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-heels-elevated-goblet',
    name: 'Agachamento Goblet Calcanhares Elevados',
    muscle: 'Quadríceps',
    equipment: 'Kettlebell',
    plateMode: 'kettlebell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 6,
    tips: 'Coloque livros finos ou anilhas sob os calcanhares para manter o tronco ainda mais vertical — ótimo para pessoas altas (1,93 m) e foco em quadríceps.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-step-up-supported',
    name: 'Step-Up (Subida no Banco/Cadeira) com Apoio',
    muscle: 'Quadríceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 7,
    tips: 'Suba em uma cadeira muito firme apoiando a mão livre na parede. Controle a descida em 3s sem despencar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-spanish-squat-isometric',
    name: 'Agachamento Isométrico no Meio (Pause Squat)',
    muscle: 'Quadríceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'time_seconds',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Segure o halter em goblet, desça até a paralela mantendo a coluna neutra e sustente a posição pelo tempo alvo.',
    videoUrl: '',
    isCustom: false
  },

  // POSTERIOR / GLÚTEOS (5 extras)
  {
    id: 'ex-glute-bridge-bilateral',
    name: 'Ponte de Glúteo Bilateral com Barra Curta',
    muscle: 'Posterior/Glúteos',
    equipment: 'Barra curta',
    plateMode: 'short_bar',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 11,
    tips: 'Coloque uma toalha dobrada entre a barra e o quadril. Suba contraindo os glúteos com queixo levemente recolhido, sem arquear a lombar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-hamstring-walkout',
    name: 'Caminhada de Posterior em Ponte (Hamstring Walkout)',
    muscle: 'Posterior/Glúteos',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Em ponte de glúteo, dê pequenos passos para frente com os calcanhares até quase estender as pernas e volte. Zero carga na coluna.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-frog-pump',
    name: 'Frog Pump (Ponte Borboleta) com Halter',
    muscle: 'Posterior/Glúteos',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Solas dos pés unidas e joelhos abertos, halter apoiado no quadril. Movimento curto focado no máximo recrutamento dos glúteos.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-sliding-leg-curl',
    name: 'Flexão de Pernas Deslizante no Chão (Meia/Toalha)',
    muscle: 'Posterior/Glúteos',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Deitado com calcanhares sobre meias ou toalha em piso liso, suba o quadril e deslize os pés estendendo e puxando de volta para isolar posteriores.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-calf-raise-uni',
    name: 'Elevação de Panturrilha Unilateral com Apoio',
    muscle: 'Posterior/Glúteos',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Mão livre na parede, ponta do pé em um degrau ou livro grosso. Pause 2s alongando embaixo e 1s contraindo no topo.',
    videoUrl: '',
    isCustom: false
  },

  // OMBROS (4 extras)
  {
    id: 'ex-seated-lateral-both',
    name: 'Elevação Lateral Sentado com 2 Halteres',
    muscle: 'Ombros',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 3,
    tips: 'Costas apoiadas no encosto da cadeira para eliminar roubo lombar. Eleve no plano escapular (~30° à frente) com descida em 3s.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-seated-arnold-uni',
    name: 'Desenvolvimento Arnold Unilateral Sentado',
    muscle: 'Ombros',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Sentado com costas firmes no encosto. Comece com a palma voltada para você e gire suavemente durante a subida, sem arquear a lombar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-front-raise-bar',
    name: 'Elevação Frontal Sentado com Barra Curta',
    muscle: 'Ombros',
    equipment: 'Barra curta',
    plateMode: 'short_bar',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Sentado com encosto, eleve a barra curta até a linha dos olhos mantendo os ombros encaixados (sem jogar o tronco para trás).',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-rear-delt-row-seated',
    name: 'Elevação Posterior Sentado Inclinado',
    muscle: 'Ombros',
    equipment: '2 Halteres',
    plateMode: 'double_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 3,
    tips: 'Sentado na ponta da cadeira com peito apoiado sobre as coxas (protege 100% a lombar). Abra os braços para focar deltoide posterior.',
    videoUrl: '',
    isCustom: false
  },

  // BÍCEPS (3 extras)
  {
    id: 'ex-concentration-curl',
    name: 'Rosca Concentrada Sentado',
    muscle: 'Bíceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 7,
    tips: 'Sentado, cotovelo travado na parte interna da coxa. Isola completamente o bíceps sem nenhuma compensação na coluna.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-bar-curl-wall',
    name: 'Rosca Direta com Barra Curta (Costas na Parede)',
    muscle: 'Bíceps',
    equipment: 'Barra curta',
    plateMode: 'short_bar',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Apoie glúteos, lombar e ombros contra a parede (pés 20 cm à frente). Elimina totalmente o balanço e protege a lombar.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-hammer-curl-uni',
    name: 'Rosca Martelo Unilateral Apoiada',
    muscle: 'Bíceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 7,
    tips: 'Sentado com costas apoiadas ou de pé com costas na parede. Pegada neutra (polegar para cima) para trabalhar braquial e antebraço.',
    videoUrl: '',
    isCustom: false
  },

  // TRÍCEPS (3 extras)
  {
    id: 'ex-close-grip-floor-press',
    name: 'Supino Fechado no Chão com Barra Curta',
    muscle: 'Tríceps',
    equipment: 'Barra curta',
    plateMode: 'short_bar',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 8,
    tips: 'Pegada na largura dos ombros, cotovelos rentes ao corpo, lombar encaixada no chão. Excelente para carga maior no tríceps.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-overhead-triceps-seated',
    name: 'Tríceps Francês Unilateral Sentado com Encosto',
    muscle: 'Tríceps',
    equipment: '1 Halter',
    plateMode: 'single_dumbbell',
    trackingType: 'weight_reps',
    lumbarFriendly: true,
    defaultLoad: 4,
    tips: 'Sentado com encosto firme e costelas baixas. Segure o braço de trabalho com a mão livre se necessário para manter o cotovelo estável.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-diamond-pushup',
    name: 'Flexão Fechada (Tríceps)',
    muscle: 'Tríceps',
    equipment: 'Suporte de flexões',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Posicione os suportes mais próximos que a largura dos ombros e desça mantendo os cotovelos fechados junto às costelas.',
    videoUrl: '',
    isCustom: false
  },

  // CORE / LOMBAR (4 extras — incluindo isometrias em segundos!)
  {
    id: 'ex-front-plank',
    name: 'Prancha Frontal (RKC)',
    muscle: 'Core/Lombar',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'time_seconds',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Antebraços no chão, glúteos contraídos e pelve em leve retroversão (encaixe o quadril). Interrompa antes de a lombar começar a ceder.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-side-plank',
    name: 'Prancha Lateral (por lado)',
    muscle: 'Core/Lombar',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'time_seconds',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Excelente para estabilidade lateral da coluna e escoliose (Big 3 de McGill). Se pesar, apoie os joelhos dobrados em 90°.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-mcgill-curlup',
    name: 'McGill Curl-Up (Abdominal Seguro)',
    muscle: 'Core/Lombar',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'reps_only',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Deitado com uma perna estendida e outra dobrada, mãos sob o arco natural da lombar. Eleve cabeça e ombros poucos centímetros em bloco por 6-8s.',
    videoUrl: '',
    isCustom: false
  },
  {
    id: 'ex-glute-bridge-iso',
    name: 'Ponte de Glúteo Isométrica',
    muscle: 'Core/Lombar',
    equipment: 'Peso corporal',
    plateMode: 'none',
    trackingType: 'time_seconds',
    lumbarFriendly: true,
    defaultLoad: 0,
    tips: 'Sustente o quadril alinhado entre joelhos e ombros contraindo glúteos e abdômen sem hiperextender a região lombar.',
    videoUrl: '',
    isCustom: false
  }
];

/**
 * 3 Rotinas pré-carregadas conforme especificado pelo usuário
 */
export const DEFAULT_ROUTINES = [
  {
    id: 'routine-phase1-fullbody',
    name: 'Fase 1: Full Body',
    phaseTag: 'Fase 1 (Semanas 1–4)',
    subtitle: '3x/semana · 1-2 RIR · ~25 min',
    preAssemblyNote: 'Pré-montagem (0 trocas): Kettlebell 6 kg (4x 1,5 kg) ou 4,5 kg (3x 1,5 kg); 1 Halter 8 kg (2x 2 kg/lado).',
    isDefault: true,
    items: [
      {
        exerciseId: 'ex-goblet-squat',
        sets: 2,
        repsTarget: '10-15',
        cadence: '',
        rir: '1-2 RIR',
        restSec: 90,
        load: 6,
        loadNote: '6 kg (4x 1,5 kg) ou 4,5 kg (3x 1,5 kg)',
        plateMode: 'kettlebell',
        trackingType: 'weight_reps',
        tipOverride: 'Segure junto ao peito como contrapeso. Pés um pouco mais abertos que os ombros e pontas levemente para fora para manter o tronco ereto.'
      },
      {
        exerciseId: 'ex-pushup',
        sets: 2,
        repsTarget: '8-15',
        cadence: '',
        rir: '1-2 RIR',
        restSec: 90,
        load: 0,
        loadNote: 'Sem anilhas',
        plateMode: 'none',
        trackingType: 'reps_only',
        tipOverride: 'Cotovelos a ~45° do corpo; abdômen e glúteos travados para a lombar não arquear. Se pesar, apoie os joelhos ou eleve as mãos na cama/cadeira.'
      },
      {
        exerciseId: 'ex-row-supported',
        sets: 2,
        repsTarget: '10-12/lado',
        cadence: '',
        rir: '1-2 RIR',
        restSec: 75,
        load: 8,
        loadNote: '8 kg (2x 2 kg/lado)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Mão e joelho livres apoiados em cama ou cadeira firme, coluna neutra. Puxe o halter em direção ao quadril sem girar o tronco.'
      },
      {
        exerciseId: 'ex-bstance-rdl',
        sets: 2,
        repsTarget: '10-12/lado',
        cadence: '',
        rir: '1-2 RIR',
        restSec: 75,
        load: 8,
        loadNote: '8 kg (sem trocar)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: '~85% do peso na perna da frente (pé inteiro no chão) e ponta do pé de trás só para equilíbrio. Halter na mão oposta à perna da frente; apoie levemente a mão livre em cadeira/parede se precisar.'
      },
      {
        exerciseId: 'ex-bird-dog',
        sets: 2,
        repsTarget: '8-10/lado',
        cadence: '3s topo',
        rir: 'Controle',
        restSec: 45,
        load: 0,
        loadNote: 'Sem anilhas',
        plateMode: 'none',
        trackingType: 'reps_only',
        tipOverride: 'Em quatro apoios, estenda braço e perna opostos mantendo o abdômen firme por 3s no topo sem girar o quadril.'
      }
    ]
  },
  {
    id: 'routine-phase2-a',
    name: 'Fase 2: Treino A',
    phaseTag: 'Fase 2 (Semana 5+)',
    subtitle: 'Cadência 3-1-1-0 · 0-1 RIR',
    preAssemblyNote: 'Sugestão de montagem: deixe 1 Halter em 8 kg (ou 11 kg com 3/lado) e a Barra curta pronta para o supino no chão.',
    isDefault: true,
    items: [
      {
        exerciseId: 'ex-split-squat',
        sets: 3,
        repsTarget: '10-15/perna',
        cadence: '3-1-1-0',
        rir: '0-1 RIR',
        restSec: 90,
        load: 8,
        loadNote: '7 kg ou 8 kg (opcional 3/lado: 11 kg)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Halter de um lado e mão livre apoiada na parede/cadeira para zerar o desequilíbrio. Tronco mais vertical para poupar a lombar.'
      },
      {
        exerciseId: 'ex-floor-press-bar',
        sets: 3,
        repsTarget: '12-20',
        cadence: '3-1-1-0',
        rir: '0-1 RIR',
        restSec: 90,
        load: 8,
        loadNote: '8 kg (opcional 3/lado: 11 kg)',
        plateMode: 'short_bar',
        trackingType: 'weight_reps',
        tipOverride: 'Joelhos flexionados e lombar totalmente encaixada no chão. Desça em 3s até os tríceps tocarem levemente o solo, pause 1-2s e empurre.'
      },
      {
        exerciseId: 'ex-row-supported',
        sets: 3,
        repsTarget: '10-15/lado',
        cadence: '2-1-1-0',
        rir: '0-1 RIR',
        restSec: 80,
        load: 8,
        loadNote: '8 kg (opcional 3/lado: 11 kg)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Mão e joelho livres apoiados em superfície firme. Pause 1s com o halter no alto junto ao quadril e controle a descida.'
      },
      {
        exerciseId: 'ex-pushup-dropset',
        sets: 3,
        repsTarget: '1 RIR -> 0-1 RIR',
        cadence: '',
        rir: '0-1 RIR',
        restSec: 105,
        load: 0,
        loadNote: 'Sem anilhas (2-3 séries)',
        plateMode: 'none',
        trackingType: 'reps_only',
        tipOverride: 'Comece com os pés elevados (cama/cadeira) até 1 RIR; imediatamente apoie os pés no chão (plana) e siga até 0-1 RIR. Abdômen firme o tempo todo.'
      },
      {
        exerciseId: 'ex-lateral-raise-leaning',
        sets: 3,
        repsTarget: '12-20/lado',
        cadence: '3-1-1-0',
        rir: '0-1 RIR',
        restSec: 60,
        load: 4,
        loadNote: '3 kg ou 4 kg',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Segure no batente da porta com a mão livre e incline o corpo levemente. Eleve o halter ~30° à frente da linha do tronco até a altura do ombro.'
      },
      {
        exerciseId: 'ex-dead-bug',
        sets: 3,
        repsTarget: '10-12/lado',
        cadence: 'Lenta',
        rir: 'Controle',
        restSec: 50,
        load: 0,
        loadNote: 'Peso corporal ou anilha 2 kg',
        plateMode: 'none',
        trackingType: 'reps_only',
        tipOverride: 'Deitado de costas, lombar colada no chão o tempo inteiro. Estenda braço e perna alternadamente de forma lenta.'
      }
    ]
  },
  {
    id: 'routine-phase2-b',
    name: 'Fase 2: Treino B',
    phaseTag: 'Fase 2 (Semana 5+)',
    subtitle: 'Cadência 3-1-1-0 · 0-1 RIR (RDL 1-2 RIR)',
    preAssemblyNote: 'Comece com 1 Halter em 8 kg para RDL, Ponte e Remada; depois monte 2 Halteres (4 kg ou 7 kg cada) para Rosca e Tríceps Testa.',
    isDefault: true,
    items: [
      {
        exerciseId: 'ex-bstance-rdl',
        sets: 3,
        repsTarget: '10-15/perna',
        cadence: '3-1-1-0',
        rir: '1-2 RIR',
        restSec: 90,
        load: 8,
        loadNote: '8 kg (opcional 3/lado: 11 kg)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Ponta do pé de trás apenas como apoio e mão livre apoiada em cadeira/parede. Empurre o quadril para trás com coluna neutra e não vá até a falha.'
      },
      {
        exerciseId: 'ex-single-glute-bridge',
        sets: 3,
        repsTarget: '12-20/perna',
        cadence: '1s topo',
        rir: '0-1 RIR',
        restSec: 75,
        load: 8,
        loadNote: '8 kg (opcional 3/lado: 11 kg)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Costas inteiras apoiadas no chão. Suba o quadril contraindo o glúteo por 1s no topo sem hiperextender a lombar.'
      },
      {
        exerciseId: 'ex-seated-ohp-uni',
        sets: 3,
        repsTarget: '10-15/lado',
        cadence: '3-1-1-0',
        rir: '1 RIR',
        restSec: 80,
        load: 4,
        loadNote: '4 kg ou 7 kg',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Sentado em cadeira firme com costas totalmente apoiadas no encosto e pés no chão. Plano B (se houver desconforto lombar): trocar por Elevação Lateral Unilateral no batente (3-4 kg).'
      },
      {
        exerciseId: 'ex-row-open-uni',
        sets: 3,
        repsTarget: '12-15/lado',
        cadence: '2-1-1-0',
        rir: '0-1 RIR',
        restSec: 75,
        load: 8,
        loadNote: '7 kg ou 8 kg (opcional 3/lado: 10 kg)',
        plateMode: 'single_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Mão e joelho livres apoiados; puxe o halter com o cotovelo mais aberto (~45°-60° do tronco) para focar costas superiores e posterior de ombro.'
      },
      {
        exerciseId: 'ex-seated-curl',
        sets: 3,
        repsTarget: '10-15',
        cadence: '3-1-1-0',
        rir: '0-1 RIR',
        restSec: 60,
        load: 4,
        loadNote: '4 kg cada ou 7 kg cada',
        plateMode: 'double_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Sentado (ou encostado na parede) para evitar balanço da lombar. Controle 3s na descida.'
      },
      {
        exerciseId: 'ex-floor-skullcrusher',
        sets: 3,
        repsTarget: '10-15',
        cadence: '3-1-1-0',
        rir: '0-1 RIR',
        restSec: 60,
        load: 4,
        loadNote: '4 kg cada ou 7 kg cada',
        plateMode: 'double_dumbbell',
        trackingType: 'weight_reps',
        tipOverride: 'Deitado no chão com joelhos flexionados e lombar apoiada. Desça os halteres ao lado da cabeça dobrando só os cotovelos e estenda completo.'
      }
    ]
  }
];
