/**
 * FernwehTrack — Card de Resumo em Imagem (estilo Strava) 100% Offline via HTML5 Canvas
 * -------------------------------------------------------------------------------------
 * Dimensões: 1080 × 1350 (proporção 4:5 ideal para WhatsApp, Instagram Stories/Feed).
 * Zero bibliotecas externas — utiliza apenas Canvas 2D nativo e fontes do sistema.
 */

import {
  computeSessionTonnageKg,
  formatBrazilianTonnageComparison,
  formatTonnageKg
} from './gamification.js';
import { formatKg } from './plates.js';
import { formatBrDate } from './charts.js';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, "Helvetica Neue", Arial, sans-serif';

function formatBestSetSummary(ex) {
  const done = (ex?.sets || []).filter((s) => s && s.done);
  if (done.length === 0) return '';
  const tType = ex?.trackingType || 'weight_reps';

  if (tType === 'time_seconds') {
    const maxSec = Math.max(...done.map((s) => Number(s.seconds) || 0));
    return `${done.length}× · máx ${maxSec}s`;
  }
  if (tType === 'reps_only') {
    const maxReps = Math.max(...done.map((s) => Number(s.reps) || 0));
    return `${done.length}× · máx ${maxReps} reps`;
  }

  let best = done[0];
  for (const s of done) {
    const w = Number(s.weight) || 0;
    const r = Number(s.reps) || 0;
    const bw = Number(best.weight) || 0;
    const br = Number(best.reps) || 0;
    if (w > bw || (w === bw && r > br)) {
      best = s;
    }
  }
  const w = Number(best.weight) || 0;
  const r = Number(best.reps) || 0;
  return w > 0 ? `${done.length}× · ${formatKg(w)} kg × ${r}` : `${done.length}× · PC × ${r}`;
}

/**
 * Monta o modelo de dados pronto para desenhar o card 1080×1350.
 */
export function buildShareCardModel({
  session,
  gamification,
  xpGain = 0,
  newlyUnlockedAchievements = []
} = {}) {
  const safeSession = session || {};
  const gam = gamification || {
    level: 1,
    rank: 'Frango',
    rankIcon: '🐥',
    streak: { currentStreak: 0 }
  };

  const tonnageKg = computeSessionTonnageKg(safeSession);
  const tonnageComp = formatBrazilianTonnageComparison(tonnageKg);
  const prsList = Array.isArray(safeSession.prs) ? safeSession.prs : [];
  const prsCount = prsList.length;

  const doneSetsCount = Number.isFinite(Number(safeSession.completedSets))
    ? Number(safeSession.completedSets)
    : (safeSession.exercises || []).reduce(
        (sum, ex) => sum + (ex?.sets || []).filter((s) => s?.done).length,
        0
      );
  const totalSetsCount = Number.isFinite(Number(safeSession.totalSets))
    ? Number(safeSession.totalSets)
    : (safeSession.exercises || []).reduce((sum, ex) => sum + (ex?.sets || []).length, 0);

  const durationMin = Math.max(1, Number(safeSession.durationMin) || 1);
  const dateIso = String(safeSession.date || new Date().toISOString().slice(0, 10)).slice(0, 10);

  // Destaques: conquistas recém-desbloqueadas (até 2) + exercícios principais (preenchendo até 5 itens)
  const highlights = [];
  for (const ach of (Array.isArray(newlyUnlockedAchievements) ? newlyUnlockedAchievements : []).slice(0, 2)) {
    highlights.push({
      kind: 'achievement',
      icon: ach.icon || '🏆',
      title: `Conquista: ${ach.title}`,
      detail: ach.description || 'Desbloqueada nesta sessão',
      isPR: false
    });
  }

  const prExerciseIds = new Set(prsList.map((p) => p.exerciseId));
  const completedExercises = (safeSession.exercises || [])
    .filter((ex) => (ex?.sets || []).some((s) => s?.done))
    // Prioriza exercícios com PR no topo da lista
    .sort((a, b) => {
      const aPr = prExerciseIds.has(a.exerciseId) || (a.sets || []).some((s) => s?.done && s?.isPR) ? 1 : 0;
      const bPr = prExerciseIds.has(b.exerciseId) || (b.sets || []).some((s) => s?.done && s?.isPR) ? 1 : 0;
      return bPr - aPr;
    });

  const maxTotalHighlights = 5;
  for (const ex of completedExercises) {
    if (highlights.length >= maxTotalHighlights) break;
    const hasPR = prExerciseIds.has(ex.exerciseId) || (ex.sets || []).some((s) => s?.done && s?.isPR);
    highlights.push({
      kind: 'exercise',
      icon: hasPR ? '🏆' : '✓',
      title: ex.exerciseName || 'Exercício',
      detail: formatBestSetSummary(ex),
      isPR: hasPR
    });
  }

  const tonnageSub = tonnageComp.isBodyweightOnly
    ? 'Calistenia pura — peso do próprio corpo!'
    : `${tonnageComp.unit.emoji} ~${tonnageComp.unitText}`;

  const safeSlug = String(safeSession.routineName || 'treino')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'treino';

  return {
    brandName: 'FernwehTrack',
    dateLabel: formatBrDate(dateIso),
    dateIso,
    routineName: String(safeSession.routineName || '').trim() || 'Sessão de Treino',
    level: gam.level || 1,
    rank: gam.rank || 'Frango',
    rankIcon: gam.rankIcon || '🐥',
    streakWeeks: gam.streak?.currentStreak || 0,
    xpGain: Math.max(0, Math.round(Number(xpGain) || 0)),
    setsLabel: `${doneSetsCount}/${Math.max(doneSetsCount, totalSetsCount)}`,
    durationLabel: `${durationMin} min`,
    prsCount,
    prsLabel: prsCount > 0 ? `${prsCount} PR${prsCount > 1 ? 's' : ''}` : '0 PRs',
    tonnageKg,
    tonnageLabel: formatTonnageKg(tonnageKg),
    tonnageSub,
    isBodyweightOnly: tonnageComp.isBodyweightOnly,
    lumbarStatus: safeSession.lumbarStatus || 'Sem dor',
    highlights,
    footerLeft: 'FernwehTrack · Treino em Casa',
    footerRight: 'Kit 6 em 1 · Coluna Segura',
    filename: `fernwehtrack-${dateIso}-${safeSlug}.png`
  };
}

// ============================================================================
// UTILITÁRIOS DE DESENHO CANVAS 2D
// ============================================================================

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillAndStrokeRoundedRect(ctx, x, y, w, h, r, fillStyle, strokeStyle = null, lineWidth = 1.5) {
  drawRoundedRectPath(ctx, x, y, w, h, r);
  if (fillStyle) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }
  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function truncateCanvasText(ctx, text, maxWidth) {
  const raw = String(text ?? '');
  if (!raw || maxWidth <= 0) return '';
  if (ctx.measureText(raw).width <= maxWidth) return raw;
  const ellipsis = '…';
  let lo = 0;
  let hi = raw.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = raw.slice(0, mid) + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? raw.slice(0, lo) + ellipsis : ellipsis;
}

function drawBrandEmblem(ctx, x, y, size) {
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, '#38bdf8');
  grad.addColorStop(1, '#22c55e');
  fillAndStrokeRoundedRect(ctx, x, y, size, size, 18, grad, 'rgba(255,255,255,0.22)', 2);

  // Halter estilizado minimalista em branco/escuro
  ctx.save();
  ctx.fillStyle = '#06101f';
  const cy = y + size / 2;
  const barW = size * 0.44;
  const barH = size * 0.1;
  ctx.fillRect(x + (size - barW) / 2, cy - barH / 2, barW, barH);

  // Anilhas esquerda e direita
  const pW = size * 0.11;
  const pH1 = size * 0.46;
  const pH2 = size * 0.34;
  drawRoundedRectPath(ctx, x + size * 0.21, cy - pH1 / 2, pW, pH1, 4);
  ctx.fill();
  drawRoundedRectPath(ctx, x + size * 0.68, cy - pH1 / 2, pW, pH1, 4);
  ctx.fill();
  drawRoundedRectPath(ctx, x + size * 0.1, cy - pH2 / 2, pW * 0.85, pH2, 3);
  ctx.fill();
  drawRoundedRectPath(ctx, x + size * 0.805, cy - pH2 / 2, pW * 0.85, pH2, 3);
  ctx.fill();
  ctx.restore();
}

/**
 * Desenha o card 1080×1350 completo em um `<canvas>` (ou objeto canvas compatível).
 */
export function drawWorkoutShareCard(canvas, model) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('Canvas inválido para renderizar o card.');
  }
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexto 2D indisponível no navegador.');
  }

  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;
  const padX = 68;
  const innerW = W - padX * 2;

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // 1. Fundo escuro elegante (gradiente base + halos sutis)
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#070b14');
  bgGrad.addColorStop(0.5, '#0d1526');
  bgGrad.addColorStop(1, '#080e1a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const glowCyan = ctx.createRadialGradient(W * 0.88, H * 0.08, 20, W * 0.88, H * 0.08, 520);
  glowCyan.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  glowCyan.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glowCyan;
  ctx.fillRect(0, 0, W, H);

  const glowGreen = ctx.createRadialGradient(W * 0.14, H * 0.86, 20, W * 0.14, H * 0.86, 520);
  glowGreen.addColorStop(0, 'rgba(34, 197, 94, 0.16)');
  glowGreen.addColorStop(1, 'rgba(34, 197, 94, 0)');
  ctx.fillStyle = glowGreen;
  ctx.fillRect(0, 0, W, H);

  const glowPurple = ctx.createRadialGradient(W * 0.5, H * 0.34, 10, W * 0.5, H * 0.34, 420);
  glowPurple.addColorStop(0, 'rgba(167, 139, 250, 0.12)');
  glowPurple.addColorStop(1, 'rgba(167, 139, 250, 0)');
  ctx.fillStyle = glowPurple;
  ctx.fillRect(0, 0, W, H);

  // Moldura externa sutil
  fillAndStrokeRoundedRect(ctx, 28, 28, W - 56, H - 56, 36, null, 'rgba(148, 163, 184, 0.18)', 2);

  // Barra de acento superior
  const topAccent = ctx.createLinearGradient(padX, 0, W - padX, 0);
  topAccent.addColorStop(0, '#38bdf8');
  topAccent.addColorStop(0.5, '#a78bfa');
  topAccent.addColorStop(1, '#22c55e');
  fillAndStrokeRoundedRect(ctx, padX, 54, innerW, 6, 3, topAccent);

  // 2. Cabeçalho: Logo + FernwehTrack + Data + Nome do Treino
  drawBrandEmblem(ctx, padX, 88, 72);

  ctx.fillStyle = '#f8fafc';
  ctx.font = `800 40px ${FONT_STACK}`;
  ctx.fillText(model.brandName, padX + 92, 126);

  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText('TREINO CONCLUÍDO', padX + 92, 155);

  // Pílula de data à direita
  const datePillText = `📅 ${model.dateLabel}`;
  ctx.font = `700 24px ${FONT_STACK}`;
  const datePillW = Math.min(260, ctx.measureText(datePillText).width + 44);
  const datePillX = W - padX - datePillW;
  fillAndStrokeRoundedRect(
    ctx,
    datePillX,
    98,
    datePillW,
    52,
    26,
    'rgba(20, 28, 44, 0.92)',
    'rgba(148, 163, 184, 0.28)',
    1.5
  );
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.fillText(datePillText, datePillX + datePillW / 2, 132);
  ctx.textAlign = 'left';

  // Nome do treino (título principal)
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 50px ${FONT_STACK}`;
  const routineTitle = truncateCanvasText(ctx, model.routineName, innerW);
  ctx.fillText(routineTitle, padX, 234);

  // Subtítulo discreto (lombar status)
  ctx.fillStyle = '#94a3b8';
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText(`Conforto lombar: ${model.lumbarStatus}`, padX, 268);

  // 3. Destaque Principal: Patente/Nível + Streak + +XP da Sessão
  const heroY = 296;
  const heroH = 166;
  const heroGrad = ctx.createLinearGradient(padX, heroY, padX + innerW, heroY + heroH);
  heroGrad.addColorStop(0, 'rgba(167, 139, 250, 0.20)');
  heroGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.14)');
  heroGrad.addColorStop(1, 'rgba(20, 28, 44, 0.94)');
  fillAndStrokeRoundedRect(ctx, padX, heroY, innerW, heroH, 26, heroGrad, 'rgba(167, 139, 250, 0.44)', 2);

  // Badge circular/arredondado do Nível
  const lvlBoxX = padX + 28;
  const lvlBoxY = heroY + 32;
  const lvlGrad = ctx.createLinearGradient(lvlBoxX, lvlBoxY, lvlBoxX + 102, lvlBoxY + 102);
  lvlGrad.addColorStop(0, '#a78bfa');
  lvlGrad.addColorStop(1, '#38bdf8');
  fillAndStrokeRoundedRect(ctx, lvlBoxX, lvlBoxY, 102, 102, 24, lvlGrad);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#06101f';
  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillText('NÍVEL', lvlBoxX + 51, lvlBoxY + 36);
  ctx.font = `900 46px ${FONT_STACK}`;
  ctx.fillText(String(model.level), lvlBoxX + 51, lvlBoxY + 84);
  ctx.textAlign = 'left';

  // Patente + Nível texto
  const rankTextX = lvlBoxX + 126;
  const rankMaxW = innerW - 180;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.fillText('PATENTE ATUAL', rankTextX, heroY + 54);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 36px ${FONT_STACK}`;
  const rankLine = truncateCanvasText(ctx, `Nv. ${model.level} · ${model.rank} ${model.rankIcon}`, rankMaxW);
  ctx.fillText(rankLine, rankTextX, heroY + 98);

  // Selos Streak Semanal + XP ganho na sessão
  const pillY = heroY + 112;
  const streakLabel = `🔥 ${model.streakWeeks} sem`;
  ctx.font = `800 22px ${FONT_STACK}`;
  const streakW = ctx.measureText(streakLabel).width + 34;
  fillAndStrokeRoundedRect(
    ctx,
    rankTextX,
    pillY,
    streakW,
    40,
    20,
    model.streakWeeks > 0 ? 'rgba(245, 158, 11, 0.24)' : 'rgba(148, 163, 184, 0.14)',
    model.streakWeeks > 0 ? 'rgba(245, 158, 11, 0.56)' : 'rgba(148, 163, 184, 0.28)',
    1.5
  );
  ctx.fillStyle = model.streakWeeks > 0 ? '#fde68a' : '#cbd5e1';
  ctx.fillText(streakLabel, rankTextX + 17, pillY + 28);

  const xpLabel = `+${model.xpGain} XP na sessão`;
  const xpX = rankTextX + streakW + 14;
  const xpW = ctx.measureText(xpLabel).width + 34;
  fillAndStrokeRoundedRect(
    ctx,
    xpX,
    pillY,
    xpW,
    40,
    20,
    'rgba(34, 197, 94, 0.20)',
    'rgba(34, 197, 94, 0.50)',
    1.5
  );
  ctx.fillStyle = '#86efac';
  ctx.fillText(xpLabel, xpX + 17, pillY + 28);

  // 4. Bloco de Métricas: 3 KPIs no topo + Card largo de Tonelagem BR
  const kpiY = heroY + heroH + 26;
  const kpiGap = 18;
  const kpiW = (innerW - kpiGap * 2) / 3;
  const kpiH = 136;

  const kpis = [
    { label: 'SÉRIES CONCLUÍDAS', value: model.setsLabel, color: '#38bdf8' },
    { label: 'DURAÇÃO', value: model.durationLabel, color: '#f8fafc' },
    {
      label: 'RECORDES (PRs)',
      value: model.prsLabel,
      color: model.prsCount > 0 ? '#fde047' : '#94a3b8'
    }
  ];

  kpis.forEach((kpi, idx) => {
    const x = padX + idx * (kpiW + kpiGap);
    fillAndStrokeRoundedRect(
      ctx,
      x,
      kpiY,
      kpiW,
      kpiH,
      22,
      'rgba(20, 28, 44, 0.92)',
      'rgba(148, 163, 184, 0.20)',
      1.5
    );
    ctx.fillStyle = '#94a3b8';
    ctx.font = `700 18px ${FONT_STACK}`;
    ctx.fillText(kpi.label, x + 24, kpiY + 42);

    ctx.fillStyle = kpi.color;
    ctx.font = `900 42px ${FONT_STACK}`;
    ctx.fillText(truncateCanvasText(ctx, kpi.value, kpiW - 44), x + 24, kpiY + 102);
  });

  // Card de Tonelagem + Comparação Brasileira
  const tonY = kpiY + kpiH + 18;
  const tonH = 148;
  const tonGrad = ctx.createLinearGradient(padX, tonY, padX + innerW, tonY + tonH);
  tonGrad.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  tonGrad.addColorStop(1, 'rgba(34, 197, 94, 0.12)');
  fillAndStrokeRoundedRect(ctx, padX, tonY, innerW, tonH, 24, tonGrad, 'rgba(56, 189, 248, 0.42)', 2);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = `800 19px ${FONT_STACK}`;
  ctx.fillText('TONELAGEM TOTAL · UNIDADE BRASILEIRA', padX + 28, tonY + 42);

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 46px ${FONT_STACK}`;
  const tonMainText = model.isBodyweightOnly ? 'Peso Corporal' : model.tonnageLabel;
  ctx.fillText(tonMainText, padX + 28, tonY + 96);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = `700 25px ${FONT_STACK}`;
  const tonSubLine = truncateCanvasText(ctx, model.tonnageSub, innerW - 56);
  ctx.fillText(tonSubLine, padX + 28, tonY + 130);

  // 5. Destaques do Treino (até 5 exercícios / conquistas)
  const listY = tonY + tonH + 28;
  const listBottomLimit = H - 122;
  const listH = listBottomLimit - listY;

  fillAndStrokeRoundedRect(
    ctx,
    padX,
    listY,
    innerW,
    listH,
    24,
    'rgba(17, 24, 39, 0.88)',
    'rgba(148, 163, 184, 0.18)',
    1.5
  );

  ctx.fillStyle = '#94a3b8';
  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillText('DESTAQUES DO TREINO', padX + 28, listY + 44);

  const items = model.highlights || [];
  if (items.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = `600 25px ${FONT_STACK}`;
    ctx.fillText('Sessão registrada no FernwehTrack.', padX + 28, listY + 110);
  } else {
    const startRowY = listY + 66;
    const availH = listH - 82;
    const rowGap = 12;
    const rowH = Math.min(72, Math.floor((availH - rowGap * (items.length - 1)) / items.length));

    items.forEach((item, idx) => {
      const ry = startRowY + idx * (rowH + rowGap);
      const isAch = item.kind === 'achievement';
      const rowFill = isAch
        ? 'rgba(245, 158, 11, 0.14)'
        : item.isPR
        ? 'rgba(250, 204, 21, 0.10)'
        : 'rgba(13, 19, 32, 0.82)';
      const rowStroke = isAch
        ? 'rgba(250, 204, 21, 0.45)'
        : item.isPR
        ? 'rgba(250, 204, 21, 0.36)'
        : 'rgba(148, 163, 184, 0.14)';

      fillAndStrokeRoundedRect(ctx, padX + 24, ry, innerW - 48, rowH, 16, rowFill, rowStroke, 1.2);

      // Ícone à esquerda
      ctx.font = `700 26px ${FONT_STACK}`;
      ctx.fillStyle = isAch || item.isPR ? '#fde047' : '#4ade80';
      ctx.fillText(item.icon, padX + 44, ry + rowH / 2 + 9);

      // Detalhe à direita primeiro para calcular espaço do título
      ctx.font = `700 23px ${FONT_STACK}`;
      const detailMaxW = 310;
      const detailText = truncateCanvasText(ctx, item.detail, detailMaxW);
      const detailW = ctx.measureText(detailText).width;
      const rightEdge = padX + innerW - 46;

      ctx.textAlign = 'right';
      ctx.fillStyle = isAch ? '#fde68a' : item.isPR ? '#fde047' : '#94a3b8';
      ctx.fillText(detailText, rightEdge, ry + rowH / 2 + 8);
      ctx.textAlign = 'left';

      // Título do exercício ou conquista
      const titleX = padX + 86;
      const titleMaxW = Math.max(120, rightEdge - detailW - 24 - titleX);
      ctx.font = `800 25px ${FONT_STACK}`;
      ctx.fillStyle = isAch ? '#fef08a' : '#f8fafc';
      ctx.fillText(truncateCanvasText(ctx, item.title, titleMaxW), titleX, ry + rowH / 2 + 8);
    });
  }

  // 6. Rodapé discreto
  const footerLineY = H - 94;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footerLineY);
  ctx.lineTo(W - padX, footerLineY);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText(model.footerLeft, padX, H - 54);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 21px ${FONT_STACK}`;
  ctx.fillText(model.footerRight, W - padX, H - 54);
  ctx.textAlign = 'left';

  return canvas;
}

/**
 * Renderiza o card em um canvas offscreen e retorna `{ blob, dataUrl, filename }`.
 */
export async function generateWorkoutShareCardImage(model) {
  const canvas = document.createElement('canvas');
  drawWorkoutShareCard(canvas, model);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise((resolve) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((b) => resolve(b), 'image/png');
    } else {
      resolve(null);
    }
  });

  return {
    blob,
    dataUrl,
    filename: model.filename
  };
}

/**
 * Verifica se o navegador suporta compartilhamento nativo de arquivo PNG via navigator.share.
 */
export function canNativeSharePng() {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
    if (typeof File === 'undefined') return false;
    if (typeof navigator.canShare === 'function') {
      const probe = new File([''], 'card.png', { type: 'image/png' });
      return navigator.canShare({ files: [probe] });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Dispara o download direto do PNG.
 */
export function downloadShareCardPng({ blob, dataUrl, filename }) {
  const a = document.createElement('a');
  let objectUrl = null;
  if (blob) {
    objectUrl = URL.createObjectURL(blob);
    a.href = objectUrl;
  } else {
    a.href = dataUrl;
  }
  a.download = filename || 'fernwehtrack-card.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (objectUrl) {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}

/**
 * Compartilha o arquivo PNG via Web Share API (mobile).
 */
export async function shareCardPngNative({ blob, filename }, model) {
  if (!blob || !canNativeSharePng()) {
    return { ok: false, reason: 'unsupported' };
  }
  try {
    const file = new File([blob], filename || 'fernwehtrack-card.png', { type: 'image/png' });
    await navigator.share({
      title: `FernwehTrack — ${model.routineName}`,
      text: `Treino concluído no FernwehTrack: ${model.routineName} (${model.tonnageLabel})`,
      files: [file]
    });
    return { ok: true };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { ok: false, reason: 'cancelled' };
    }
    return { ok: false, reason: 'error', message: err?.message || 'Erro ao compartilhar.' };
  }
}
