/**
 * FernwehTrack — Sistema Determinístico de Gamificação (Níveis, Patentes, Tonelagem, Streak & Conquistas)
 * ------------------------------------------------------------------------------------------------------
 * Calcula XP, nível, patente maromba, tonelagem em unidades brasileiras, streak semanal ISO e
 * 18 conquistas/troféus exclusivamente a partir dos dados já salvos (sessions e weights),
 * sem alterar o schema do Firestore e sem risco de dessincronização.
 */

export const XP_RULES = {
  WORKOUT_COMPLETED: 100,
  EXERCISE_COMPLETED: 5,
  PERSONAL_RECORD: 25,
  WEEKLY_GOAL_BONUS: 150,
  WEEKLY_GOAL_TARGET: 3,
  WEIGHT_LOG_DAILY: 15
};

const MS_PER_DAY = 86400000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/**
 * Escala oficial de patentes maromba por nível.
 */
export const RANK_TIERS = [
  { minLevel: 23, title: 'Monstro da Jaula (BIRL!)', tier: 'monstro-da-jaula', icon: '🦍' },
  { minLevel: 19, title: 'Hulk', tier: 'hulk', icon: '🟢' },
  { minLevel: 15, title: 'Rei do Suco', tier: 'rei-do-suco', icon: '🧃' },
  { minLevel: 11, title: 'Anabolizado', tier: 'anabolizado', icon: '🧪' },
  { minLevel: 8, title: 'Falso Natural', tier: 'falso-natural', icon: '👀' },
  { minLevel: 5, title: 'Maromba', tier: 'maromba', icon: '💪' },
  { minLevel: 3, title: 'Projeto Maromba', tier: 'projeto-maromba', icon: '🥚' },
  { minLevel: 1, title: 'Frango', tier: 'frango', icon: '🐥' }
];

/**
 * Tabela de equivalências brasileiras divertidas ordenadas por peso (kg).
 */
export const BRAZILIAN_TONNAGE_UNITS = [
  {
    id: 'arroz',
    weightKg: 5,
    singular: 'saco de arroz',
    plural: 'sacos de arroz',
    label: 'Saco de arroz (5 kg)',
    emoji: '🍚'
  },
  {
    id: 'botijao',
    weightKg: 28,
    singular: 'botijão de gás cheio',
    plural: 'botijões de gás cheios',
    label: 'Botijão de gás cheio (28 kg)',
    emoji: '⛽'
  },
  {
    id: 'cimento',
    weightKg: 50,
    singular: 'saco de cimento',
    plural: 'sacos de cimento',
    label: 'Saco de cimento (50 kg)',
    emoji: '🧱'
  },
  {
    id: 'capivara',
    weightKg: 60,
    singular: 'capivara adulta',
    plural: 'capivaras adultas',
    label: 'Capivara adulta (60 kg)',
    emoji: '🦫'
  },
  {
    id: 'geladeira',
    weightKg: 75,
    singular: 'geladeira duplex',
    plural: 'geladeiras duplex',
    label: 'Geladeira duplex (75 kg)',
    emoji: '🧊'
  },
  {
    id: 'cg160',
    weightKg: 117,
    singular: 'moto CG 160 Titan',
    plural: 'motos CG 160 Titan',
    label: 'Moto CG 160 Titan (117 kg)',
    emoji: '🏍️'
  },
  {
    id: 'boi-nelore',
    weightKg: 500,
    singular: 'boi Nelore',
    plural: 'bois Nelore',
    label: 'Boi Nelore (500 kg)',
    emoji: '🐂'
  },
  {
    id: 'fusca',
    weightKg: 800,
    singular: 'Fusca 1300',
    plural: 'Fuscas 1300',
    label: 'Fusca 1300 (800 kg)',
    emoji: '🚗'
  },
  {
    id: 'uno-escada',
    weightKg: 950,
    singular: 'Fiat Uno com escada no teto',
    plural: 'Fiat Unos com escada no teto',
    label: 'Fiat Uno com escada no teto (950 kg)',
    emoji: '🚙'
  },
  {
    id: 'kombi',
    weightKg: 1500,
    singular: 'Kombi lotada',
    plural: 'Kombis lotadas',
    label: 'Kombi lotada (1.500 kg)',
    emoji: '🚐'
  },
  {
    id: 'onibus',
    weightKg: 12000,
    singular: 'ônibus urbano',
    plural: 'ônibus urbanos',
    label: 'Ônibus urbano (12.000 kg)',
    emoji: '🚌'
  }
];

export const BODYWEIGHT_ONLY_TONNAGE_MESSAGE =
  'Calistenia pura — você dominou o peso do próprio corpo!';

/**
 * Formata números em padrão brasileiro (pt-BR).
 */
export function formatPtBrNumber(value, maxDecimals = 1, minDecimals = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals
  });
}

/**
 * Formata carga/tonelagem em kg no padrão pt-BR (ex.: "1.140 kg", "49,5 kg").
 */
export function formatTonnageKg(kg) {
  const num = Math.max(0, Number(kg) || 0);
  const rounded = Math.round(num * 10) / 10;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.01;
  return `${formatPtBrNumber(isWhole ? Math.round(rounded) : rounded, isWhole ? 0 : 1)} kg`;
}

/**
 * XP necessário para subir do nível N para N+1: 200 + (N - 1) * 75
 */
export function getXpForNextLevel(level) {
  const n = Math.max(1, Math.floor(Number(level) || 1));
  return 200 + (n - 1) * 75;
}

/**
 * Retorna a patente em português correspondente ao nível.
 */
export function getRankForLevel(level) {
  const n = Math.max(1, Math.floor(Number(level) || 1));
  for (const tier of RANK_TIERS) {
    if (n >= tier.minLevel) {
      return { title: tier.title, tier: tier.tier, icon: tier.icon };
    }
  }
  const fallback = RANK_TIERS[RANK_TIERS.length - 1];
  return { title: fallback.title, tier: fallback.tier, icon: fallback.icon };
}

/**
 * Extrai (y, m, d) de um Date ou string YYYY-MM-DD / ISO.
 */
function parseDateParts(dateInput) {
  if (dateInput instanceof Date && !Number.isNaN(dateInput.getTime())) {
    return {
      y: dateInput.getFullYear(),
      m: dateInput.getMonth() + 1,
      d: dateInput.getDate()
    };
  }
  const match = String(dateInput || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    y: Number(match[1]),
    m: Number(match[2]),
    d: Number(match[3])
  };
}

/**
 * Retorna o timestamp UTC (00:00:00Z) da segunda-feira da semana ISO da data informada.
 */
export function getIsoWeekMondayUtcMs(dateInput) {
  const parts = parseDateParts(dateInput);
  if (!parts) return null;
  const utcDate = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  const dayNum = utcDate.getUTCDay() || 7; // Segunda=1 .. Domingo=7
  utcDate.setUTCDate(utcDate.getUTCDate() - (dayNum - 1));
  return utcDate.getTime();
}

/**
 * Converte uma data YYYY-MM-DD (ou Date) na chave da semana ISO (ex.: "2026-W53").
 */
export function getIsoWeekKey(dateInput) {
  const parts = parseDateParts(dateInput);
  if (!parts) return 'unknown';

  const utcDate = new Date(Date.UTC(parts.y, parts.m - 1, parts.d));
  const dayNum = utcDate.getUTCDay() || 7; // Segunda=1 .. Domingo=7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum); // Quinta-feira da semana ISO
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate - yearStart) / MS_PER_DAY + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Conta quantos exercícios tiveram TODAS as séries concluídas em uma sessão.
 */
export function countCompletedExercisesInSession(session) {
  if (!session || !Array.isArray(session.exercises)) return 0;
  let count = 0;
  for (const ex of session.exercises) {
    const sets = Array.isArray(ex?.sets) ? ex.sets : [];
    if (sets.length > 0 && sets.every((s) => Boolean(s?.done))) {
      count++;
    }
  }
  return count;
}

/**
 * Conta quantos PRs foram registrados em uma sessão.
 */
export function countPRsInSession(session) {
  if (!session) return 0;
  if (Array.isArray(session.prs)) {
    return session.prs.length;
  }
  // Fallback para sessões sem campo `prs`
  let count = 0;
  for (const ex of session.exercises || []) {
    if ((ex?.sets || []).some((s) => s?.done && s?.isPR)) {
      count++;
    }
  }
  return count;
}

/**
 * Calcula a tonelagem total (kg) de uma sessão a partir das séries concluídas com carga > 0.
 * Respeita a mesma convenção de volume dos relatórios (double_dumbbell usa multiplicador 2;
 * exercícios unilaterais/1 halter/barra/kettlebell usam multiplicador 1).
 */
export function computeSessionTonnageKg(session) {
  if (!session) return 0;
  if (!Array.isArray(session.exercises) || session.exercises.length === 0) {
    const fallback = Number(session.totalVolumeKg);
    return Number.isFinite(fallback) && fallback > 0 ? Math.round(fallback * 10) / 10 : 0;
  }

  let total = 0;
  for (const ex of session.exercises) {
    const tType = ex?.trackingType || 'weight_reps';
    if (tType === 'reps_only' || tType === 'time_seconds') continue;
    const multiplier = ex?.plateMode === 'double_dumbbell' ? 2 : 1;
    for (const s of ex?.sets || []) {
      if (!s?.done) continue;
      const weight = Number(s.weight) || 0;
      const reps = Number(s.reps) || 0;
      if (weight > 0 && reps > 0) {
        total += weight * multiplier * reps;
      }
    }
  }

  return Math.round(total * 10) / 10;
}

/**
 * Retorna a lista de unidades brasileiras compatíveis para uma tonelagem (kg),
 * priorizando unidades cujo resultado fique entre 1 e 40.
 * Ordenadas das mais legíveis/emblemáticas (maior peso primeiro) para variar bem.
 */
export function getCompatibleBrazilianUnits(tonnageKg) {
  const kg = Number(tonnageKg) || 0;
  if (kg <= 0) return [];

  const inRange = BRAZILIAN_TONNAGE_UNITS.filter((u) => {
    const ratio = kg / u.weightKg;
    return ratio >= 1 && ratio <= 40;
  });

  if (inRange.length > 0) {
    // Ordena do mais pesado para o mais leve (ratios próximos de 1–10 vêm primeiro)
    return [...inRange].reverse();
  }

  // Fallback seguro fora da faixa 5 kg .. 480.000 kg
  if (kg < BRAZILIAN_TONNAGE_UNITS[0].weightKg) {
    return [BRAZILIAN_TONNAGE_UNITS[0]];
  }
  return [BRAZILIAN_TONNAGE_UNITS[BRAZILIAN_TONNAGE_UNITS.length - 1]];
}

/**
 * Formata uma tonelagem (kg) em unidades brasileiras legíveis.
 * Suporta `preferredUnitId` ou `excludeUnitId` para o botão "Outra comparação".
 */
export function formatBrazilianTonnageComparison(tonnageKg, options = {}) {
  const kg = Math.max(0, Math.round((Number(tonnageKg) || 0) * 10) / 10);
  const formattedKg = formatTonnageKg(kg);

  if (kg <= 0) {
    return {
      isBodyweightOnly: true,
      tonnageKg: 0,
      formattedKg,
      unit: null,
      ratio: 0,
      formattedRatio: '0',
      unitText: '',
      shortEquivalence: BODYWEIGHT_ONLY_TONNAGE_MESSAGE,
      sessionSentence: BODYWEIGHT_ONLY_TONNAGE_MESSAGE,
      totalSentence: BODYWEIGHT_ONLY_TONNAGE_MESSAGE,
      compatibleUnits: []
    };
  }

  const compatibleUnits = getCompatibleBrazilianUnits(kg);
  let chosen = compatibleUnits[0];

  if (options.preferredUnitId) {
    const found = compatibleUnits.find((u) => u.id === options.preferredUnitId);
    if (found) chosen = found;
  } else if (options.excludeUnitId && compatibleUnits.length > 1) {
    const candidates = compatibleUnits.filter((u) => u.id !== options.excludeUnitId);
    const pickIdx =
      typeof options.variantIndex === 'number'
        ? Math.abs(Math.floor(options.variantIndex)) % candidates.length
        : 0;
    chosen = candidates[pickIdx] || compatibleUnits[0];
  } else if (typeof options.variantIndex === 'number' && compatibleUnits.length > 0) {
    chosen = compatibleUnits[Math.abs(Math.floor(options.variantIndex)) % compatibleUnits.length];
  }

  const rawRatio = kg / chosen.weightKg;
  const roundedRatio = Math.round(rawRatio * 10) / 10;
  const isWhole = Math.abs(roundedRatio - Math.round(roundedRatio)) < 0.01;
  const displayRatio = isWhole ? Math.round(roundedRatio) : roundedRatio;
  const formattedRatio = formatPtBrNumber(displayRatio, isWhole ? 0 : 1);
  // Em PT-BR: < 2 usa singular (ex.: "1,2 Fiat Uno com escada no teto"); >= 2 usa plural
  const unitName = displayRatio >= 2 ? chosen.plural : chosen.singular;
  const unitText = `${formattedRatio} ${unitName}`;

  return {
    isBodyweightOnly: false,
    tonnageKg: kg,
    formattedKg,
    unit: chosen,
    ratio: displayRatio,
    formattedRatio,
    unitText,
    shortEquivalence: `${chosen.emoji} ${unitText}`,
    sessionSentence: `Você levantou ${formattedKg} hoje — equivalente a ${unitText}!`,
    totalSentence: `Equivalente a ${unitText}!`,
    compatibleUnits
  };
}

/**
 * Calcula o Streak Semanal ISO (semanas consecutivas com >= 3 treinos) sem frustrar no meio da semana.
 * - Conta semanas anteriores fechadas consecutivas com >= 3 treinos.
 * - Se a semana atual já bateu 3+ treinos: soma +1 e marca chama garantida.
 * - Se a semana atual ainda tem < 3 treinos: mantém o streak das semanas anteriores ativo e informa quantos faltam.
 * - Só zera se uma semana anterior fechada teve < 3 treinos.
 * - Também calcula o Melhor Streak (recorde) de todo o histórico.
 */
export function computeWeeklyStreak(sessions = [], nowDate = new Date(), weeklyTarget = XP_RULES.WEEKLY_GOAL_TARGET) {
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const target = Math.max(1, Math.floor(Number(weeklyTarget) || XP_RULES.WEEKLY_GOAL_TARGET));
  const currentMondayMs = getIsoWeekMondayUtcMs(nowDate);

  const weekCountsByMonday = new Map();
  for (const sess of safeSessions) {
    const monMs = getIsoWeekMondayUtcMs(sess?.date || sess?.endedAt);
    if (monMs === null) continue;
    weekCountsByMonday.set(monMs, (weekCountsByMonday.get(monMs) || 0) + 1);
  }

  const currentWeekWorkouts = currentMondayMs !== null ? weekCountsByMonday.get(currentMondayMs) || 0 : 0;
  const isCurrentWeekSecured = currentWeekWorkouts >= target;
  const remainingThisWeek = Math.max(0, target - currentWeekWorkouts);

  // Conta semanas anteriores fechadas consecutivas com >= target treinos
  let closedPreviousStreak = 0;
  if (currentMondayMs !== null) {
    let cursorMs = currentMondayMs - MS_PER_WEEK;
    while ((weekCountsByMonday.get(cursorMs) || 0) >= target) {
      closedPreviousStreak++;
      cursorMs -= MS_PER_WEEK;
    }
  }

  const currentStreak = isCurrentWeekSecured ? closedPreviousStreak + 1 : closedPreviousStreak;

  // Melhor streak (recorde) em todo o histórico de semanas ISO
  const qualifiedMondays = Array.from(weekCountsByMonday.entries())
    .filter(([, count]) => count >= target)
    .map(([monMs]) => monMs)
    .sort((a, b) => a - b);

  let bestStreak = 0;
  let running = 0;
  let prevMs = null;
  for (const monMs of qualifiedMondays) {
    if (prevMs !== null && monMs - prevMs === MS_PER_WEEK) {
      running++;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevMs = monMs;
  }
  bestStreak = Math.max(bestStreak, currentStreak);

  let maxWorkoutsInSingleWeek = 0;
  for (const count of weekCountsByMonday.values()) {
    if (count > maxWorkoutsInSingleWeek) maxWorkoutsInSingleWeek = count;
  }

  let statusText;
  if (isCurrentWeekSecured) {
    statusText = 'Chama garantida nesta semana!';
  } else if (closedPreviousStreak > 0) {
    statusText =
      remainingThisWeek === 1
        ? 'Falta 1 treino esta semana pra manter a chama acesa'
        : `Faltam ${remainingThisWeek} treinos esta semana pra manter a chama acesa`;
  } else {
    statusText =
      remainingThisWeek === 1
        ? 'Falta 1 treino esta semana pra acender a chama'
        : `Faltam ${remainingThisWeek} treinos esta semana pra acender a chama`;
  }

  return {
    currentStreak,
    bestStreak,
    closedPreviousStreak,
    currentWeekWorkouts,
    weeklyTarget: target,
    remainingThisWeek,
    isCurrentWeekSecured,
    statusText,
    qualifiedWeeksCount: qualifiedMondays.length,
    maxWorkoutsInSingleWeek
  };
}

/**
 * Extrai a maior duração (em segundos) de uma série de isometria concluída no histórico.
 */
function computeMaxIsometricSeconds(sessions = []) {
  let maxSec = 0;
  for (const sess of sessions) {
    for (const ex of sess?.exercises || []) {
      const tType = ex?.trackingType || '';
      const name = String(ex?.exerciseName || ex?.name || '');
      const isIsoByName = /\b(prancha|isom[eé]tri|wall\s*sit)\b/i.test(name) || Boolean(ex?.isIsometric);

      for (const s of ex?.sets || []) {
        if (!s?.done) continue;
        const secVal = Number(s.seconds) || 0;
        if (tType === 'time_seconds' || secVal > 0) {
          if (secVal > maxSec) maxSec = secVal;
        } else if (isIsoByName) {
          const repsAsSec = Number(s.reps) || 0;
          if (repsAsSec > maxSec) maxSec = repsAsSec;
        }
      }
    }
  }
  return maxSec;
}

/**
 * Calcula estatísticas de evolução de peso corporal (ganho atual e maior ganho desde o 1º registro).
 */
function computeWeightEvolutionStats(weights = []) {
  const valid = (Array.isArray(weights) ? weights : [])
    .filter((w) => Number.isFinite(Number(w?.weightKg)) && String(w?.date || '').length >= 10)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));

  if (valid.length === 0) {
    return { count: 0, firstKg: null, latestKg: null, currentGainKg: 0, maxGainKg: 0 };
  }

  const firstKg = Number(valid[0].weightKg);
  const latestKg = Number(valid[valid.length - 1].weightKg);
  const currentGainKg = Math.round((latestKg - firstKg) * 100) / 100;

  let maxGainKg = 0;
  for (let i = 1; i < valid.length; i++) {
    const diff = Math.round((Number(valid[i].weightKg) - firstKg) * 100) / 100;
    if (diff > maxGainKg) maxGainKg = diff;
  }

  return {
    count: valid.length,
    firstKg,
    latestKg,
    currentGainKg,
    maxGainKg
  };
}

function formatSignedGainPtBr(kg) {
  const rounded = Math.round((Number(kg) || 0) * 10) / 10;
  const safe = Math.abs(rounded) < 0.05 ? 0 : rounded;
  const sign = safe >= 0 ? '+' : '';
  return `${sign}${formatPtBrNumber(safe, 1, 1)}`;
}

/**
 * Calcula todas as 18 conquistas/troféus de forma 100% determinística a partir das métricas calculadas.
 */
export function computeAchievements(metrics) {
  const {
    workoutsCount = 0,
    prsCount = 0,
    totalTonnageKg = 0,
    maxSessionTonnageKg = 0,
    bestStreak = 0,
    maxWorkoutsInSingleWeek = 0,
    maxIsometricSeconds = 0,
    scoredWeightDaysCount = 0,
    weightStats = { currentGainKg: 0, maxGainKg: 0 }
  } = metrics;

  const buildAchievement = ({
    id,
    title,
    icon,
    category,
    description,
    unlocked,
    current,
    target,
    progressLabel
  }) => {
    const safeTarget = Math.max(1, Number(target) || 1);
    const safeCurrent = Number(current) || 0;
    const progressPct = unlocked
      ? 100
      : Math.max(0, Math.min(100, Math.round((Math.max(0, safeCurrent) / safeTarget) * 100)));

    return {
      id,
      title,
      icon,
      category,
      description,
      unlocked: Boolean(unlocked),
      current: safeCurrent,
      target: safeTarget,
      progressPct,
      progressLabel
    };
  };

  const displayBulkingGain = weightStats.maxGainKg >= 2 ? weightStats.maxGainKg : weightStats.currentGainKg;

  return [
    // Consistência & Treinos (1–8)
    buildAchievement({
      id: 'first_workout',
      title: 'Saindo do Ovo',
      icon: '🥚',
      category: 'Consistência & Treinos',
      description: 'Concluir o 1º treino.',
      unlocked: workoutsCount >= 1,
      current: Math.min(workoutsCount, 1),
      target: 1,
      progressLabel: `${Math.min(workoutsCount, 1)} / 1 treino`
    }),
    buildAchievement({
      id: 'perfect_week',
      title: 'Semana Perfeita',
      icon: '✅',
      category: 'Consistência & Treinos',
      description: 'Bater a meta de 3 treinos na mesma semana.',
      unlocked: maxWorkoutsInSingleWeek >= 3,
      current: Math.min(maxWorkoutsInSingleWeek, 3),
      target: 3,
      progressLabel: `${Math.min(maxWorkoutsInSingleWeek, 3)} / 3 treinos na semana`
    }),
    buildAchievement({
      id: 'streak_2',
      title: 'Esquentando a Chapa',
      icon: '🔥',
      category: 'Consistência & Treinos',
      description: 'Alcançar Streak de 2 semanas seguidas.',
      unlocked: bestStreak >= 2,
      current: Math.min(bestStreak, 2),
      target: 2,
      progressLabel: `${Math.min(bestStreak, 2)} / 2 semanas`
    }),
    buildAchievement({
      id: 'streak_4',
      title: 'Mês Blindado',
      icon: '🚀',
      category: 'Consistência & Treinos',
      description: 'Alcançar Streak de 4 semanas seguidas.',
      unlocked: bestStreak >= 4,
      current: Math.min(bestStreak, 4),
      target: 4,
      progressLabel: `${Math.min(bestStreak, 4)} / 4 semanas`
    }),
    buildAchievement({
      id: 'streak_8',
      title: 'Inabalável',
      icon: '🗿',
      category: 'Consistência & Treinos',
      description: 'Alcançar Streak de 8 semanas seguidas.',
      unlocked: bestStreak >= 8,
      current: Math.min(bestStreak, 8),
      target: 8,
      progressLabel: `${Math.min(bestStreak, 8)} / 8 semanas`
    }),
    buildAchievement({
      id: 'workouts_12',
      title: 'Fase 1 Zerada',
      icon: '🏆',
      category: 'Consistência & Treinos',
      description: 'Concluir 12 treinos no total.',
      unlocked: workoutsCount >= 12,
      current: Math.min(workoutsCount, 12),
      target: 12,
      progressLabel: `${Math.min(workoutsCount, 12)} / 12 treinos`
    }),
    buildAchievement({
      id: 'workouts_25',
      title: 'Dono da Casa',
      icon: '🏠',
      category: 'Consistência & Treinos',
      description: 'Concluir 25 treinos no total.',
      unlocked: workoutsCount >= 25,
      current: Math.min(workoutsCount, 25),
      target: 25,
      progressLabel: `${Math.min(workoutsCount, 25)} / 25 treinos`
    }),
    buildAchievement({
      id: 'workouts_50',
      title: 'Meio Centenário',
      icon: '💯',
      category: 'Consistência & Treinos',
      description: 'Concluir 50 treinos no total.',
      unlocked: workoutsCount >= 50,
      current: Math.min(workoutsCount, 50),
      target: 50,
      progressLabel: `${Math.min(workoutsCount, 50)} / 50 treinos`
    }),

    // Força, Recordes & Tonelagem (9–15)
    buildAchievement({
      id: 'pr_1',
      title: 'Primeiro Sangue',
      icon: '💥',
      category: 'Força, Recordes & Tonelagem',
      description: 'Bater o 1º Recorde Pessoal (PR).',
      unlocked: prsCount >= 1,
      current: Math.min(prsCount, 1),
      target: 1,
      progressLabel: `${Math.min(prsCount, 1)} / 1 PR`
    }),
    buildAchievement({
      id: 'pr_5',
      title: 'Fake Natty?',
      icon: '👀',
      category: 'Força, Recordes & Tonelagem',
      description: 'Acumular 5 Recordes Pessoais (PRs).',
      unlocked: prsCount >= 5,
      current: Math.min(prsCount, 5),
      target: 5,
      progressLabel: `${Math.min(prsCount, 5)} / 5 PRs`
    }),
    buildAchievement({
      id: 'pr_15',
      title: 'O Suco Tá em Dia',
      icon: '🧪',
      category: 'Força, Recordes & Tonelagem',
      description: 'Acumular 15 Recordes Pessoais (PRs).',
      unlocked: prsCount >= 15,
      current: Math.min(prsCount, 15),
      target: 15,
      progressLabel: `${Math.min(prsCount, 15)} / 15 PRs`
    }),
    buildAchievement({
      id: 'session_tonnage_500',
      title: 'Peso de Capivara',
      icon: '🦫',
      category: 'Força, Recordes & Tonelagem',
      description: 'Levantar 500 kg ou mais em uma única sessão.',
      unlocked: maxSessionTonnageKg >= 500,
      current: Math.min(maxSessionTonnageKg, 500),
      target: 500,
      progressLabel: `${formatPtBrNumber(Math.round(Math.min(maxSessionTonnageKg, 500)), 0)} / 500 kg`
    }),
    buildAchievement({
      id: 'total_tonnage_1000',
      title: 'Levantou um Uno',
      icon: '🚗',
      category: 'Força, Recordes & Tonelagem',
      description: 'Acumular 1.000 kg (1 tonelada) levantados no total.',
      unlocked: totalTonnageKg >= 1000,
      current: Math.min(totalTonnageKg, 1000),
      target: 1000,
      progressLabel: `${formatPtBrNumber(Math.round(Math.min(totalTonnageKg, 1000)), 0)} / 1.000 kg`
    }),
    buildAchievement({
      id: 'total_tonnage_10000',
      title: 'Guindaste Humano',
      icon: '🏗️',
      category: 'Força, Recordes & Tonelagem',
      description: 'Acumular 10.000 kg (10 toneladas) levantados no total.',
      unlocked: totalTonnageKg >= 10000,
      current: Math.min(totalTonnageKg, 10000),
      target: 10000,
      progressLabel: `${formatPtBrNumber(Math.round(Math.min(totalTonnageKg, 10000)), 0)} / 10.000 kg`
    }),
    buildAchievement({
      id: 'total_tonnage_50000',
      title: 'Fábrica de Ferro',
      icon: '🏭',
      category: 'Força, Recordes & Tonelagem',
      description: 'Acumular 50.000 kg (50 toneladas) levantados no total.',
      unlocked: totalTonnageKg >= 50000,
      current: Math.min(totalTonnageKg, 50000),
      target: 50000,
      progressLabel: `${formatPtBrNumber(Math.round(Math.min(totalTonnageKg, 50000)), 0)} / 50.000 kg`
    }),

    // Técnica, Balança & Evolução (16–18)
    buildAchievement({
      id: 'iso_30s',
      title: 'Coluna de Aço',
      icon: '🛡️',
      category: 'Técnica, Balança & Evolução',
      description: 'Registrar uma série de isometria com 30 segundos ou mais.',
      unlocked: maxIsometricSeconds >= 30,
      current: Math.min(maxIsometricSeconds, 30),
      target: 30,
      progressLabel: `${Math.min(maxIsometricSeconds, 30)} / 30s`
    }),
    buildAchievement({
      id: 'weight_7_days',
      title: 'Fiel à Balança',
      icon: '⚖️',
      category: 'Técnica, Balança & Evolução',
      description: 'Registrar o peso corporal em 7 dias diferentes.',
      unlocked: scoredWeightDaysCount >= 7,
      current: Math.min(scoredWeightDaysCount, 7),
      target: 7,
      progressLabel: `${Math.min(scoredWeightDaysCount, 7)} / 7 dias`
    }),
    buildAchievement({
      id: 'bulking_2kg',
      title: 'Bulking em Dia',
      icon: '🍌',
      category: 'Técnica, Balança & Evolução',
      description: 'Ganhar +2 kg ou mais em relação ao primeiro peso registrado na aba Peso.',
      unlocked: weightStats.maxGainKg >= 2,
      current: Math.max(0, Math.min(displayBulkingGain, 2)),
      target: 2,
      progressLabel: `${formatSignedGainPtBr(displayBulkingGain)} / +2,0 kg`
    })
  ];
}

/**
 * Calcula nível, patente, tonelagem, streak semanal, conquistas e detalhamento de fontes de XP.
 */
export function computeGamification(sessions = [], weights = [], nowDate = new Date()) {
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const safeWeights = Array.isArray(weights) ? weights : [];

  const workoutsCount = safeSessions.length;
  let completedExercisesCount = 0;
  let prsCount = 0;
  let totalTonnageKg = 0;
  let maxSessionTonnageKg = 0;
  const isoWeekCounts = new Map();

  for (const sess of safeSessions) {
    completedExercisesCount += countCompletedExercisesInSession(sess);
    prsCount += countPRsInSession(sess);

    const sessionTonnage = computeSessionTonnageKg(sess);
    totalTonnageKg += sessionTonnage;
    if (sessionTonnage > maxSessionTonnageKg) {
      maxSessionTonnageKg = sessionTonnage;
    }

    const wkKey = getIsoWeekKey(sess?.date || sess?.endedAt);
    if (wkKey !== 'unknown') {
      isoWeekCounts.set(wkKey, (isoWeekCounts.get(wkKey) || 0) + 1);
    }
  }

  totalTonnageKg = Math.round(totalTonnageKg * 10) / 10;
  maxSessionTonnageKg = Math.round(maxSessionTonnageKg * 10) / 10;

  let weeklyBonusesCount = 0;
  for (const count of isoWeekCounts.values()) {
    if (count >= XP_RULES.WEEKLY_GOAL_TARGET) {
      weeklyBonusesCount++;
    }
  }

  // Peso corporal: no máximo 1 registro pontuado por dia calendário (YYYY-MM-DD)
  const uniqueWeightDays = new Set();
  for (const w of safeWeights) {
    const dayKey = String(w?.date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
      uniqueWeightDays.add(dayKey);
    }
  }
  const scoredWeightDaysCount = uniqueWeightDays.size;

  const workoutsXp = workoutsCount * XP_RULES.WORKOUT_COMPLETED;
  const exercisesXp = completedExercisesCount * XP_RULES.EXERCISE_COMPLETED;
  const prsXp = prsCount * XP_RULES.PERSONAL_RECORD;
  const weeklyBonusesXp = weeklyBonusesCount * XP_RULES.WEEKLY_GOAL_BONUS;
  const weightsXp = scoredWeightDaysCount * XP_RULES.WEIGHT_LOG_DAILY;

  const totalXp = workoutsXp + exercisesXp + prsXp + weeklyBonusesXp + weightsXp;

  // Curva de progressão: 200 + (N - 1) * 75
  let level = 1;
  let xpIntoLevel = totalXp;
  let xpNeededForNext = getXpForNextLevel(level);

  while (xpIntoLevel >= xpNeededForNext) {
    xpIntoLevel -= xpNeededForNext;
    level++;
    xpNeededForNext = getXpForNextLevel(level);
  }

  const progressPct = Math.min(100, Math.round((xpIntoLevel / xpNeededForNext) * 100));
  const rank = getRankForLevel(level);

  const currentIsoWeekKey = getIsoWeekKey(nowDate);
  const currentWeekWorkouts = isoWeekCounts.get(currentIsoWeekKey) || 0;
  const remainingForWeeklyBonus = Math.max(0, XP_RULES.WEEKLY_GOAL_TARGET - currentWeekWorkouts);
  const weeklyBonusAchievedThisWeek = currentWeekWorkouts >= XP_RULES.WEEKLY_GOAL_TARGET;

  const streak = computeWeeklyStreak(safeSessions, nowDate, XP_RULES.WEEKLY_GOAL_TARGET);
  const tonnageComparison = formatBrazilianTonnageComparison(totalTonnageKg);
  const maxIsometricSeconds = computeMaxIsometricSeconds(safeSessions);
  const weightStats = computeWeightEvolutionStats(safeWeights);

  const achievements = computeAchievements({
    workoutsCount,
    prsCount,
    totalTonnageKg,
    maxSessionTonnageKg,
    bestStreak: streak.bestStreak,
    maxWorkoutsInSingleWeek: streak.maxWorkoutsInSingleWeek,
    maxIsometricSeconds,
    scoredWeightDaysCount,
    weightStats
  });

  const unlockedAchievementsCount = achievements.filter((a) => a.unlocked).length;

  return {
    totalXp,
    level,
    rank: rank.title,
    rankTier: rank.tier,
    rankIcon: rank.icon,
    xpIntoLevel,
    xpNeededForNext,
    xpRemainingForNext: Math.max(0, xpNeededForNext - xpIntoLevel),
    progressPct,
    currentIsoWeekKey,
    currentWeekWorkouts,
    weeklyBonusTarget: XP_RULES.WEEKLY_GOAL_TARGET,
    remainingForWeeklyBonus,
    weeklyBonusAchievedThisWeek,
    streak,
    totalTonnageKg,
    maxSessionTonnageKg,
    tonnageComparison,
    achievements,
    unlockedAchievementsCount,
    totalAchievementsCount: achievements.length,
    breakdown: {
      workoutsCount,
      workoutsXp,
      completedExercisesCount,
      exercisesXp,
      prsCount,
      prsXp,
      weeklyBonusesCount,
      weeklyBonusesXp,
      scoredWeightDaysCount,
      weightsXp
    }
  };
}

/**
 * Calcula exatamente o ganho de XP, possível Level Up, tonelagem da sessão
 * e conquistas recém-desbloqueadas ao adicionar uma nova sessão.
 */
export function evaluateSessionXpGain(existingSessions = [], weights = [], newSession = null, nowDate = new Date()) {
  const before = computeGamification(existingSessions, weights, nowDate);
  if (!newSession) {
    return {
      before,
      after: before,
      workoutXp: 0,
      completedExercisesCount: 0,
      exercisesXp: 0,
      prsCount: 0,
      prsXp: 0,
      weeklyBonusXp: 0,
      totalGain: 0,
      leveledUp: false,
      levelsGained: 0,
      rankUp: false,
      sessionTonnageKg: 0,
      sessionTonnageComparison: formatBrazilianTonnageComparison(0),
      newlyUnlockedAchievements: []
    };
  }

  const after = computeGamification([newSession, ...existingSessions], weights, nowDate);
  const completedExercisesCount = countCompletedExercisesInSession(newSession);
  const prsCount = countPRsInSession(newSession);

  const workoutXp = XP_RULES.WORKOUT_COMPLETED;
  const exercisesXp = completedExercisesCount * XP_RULES.EXERCISE_COMPLETED;
  const prsXp = prsCount * XP_RULES.PERSONAL_RECORD;
  const weeklyBonusXp =
    after.breakdown.weeklyBonusesCount > before.breakdown.weeklyBonusesCount
      ? XP_RULES.WEEKLY_GOAL_BONUS
      : 0;

  const sessionTonnageKg = computeSessionTonnageKg(newSession);
  const sessionTonnageComparison = formatBrazilianTonnageComparison(sessionTonnageKg);

  const beforeUnlockedIds = new Set(
    before.achievements.filter((a) => a.unlocked).map((a) => a.id)
  );
  const newlyUnlockedAchievements = after.achievements.filter(
    (a) => a.unlocked && !beforeUnlockedIds.has(a.id)
  );

  return {
    before,
    after,
    workoutXp,
    completedExercisesCount,
    exercisesXp,
    prsCount,
    prsXp,
    weeklyBonusXp,
    totalGain: after.totalXp - before.totalXp,
    leveledUp: after.level > before.level,
    levelsGained: Math.max(0, after.level - before.level),
    rankUp: after.rank !== before.rank,
    sessionTonnageKg,
    sessionTonnageComparison,
    newlyUnlockedAchievements
  };
}
