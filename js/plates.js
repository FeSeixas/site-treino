/**
 * Visualizador e Calculadora de Anilhas — Kit Fernweh 6 em 1
 * Estoque real: 4 anilhas de 1,5 kg + 4 anilhas de 2 kg = 14 kg totais.
 */

export const PLATE_MODES = {
  single_dumbbell: {
    id: 'single_dumbbell',
    label: '1 Halter',
    unitSuffix: 'kg total',
    configs: [
      { weight: 3, perSide: [1.5], summary: '1x 1,5 kg / lado', used2: 0, used15: 2 },
      { weight: 4, perSide: [2], summary: '1x 2 kg / lado', used2: 2, used15: 0 },
      { weight: 6, perSide: [1.5, 1.5], summary: '2x 1,5 kg / lado', used2: 0, used15: 4 },
      { weight: 7, perSide: [2, 1.5], summary: '1x 2 kg + 1x 1,5 kg / lado', used2: 2, used15: 2 },
      { weight: 8, perSide: [2, 2], summary: '2x 2 kg / lado', used2: 4, used15: 0 },
      { weight: 10, perSide: [2, 1.5, 1.5], summary: '1x 2 kg + 2x 1,5 kg / lado', used2: 2, used15: 4 },
      { weight: 11, perSide: [2, 2, 1.5], summary: '2x 2 kg + 1x 1,5 kg / lado', used2: 4, used15: 2 }
    ]
  },
  short_bar: {
    id: 'short_bar',
    label: 'Barra curta (40 cm)',
    unitSuffix: 'kg total',
    configs: [
      { weight: 3, perSide: [1.5], summary: '1x 1,5 kg / lado', used2: 0, used15: 2 },
      { weight: 4, perSide: [2], summary: '1x 2 kg / lado', used2: 2, used15: 0 },
      { weight: 6, perSide: [1.5, 1.5], summary: '2x 1,5 kg / lado', used2: 0, used15: 4 },
      { weight: 7, perSide: [2, 1.5], summary: '1x 2 kg + 1x 1,5 kg / lado', used2: 2, used15: 2 },
      { weight: 8, perSide: [2, 2], summary: '2x 2 kg / lado', used2: 4, used15: 0 },
      { weight: 10, perSide: [2, 1.5, 1.5], summary: '1x 2 kg + 2x 1,5 kg / lado', used2: 2, used15: 4 },
      { weight: 11, perSide: [2, 2, 1.5], summary: '2x 2 kg + 1x 1,5 kg / lado', used2: 4, used15: 2 }
    ]
  },
  double_dumbbell: {
    id: 'double_dumbbell',
    label: '2 Halteres simultâneos',
    unitSuffix: 'kg cada',
    configs: [
      { weight: 3, perSide: [1.5], summary: '1x 1,5 kg / lado em cada halter', used2: 0, used15: 4 },
      { weight: 4, perSide: [2], summary: '1x 2 kg / lado em cada halter', used2: 4, used15: 0 },
      { weight: 7, perSide: [2, 1.5], summary: '1x 2 kg + 1x 1,5 kg / lado em cada halter', used2: 4, used15: 4 }
    ]
  },
  kettlebell: {
    id: 'kettlebell',
    label: 'Kettlebell',
    unitSuffix: 'kg total',
    configs: [
      { weight: 3, stack: [1.5, 1.5], summary: '2x 1,5 kg na haste', used2: 0, used15: 2 },
      { weight: 4.5, stack: [1.5, 1.5, 1.5], summary: '3x 1,5 kg na haste', used2: 0, used15: 3 },
      { weight: 6, stack: [1.5, 1.5, 1.5, 1.5], summary: '4x 1,5 kg na haste', used2: 0, used15: 4 }
    ]
  }
};

export function formatKg(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(1).replace('.', ',');
}

/**
 * Resolve a montagem para a carga solicitada no modo escolhido.
 * Se o peso não existir no kit, devolve a montagem válida mais próxima.
 */
export function resolvePlates(modeId, requestedWeight) {
  const mode = PLATE_MODES[modeId] || PLATE_MODES.single_dumbbell;
  const target = Number(requestedWeight);
  const safeTarget = Number.isFinite(target) && target > 0 ? Math.round(target * 10) / 10 : mode.configs[0].weight;

  const exactMatch = mode.configs.find((cfg) => Math.abs(cfg.weight - safeTarget) < 0.01);
  if (exactMatch) {
    return {
      mode,
      requested: safeTarget,
      exact: true,
      config: exactMatch,
      alternatives: []
    };
  }

  // Encontrar montagem mais próxima (ou duas empatadas)
  let minDiff = Infinity;
  for (const cfg of mode.configs) {
    const diff = Math.abs(cfg.weight - safeTarget);
    if (diff < minDiff) minDiff = diff;
  }

  const closestList = mode.configs.filter((cfg) => Math.abs(Math.abs(cfg.weight - safeTarget) - minDiff) < 0.01);

  return {
    mode,
    requested: safeTarget,
    exact: false,
    config: closestList[0],
    alternatives: closestList
  };
}

/**
 * Retorna um resumo curto para badge no card do exercício
 */
export function getPlateBadgeText(modeId, weight) {
  if (!modeId || modeId === 'none' || !weight || Number(weight) <= 0) return '';
  const res = resolvePlates(modeId, weight);
  if (res.exact) {
    return `${formatKg(res.config.weight)} kg · ${res.config.summary}`;
  }
  return `⚠ ${formatKg(res.requested)} kg não fecha (mais próx: ${formatKg(res.config.weight)} kg)`;
}

function plateColor(kg) {
  return kg === 2
    ? { fill: '#f59e0b', stroke: '#fcd34d', text: '#0b1020', height: 84, width: 22 }
    : { fill: '#38bdf8', stroke: '#bae6fd', text: '#0b1020', height: 68, width: 19 };
}

function renderDumbbellRowSvg(perSide, isShortBar, yCenter, labelText = '') {
  const cx = 180;
  const gripHalf = isShortBar ? 74 : 44;
  const shaftHalf = isShortBar ? 164 : 136;
  const gap = 4;

  let svg = '';
  // Eixo/Haste
  svg += `<rect x="${cx - shaftHalf}" y="${yCenter - 6}" width="${shaftHalf * 2}" height="12" rx="6" fill="#475569" stroke="#64748b" stroke-width="1"/>`;

  // Pegada central ou barra conectora de 40 cm
  if (isShortBar) {
    svg += `<rect x="${cx - gripHalf}" y="${yCenter - 10}" width="${gripHalf * 2}" height="20" rx="8" fill="#1e293b" stroke="#94a3b8" stroke-width="1.5"/>`;
    svg += `<text x="${cx}" y="${yCenter + 4}" text-anchor="middle" fill="#cbd5e1" font-size="10" font-weight="600">Conector 40 cm</text>`;
  } else {
    svg += `<rect x="${cx - gripHalf}" y="${yCenter - 9}" width="${gripHalf * 2}" height="18" rx="6" fill="#1e293b" stroke="#94a3b8" stroke-width="1.5"/>`;
    svg += `<line x1="${cx - 18}" y1="${yCenter - 6}" x2="${cx - 18}" y2="${yCenter + 6}" stroke="#475569" stroke-width="1"/>`;
    svg += `<line x1="${cx}" y1="${yCenter - 6}" x2="${cx}" y2="${yCenter + 6}" stroke="#475569" stroke-width="1"/>`;
    svg += `<line x1="${cx + 18}" y1="${yCenter - 6}" x2="${cx + 18}" y2="${yCenter + 6}" stroke="#475569" stroke-width="1"/>`;
  }

  // Anilhas da esquerda (de dentro para fora) e direita (de dentro para fora)
  let leftX = cx - gripHalf - 6;
  let rightX = cx + gripHalf + 6;

  perSide.forEach((kg) => {
    const p = plateColor(kg);
    const label = kg === 2 ? '2' : '1,5';

    // Lado esquerdo
    leftX -= p.width;
    svg += `
      <rect x="${leftX}" y="${yCenter - p.height / 2}" width="${p.width}" height="${p.height}" rx="5" fill="${p.fill}" stroke="${p.stroke}" stroke-width="1.5"/>
      <text x="${leftX + p.width / 2}" y="${yCenter + 4}" text-anchor="middle" fill="${p.text}" font-size="10" font-weight="800">${label}</text>
    `;
    leftX -= gap;

    // Lado direito
    svg += `
      <rect x="${rightX}" y="${yCenter - p.height / 2}" width="${p.width}" height="${p.height}" rx="5" fill="${p.fill}" stroke="${p.stroke}" stroke-width="1.5"/>
      <text x="${rightX + p.width / 2}" y="${yCenter + 4}" text-anchor="middle" fill="${p.text}" font-size="10" font-weight="800">${label}</text>
    `;
    rightX += p.width + gap;
  });

  // Travas/porcas externas
  svg += `<rect x="${leftX - 6}" y="${yCenter - 12}" width="8" height="24" rx="3" fill="#e11d48"/>`;
  svg += `<rect x="${rightX - 2}" y="${yCenter - 12}" width="8" height="24" rx="3" fill="#e11d48"/>`;

  if (labelText) {
    svg += `<text x="${cx}" y="${yCenter - 50}" text-anchor="middle" fill="#94a3b8" font-size="11" font-weight="600">${labelText}</text>`;
  }

  return svg;
}

function renderKettlebellSvg(stack) {
  const cx = 180;
  const baseBottom = 166;
  const plateH = 18;
  const gap = 4;

  let svg = '';
  // Alça superior do kettlebell
  svg += `<path d="M ${cx - 42} 72 C ${cx - 42} 22, ${cx + 42} 22, ${cx + 42} 72" fill="none" stroke="#cbd5e1" stroke-width="12" stroke-linecap="round"/>`;
  svg += `<path d="M ${cx - 42} 72 C ${cx - 42} 22, ${cx + 42} 22, ${cx + 42} 72" fill="none" stroke="#334155" stroke-width="5" stroke-linecap="round"/>`;

  // Haste central vertical
  svg += `<rect x="${cx - 8}" y="68" width="16" height="96" rx="4" fill="#475569" stroke="#64748b" stroke-width="1"/>`;
  // Base inferior
  svg += `<rect x="${cx - 64}" y="${baseBottom}" width="128" height="12" rx="6" fill="#1e293b" stroke="#94a3b8" stroke-width="1.5"/>`;

  // Pilha de anilhas (todas 1,5 kg ou conforme stack)
  let currentY = baseBottom - 4;
  stack.forEach((kg) => {
    const p = plateColor(kg);
    const w = kg === 2 ? 124 : 108;
    currentY -= plateH;
    svg += `
      <rect x="${cx - w / 2}" y="${currentY}" width="${w}" height="${plateH}" rx="6" fill="${p.fill}" stroke="${p.stroke}" stroke-width="1.5"/>
      <text x="${cx}" y="${currentY + 13}" text-anchor="middle" fill="${p.text}" font-size="11" font-weight="800">${formatKg(kg)} kg</text>
    `;
    currentY -= gap;
  });

  // Trava superior vermelha
  svg += `<rect x="${cx - 16}" y="${currentY - 7}" width="32" height="9" rx="3" fill="#e11d48"/>`;

  return `
    <svg viewBox="0 0 360 192" class="plate-svg" role="img" aria-label="Montagem do Kettlebell">
      ${svg}
    </svg>
  `;
}

/**
 * Gera SVG proporcional das anilhas do Kit Fernweh
 */
export function renderPlateVisualizerSvg(modeId, config) {
  if (modeId === 'kettlebell') {
    return renderKettlebellSvg(config.stack);
  }
  if (modeId === 'double_dumbbell') {
    return `
      <svg viewBox="0 0 360 226" class="plate-svg" role="img" aria-label="Montagem de 2 Halteres simultâneos">
        ${renderDumbbellRowSvg(config.perSide, false, 64, `Halter Esquerdo (${formatKg(config.weight)} kg)`)}
        ${renderDumbbellRowSvg(config.perSide, false, 174, `Halter Direito (${formatKg(config.weight)} kg)`)}
      </svg>
    `;
  }
  const isShortBar = modeId === 'short_bar';
  return `
    <svg viewBox="0 0 360 128" class="plate-svg" role="img" aria-label="Montagem de ${isShortBar ? 'Barra curta' : '1 Halter'}">
      ${renderDumbbellRowSvg(config.perSide, isShortBar, 64)}
    </svg>
  `;
}
