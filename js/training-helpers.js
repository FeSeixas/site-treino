/**
 * FernwehTrack — Helpers Puros de Treino
 * -----------------------------------------------------------------------------
 * Lógica determinística e testável (sem dependência de DOM) para:
 * 1. "Fantasma" da última sessão por série e detecção de superação
 * 2. Resumo e variação de medidas corporais (cm)
 * 3. Protocolo do Aquecimento Express de 3 minutos (coluna segura)
 * 4. Detecção de teto do Kit Fernweh 6 em 1 + sugestões de progressão
 */

import { PLATE_MODES, formatKg } from './plates.js';

// ============================================================================
// 1. FANTASMA DO ÚLTIMO TREINO POR SÉRIE
// ============================================================================

/**
 * Constrói um índice O(N) com a última sessão concluída de cada exerciseId.
 * Pressupõe `sessions` ordenado da mais recente para a mais antiga (padrão do storage),
 * mas faz ordenação defensiva se necessário.
 */
export function buildLastExerciseSessionIndex(sessions = []) {
  const index = new Map();
  if (!Array.isArray(sessions) || sessions.length === 0) return index;

  for (const session of sessions) {
    if (!session || !Array.isArray(session.exercises)) continue;
    for (const exLog of session.exercises) {
      if (!exLog || !exLog.exerciseId || index.has(exLog.exerciseId)) continue;
      const doneSets = (exLog.sets || []).filter((s) => s && s.done);
      if (doneSets.length === 0) continue;
      index.set(exLog.exerciseId, {
        session,
        exLog,
        doneSets
      });
    }
  }
  return index;
}

/**
 * Retorna a lista de séries concluídas da última sessão em que o exercício foi registrado.
 */
export function getLastCompletedSetsForExercise(sessions, exerciseId, prebuiltIndex = null) {
  if (!exerciseId) return null;
  if (prebuiltIndex instanceof Map) {
    return prebuiltIndex.get(exerciseId) || null;
  }
  for (const session of Array.isArray(sessions) ? sessions : []) {
    const exLog = (session?.exercises || []).find((e) => e?.exerciseId === exerciseId);
    if (!exLog) continue;
    const doneSets = (exLog.sets || []).filter((s) => s && s.done);
    if (doneSets.length > 0) {
      return { session, exLog, doneSets };
    }
  }
  return null;
}

/**
 * Retorna a série fantasma correspondente ao índice `setIdx` (ou null nas séries extras).
 */
export function getGhostSetForIndex(lastEntry, setIdx) {
  if (!lastEntry || !Array.isArray(lastEntry.doneSets)) return null;
  if (setIdx < 0 || setIdx >= lastEntry.doneSets.length) return null;
  return lastEntry.doneSets[setIdx] || null;
}

/**
 * Formata o texto discreto do fantasma de uma série.
 * - Carga + reps: "Última: 8 kg × 11" (ou "Última: PC × 12" quando peso corporal / 0 kg)
 * - Peso corporal (reps_only): "Última: PC × 12"
 * - Isometria/tempo: "Última: 28s"
 */
export function formatGhostSetText(ghostSet, trackingType, isIso = false) {
  if (!ghostSet) return '';

  if (trackingType === 'time_seconds') {
    const sec = Math.max(0, Number(ghostSet.seconds) || 0);
    return sec > 0 ? `Última: ${sec}s` : '';
  }

  if (trackingType === 'reps_only') {
    const val = Math.max(0, Number(ghostSet.reps) || 0);
    if (val <= 0) return '';
    return isIso ? `Última: ${val}s` : `Última: PC × ${val}`;
  }

  // weight_reps
  const w = Math.max(0, Number(ghostSet.weight) || 0);
  const r = Math.max(0, Number(ghostSet.reps) || 0);
  if (r <= 0) return '';
  if (w <= 0) return `Última: PC × ${r}`;
  return `Última: ${formatKg(w)} kg × ${r}`;
}

/**
 * Verifica se o valor atual digitado na série supera o fantasma daquela mesma série:
 * - Isometria: mais segundos
 * - Peso corporal (reps_only): mais repetições
 * - Carga + reps: maior carga (com reps > 0) OU mesma carga com mais repetições
 */
export function didBeatGhostSet(ghostSet, currentSet, trackingType, isIso = false) {
  if (!ghostSet || !currentSet) return false;

  if (trackingType === 'time_seconds') {
    const currSec = Number(currentSet.seconds) || 0;
    const prevSec = Number(ghostSet.seconds) || 0;
    return currSec > 0 && prevSec > 0 && currSec > prevSec;
  }

  if (trackingType === 'reps_only') {
    const currVal = Number(currentSet.reps) || 0;
    const prevVal = Number(ghostSet.reps) || 0;
    if (isIso) return currVal > 0 && prevVal > 0 && currVal > prevVal;
    return currVal > 0 && prevVal > 0 && currVal > prevVal;
  }

  // weight_reps
  const currW = Number(currentSet.weight) || 0;
  const currR = Number(currentSet.reps) || 0;
  const prevW = Number(ghostSet.weight) || 0;
  const prevR = Number(ghostSet.reps) || 0;

  if (currR <= 0 || prevR <= 0) return false;
  if (currW > prevW + 0.001) return true;
  if (Math.abs(currW - prevW) <= 0.001 && currR > prevR) return true;
  return false;
}

// ============================================================================
// 2. MEDIDAS CORPORAIS (CM) — CÁLCULO DE VARIAÇÃO E RESUMO
// ============================================================================

export const BODY_MEASUREMENT_FIELDS = [
  { key: 'waistCm', label: 'Cintura', shortLabel: 'Cintura', placeholder: 'Ex.: 82,0' },
  { key: 'chestCm', label: 'Peito / Tórax', shortLabel: 'Peito', placeholder: 'Ex.: 98,5' },
  { key: 'armCm', label: 'Braço', shortLabel: 'Braço', placeholder: 'Ex.: 35,5' },
  { key: 'thighCm', label: 'Coxa', shortLabel: 'Coxa', placeholder: 'Ex.: 56,0' }
];

export function formatCmPtBr(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0,0';
  return num.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function formatSignedCmPtBr(delta) {
  const rounded = Math.round((Number(delta) || 0) * 10) / 10;
  const safe = Math.abs(rounded) < 0.05 ? 0 : rounded;
  const sign = safe > 0 ? '+' : safe < 0 ? '-' : '+';
  return `${sign}${formatCmPtBr(Math.abs(safe))} cm`;
}

/**
 * Calcula, para cada parte corporal, a última medição registrada e a variação
 * em relação à primeira medição daquela mesma parte.
 */
export function computeBodyMeasurementStats(entries = []) {
  const sorted = (Array.isArray(entries) ? entries : [])
    .filter((e) => e && typeof e === 'object' && e.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));

  const parts = BODY_MEASUREMENT_FIELDS.map((field) => {
    const valid = sorted.filter((e) => {
      const v = Number(e[field.key]);
      return e[field.key] !== null && e[field.key] !== undefined && e[field.key] !== '' && Number.isFinite(v) && v > 0;
    });

    if (valid.length === 0) {
      return {
        ...field,
        hasData: false,
        count: 0,
        firstValue: null,
        firstDate: null,
        latestValue: null,
        latestDate: null,
        deltaCm: null,
        formattedLatest: '—',
        formattedDelta: ''
      };
    }

    const first = valid[0];
    const latest = valid[valid.length - 1];
    const firstVal = Math.round(Number(first[field.key]) * 10) / 10;
    const latestVal = Math.round(Number(latest[field.key]) * 10) / 10;
    const deltaCm = valid.length >= 2 ? Math.round((latestVal - firstVal) * 10) / 10 : null;

    return {
      ...field,
      hasData: true,
      count: valid.length,
      firstValue: firstVal,
      firstDate: first.date,
      latestValue: latestVal,
      latestDate: latest.date,
      deltaCm,
      formattedLatest: `${formatCmPtBr(latestVal)} cm`,
      formattedDelta: deltaCm !== null ? formatSignedCmPtBr(deltaCm) : ''
    };
  });

  const latestEntry = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  const activeParts = parts.filter((p) => p.hasData);

  return {
    totalEntries: sorted.length,
    latestDate: latestEntry ? latestEntry.date : null,
    parts,
    activeParts
  };
}

/**
 * Gera linha compacta de medidas corporais para o texto "Copiar Resumo".
 * Retorna string vazia se não houver nenhuma medida registrada.
 */
export function formatBodyMeasurementsClipboardSummary(entries = []) {
  const stats = computeBodyMeasurementStats(entries);
  if (stats.activeParts.length === 0) return '';

  const chunks = stats.activeParts.map((p) => {
    const deltaPart = p.deltaCm !== null ? ` (${p.formattedDelta})` : '';
    return `${p.shortLabel}: ${p.formattedLatest}${deltaPart}`;
  });

  return `Medidas corporais recentes: ${chunks.join(' | ')}`;
}

// ============================================================================
// 3. AQUECIMENTO EXPRESS DE 3 MINUTOS (COLUNA SEGURA)
// ============================================================================

export const WARMUP_EXPRESS_STAGES = [
  {
    id: 'shoulders',
    title: 'Mobilidade de Ombros e Escápulas',
    rangeLabel: '0:00–0:40',
    durationSec: 40,
    instruction: 'Rotações amplas de braços (20s para frente + 20s para trás) e abrir e fechar o peito com postura ereta.',
    halfwayCue: 'Troque o sentido: agora 20s girando para trás!',
    icon: '🙆'
  },
  {
    id: 'cat-camel',
    title: 'Gato-Camelo Suave (Coluna)',
    rangeLabel: '0:40–1:25',
    durationSec: 45,
    instruction: 'Em quatro apoios, movimento lento e controlado acompanhando a respiração — sem forçar a lombar no limite.',
    halfwayCue: '',
    icon: '🐈'
  },
  {
    id: 'hips-squat',
    title: 'Mobilidade de Quadril & Agachamento Livre Leve',
    rangeLabel: '1:25–2:15',
    durationSec: 50,
    instruction: 'Balanço suave de quadril e agachamento livre devagar (sem carga) para soltar joelhos, quadris e tornozelos.',
    halfwayCue: '',
    icon: '🦵'
  },
  {
    id: 'core-glutes',
    title: 'Ativação de Core e Glúteos',
    rangeLabel: '2:15–3:00',
    durationSec: 45,
    instruction: 'Contração abdominal suave (bracing) + ponte de glúteo lenta ou marcha estacionária leve para aquecer.',
    halfwayCue: '',
    icon: '🛡️'
  }
];

export const WARMUP_TOTAL_SECONDS = WARMUP_EXPRESS_STAGES.reduce((acc, s) => acc + s.durationSec, 0);

// ============================================================================
// 4. SUGESTÃO DE PROGRESSÃO PRO TETO DO KIT FERNWEH 6 EM 1
// ============================================================================

/**
 * Teto real de carga por modo do Kit Fernweh 6 em 1 (4× 1,5 kg + 4× 2 kg = 14 kg):
 * - single_dumbbell: 11 kg (máx configurado em PLATE_MODES)
 * - short_bar: 11 kg (máx configurado na haste; >= 14 kg também cai acima)
 * - double_dumbbell: 7 kg por halter (14 kg totais)
 * - kettlebell: 6 kg na haste de kettlebell (4× 1,5 kg)
 */
export function getEquipmentCeilingKg(plateMode) {
  if (!plateMode || plateMode === 'none') return null;
  const mode = PLATE_MODES[plateMode];
  if (!mode || !Array.isArray(mode.configs) || mode.configs.length === 0) {
    if (plateMode === 'double_dumbbell') return 7;
    if (plateMode === 'kettlebell') return 6;
    return 11;
  }
  return Math.max(...mode.configs.map((c) => Number(c.weight) || 0));
}

/**
 * Extrai o teto (limite superior) da faixa de repetições da meta.
 * Ex.: "10-12" -> 12, "10–15/lado" -> 15, "8-15" -> 15, "12" -> 12.
 * Retorna null para metas de tempo (ex.: "30-45s", "40s").
 */
export function parseRepsTargetCeiling(repsTarget) {
  const text = String(repsTarget || '').trim();
  if (!text) return null;
  // Ignora metas de tempo em segundos
  if (/\d+\s*(?:s|seg|segs|segundo|segundos)(?:\b|\/|$)/i.test(text)) {
    return null;
  }
  const rangeMatch = text.match(/(\d+)\s*[-–a]\s*(\d+)/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    const max = Math.max(a, b);
    return max > 0 ? max : null;
  }
  const singleMatch = text.match(/(\d+)/);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    return val > 0 ? val : null;
  }
  return null;
}

/**
 * Gera 4 sugestões práticas e seguras para a coluna, adaptadas ao exercício.
 */
export function getCeilingProgressionTips(exercise = {}) {
  const name = String(exercise.exerciseName || exercise.name || '').toLowerCase();
  const muscle = String(exercise.muscle || '').toLowerCase();
  const trackingType = exercise.trackingType || 'weight_reps';
  const isUnilateralAlready = /unilateral|split|b[úu]lgaro|b-stance|afundo|step-up|concentrada/.test(name);

  let pauseTip = 'Pausa de 2s no ponto mais difícil (pico da contração ou fundo do movimento), mantendo abdômen firme.';
  if (/agachamento|goblet|split|afundo|step-up/.test(name) || muscle.includes('quadríceps')) {
    pauseTip = 'Pausa de 2s no fundo do agachamento (sem relaxar a lombar) antes de subir com controle.';
  } else if (/flex[aã]o|supino|crucifixo|squeeze/.test(name) || muscle.includes('peito')) {
    pauseTip = 'Pausa de 2s no ponto mais baixo (peito próximo ao solo ou tríceps encostando no chão) zerando o embalo.';
  } else if (/remada|pull|encolhimento/.test(name) || muscle.includes('costas')) {
    pauseTip = 'Pausa de 2s no pico da puxada espremendo a escápula, sem girar o tronco ou compensar na lombar.';
  } else if (/rdl|ponte|gl[úu]teo|frog/.test(name) || muscle.includes('posterior')) {
    pauseTip = 'Pausa de 2s no pico de contração dos glúteos (ou no alongamento controlado do RDL), com coluna neutra.';
  }

  let leverageTip = 'Aumentar alavanca ou migrar para variação unilateral mais exigente mantendo apoio estável para a coluna.';
  if (/flex[aã]o/.test(name) || (trackingType === 'reps_only' && muscle.includes('peito'))) {
    leverageTip = 'Aumentar alavanca: migre para Flexão Declinada (pés elevados), Flexão Arqueiro ou Drop Set Mecânico com core travado.';
  } else if (/goblet|agachamento/.test(name) && !isUnilateralAlready) {
    leverageTip = 'Migrar para variação unilateral com apoio (Split Squat / Agachamento Búlgaro com mão na parede) ou elevar calcanhares.';
  } else if (/ponte.*bilateral/.test(name)) {
    leverageTip = 'Migrar para Ponte de Glúteo Unilateral no chão (dobra o estímulo por perna com zero sobrecarga lombar).';
  } else if (muscle.includes('ombros')) {
    leverageTip = 'Aumentar alavanca com Elevação Lateral Unilateral inclinada no batente ou braço mais estendido em plano escapular.';
  } else if (muscle.includes('bíceps') || muscle.includes('tríceps')) {
    leverageTip = 'Aumentar o controle unilateral (Rosca Concentrada / Tríceps Francês unilateral sentado com encosto) sem balanço.';
  } else if (isUnilateralAlready) {
    leverageTip = 'Aumentar a amplitude segura (ex.: pé de trás elevado no Búlgaro ou apoio mais baixo) ou incluir 1 série extra mantendo 1–2 RIR.';
  }

  return [
    {
      title: 'Pausa isométrica de 2s',
      detail: pauseTip
    },
    {
      title: 'Descida lenta (excêntrica 4s)',
      detail: 'Controle 4 segundos na fase excêntrica mantendo costelas baixas, bracing abdominal e coluna neutra.'
    },
    {
      title: 'Reduzir descanso em 15–20s',
      detail: 'Encurte o intervalo entre séries para elevar a densidade metabólica preservando 100% da técnica.'
    },
    {
      title: 'Aumentar alavanca / variação unilateral',
      detail: leverageTip
    }
  ];
}

/**
 * Avalia se um exercício atingiu o teto do Kit Fernweh na última sessão concluída.
 * - Peso + Reps: todas as séries concluídas da última sessão atingiram carga >= teto do equipamento
 *   E repetições >= teto da faixa da meta (ex.: 12 em "10-12" ou 15 em "10-15").
 * - Peso corporal (reps_only): todas as séries concluídas da última sessão atingiram repetições >= teto da faixa da meta.
 */
export function evaluateKitCeiling({
  exerciseId,
  exerciseName = '',
  muscle = '',
  trackingType = 'weight_reps',
  plateMode = 'none',
  repsTarget = '',
  sessions = [],
  lastSessionIndex = null
}) {
  if (!exerciseId || trackingType === 'time_seconds') {
    return { reached: false, reason: null, ceilingKg: null, targetUpperReps: null, tips: [] };
  }

  const targetUpperReps = parseRepsTargetCeiling(repsTarget);
  if (!targetUpperReps) {
    return { reached: false, reason: null, ceilingKg: null, targetUpperReps: null, tips: [] };
  }

  const lastEntry = getLastCompletedSetsForExercise(sessions, exerciseId, lastSessionIndex);
  if (!lastEntry || lastEntry.doneSets.length === 0) {
    return { reached: false, reason: null, ceilingKg: null, targetUpperReps, tips: [] };
  }

  const doneSets = lastEntry.doneSets;

  if (trackingType === 'reps_only') {
    const allHitReps = doneSets.every((s) => (Number(s.reps) || 0) >= targetUpperReps);
    if (!allHitReps) {
      return { reached: false, reason: null, ceilingKg: null, targetUpperReps, tips: [] };
    }
    return {
      reached: true,
      reason: 'bodyweight_reps_ceiling',
      ceilingKg: null,
      targetUpperReps,
      summary: `Todas as ${doneSets.length} séries bateram ${targetUpperReps}+ reps na última sessão.`,
      tips: getCeilingProgressionTips({ exerciseName, muscle, trackingType })
    };
  }

  // weight_reps
  const effectivePlateMode = plateMode && plateMode !== 'none' ? plateMode : lastEntry.exLog?.plateMode || 'none';
  const ceilingKg = getEquipmentCeilingKg(effectivePlateMode);
  if (!ceilingKg) {
    return { reached: false, reason: null, ceilingKg: null, targetUpperReps, tips: [] };
  }

  const allHitLoadAndReps = doneSets.every(
    (s) => (Number(s.weight) || 0) >= ceilingKg - 0.001 && (Number(s.reps) || 0) >= targetUpperReps
  );

  if (!allHitLoadAndReps) {
    return { reached: false, reason: null, ceilingKg, targetUpperReps, tips: [] };
  }

  const loadUnit = effectivePlateMode === 'double_dumbbell' ? `${formatKg(ceilingKg)} kg/lado` : `${formatKg(ceilingKg)} kg`;
  return {
    reached: true,
    reason: 'kit_load_and_reps_ceiling',
    ceilingKg,
    targetUpperReps,
    summary: `Teto do kit (${loadUnit}) + ${targetUpperReps}+ reps em todas as séries da última sessão.`,
    tips: getCeilingProgressionTips({ exerciseName, muscle, trackingType })
  };
}
