/**
 * Gráficos SVG responsivos, leves e 100% offline:
 * - Ganho de Peso Acumulado (+kg desde a primeira pesagem, com linha tracejada da meta)
 * - Peso Corporal + Média Móvel de 7 dias
 * - Progressão por Exercício (Carga Máxima / Volume Total / Reps / Tempo)
 * - Heatmap de Consistência (estilo GitHub)
 */

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function formatBrDate(isoDate) {
  if (!isoDate) return '';
  const parts = String(isoDate).slice(0, 10).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatSignedKg(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0,0 kg';
  const rounded = Math.abs(num) < 0.005 ? 0 : num;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1).replace('.', ',')} kg`;
}

export function formatDecimal(val, decimals = 1) {
  const num = Number(val);
  if (!Number.isFinite(num)) return '0';
  return num.toFixed(decimals).replace('.', ',');
}

/**
 * Calcula média móvel de 7 dias corridos para cada registro ordenado por data.
 */
export function compute7DayMovingAverage(sortedWeights) {
  return sortedWeights.map((entry, idx) => {
    const currentMs = new Date(`${entry.date}T12:00:00`).getTime();
    const windowStart = currentMs - 6 * 24 * 60 * 60 * 1000;
    let sum = 0;
    let count = 0;
    for (let i = idx; i >= 0; i--) {
      const ms = new Date(`${sortedWeights[i].date}T12:00:00`).getTime();
      if (ms < windowStart) break;
      sum += Number(sortedWeights[i].weightKg);
      count++;
    }
    return count > 0 ? sum / count : Number(entry.weightKg);
  });
}

/**
 * Renderiza o gráfico principal da aba Peso:
 * mode = 'cumulative' -> Ganho de Peso Acumulado (+kg) começando em 0,0 kg
 * mode = 'bodyweight' -> Peso Corporal (kg) + Média Móvel de 7 dias
 */
export function renderWeightChart(weights, { mode = 'cumulative', goalKg = null } = {}) {
  if (!weights || weights.length === 0) {
    return `
      <div class="chart-empty">
        <p>Registre sua primeira pesagem para acompanhar o ganho acumulado e a tendência de 7 dias.</p>
      </div>
    `;
  }

  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  const baseline = Number(sorted[0].weightKg);
  const ma7 = compute7DayMovingAverage(sorted);

  const seriesPrimary = sorted.map((w, i) => ({
    date: w.date,
    note: w.note || '',
    rawKg: Number(w.weightKg),
    maKg: ma7[i],
    value: mode === 'cumulative' ? Number(w.weightKg) - baseline : Number(w.weightKg)
  }));

  const targetLine =
    goalKg && Number(goalKg) > 0
      ? mode === 'cumulative'
        ? Number(goalKg) - baseline
        : Number(goalKg)
      : null;

  const allValues = seriesPrimary.map((p) => p.value);
  if (mode === 'bodyweight') allValues.push(...seriesPrimary.map((p) => p.maKg));
  if (mode === 'cumulative') allValues.push(0);
  if (targetLine !== null) allValues.push(targetLine);

  let minY = Math.min(...allValues);
  let maxY = Math.max(...allValues);
  if (Math.abs(maxY - minY) < 0.4) {
    minY -= 0.5;
    maxY += 0.5;
  } else {
    const pad = (maxY - minY) * 0.16;
    minY -= pad;
    maxY += pad;
  }

  const W = 640;
  const H = 264;
  const padL = 56;
  const padR = 28;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xAt = (idx) => {
    if (seriesPrimary.length === 1) return padL + plotW / 2;
    return padL + (idx / (seriesPrimary.length - 1)) * plotW;
  };
  const yAt = (val) => padT + ((maxY - val) / (maxY - minY)) * plotH;

  // Grade horizontal (4 divisões)
  let gridSvg = '';
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const val = minY + ((maxY - minY) * i) / ticks;
    const y = yAt(val);
    const label = mode === 'cumulative'
      ? `${val > 0.01 ? '+' : ''}${formatDecimal(val, 1)}`
      : `${formatDecimal(val, 1)}`;
    gridSvg += `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="11">${label}</text>
    `;
  }

  // Linha base 0,0 kg no modo acumulado
  let zeroLineSvg = '';
  if (mode === 'cumulative') {
    const y0 = yAt(0);
    zeroLineSvg = `<line x1="${padL}" y1="${y0.toFixed(1)}" x2="${W - padR}" y2="${y0.toFixed(1)}" stroke="rgba(148,163,184,0.4)" stroke-width="1.2"/>`;
  }

  // Linha tracejada da meta
  let goalSvg = '';
  if (targetLine !== null) {
    const yg = yAt(targetLine);
    const goalLabel = mode === 'cumulative'
      ? `Meta ${formatSignedKg(targetLine)}`
      : `Meta ${formatDecimal(targetLine, 1)} kg`;
    const labelY = yg < padT + 16 ? yg + 14 : yg - 6;
    goalSvg = `
      <line x1="${padL}" y1="${yg.toFixed(1)}" x2="${W - padR}" y2="${yg.toFixed(1)}" stroke="#22c55e" stroke-width="1.6" stroke-dasharray="6 5"/>
      <text x="${W - padR}" y="${labelY.toFixed(1)}" text-anchor="end" fill="#4ade80" font-size="11" font-weight="700">${escapeHtml(goalLabel)}</text>
    `;
  }

  // Curva principal + área
  const points = seriesPrimary.map((p, i) => ({ x: xAt(i), y: yAt(p.value), ...p }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  let areaSvg = '';
  if (points.length > 1) {
    const baseY = mode === 'cumulative' ? yAt(0) : H - padB;
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
    areaSvg = `<path d="${areaPath}" fill="url(#wtGrad)"/>`;
  }

  // Média móvel de 7 dias no modo bodyweight
  let maSvg = '';
  if (mode === 'bodyweight' && seriesPrimary.length > 1) {
    const maPath = seriesPrimary
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.maKg).toFixed(1)}`)
      .join(' ');
    maSvg = `<path d="${maPath}" fill="none" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // Rótulos do eixo X (até 6 datas bem distribuídas)
  const xLabelIndices = new Set([0, seriesPrimary.length - 1]);
  const maxXLabels = Math.min(6, seriesPrimary.length);
  if (seriesPrimary.length > 2) {
    for (let k = 1; k < maxXLabels - 1; k++) {
      xLabelIndices.add(Math.round((k * (seriesPrimary.length - 1)) / (maxXLabels - 1)));
    }
  }
  let xLabelsSvg = '';
  xLabelIndices.forEach((idx) => {
    const x = xAt(idx);
    xLabelsSvg += `<text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#94a3b8" font-size="11">${formatShortDate(seriesPrimary[idx].date)}</text>`;
  });

  // Pontos clicáveis/interativos
  const dotsSvg = points
    .map((p, i) => {
      const tipMain = mode === 'cumulative'
        ? `${formatSignedKg(p.value)} (${formatDecimal(p.rawKg, 1)} kg)`
        : `${formatDecimal(p.rawKg, 1)} kg · Média 7d: ${formatDecimal(p.maKg, 1)} kg`;
      const tipTitle = `${formatBrDate(p.date)}: ${tipMain}${p.note ? ' — ' + p.note : ''}`;
      const showValueBadge = points.length <= 8 || i === 0 || i === points.length - 1;
      const badgeLabel = mode === 'cumulative' ? formatSignedKg(p.value).replace(' kg', '') : formatDecimal(p.rawKg, 1);
      return `
        <g class="chart-point" data-tip="${escapeHtml(tipTitle)}" tabindex="0">
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="13" fill="transparent"/>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${mode === 'cumulative' ? '#38bdf8' : '#818cf8'}" stroke="#0b1020" stroke-width="2"/>
          ${showValueBadge ? `<text x="${p.x.toFixed(1)}" y="${Math.max(14, p.y - 10).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="10.5" font-weight="700">${badgeLabel}</text>` : ''}
        </g>
      `;
    })
    .join('');

  const legendHtml =
    mode === 'cumulative'
      ? `
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:#38bdf8"></i>Ganho acumulado desde ${formatBrDate(sorted[0].date)} (${formatDecimal(baseline, 1)} kg)</span>
          ${targetLine !== null ? `<span><i class="legend-dash"></i>Meta</span>` : ''}
        </div>
      `
      : `
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:#818cf8"></i>Pesagem diária</span>
          <span><i class="legend-dot" style="background:#f59e0b"></i>Média móvel 7 dias</span>
          ${targetLine !== null ? `<span><i class="legend-dash"></i>Meta</span>` : ''}
        </div>
      `;

  return `
    <div class="chart-wrapper" data-chart-interactive="true">
      <div class="chart-tooltip" aria-live="polite">Toque ou passe o mouse em um ponto para detalhes</div>
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="Gráfico de evolução de peso">
        <defs>
          <linearGradient id="wtGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${mode === 'cumulative' ? '#38bdf8' : '#818cf8'}" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="${mode === 'cumulative' ? '#38bdf8' : '#818cf8'}" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${gridSvg}
        ${zeroLineSvg}
        ${goalSvg}
        ${areaSvg}
        ${points.length > 1 ? `<path d="${linePath}" fill="none" stroke="${mode === 'cumulative' ? '#38bdf8' : '#818cf8'}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${maSvg}
        ${xLabelsSvg}
        ${dotsSvg}
      </svg>
      ${legendHtml}
    </div>
  `;
}

/**
 * Gráfico de progressão por exercício (Carga máxima ou Volume total por sessão)
 */
export function renderExerciseProgressionChart(points, metricLabel, unit) {
  if (!points || points.length === 0) {
    return `
      <div class="chart-empty">
        <p>Nenhuma sessão concluída registrada para este exercício ainda.</p>
      </div>
    `;
  }

  const values = points.map((p) => p.value);
  let minY = Math.min(...values);
  let maxY = Math.max(...values);
  if (Math.abs(maxY - minY) < 1) {
    minY = Math.max(0, minY - 2);
    maxY = maxY + 2;
  } else {
    const pad = (maxY - minY) * 0.16;
    minY = Math.max(0, minY - pad);
    maxY += pad;
  }

  const W = 640;
  const H = 232;
  const padL = 56;
  const padR = 28;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xAt = (idx) => (points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW);
  const yAt = (val) => padT + ((maxY - val) / (maxY - minY)) * plotH;

  let gridSvg = '';
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const y = yAt(val);
    gridSvg += `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.14)" stroke-width="1"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="11">${Number.isInteger(val) ? val : formatDecimal(val, 1)}</text>
    `;
  }

  const coords = points.map((p, i) => ({ x: xAt(i), y: yAt(p.value), ...p }));
  const linePath = coords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H - padB} L ${coords[0].x.toFixed(1)} ${H - padB} Z`
      : '';

  const dotsSvg = coords
    .map((p) => {
      const valText = Number.isInteger(p.value) ? `${p.value} ${unit}` : `${formatDecimal(p.value, 1)} ${unit}`;
      const tip = `${formatBrDate(p.date)} · ${metricLabel}: ${valText} (${p.detail})`;
      return `
        <g class="chart-point" data-tip="${escapeHtml(tip)}" tabindex="0">
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="13" fill="transparent"/>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.8" fill="#22c55e" stroke="#0b1020" stroke-width="2"/>
          <text x="${p.x.toFixed(1)}" y="${Math.max(14, p.y - 10).toFixed(1)}" text-anchor="middle" fill="#dcfce7" font-size="10.5" font-weight="700">${Number.isInteger(p.value) ? p.value : formatDecimal(p.value, 1)}</text>
        </g>
      `;
    })
    .join('');

  const xLabelIndices = new Set([0, coords.length - 1]);
  if (coords.length > 2) {
    const step = Math.max(1, Math.floor(coords.length / 5));
    for (let i = step; i < coords.length - 1; i += step) xLabelIndices.add(i);
  }
  let xLabelsSvg = '';
  xLabelIndices.forEach((idx) => {
    xLabelsSvg += `<text x="${coords[idx].x.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="#94a3b8" font-size="11">${formatShortDate(coords[idx].date)}</text>`;
  });

  return `
    <div class="chart-wrapper" data-chart-interactive="true">
      <div class="chart-tooltip" aria-live="polite">Toque ou passe o mouse em um ponto para detalhes</div>
      <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="Gráfico de progressão do exercício">
        <defs>
          <linearGradient id="exProgGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#22c55e" stop-opacity="0.3"/>
            <stop offset="100%" stop-color="#22c55e" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        ${gridSvg}
        ${areaPath ? `<path d="${areaPath}" fill="url(#exProgGrad)"/>` : ''}
        ${coords.length > 1 ? `<path d="${linePath}" fill="none" stroke="#22c55e" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${xLabelsSvg}
        ${dotsSvg}
      </svg>
    </div>
  `;
}

/**
 * Heatmap de Consistência (estilo GitHub) dos últimos 16 semanas (~4 meses)
 */
export function renderConsistencyHeatmap(sessions, weeks = 16) {
  const byDay = new Map();
  for (const s of sessions || []) {
    const dayKey = String(s.date || s.endedAt || '').slice(0, 10);
    if (!dayKey) continue;
    if (!byDay.has(dayKey)) byDay.set(dayKey, []);
    byDay.get(dayKey).push(s);
  }

  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const todayStr = toLocalIsoDate(today);

  // Alinhar fim no sábado da semana atual para grade limpa (Dom=0 .. Sáb=6)
  const endDate = new Date(today);
  endDate.setDate(today.getDate() + (6 - today.getDay()));

  const totalDays = weeks * 7;
  const startDate = new Date(endDate);
  startDate.setDate(endDate.getDate() - (totalDays - 1));

  const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const columns = [];
  let lastMonth = -1;

  for (let w = 0; w < weeks; w++) {
    const colDays = [];
    let monthLabel = '';
    for (let d = 0; d < 7; d++) {
      const dt = new Date(startDate);
      dt.setDate(startDate.getDate() + w * 7 + d);
      const iso = toLocalIsoDate(dt);
      if (d === 0 && dt.getMonth() !== lastMonth) {
        monthLabel = monthNames[dt.getMonth()];
        lastMonth = dt.getMonth();
      }
      const daySessions = byDay.get(iso) || [];
      const isFuture = iso > todayStr;
      let level = 0;
      if (daySessions.length === 1) {
        const setsDone = daySessions[0].completedSets || 0;
        level = setsDone >= 14 ? 3 : setsDone >= 8 ? 2 : 1;
      } else if (daySessions.length >= 2) {
        level = 4;
      }
      const tip = daySessions.length
        ? `${formatBrDate(iso)} — ${daySessions.map((x) => `${x.routineName} (${x.durationMin || 1} min)`).join(' + ')}`
        : `${formatBrDate(iso)} — Sem treino registrado`;

      colDays.push({ iso, level, isFuture, isToday: iso === todayStr, tip });
    }
    columns.push({ monthLabel, days: colDays });
  }

  return `
    <div class="heatmap-box" data-heatmap-interactive="true">
      <div class="heatmap-tooltip" aria-live="polite">Toque em um dia para ver o treino realizado</div>
      <div class="heatmap-scroll">
        <div class="heatmap-day-labels">
          <span></span><span>Seg</span><span></span><span>Qua</span><span></span><span>Sex</span><span></span>
        </div>
        <div class="heatmap-columns">
          ${columns
            .map(
              (col) => `
            <div class="heatmap-col">
              <span class="heatmap-month">${col.monthLabel}</span>
              ${col.days
                .map(
                  (cell) => `
                <button
                  type="button"
                  class="heatmap-cell level-${cell.level} ${cell.isFuture ? 'is-future' : ''} ${cell.isToday ? 'is-today' : ''}"
                  data-tip="${escapeHtml(cell.tip)}"
                  aria-label="${escapeHtml(cell.tip)}"
                  ${cell.isFuture ? 'disabled' : ''}
                ></button>
              `
                )
                .join('')}
            </div>
          `
            )
            .join('')}
        </div>
      </div>
      <div class="heatmap-legend">
        <span>Menos</span>
        <i class="heatmap-cell level-0"></i>
        <i class="heatmap-cell level-1"></i>
        <i class="heatmap-cell level-2"></i>
        <i class="heatmap-cell level-3"></i>
        <i class="heatmap-cell level-4"></i>
        <span>Mais</span>
      </div>
    </div>
  `;
}

export function toLocalIsoDate(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
