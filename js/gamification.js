/**
 * FernwehTrack — Sistema Determinístico de Leveling & XP (Gamificação Limpa)
 * -----------------------------------------------------------------------------
 * Calcula XP, nível, patente e progresso semanal exclusivamente a partir dos
 * dados já salvos (sessions e weights), sem alterar o schema do Firestore e
 * sem risco de dessincronização caso sessões/pesagens sejam editadas ou excluídas.
 */

export const XP_RULES = {
  WORKOUT_COMPLETED: 100,
  EXERCISE_COMPLETED: 5,
  PERSONAL_RECORD: 25,
  WEEKLY_GOAL_BONUS: 150,
  WEEKLY_GOAL_TARGET: 3,
  WEIGHT_LOG_DAILY: 15
};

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
  if (n >= 20) return { title: 'Lenda', tier: 'legend', icon: '👑' };
  if (n >= 15) return { title: 'Mestre do Ferro', tier: 'master', icon: '⚔️' };
  if (n >= 10) return { title: 'Blindado', tier: 'armored', icon: '🛡️' };
  if (n >= 6) return { title: 'Forjado', tier: 'forged', icon: '🔥' };
  if (n >= 3) return { title: 'Consistente', tier: 'consistent', icon: '⚡' };
  return { title: 'Iniciante', tier: 'beginner', icon: '🌱' };
}

/**
 * Converte uma data YYYY-MM-DD (ou Date) na chave da semana ISO (ex.: "2026-W53").
 */
export function getIsoWeekKey(dateInput) {
  let y;
  let m;
  let d;

  if (dateInput instanceof Date) {
    y = dateInput.getFullYear();
    m = dateInput.getMonth() + 1;
    d = dateInput.getDate();
  } else {
    const match = String(dateInput || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return 'unknown';
    y = Number(match[1]);
    m = Number(match[2]);
    d = Number(match[3]);
  }

  const utcDate = new Date(Date.UTC(y, m - 1, d));
  const dayNum = utcDate.getUTCDay() || 7; // Segunda=1 .. Domingo=7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum); // Quinta-feira da semana ISO
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate - yearStart) / 86400000 + 1) / 7);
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
 * Calcula nível, patente, progresso atual e detalhamento de fontes de XP.
 */
export function computeGamification(sessions = [], weights = [], nowDate = new Date()) {
  const safeSessions = Array.isArray(sessions) ? sessions : [];
  const safeWeights = Array.isArray(weights) ? weights : [];

  const workoutsCount = safeSessions.length;
  let completedExercisesCount = 0;
  let prsCount = 0;
  const isoWeekCounts = new Map();

  for (const sess of safeSessions) {
    completedExercisesCount += countCompletedExercisesInSession(sess);
    prsCount += countPRsInSession(sess);
    const wkKey = getIsoWeekKey(sess?.date || sess?.endedAt);
    if (wkKey !== 'unknown') {
      isoWeekCounts.set(wkKey, (isoWeekCounts.get(wkKey) || 0) + 1);
    }
  }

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
 * Calcula exatamente o ganho de XP e possível Level Up ao adicionar uma nova sessão.
 */
export function evaluateSessionXpGain(existingSessions = [], weights = [], newSession = null) {
  const before = computeGamification(existingSessions, weights);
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
      rankUp: false
    };
  }

  const after = computeGamification([newSession, ...existingSessions], weights);
  const completedExercisesCount = countCompletedExercisesInSession(newSession);
  const prsCount = countPRsInSession(newSession);

  const workoutXp = XP_RULES.WORKOUT_COMPLETED;
  const exercisesXp = completedExercisesCount * XP_RULES.EXERCISE_COMPLETED;
  const prsXp = prsCount * XP_RULES.PERSONAL_RECORD;
  const weeklyBonusXp =
    after.breakdown.weeklyBonusesCount > before.breakdown.weeklyBonusesCount
      ? XP_RULES.WEEKLY_GOAL_BONUS
      : 0;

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
    rankUp: after.rank !== before.rank
  };
}
