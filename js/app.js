/**
 * FernwehTrack — Controlador Principal da Aplicação (Vanilla JS Modular)
 */

import { EQUIPMENT_INFO, MUSCLE_GROUPS, EQUIPMENT_TYPES } from './data.js';
import { PLATE_MODES, resolvePlates, getPlateBadgeText, renderPlateVisualizerSvg, formatKg } from './plates.js';
import { storage, DEFAULT_START_DATE } from './storage.js';
import {
  computeGamification,
  evaluateSessionXpGain,
  formatBrazilianTonnageComparison,
  formatTonnageKg,
  XP_RULES
} from './gamification.js';
import {
  renderWeightChart,
  renderExerciseProgressionChart,
  renderConsistencyHeatmap,
  compute7DayMovingAverage,
  formatBrDate,
  formatSignedKg,
  formatDecimal,
  toLocalIsoDate
} from './charts.js';
import {
  buildLastExerciseSessionIndex,
  getLastCompletedSetsForExercise,
  getGhostSetForIndex,
  formatGhostSetText,
  didBeatGhostSet,
  BODY_MEASUREMENT_FIELDS,
  computeBodyMeasurementStats,
  formatBodyMeasurementsClipboardSummary,
  formatCmPtBr,
  WARMUP_EXPRESS_STAGES,
  WARMUP_TOTAL_SECONDS,
  evaluateKitCeiling
} from './training-helpers.js';
import {
  buildShareCardModel,
  generateWorkoutShareCardImage,
  canNativeSharePng,
  downloadShareCardPng,
  shareCardPngNative
} from './share-card.js';

// ============================================================================
// ESTADO GLOBAL
// ============================================================================
const state = {
  tab: 'train', // 'train' | 'builder' | 'reports' | 'weight'
  builderSubTab: 'library', // 'library' | 'routines'
  editingRoutine: null, // objeto temporário quando editando uma rotina

  settings: null,
  authUser: null,
  syncStatus: 'local',
  exercises: [],
  exerciseMap: new Map(),
  routines: [],
  sessions: [],
  weights: [],
  bodyMeasurements: [],
  activeWorkout: null,

  // Filtros e visualizações
  libSearch: '',
  libMuscle: 'all',
  libEquipment: 'all',
  libLumbarOnly: false,

  reportExerciseId: '',
  reportMetric: 'max_weight', // 'max_weight' | 'volume'
  expandedSessions: new Set(),
  tonnageComparisonIdx: 0,
  achievementFilter: 'all', // 'all' | 'unlocked' | 'locked'

  weightChartMode: 'cumulative', // 'cumulative' | 'bodyweight'
  editingWeightId: null,
  measurementsExpanded: false,
  expandedCeilingTips: new Set(),
  warmedUpSessionStartedAt: null,
  activeLastSessionIndex: null,
  onModalCloseCleanup: null,

  warmupTimer: {
    active: false,
    paused: false,
    stageIdx: 0,
    stageElapsedMs: 0,
    lastTickMs: 0,
    halfwayNotified: false,
    intervalId: null
  },

  // Wake Lock & Timers
  wakeLockSentinel: null,
  wakeLockActive: false,
  wakeLockSupported: typeof navigator !== 'undefined' && 'wakeLock' in navigator,
  elapsedIntervalId: null,

  restTimer: {
    active: false,
    totalSec: 0,
    endTimeMs: 0,
    exerciseName: '',
    intervalId: null
  },

  isoTimer: {
    active: false,
    exIdx: -1,
    setIdx: -1,
    phase: 'idle', // 'idle' | 'prep' | 'work'
    prepEndMs: 0,
    workStartMs: 0,
    elapsedSec: 0,
    targetMinSec: 30,
    targetMaxSec: 30,
    targetLabel: '30s',
    targetHitNotified: false,
    lastPrepSecShown: 5,
    intervalId: null
  },

  pwaUpdateReady: false,
  audioCtx: null,
  saveWorkoutTimer: null
};

// Elementos DOM fixos
const dom = {
  main: document.getElementById('app-main'),
  headerAuthSlot: document.getElementById('header-auth-slot'),
  modalOverlay: document.getElementById('modal-overlay'),
  modalTitle: document.getElementById('modal-title'),
  modalBody: document.getElementById('modal-body'),
  btnModalClose: document.getElementById('btn-modal-close'),
  pwaUpdateBanner: document.getElementById('pwa-update-banner'),
  toastContainer: document.getElementById('toast-container'),
  hiddenImportFile: document.getElementById('hidden-import-file'),

  restBar: document.getElementById('rest-timer-bar'),
  restClock: document.getElementById('rest-timer-clock'),
  restProgress: document.getElementById('rest-timer-progress'),
  restExName: document.getElementById('rest-timer-exercise')
};

// ============================================================================
// UTILITÁRIOS
// ============================================================================
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function rebuildExerciseMap() {
  state.exerciseMap = new Map(state.exercises.map((e) => [e.id, e]));
}

function showToast(message, variant = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${variant === 'pr' ? 'is-pr' : variant === 'success' ? 'is-success' : variant === 'error' ? 'is-error' : ''}`;
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'opacity 0.2s, transform 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Extrai ID de vídeo do YouTube (watch, youtu.be, shorts, embed) sem inventar URLs.
 */
function extractYouTubeId(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    let id = null;
    if (host === 'youtu.be') {
      id = parsed.pathname.split('/').filter(Boolean)[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v');
      } else if (parsed.pathname.startsWith('/shorts/')) {
        id = parsed.pathname.split('/')[2] || null;
      } else if (parsed.pathname.startsWith('/embed/')) {
        id = parsed.pathname.split('/')[2] || null;
      }
    }
    if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return id;
  } catch {
    return null;
  }
  return null;
}

function getYouTubeSearchUrl(exerciseName) {
  const query = `${exerciseName} execucao correta`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

// ============================================================================
// WAKE LOCK API (TELA SEMPRE ACESA DURANTE TREINO)
// ============================================================================
async function requestWakeLock() {
  if (!state.wakeLockSupported || !state.settings?.keepScreenAwake) {
    state.wakeLockActive = false;
    updateWakeLockIndicator();
    return;
  }
  if (state.wakeLockSentinel && !state.wakeLockSentinel.released) {
    state.wakeLockActive = true;
    updateWakeLockIndicator();
    return;
  }
  try {
    state.wakeLockSentinel = await navigator.wakeLock.request('screen');
    state.wakeLockActive = true;
    state.wakeLockSentinel.addEventListener('release', () => {
      state.wakeLockActive = false;
      updateWakeLockIndicator();
    });
  } catch {
    // Fallback silencioso caso o navegador ou política bloqueie Wake Lock
    state.wakeLockActive = false;
  }
  updateWakeLockIndicator();
}

async function releaseWakeLock() {
  try {
    if (state.wakeLockSentinel && !state.wakeLockSentinel.released) {
      await state.wakeLockSentinel.release();
    }
  } catch {
    // silêncio
  }
  state.wakeLockSentinel = null;
  state.wakeLockActive = false;
  updateWakeLockIndicator();
}

function updateWakeLockIndicator() {
  const pill = document.getElementById('btn-toggle-wakelock');
  if (!pill) return;
  const enabled = Boolean(state.settings?.keepScreenAwake);
  if (!state.wakeLockSupported) {
    pill.textContent = '☀ Wake Lock indisponível';
    pill.classList.remove('is-on');
    return;
  }
  if (enabled && state.wakeLockActive) {
    pill.textContent = '☀ Tela acesa';
    pill.classList.add('is-on');
  } else if (enabled) {
    pill.textContent = '☀ Tela acesa (ativo)';
    pill.classList.add('is-on');
  } else {
    pill.textContent = '☾ Tela normal';
    pill.classList.remove('is-on');
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.activeWorkout && state.settings?.keepScreenAwake) {
    requestWakeLock();
  }
});

// ============================================================================
// VIBRAÇÃO SEGURA & WEB AUDIO API — BIPS E ALERTAS DE TEMPO
// ============================================================================
function triggerVibration(pattern = [150, 80, 150]) {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Fallback silencioso em iOS/desktop sem suporte à Vibration API
  }
}

function playTimerBeep(kind = 'rest') {
  if (!state.settings?.timerSound) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!state.audioCtx) state.audioCtx = new AudioContextClass();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume();

    const now = state.audioCtx.currentTime;
    const patterns = {
      rest: [
        { offset: 0, freq: 880, dur: 0.16, gain: 0.22 },
        { offset: 0.19, freq: 1175, dur: 0.17, gain: 0.22 }
      ],
      'iso-prep-start': [
        { offset: 0, freq: 660, dur: 0.09, gain: 0.14 }
      ],
      'iso-prep-tick': [
        { offset: 0, freq: 520, dur: 0.06, gain: 0.1 }
      ],
      'iso-work-start': [
        { offset: 0, freq: 880, dur: 0.12, gain: 0.2 },
        { offset: 0.14, freq: 1320, dur: 0.18, gain: 0.24 }
      ],
      'iso-target': [
        { offset: 0, freq: 880, dur: 0.11, gain: 0.2 },
        { offset: 0.13, freq: 1175, dur: 0.11, gain: 0.22 },
        { offset: 0.26, freq: 1568, dur: 0.2, gain: 0.24 }
      ],
      'warmup-step': [
        { offset: 0, freq: 740, dur: 0.12, gain: 0.18 },
        { offset: 0.15, freq: 988, dur: 0.16, gain: 0.2 }
      ],
      'warmup-done': [
        { offset: 0, freq: 784, dur: 0.11, gain: 0.2 },
        { offset: 0.13, freq: 1046, dur: 0.11, gain: 0.22 },
        { offset: 0.26, freq: 1318, dur: 0.24, gain: 0.24 }
      ]
    };

    const notes = patterns[kind] || patterns.rest;
    notes.forEach((n) => {
      const osc = state.audioCtx.createOscillator();
      const gain = state.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.offset);
      gain.gain.setValueAtTime(0.001, now + n.offset);
      gain.gain.exponentialRampToValueAtTime(n.gain, now + n.offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.offset + n.dur);
      osc.connect(gain);
      gain.connect(state.audioCtx.destination);
      osc.start(now + n.offset);
      osc.stop(now + n.offset + n.dur + 0.015);
    });
  } catch {
    // Fallback silencioso se áudio for bloqueado
  }
}

async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Cai para fallback com textarea
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

// ============================================================================
// DETECÇÃO E CRONÔMETRO DE ISOMETRIA POR SÉRIE
// ============================================================================
function isIsometricExercise(ex) {
  if (!ex) return false;
  if (ex.trackingType === 'time_seconds' || ex.isIsometric) return true;
  const target = String(ex.repsTarget || '');
  if (/\d+\s*(?:s|seg|segs|segundo|segundos)(?:\b|\/|$)/i.test(target)) return true;
  const name = String(ex.exerciseName || ex.name || '');
  if (/\b(prancha|isom[eé]tri|wall\s*sit)\b/i.test(name)) return true;
  return false;
}

function parseIsoTarget(repsTarget, fallbackSec = 30) {
  const text = String(repsTarget || '');
  const rangeMatch = text.match(/(\d+)\s*[-–a]\s*(\d+)\s*(?:s|seg|segs|segundo|segundos)(?:\b|\/|$)/i);
  if (rangeMatch) {
    const min = Math.max(1, Number(rangeMatch[1]));
    const max = Math.max(min, Number(rangeMatch[2]));
    return { min, max, label: `${min}–${max}s` };
  }
  const singleMatch = text.match(/(\d+)\s*(?:s|seg|segs|segundo|segundos)(?:\b|\/|$)/i);
  if (singleMatch) {
    const val = Math.max(1, Number(singleMatch[1]));
    return { min: val, max: val, label: `${val}s` };
  }
  const fb = Math.max(5, Math.round(Number(fallbackSec) || 30));
  return { min: fb, max: fb, label: `${fb}s` };
}

function buildIsoTimerPanelHtml() {
  const iso = state.isoTimer;
  if (!iso.active) return '';
  if (iso.phase === 'prep') {
    const remSec = Math.max(1, Math.ceil((iso.prepEndMs - Date.now()) / 1000));
    return `
      <div class="iso-timer-panel is-prep" id="active-iso-panel">
        <div class="iso-timer-readout">
          <span class="iso-timer-phase">⏳ Prepare-se</span>
          <strong class="iso-timer-clock" id="iso-clock-val">${remSec}s</strong>
          <span class="iso-timer-target">Meta: ${esc(iso.targetLabel)}</span>
        </div>
        <div class="iso-timer-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-iso-skip-prep">Iniciar já</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-iso-cancel">Cancelar</button>
        </div>
      </div>
    `;
  }

  const hit = iso.elapsedSec >= iso.targetMinSec;
  return `
    <div class="iso-timer-panel ${hit ? 'is-target-hit' : ''}" id="active-iso-panel">
      <div class="iso-timer-readout">
        <span class="iso-timer-phase" id="iso-phase-label">${hit ? '🎯 Meta atingida!' : '⏱ Segure!'}</span>
        <strong class="iso-timer-clock" id="iso-clock-val">${iso.elapsedSec}s</strong>
        <span class="iso-timer-target">Meta: ${esc(iso.targetLabel)}</span>
      </div>
      <div class="iso-timer-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-iso-stop-fill">■ Parar</button>
        <button type="button" class="btn btn-success btn-sm" id="btn-iso-finish-set">✓ Concluir</button>
      </div>
    </div>
  `;
}

function bindIsoTimerPanelButtons() {
  document.getElementById('btn-iso-skip-prep')?.addEventListener('click', () => {
    if (state.isoTimer.active && state.isoTimer.phase === 'prep') {
      transitionIsoToWork();
    }
  });
  document.getElementById('btn-iso-cancel')?.addEventListener('click', () => {
    stopIsoTimer({ applyResult: false, markDone: false });
  });
  document.getElementById('btn-iso-stop-fill')?.addEventListener('click', () => {
    stopIsoTimer({ applyResult: true, markDone: false });
  });
  document.getElementById('btn-iso-finish-set')?.addEventListener('click', () => {
    stopIsoTimer({ applyResult: true, markDone: true });
  });
}

function mountIsoTimerPanelInRow(exIdx, setIdx) {
  dom.main.querySelectorAll('.iso-timer-panel').forEach((el) => el.remove());
  dom.main.querySelectorAll('[data-iso-start]').forEach((btn) => {
    btn.classList.remove('is-running', 'is-target-hit');
    btn.textContent = '▶';
    btn.setAttribute('aria-label', 'Iniciar cronômetro de isometria');
  });

  if (!state.isoTimer.active) return;

  const row = dom.main.querySelector(`[data-set-row="${exIdx}-${setIdx}"]`);
  if (!row) return;

  const playBtn = row.querySelector(`[data-iso-start="${exIdx}-${setIdx}"]`);
  if (playBtn) {
    playBtn.classList.add('is-running');
    playBtn.classList.toggle('is-target-hit', state.isoTimer.phase === 'work' && state.isoTimer.elapsedSec >= state.isoTimer.targetMinSec);
    playBtn.textContent = '■';
    playBtn.setAttribute('aria-label', 'Parar cronômetro de isometria');
  }

  row.insertAdjacentHTML('beforeend', buildIsoTimerPanelHtml());
  bindIsoTimerPanelButtons();
}

function transitionIsoToWork() {
  const iso = state.isoTimer;
  if (!iso.active) return;
  iso.phase = 'work';
  iso.workStartMs = Date.now();
  iso.elapsedSec = 0;
  iso.targetHitNotified = false;
  playTimerBeep('iso-work-start');
  triggerVibration([150, 80, 150]);
  mountIsoTimerPanelInRow(iso.exIdx, iso.setIdx);
}

function startIsoTimer(exIdx, setIdx) {
  const wk = state.activeWorkout;
  const ex = wk?.exercises?.[exIdx];
  const setObj = ex?.sets?.[setIdx];
  if (!ex || !setObj) return;

  // Se já está rodando nesta mesma série, para e preenche (se já estiver contando) ou cancela (se em preparo)
  if (state.isoTimer.active && state.isoTimer.exIdx === exIdx && state.isoTimer.setIdx === setIdx) {
    const shouldApply = state.isoTimer.phase === 'work';
    stopIsoTimer({ applyResult: shouldApply, markDone: false });
    return;
  }

  if (state.isoTimer.active) {
    stopIsoTimer({ applyResult: false, markDone: false });
  }

  const fallbackSec = ex.trackingType === 'time_seconds' ? setObj.seconds : setObj.reps;
  const target = parseIsoTarget(ex.repsTarget, fallbackSec || 30);

  state.isoTimer.active = true;
  state.isoTimer.exIdx = exIdx;
  state.isoTimer.setIdx = setIdx;
  state.isoTimer.phase = 'prep';
  state.isoTimer.prepEndMs = Date.now() + 5000;
  state.isoTimer.workStartMs = 0;
  state.isoTimer.elapsedSec = 0;
  state.isoTimer.targetMinSec = target.min;
  state.isoTimer.targetMaxSec = target.max;
  state.isoTimer.targetLabel = target.label;
  state.isoTimer.targetHitNotified = false;
  state.isoTimer.lastPrepSecShown = 5;

  playTimerBeep('iso-prep-start');
  triggerVibration(60);
  mountIsoTimerPanelInRow(exIdx, setIdx);

  state.isoTimer.intervalId = setInterval(tickIsoTimer, 100);
}

function tickIsoTimer() {
  const iso = state.isoTimer;
  if (!iso.active) return;

  if (iso.phase === 'prep') {
    const remMs = iso.prepEndMs - Date.now();
    if (remMs <= 0) {
      transitionIsoToWork();
      return;
    }
    const remSec = Math.ceil(remMs / 1000);
    if (remSec !== iso.lastPrepSecShown) {
      iso.lastPrepSecShown = remSec;
      if (remSec <= 3 && remSec >= 1) {
        playTimerBeep('iso-prep-tick');
      }
      const clockEl = document.getElementById('iso-clock-val');
      if (clockEl) clockEl.textContent = `${remSec}s`;
    }
    return;
  }

  if (iso.phase === 'work') {
    const elapsedSec = Math.max(0, Math.floor((Date.now() - iso.workStartMs) / 1000));
    if (elapsedSec !== iso.elapsedSec) {
      iso.elapsedSec = elapsedSec;
      const clockEl = document.getElementById('iso-clock-val');
      if (clockEl) clockEl.textContent = `${elapsedSec}s`;

      if (!iso.targetHitNotified && elapsedSec >= iso.targetMinSec) {
        iso.targetHitNotified = true;
        playTimerBeep('iso-target');
        triggerVibration([150, 80, 150]);
        const panel = document.getElementById('active-iso-panel');
        panel?.classList.add('is-target-hit');
        const phaseLbl = document.getElementById('iso-phase-label');
        if (phaseLbl) phaseLbl.textContent = '🎯 Meta atingida!';
        const playBtn = dom.main.querySelector(`[data-iso-start="${iso.exIdx}-${iso.setIdx}"]`);
        playBtn?.classList.add('is-target-hit');
        showToast(`🎯 Meta de ${iso.targetMinSec}s atingida! Pode continuar segurando.`, 'success');
      }
    }
  }
}

async function stopIsoTimer({ applyResult = false, markDone = false } = {}) {
  const iso = state.isoTimer;
  if (iso.intervalId) {
    clearInterval(iso.intervalId);
    iso.intervalId = null;
  }

  const wasActive = iso.active;
  const exIdx = iso.exIdx;
  const setIdx = iso.setIdx;
  const phase = iso.phase;
  const workStartMs = iso.workStartMs;
  const elapsedSec = iso.elapsedSec;

  iso.active = false;
  iso.exIdx = -1;
  iso.setIdx = -1;
  iso.phase = 'idle';

  dom.main.querySelectorAll('.iso-timer-panel').forEach((el) => el.remove());
  dom.main.querySelectorAll('[data-iso-start]').forEach((btn) => {
    btn.classList.remove('is-running', 'is-target-hit');
    btn.textContent = '▶';
    btn.setAttribute('aria-label', 'Iniciar cronômetro de isometria');
  });

  if (!wasActive || !applyResult || phase !== 'work') return;

  const wk = state.activeWorkout;
  const ex = wk?.exercises?.[exIdx];
  const setObj = ex?.sets?.[setIdx];
  if (!ex || !setObj) return;

  const measuredSec = Math.max(1, elapsedSec || Math.round((Date.now() - workStartMs) / 1000));
  const targetField = ex.trackingType === 'time_seconds' ? 'seconds' : 'reps';
  setObj[targetField] = measuredSec;

  const inputEl = dom.main.querySelector(
    `.set-input[data-field="${targetField}"][data-ex="${exIdx}"][data-set="${setIdx}"]`
  );
  if (inputEl) {
    inputEl.value = String(measuredSec);
  }

  if (markDone) {
    setObj.done = true;
    recomputeWorkoutExercisePRs(ex);
    await storage.saveActiveWorkout(wk);
    syncExerciseSetRowsDOM(exIdx);
    updateGhostRowDOM(exIdx, setIdx);
    startRestTimer(ex.restSec, ex.exerciseName);
    if (setObj.isPR) {
      showToast(`🏆 Novo PR em ${ex.exerciseName}: ${formatSetRecordLabel(setObj, ex.trackingType)}!`, 'pr');
    } else {
      showToast(`Série ${setIdx + 1} concluída (${measuredSec}s)!`, 'success');
    }
  } else {
    if (setObj.done) {
      recomputeWorkoutExercisePRs(ex);
      syncExerciseSetRowsDOM(exIdx);
    }
    updateGhostRowDOM(exIdx, setIdx);
    await storage.saveActiveWorkout(wk);
    showToast(`⏱ ${measuredSec}s registrados na Série ${setIdx + 1}. Toque em ✓ para concluir.`, 'info');
  }
}

// ============================================================================
// CRONÔMETRO DE DESCANSO
// ============================================================================
function startRestTimer(seconds, exerciseName = '') {
  const sec = Math.max(5, Math.round(Number(seconds) || 60));
  stopRestTimer(false);
  state.restTimer.active = true;
  state.restTimer.totalSec = sec;
  state.restTimer.endTimeMs = Date.now() + sec * 1000;
  state.restTimer.exerciseName = exerciseName;

  dom.restExName.textContent = exerciseName;
  dom.restBar.classList.remove('hidden');
  tickRestTimer();
  state.restTimer.intervalId = setInterval(tickRestTimer, 250);
}

function adjustRestTimer(deltaSec) {
  if (!state.restTimer.active) return;
  const now = Date.now();
  const remainingMs = Math.max(0, state.restTimer.endTimeMs - now);
  const nextRemainingMs = Math.max(0, remainingMs + deltaSec * 1000);
  state.restTimer.endTimeMs = now + nextRemainingMs;
  if (nextRemainingMs / 1000 > state.restTimer.totalSec) {
    state.restTimer.totalSec = Math.ceil(nextRemainingMs / 1000);
  }
  tickRestTimer();
}

function stopRestTimer(hide = true) {
  if (state.restTimer.intervalId) {
    clearInterval(state.restTimer.intervalId);
    state.restTimer.intervalId = null;
  }
  state.restTimer.active = false;
  if (hide) dom.restBar.classList.add('hidden');
}

function tickRestTimer() {
  if (!state.restTimer.active) return;
  const remainingMs = state.restTimer.endTimeMs - Date.now();
  if (remainingMs <= 0) {
    dom.restClock.textContent = '00:00';
    dom.restProgress.style.width = '0%';
    stopRestTimer(true);
    playTimerBeep('rest');
    triggerVibration([150, 80, 150]);
    showToast('Descanso concluído! Próxima série 💪', 'success');
    return;
  }
  const remainingSec = Math.ceil(remainingMs / 1000);
  dom.restClock.textContent = formatClock(remainingSec);
  const pct = Math.max(0, Math.min(100, (remainingMs / (state.restTimer.totalSec * 1000)) * 100));
  dom.restProgress.style.width = `${pct.toFixed(1)}%`;
}

// ============================================================================
// CÁLCULO DE FASE, HISTÓRICO, PRs E CONSISTÊNCIA
// ============================================================================
function getPhaseStatus() {
  const startStr = state.settings?.startDate || DEFAULT_START_DATE;
  const start = new Date(`${startStr}T12:00:00`);
  const today = new Date();
  today.setHours(12, 0, 0, 0);

  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((today - start) / MS_PER_DAY);

  if (diffDays < 0) {
    const daysUntil = Math.abs(diffDays);
    const title = daysUntil === 1 ? 'Fase 1 — Começa amanhã' : `Fase 1 — Começa em ${daysUntil} dias`;
    return {
      phase: 1,
      week: 0,
      isFuture: true,
      daysUntil,
      title,
      detail: `Início programado para ${formatBrDate(startStr)} · Full Body 3x/sem (1-2 RIR)`,
      recommendedIds: ['routine-phase1-fullbody']
    };
  }

  // Dias 0..6 = Semana 1, 7..13 = Semana 2, 14..20 = Semana 3, 21..27 = Semana 4, 28+ = Semana 5+
  const week = Math.floor(diffDays / 7) + 1;
  if (week <= 4) {
    return {
      phase: 1,
      week,
      isFuture: false,
      daysUntil: 0,
      title: `Fase 1 — Semana ${week} de 4`,
      detail: `Início em ${formatBrDate(startStr)} · Foco: Full Body 3x/sem (1-2 RIR)`,
      recommendedIds: ['routine-phase1-fullbody']
    };
  }

  return {
    phase: 2,
    week,
    isFuture: false,
    daysUntil: 0,
    title: `Fase 2 — Semana ${week} | Sugestão: Treino A/B`,
    detail: `Início em ${formatBrDate(startStr)} · Alterne Treino A e Treino B (cadência 3-1-1-0)`,
    recommendedIds: ['routine-phase2-a', 'routine-phase2-b']
  };
}

/**
 * Retorna a referência da última sessão registrada para um exercício.
 */
function getLastSessionReference(exerciseId, trackingType, prebuiltIndex = null) {
  const entry = getLastCompletedSetsForExercise(state.sessions, exerciseId, prebuiltIndex);
  if (!entry) return null;
  const { session, doneSets } = entry;

  if (trackingType === 'reps_only') {
    return `Último (${formatBrDate(session.date)}): ${doneSets.map((s) => s.reps).join(', ')} reps`;
  }
  if (trackingType === 'time_seconds') {
    return `Último (${formatBrDate(session.date)}): ${doneSets.map((s) => `${s.seconds}s`).join(', ')}`;
  }
  const allSameWeight = doneSets.every((s) => Number(s.weight) === Number(doneSets[0].weight));
  if (allSameWeight) {
    return `Último (${formatBrDate(session.date)}): ${formatKg(doneSets[0].weight)} kg × ${doneSets.map((s) => s.reps).join(', ')}`;
  }
  return `Último (${formatBrDate(session.date)}): ${doneSets.map((s) => `${formatKg(s.weight)}kg×${s.reps}`).join(' · ')}`;
}

/**
 * Retorna o melhor recorde histórico de um exercício nas sessões salvas.
 */
function getExerciseHistoricalBest(exerciseId, trackingType) {
  let best = null;
  for (const session of state.sessions) {
    const exLog = (session.exercises || []).find((e) => e.exerciseId === exerciseId);
    if (!exLog) continue;
    for (const s of exLog.sets || []) {
      if (!s.done) continue;
      if (trackingType === 'reps_only') {
        const reps = Number(s.reps) || 0;
        if (reps > 0 && (!best || reps > best.reps)) {
          best = { weight: 0, reps, seconds: 0, date: session.date };
        }
      } else if (trackingType === 'time_seconds') {
        const seconds = Number(s.seconds) || 0;
        if (seconds > 0 && (!best || seconds > best.seconds)) {
          best = { weight: 0, reps: 0, seconds, date: session.date };
        }
      } else {
        const weight = Number(s.weight) || 0;
        const reps = Number(s.reps) || 0;
        if (reps <= 0) continue;
        if (!best || weight > best.weight || (weight === best.weight && reps > best.reps)) {
          best = { weight, reps, seconds: 0, date: session.date };
        }
      }
    }
  }
  return best;
}

/**
 * Verifica se uma série supera o melhor registro anterior do exercício.
 * Regras: maior carga com mesmas ou mais reps, nova carga máxima, ou mais reps na mesma carga.
 */
function checkSetIsPR(exerciseId, trackingType, setObj, bestSoFarInWorkout = null) {
  const baseline = bestSoFarInWorkout || getExerciseHistoricalBest(exerciseId, trackingType);
  if (!baseline) return false; // precisa superar um registro anterior

  if (trackingType === 'reps_only') {
    return (Number(setObj.reps) || 0) > baseline.reps;
  }
  if (trackingType === 'time_seconds') {
    return (Number(setObj.seconds) || 0) > baseline.seconds;
  }
  const w = Number(setObj.weight) || 0;
  const r = Number(setObj.reps) || 0;
  if (r <= 0) return false;
  if (w > baseline.weight) return true;
  if (w === baseline.weight && r > baseline.reps) return true;
  return false;
}

function formatSetRecordLabel(record, trackingType) {
  if (!record) return '—';
  if (trackingType === 'reps_only') return `${record.reps} reps`;
  if (trackingType === 'time_seconds') return `${record.seconds}s`;
  return `${formatKg(record.weight)} kg × ${record.reps}`;
}

/**
 * Recalcula quais séries de um exercício ativo são PRs (evita falso positivo ao editar/desmarcar)
 */
function recomputeWorkoutExercisePRs(exItem) {
  const histBest = getExerciseHistoricalBest(exItem.exerciseId, exItem.trackingType);
  if (!histBest) {
    exItem.sets.forEach((s) => { s.isPR = false; });
    return;
  }
  let runningBest = { ...histBest };
  for (const s of exItem.sets) {
    if (!s.done) {
      s.isPR = false;
      continue;
    }
    const isPR = checkSetIsPR(exItem.exerciseId, exItem.trackingType, s, runningBest);
    s.isPR = isPR;
    if (isPR) {
      runningBest = {
        weight: Number(s.weight) || 0,
        reps: Number(s.reps) || 0,
        seconds: Number(s.seconds) || 0
      };
    }
  }
}

function computeAllPersonalRecords() {
  const map = new Map();
  // Percorre do mais antigo para o mais recente
  const ordered = [...state.sessions].reverse();
  for (const session of ordered) {
    for (const exLog of session.exercises || []) {
      const exMeta = state.exerciseMap.get(exLog.exerciseId);
      const tType = exLog.trackingType || exMeta?.trackingType || 'weight_reps';
      for (const s of exLog.sets || []) {
        if (!s.done) continue;
        const curr = map.get(exLog.exerciseId);
        let better = false;
        if (tType === 'reps_only') {
          const reps = Number(s.reps) || 0;
          if (reps > 0 && (!curr || reps > curr.reps)) better = true;
        } else if (tType === 'time_seconds') {
          const sec = Number(s.seconds) || 0;
          if (sec > 0 && (!curr || sec > curr.seconds)) better = true;
        } else {
          const w = Number(s.weight) || 0;
          const r = Number(s.reps) || 0;
          if (r > 0 && (!curr || w > curr.weight || (w === curr.weight && r > curr.reps))) better = true;
        }
        if (better) {
          map.set(exLog.exerciseId, {
            exerciseId: exLog.exerciseId,
            exerciseName: exMeta?.name || exLog.exerciseName || 'Exercício',
            trackingType: tType,
            weight: Number(s.weight) || 0,
            reps: Number(s.reps) || 0,
            seconds: Number(s.seconds) || 0,
            date: session.date
          });
        }
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
}

function getMondayOfWeek(dateObj) {
  const d = new Date(dateObj);
  d.setHours(12, 0, 0, 0);
  const day = d.getDay(); // 0=Dom..6=Sab
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toLocalIsoDate(d);
}

function computeConsistencyStats() {
  const currentWeekKey = getMondayOfWeek(new Date());
  const weeksMap = new Map();

  for (const s of state.sessions) {
    const dt = new Date(`${String(s.date).slice(0, 10)}T12:00:00`);
    const wk = getMondayOfWeek(dt);
    weeksMap.set(wk, (weeksMap.get(wk) || 0) + 1);
  }

  const thisWeekCount = weeksMap.get(currentWeekKey) || 0;

  // Sequência de semanas ativas (>= 1 treino por semana consecutiva)
  let streak = 0;
  const cursor = new Date(`${currentWeekKey}T12:00:00`);
  if (!weeksMap.has(currentWeekKey)) {
    // Se ainda não treinou nesta semana, verifica se manteve a sequência até a semana passada
    cursor.setDate(cursor.getDate() - 7);
  }
  while (weeksMap.has(toLocalIsoDate(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 7);
  }

  return {
    thisWeekCount,
    weeklyGoal: state.settings?.weeklyGoal || 3,
    activeWeeksStreak: streak
  };
}

// ============================================================================
// CONTROLE DE MODAL UNIVERSAL
// ============================================================================
function openModal(title, htmlContent, onClose = null) {
  if (typeof state.onModalCloseCleanup === 'function') {
    const prevCleanup = state.onModalCloseCleanup;
    state.onModalCloseCleanup = null;
    try { prevCleanup(); } catch { /* ignore */ }
  }
  state.onModalCloseCleanup = typeof onClose === 'function' ? onClose : null;
  dom.modalTitle.textContent = title;
  dom.modalBody.innerHTML = htmlContent;
  dom.modalOverlay.classList.remove('hidden');
  document.body.classList.add('modal-open');
}

function closeModal() {
  if (typeof state.onModalCloseCleanup === 'function') {
    const cleanup = state.onModalCloseCleanup;
    state.onModalCloseCleanup = null;
    try { cleanup(); } catch { /* ignore */ }
  }
  dom.modalOverlay.classList.add('hidden');
  dom.modalBody.innerHTML = '';
  document.body.classList.remove('modal-open');
}

dom.btnModalClose.addEventListener('click', closeModal);
dom.modalOverlay.addEventListener('click', (e) => {
  if (e.target === dom.modalOverlay) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !dom.modalOverlay.classList.contains('hidden')) {
    closeModal();
  }
});

// ============================================================================
// MODAIS: SEGURANÇA/KIT, VISUALIZADOR DE ANILHAS, CONFIGURAÇÕES E EXERCÍCIO
// ============================================================================
function openSafetyModal() {
  openModal(
    'Kit Fernweh & Regras da Coluna',
    `
      <div class="alert-box alert-warning">
        <strong>${esc(EQUIPMENT_INFO.spineRulesTitle)}</strong>
        <ul style="margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">
          ${EQUIPMENT_INFO.spineRules.map((r) => `<li>${esc(r)}</li>`).join('')}
        </ul>
      </div>
      <div class="card-subtle">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong>${esc(EQUIPMENT_INFO.kitName)}</strong>
          <span class="badge badge-primary">${EQUIPMENT_INFO.totalPlatesKg} kg em anilhas</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          ${EQUIPMENT_INFO.inventory
            .map(
              (item) => `
            <div style="font-size:0.84rem;border-bottom:1px dashed var(--border);padding-bottom:6px;">
              <strong style="color:var(--text)">${esc(item.label)}</strong>
              <div style="color:var(--text-muted);font-size:0.78rem;">${esc(item.detail)}</div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
      <button type="button" class="btn btn-primary btn-block" id="btn-safety-to-plates">Abrir Visualizador de Anilhas</button>
    `
  );
  document.getElementById('btn-safety-to-plates')?.addEventListener('click', () => {
    openPlateVisualizerModal('single_dumbbell', 8);
  });
}

function openPlateVisualizerModal(initialMode = 'single_dumbbell', initialWeight = 8, onApplyWeight = null) {
  let currentMode = PLATE_MODES[initialMode] ? initialMode : 'single_dumbbell';
  let currentWeight = Number(initialWeight) > 0 ? Number(initialWeight) : PLATE_MODES[currentMode].configs[0].weight;

  function renderModalInner() {
    const res = resolvePlates(currentMode, currentWeight);
    const mode = res.mode;
    const cfg = res.config;

    dom.modalBody.innerHTML = `
      <div class="field">
        <label>Equipamento do Kit Fernweh</label>
        <div class="segmented" style="grid-template-columns:repeat(2,1fr);grid-auto-flow:row;">
          ${Object.values(PLATE_MODES)
            .map(
              (m) => `
            <button type="button" class="segmented-btn ${m.id === currentMode ? 'active' : ''}" data-pmode="${m.id}">
              ${esc(m.label)}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="form-grid-2" style="align-items:end;">
        <div class="field">
          <label for="plate-weight-input">Carga desejada (${esc(mode.unitSuffix)})</label>
          <input id="plate-weight-input" type="number" step="0.5" min="1" max="20" class="input" value="${currentWeight}" />
        </div>
        <div class="field">
          <label>Uso do estoque do kit</label>
          <div class="badge-row" style="min-height:44px;">
            <span class="badge badge-warning">2 kg: ${cfg.used2}/4</span>
            <span class="badge badge-primary">1,5 kg: ${cfg.used15}/4</span>
          </div>
        </div>
      </div>

      <div class="field">
        <label>Cargas válidas neste modo</label>
        <div class="plate-chips">
          ${mode.configs
            .map(
              (c) => `
            <button type="button" class="plate-chip ${Math.abs(c.weight - cfg.weight) < 0.01 && res.exact ? 'active' : ''}" data-pweight="${c.weight}">
              ${formatKg(c.weight)} kg
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      ${
        !res.exact
          ? `
        <div class="alert-box alert-danger">
          <strong>${formatKg(res.requested)} kg não fecha com as anilhas do kit</strong> (4× 1,5 kg e 4× 2 kg).<br/>
          Montagem possível mais próxima:
          ${res.alternatives.map((a) => `<strong>${formatKg(a.weight)} kg</strong> (${esc(a.summary)})`).join(' ou ')}.
        </div>
      `
          : `
        <div class="alert-box alert-success">
          <strong>${formatKg(cfg.weight)} kg (${esc(mode.unitSuffix)}):</strong> ${esc(cfg.summary)}
        </div>
      `
      }

      <div class="plate-stage">
        ${renderPlateVisualizerSvg(currentMode, cfg)}
        <div class="badge-row" style="justify-content:center;margin-top:8px;">
          <span class="badge badge-warning">■ Anilha 2 kg</span>
          <span class="badge badge-primary">■ Anilha 1,5 kg</span>
          <span class="badge badge-danger">■ Trava</span>
        </div>
      </div>

      ${
        onApplyWeight
          ? `<button type="button" class="btn btn-success btn-block" id="btn-apply-plate-weight">Aplicar ${formatKg(cfg.weight)} kg neste exercício</button>`
          : ''
      }
    `;

    dom.modalBody.querySelectorAll('[data-pmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentMode = btn.dataset.pmode;
        renderModalInner();
      });
    });

    dom.modalBody.querySelectorAll('[data-pweight]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentWeight = Number(btn.dataset.pweight);
        renderModalInner();
      });
    });

    const input = document.getElementById('plate-weight-input');
    input?.addEventListener('change', () => {
      const v = Number(input.value);
      if (Number.isFinite(v) && v > 0) {
        currentWeight = v;
        renderModalInner();
      }
    });

    document.getElementById('btn-apply-plate-weight')?.addEventListener('click', () => {
      onApplyWeight(cfg.weight, currentMode);
      closeModal();
    });
  }

  openModal('Visualizador de Anilhas — Kit Fernweh', '');
  renderModalInner();
}

const GOOGLE_G_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>`;

function getUserInitials(name, email) {
  const src = (name || email || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function getSyncBadgeMeta(status) {
  if (status === 'saving') return { cls: 'is-saving', short: '⏳', full: '⏳ Salvando...' };
  if (status === 'offline') return { cls: 'is-offline', short: '📴', full: '📴 Offline' };
  if (status === 'synced') return { cls: 'is-synced', short: '☁️', full: '☁️ Sincronizado' };
  return { cls: '', short: '💾', full: '💾 Local' };
}

function renderAvatarHtml(user, large = false) {
  const initials = esc(getUserInitials(user.displayName, user.email));
  const cls = large ? 'user-avatar user-avatar-lg' : 'user-avatar';
  if (user.photoURL) {
    return `<img src="${esc(user.photoURL)}" alt="" class="${cls}" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=&quot;${cls}&quot;>${initials}</span>'" />`;
  }
  return `<span class="${cls}">${initials}</span>`;
}

async function handleGoogleLoginClick() {
  const res = await storage.signInWithGoogle();
  if (!res.ok) {
    if (res.reason === 'not_configured') {
      showToast('Falta preencher as chaves do Firebase em js/firebase-config.js.', 'info');
    } else if (res.reason !== 'cancelled') {
      showToast(res.message || 'Não foi possível entrar com o Google.', 'error');
    }
    return;
  }
  if (res.method === 'popup') {
    showToast('Login com Google realizado! Sincronizando dados...', 'success');
  }
}

async function handleGoogleSignOutClick() {
  const res = await storage.signOutGoogle();
  if (res.ok) {
    showToast('Você saiu da conta. Modo local ativo.', 'info');
    renderHeaderAuth();
    if (!dom.modalOverlay.classList.contains('hidden') && document.getElementById('settings-form')) {
      openSettingsModal();
    }
  } else {
    showToast(res.message || 'Erro ao sair.', 'error');
  }
}

function renderHeaderAuth() {
  const slot = dom.headerAuthSlot;
  if (!slot) return;
  const user = state.authUser;

  if (!user || !user.isAuthenticated) {
    slot.innerHTML = `
      <button type="button" class="google-auth-btn" id="btn-header-google-login" aria-label="Entrar com Google" title="Entrar com Google">
        ${GOOGLE_G_SVG}
        <span>Entrar<span class="hide-sm"> com Google</span></span>
      </button>
    `;
    document.getElementById('btn-header-google-login')?.addEventListener('click', handleGoogleLoginClick);
    return;
  }

  const sync = getSyncBadgeMeta(state.syncStatus);
  const firstName = (user.displayName || user.email || 'Conta').split(' ')[0];

  slot.innerHTML = `
    <div class="header-user-box">
      <button type="button" class="user-avatar-btn" id="btn-header-account" title="${esc(user.displayName || user.email)} (${esc(sync.full)})">
        ${renderAvatarHtml(user, false)}
        <span class="user-name-label hide-sm">${esc(firstName)}</span>
      </button>
      <span class="sync-pill ${sync.cls}" title="${esc(sync.full)}">
        <span class="hide-md">${esc(sync.full)}</span>
        <span class="show-md-only">${esc(sync.short)}</span>
      </span>
      <button type="button" class="header-signout-btn hide-sm" id="btn-header-signout" title="Sair da conta Google">Sair</button>
    </div>
  `;

  document.getElementById('btn-header-account')?.addEventListener('click', openSettingsModal);
  document.getElementById('btn-header-signout')?.addEventListener('click', handleGoogleSignOutClick);
}

async function openSettingsModal() {
  const user = await storage.getAuthUser();
  state.authUser = user;
  const s = state.settings;
  const cloudConfigured = storage.isCloudConfigured();
  const sync = getSyncBadgeMeta(state.syncStatus);

  const accountSectionHtml = user.isAuthenticated
    ? `
      <div class="card-subtle account-card">
        <div class="account-card-row">
          <div class="account-identity">
            ${renderAvatarHtml(user, true)}
            <div class="account-identity-text">
              <strong>${esc(user.displayName)}</strong>
              <span>${esc(user.email || 'Conta Google conectada')}</span>
            </div>
          </div>
          <span class="sync-pill ${sync.cls}" id="settings-sync-pill">${esc(sync.full)}</span>
        </div>
        <div class="form-grid-2">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-settings-sync-now">↻ Sincronizar agora</button>
          <button type="button" class="btn btn-danger btn-sm" id="btn-settings-signout">Sair</button>
        </div>
      </div>
    `
    : `
      <div class="card-subtle account-card">
        <div class="account-card-row">
          <div>
            <strong style="font-size:0.92rem;">Conta &amp; Sincronização na Nuvem</strong>
            <div style="font-size:0.78rem;color:var(--text-muted);">
              ${cloudConfigured ? 'Entre com Google para sincronizar seus treinos entre celular e desktop.' : 'Modo local ativo (localStorage).'}
            </div>
          </div>
          <span class="badge badge-primary">Local</span>
        </div>
        <button type="button" class="google-auth-btn google-auth-btn-lg" id="btn-settings-google-login">
          ${GOOGLE_G_SVG}
          <span>Entrar com Google</span>
        </button>
        ${
          !cloudConfigured
            ? `<div style="font-size:0.76rem;color:var(--text-muted);line-height:1.4;">Para habilitar a nuvem, preencha <code>js/firebase-config.js</code> com as chaves do seu projeto Firebase.</div>`
            : ''
        }
      </div>
    `;

  openModal(
    'Configurações & Backup',
    `
      ${accountSectionHtml}

      <form id="settings-form" class="form-grid">
        <div class="field">
          <label for="cfg-start-date">Data de início da Fase 1 (padrão: 01/01/2027)</label>
          <div style="display:flex;gap:8px;">
            <input type="date" id="cfg-start-date" class="input" value="${esc(s.startDate)}" required />
            <button type="button" class="btn btn-secondary btn-sm" id="btn-set-jan1">01/01/27</button>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-set-today">Hoje</button>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="cfg-weekly-goal">Meta semanal (treinos)</label>
            <input type="number" id="cfg-weekly-goal" class="input" min="1" max="7" value="${s.weeklyGoal || 3}" />
          </div>
          <div class="field">
            <label for="cfg-weight-goal">Meta de peso (kg)</label>
            <input type="number" id="cfg-weight-goal" class="input" step="0.1" min="30" max="250" placeholder="Ex.: 80.0" value="${s.weightGoalKg ?? ''}" />
          </div>
        </div>

        <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--bg-input);border-radius:11px;border:1px solid var(--border);cursor:pointer;">
          <input type="checkbox" id="cfg-wake-lock" ${s.keepScreenAwake ? 'checked' : ''} style="width:18px;height:18px;" />
          <span style="font-size:0.86rem;"><strong>Tela sempre acesa</strong> durante o treino (Screen Wake Lock)</span>
        </label>

        <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--bg-input);border-radius:11px;border:1px solid var(--border);cursor:pointer;">
          <input type="checkbox" id="cfg-timer-sound" ${s.timerSound ? 'checked' : ''} style="width:18px;height:18px;" />
          <span style="font-size:0.86rem;"><strong>Bip sonoro</strong> ao finalizar o cronômetro de descanso</span>
        </label>

        <button type="submit" class="btn btn-primary btn-block">Salvar Configurações</button>
      </form>

      <div class="card-subtle" style="display:flex;flex-direction:column;gap:10px;">
        <strong style="font-size:0.9rem;">Backup de Dados (JSON)</strong>
        <p style="margin:0;font-size:0.8rem;color:var(--text-muted);">Exporte todos os seus treinos, biblioteca, vídeos salvos, relatórios, peso e medidas corporais ou importe um backup anterior.</p>
        <div class="form-grid-2">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-export-backup">Exportar Backup (JSON)</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-import-backup">Importar Backup (JSON)</button>
        </div>
      </div>
    `
  );

  document.getElementById('btn-settings-google-login')?.addEventListener('click', handleGoogleLoginClick);
  document.getElementById('btn-settings-signout')?.addEventListener('click', handleGoogleSignOutClick);
  document.getElementById('btn-settings-sync-now')?.addEventListener('click', async () => {
    showToast('Sincronizando com o Firestore...', 'info');
    await storage.syncNow();
  });

  document.getElementById('btn-set-jan1')?.addEventListener('click', () => {
    document.getElementById('cfg-start-date').value = DEFAULT_START_DATE;
  });
  document.getElementById('btn-set-today')?.addEventListener('click', () => {
    document.getElementById('cfg-start-date').value = toLocalIsoDate(new Date());
  });

  document.getElementById('settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const startDate = document.getElementById('cfg-start-date').value || DEFAULT_START_DATE;
    const weeklyGoal = Math.max(1, Math.min(7, Number(document.getElementById('cfg-weekly-goal').value) || 3));
    const wgRaw = document.getElementById('cfg-weight-goal').value;
    const weightGoalKg = wgRaw ? Number(wgRaw) : null;
    const keepScreenAwake = document.getElementById('cfg-wake-lock').checked;
    const timerSound = document.getElementById('cfg-timer-sound').checked;

    state.settings = await storage.saveSettings({
      startDate,
      weeklyGoal,
      weightGoalKg,
      keepScreenAwake,
      timerSound
    });

    if (state.activeWorkout) {
      if (keepScreenAwake) await requestWakeLock();
      else await releaseWakeLock();
    }

    showToast('Configurações salvas!', 'success');
    closeModal();
    renderApp();
  });

  document.getElementById('btn-export-backup')?.addEventListener('click', async () => {
    const payload = await storage.exportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fernwehtrack-backup-${toLocalIsoDate(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exportado!', 'success');
  });

  document.getElementById('btn-import-backup')?.addEventListener('click', () => {
    dom.hiddenImportFile.value = '';
    dom.hiddenImportFile.click();
  });
}

dom.hiddenImportFile.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const summary = await storage.importBackup(parsed);
    await loadAllData();
    closeModal();
    renderApp();
    const bmNote = summary.bodyMeasurementsCount ? `, ${summary.bodyMeasurementsCount} medidas` : '';
    showToast(
      `Backup importado: ${summary.routinesCount} rotinas, ${summary.sessionsCount} sessões, ${summary.weightsCount} pesagens${bmNote}.`,
      'success'
    );
  } catch (err) {
    showToast(err.message || 'Erro ao importar arquivo JSON.', 'error');
  }
});

function openExerciseDetailModal(exerciseId, tipOverride = '') {
  const ex = state.exerciseMap.get(exerciseId);
  if (!ex) return;

  function renderDetail() {
    const current = state.exerciseMap.get(exerciseId);
    const ytId = extractYouTubeId(current.videoUrl);
    const trackingLabel =
      current.trackingType === 'reps_only'
        ? 'Apenas Reps'
        : current.trackingType === 'time_seconds'
        ? 'Tempo (segundos)'
        : 'Peso + Reps';

    dom.modalBody.innerHTML = `
      <div class="badge-row">
        <span class="badge badge-primary">${esc(current.muscle)}</span>
        <span class="badge">${esc(current.equipment)}</span>
        <span class="badge">${trackingLabel}</span>
        ${current.lumbarFriendly ? '<span class="badge badge-success">🛡 Amigável para lombar</span>' : ''}
      </div>

      <div class="tip-box">
        <strong style="display:block;margin-bottom:4px;color:var(--text);">Dicas práticas de execução</strong>
        ${esc(tipOverride || current.tips || 'Mantenha coluna neutra e controle a descida.')}
      </div>

      ${
        current.plateMode && current.plateMode !== 'none'
          ? `
        <button type="button" class="btn btn-secondary btn-sm" id="btn-ex-modal-plates">
          Ver montagem de anilhas (${formatKg(current.defaultLoad || 6)} kg)
        </button>
      `
          : ''
      }

      <div class="card-subtle" style="display:flex;flex-direction:column;gap:10px;">
        <strong style="font-size:0.9rem;">Vídeo de Execução</strong>
        <a href="${esc(getYouTubeSearchUrl(current.name))}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-block">
          🔍 Buscar vídeo no YouTube
        </a>

        <div class="field">
          <label for="ex-video-url">Salvar link do vídeo (YouTube / Shorts)</label>
          <div style="display:flex;gap:8px;">
            <input type="url" id="ex-video-url" class="input" placeholder="Cole https://youtube.com/watch?v=... ou /shorts/..." value="${esc(current.videoUrl || '')}" />
            <button type="button" class="btn btn-primary btn-sm" id="btn-save-ex-video">Salvar</button>
          </div>
          <div id="ex-video-error" style="font-size:0.78rem;color:#fca5a5;"></div>
        </div>

        ${
          ytId
            ? `
          <div class="video-embed-wrap">
            <iframe
              src="https://www.youtube-nocookie.com/embed/${esc(ytId)}"
              title="Vídeo de execução — ${esc(current.name)}"
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
            ></iframe>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-clear-ex-video">Remover vídeo salvo</button>
        `
            : `<p style="margin:0;font-size:0.78rem;color:var(--text-dim);">Cole um link válido do YouTube ou YouTube Shorts acima para assistir embutido aqui.</p>`
        }
      </div>

      ${
        current.isCustom
          ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-custom-ex">Excluir exercício personalizado</button>`
          : ''
      }
    `;

    document.getElementById('btn-ex-modal-plates')?.addEventListener('click', () => {
      openPlateVisualizerModal(current.plateMode, current.defaultLoad || 6);
    });

    document.getElementById('btn-save-ex-video')?.addEventListener('click', async () => {
      const rawUrl = document.getElementById('ex-video-url').value.trim();
      const errEl = document.getElementById('ex-video-error');
      if (rawUrl && !extractYouTubeId(rawUrl)) {
        errEl.textContent = 'URL inválida. Use um link youtube.com/watch, youtu.be ou youtube.com/shorts.';
        return;
      }
      await storage.updateExerciseVideo(exerciseId, rawUrl);
      state.exercises = await storage.getExercises();
      rebuildExerciseMap();
      showToast(rawUrl ? 'Link do vídeo salvo!' : 'Vídeo removido.', 'success');
      renderDetail();
      if (state.tab === 'builder') renderApp();
    });

    document.getElementById('btn-clear-ex-video')?.addEventListener('click', async () => {
      await storage.updateExerciseVideo(exerciseId, '');
      state.exercises = await storage.getExercises();
      rebuildExerciseMap();
      showToast('Vídeo removido.', 'info');
      renderDetail();
      if (state.tab === 'builder') renderApp();
    });

    document.getElementById('btn-delete-custom-ex')?.addEventListener('click', async () => {
      if (!confirm(`Excluir "${current.name}" da biblioteca?`)) return;
      await storage.deleteExercise(exerciseId);
      state.exercises = await storage.getExercises();
      rebuildExerciseMap();
      closeModal();
      showToast('Exercício excluído.', 'info');
      renderApp();
    });
  }

  openModal(ex.name, '');
  renderDetail();
}

function openNewExerciseModal() {
  openModal(
    'Novo Exercício na Biblioteca',
    `
      <form id="new-ex-form" class="form-grid">
        <div class="field">
          <label for="nex-name">Nome do exercício *</label>
          <input id="nex-name" class="input" required placeholder="Ex.: Remada Unilateral no Banco" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="nex-muscle">Grupo muscular</label>
            <select id="nex-muscle" class="select">
              ${MUSCLE_GROUPS.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="nex-equipment">Equipamento</label>
            <select id="nex-equipment" class="select">
              ${EQUIPMENT_TYPES.map((eq) => `<option value="${esc(eq)}">${esc(eq)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="nex-tracking">Tipo de registro</label>
            <select id="nex-tracking" class="select">
              <option value="weight_reps">Peso + Reps</option>
              <option value="reps_only">Apenas Reps</option>
              <option value="time_seconds">Tempo em segundos</option>
            </select>
          </div>
          <div class="field">
            <label for="nex-plate-mode">Modo de anilhas</label>
            <select id="nex-plate-mode" class="select">
              <option value="single_dumbbell">1 Halter</option>
              <option value="double_dumbbell">2 Halteres simultâneos</option>
              <option value="short_bar">Barra curta</option>
              <option value="kettlebell">Kettlebell</option>
              <option value="none">Sem anilhas</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label for="nex-load">Carga inicial padrão (kg)</label>
          <input id="nex-load" type="number" step="0.5" min="0" max="20" class="input" value="6" />
        </div>
        <label style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--bg-input);border-radius:11px;border:1px solid var(--border);cursor:pointer;">
          <input type="checkbox" id="nex-lumbar" checked style="width:18px;height:18px;" />
          <span style="font-size:0.86rem;"><strong>Amigável para lombar</strong> (estável / apoiado / sem carga axial pesada)</span>
        </label>
        <div class="field">
          <label for="nex-tips">Dicas práticas de execução</label>
          <textarea id="nex-tips" class="textarea" placeholder="Postura, apoios, cadência..."></textarea>
        </div>
        <div class="field">
          <label for="nex-video">Link de vídeo opcional (YouTube / Shorts)</label>
          <input id="nex-video" type="url" class="input" placeholder="https://youtube.com/watch?v=..." />
        </div>
        <button type="submit" class="btn btn-primary btn-block">Salvar Exercício</button>
      </form>
    `
  );

  // Sincroniza modo de anilhas conforme equipamento selecionado
  document.getElementById('nex-equipment')?.addEventListener('change', (e) => {
    const eq = e.target.value;
    const pm = document.getElementById('nex-plate-mode');
    const tr = document.getElementById('nex-tracking');
    if (eq === '1 Halter') pm.value = 'single_dumbbell';
    else if (eq === '2 Halteres') pm.value = 'double_dumbbell';
    else if (eq === 'Barra curta') pm.value = 'short_bar';
    else if (eq === 'Kettlebell') pm.value = 'kettlebell';
    else {
      pm.value = 'none';
      if (eq === 'Suporte de flexões') tr.value = 'reps_only';
    }
  });

  document.getElementById('new-ex-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const videoUrl = document.getElementById('nex-video').value.trim();
    if (videoUrl && !extractYouTubeId(videoUrl)) {
      showToast('Link do YouTube inválido. Deixe em branco ou cole uma URL válida.', 'error');
      return;
    }
    await storage.saveExercise({
      name: document.getElementById('nex-name').value.trim(),
      muscle: document.getElementById('nex-muscle').value,
      equipment: document.getElementById('nex-equipment').value,
      trackingType: document.getElementById('nex-tracking').value,
      plateMode: document.getElementById('nex-plate-mode').value,
      defaultLoad: Number(document.getElementById('nex-load').value) || 0,
      lumbarFriendly: document.getElementById('nex-lumbar').checked,
      tips: document.getElementById('nex-tips').value.trim() || 'Execute com controle e coluna neutra.',
      videoUrl,
      isCustom: true
    });
    state.exercises = await storage.getExercises();
    rebuildExerciseMap();
    closeModal();
    showToast('Exercício adicionado à biblioteca!', 'success');
    renderApp();
  });
}

// ============================================================================
// ABA 1: TREINAR (PAINEL DA FASE + PLANOS + EXECUÇÃO ATIVA)
// ============================================================================
async function startWorkout(routineId) {
  const routine = state.routines.find((r) => r.id === routineId);
  if (!routine) return;

  const workoutItems = routine.items.map((item) => {
    const ex = state.exerciseMap.get(item.exerciseId);
    let trackingType = item.trackingType || ex?.trackingType || 'weight_reps';
    const plateMode = item.plateMode ?? ex?.plateMode ?? 'none';

    const detectedIso = isIsometricExercise({
      exerciseName: ex?.name,
      repsTarget: item.repsTarget,
      trackingType,
      isIsometric: ex?.isIsometric
    });
    if (detectedIso && trackingType !== 'time_seconds' && Number(item.load ?? ex?.defaultLoad ?? 0) === 0) {
      trackingType = 'time_seconds';
    }

    // Pré-carrega carga/reps da última sessão por série (com fallback na última série feita ou padrão)
    const defaultLoad = Number(item.load ?? ex?.defaultLoad ?? 0);
    const defaultReps = 12;
    const defaultSeconds = parseIsoTarget(item.repsTarget, 30).min;
    const prevEntry = getLastCompletedSetsForExercise(state.sessions, item.exerciseId);
    const prevDoneSets = prevEntry?.doneSets || [];

    const numSets = Math.max(1, Number(item.sets) || 3);
    const sets = Array.from({ length: numSets }, (_, setIdx) => {
      const refSet = prevDoneSets[setIdx] || prevDoneSets[prevDoneSets.length - 1] || null;
      const w = trackingType === 'weight_reps' ? (Number(refSet?.weight) || defaultLoad) : 0;
      const r = trackingType === 'time_seconds' ? 0 : (Number(refSet?.reps) || defaultReps);
      const sec = trackingType === 'time_seconds' ? (Number(refSet?.seconds) || defaultSeconds) : 0;
      return {
        weight: w,
        reps: r,
        seconds: sec,
        done: false,
        isPR: false
      };
    });

    return {
      exerciseId: item.exerciseId,
      exerciseName: ex?.name || 'Exercício',
      muscle: ex?.muscle || '',
      equipment: ex?.equipment || '',
      trackingType,
      plateMode,
      repsTarget: item.repsTarget || '10-15',
      cadence: item.cadence || '',
      rir: item.rir || '',
      restSec: Number(item.restSec) || 75,
      loadNote: item.loadNote || '',
      tip: item.tipOverride || ex?.tips || '',
      sets
    };
  });

  state.activeWorkout = {
    routineId: routine.id,
    routineName: routine.name,
    preAssemblyNote: routine.preAssemblyNote || '',
    startedAt: Date.now(),
    exercises: workoutItems
  };

  await storage.saveActiveWorkout(state.activeWorkout);
  await requestWakeLock();
  startElapsedClockLoop();
  state.tab = 'train';
  renderApp();
  showToast(`Treino iniciado: ${routine.name}`, 'success');
}

function startElapsedClockLoop() {
  if (state.elapsedIntervalId) clearInterval(state.elapsedIntervalId);
  if (!state.activeWorkout) return;
  state.elapsedIntervalId = setInterval(() => {
    const el = document.getElementById('active-elapsed-clock');
    if (el && state.activeWorkout) {
      const elapsedSec = Math.floor((Date.now() - state.activeWorkout.startedAt) / 1000);
      el.textContent = formatClock(elapsedSec);
    }
  }, 1000);
}

function renderXpCompactCardHtml(gam) {
  const streakCount = gam.streak.currentStreak;
  const streakPillClass = streakCount > 0 ? 'is-active' : '';
  const weeklyText = gam.streak.isCurrentWeekSecured
    ? `✓ Chama garantida nesta semana! (+${XP_RULES.WEEKLY_GOAL_BONUS} XP · ${gam.currentWeekWorkouts}/${gam.weeklyBonusTarget})`
    : `${gam.streak.statusText} (${gam.currentWeekWorkouts}/${gam.weeklyBonusTarget})`;

  return `
    <section class="card xp-card" aria-label="Nível, XP e Streak Semanal">
      <div class="xp-card-top">
        <div class="xp-level-identity">
          <div class="xp-level-badge">
            <small>Nv.</small>
            <strong>${gam.level}</strong>
          </div>
          <div>
            <h3 class="xp-rank-title">
              <span>${gam.rankIcon} ${esc(gam.rank)}</span>
              <span class="badge badge-purple">${gam.totalXp.toLocaleString('pt-BR')} XP</span>
              <span class="streak-compact-pill ${streakPillClass}" title="Streak semanal (recorde: ${gam.streak.bestStreak} sem.)">🔥 ${streakCount} sem</span>
            </h3>
            <div class="xp-total-sub">Faltam <strong>${gam.xpRemainingForNext} XP</strong> para o Nível ${gam.level + 1}</div>
          </div>
        </div>
        <span class="xp-weekly-pill ${gam.weeklyBonusAchievedThisWeek ? 'is-complete' : ''}">
          ${esc(weeklyText)}
        </span>
      </div>
      <div class="xp-progress-track" role="progressbar" aria-valuenow="${gam.progressPct}" aria-valuemin="0" aria-valuemax="100">
        <div class="xp-progress-fill" style="width:${gam.progressPct}%"></div>
      </div>
      <div class="xp-progress-meta">
        <span>Progresso do nível: <strong>${gam.xpIntoLevel} / ${gam.xpNeededForNext} XP</strong></span>
        <span>${gam.progressPct}%</span>
      </div>
    </section>
  `;
}

function renderCeilingTipsPanelHtml(ceiling) {
  if (!ceiling || !ceiling.reached) return '';
  return `
    <div class="ceiling-tips-panel">
      <div class="ceiling-tips-summary">${esc(ceiling.summary)}</div>
      <ol class="ceiling-tips-list">
        ${ceiling.tips
          .map(
            (t) => `
          <li>
            <strong>${esc(t.title)}:</strong> ${esc(t.detail)}
          </li>
        `
          )
          .join('')}
      </ol>
    </div>
  `;
}

function renderTrainTab() {
  if (state.activeWorkout) {
    renderActiveWorkoutView();
    return;
  }

  const phase = getPhaseStatus();
  const stats = computeConsistencyStats();
  const gam = computeGamification(state.sessions, state.weights);
  const lastSessionIndex = buildLastExerciseSessionIndex(state.sessions);

  dom.main.innerHTML = `
    <div class="section-stack">
      <!-- Card do Contador Automático de Fase -->
      <section class="card phase-card">
        <div>
          <span class="phase-kicker">Contador Automático de Fase</span>
          <h2 class="phase-title">${esc(phase.title)}</h2>
          <div class="phase-meta">${esc(phase.detail)}</div>
          <div class="badge-row" style="margin-top:8px;">
            <span class="badge badge-success">Semana atual: ${stats.thisWeekCount}/${stats.weeklyGoal} treinos</span>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-phase-edit-date">Alterar início</button>
      </section>

      <!-- Card Compacto de Nível & XP -->
      ${renderXpCompactCardHtml(gam)}

      <div class="section-header">
        <div>
          <h2>Planos de Treino</h2>
          <p class="section-sub">Toque para iniciar com cronômetro, anilhas do kit e detecção de PRs.</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-goto-builder">+ Criar treino</button>
      </div>

      <section class="routines-grid">
        ${state.routines
          .map((routine) => {
            const isRec = phase.recommendedIds.includes(routine.id);
            const totalSets = routine.items.reduce((acc, it) => acc + (Number(it.sets) || 0), 0);
            return `
              <article class="card routine-card ${isRec ? 'is-recommended' : ''}">
                <div class="badge-row">
                  <span class="badge ${isRec ? 'badge-success' : 'badge-primary'}">${esc(routine.phaseTag || 'Personalizado')}</span>
                  ${isRec ? '<span class="badge badge-success">★ Sugerido agora</span>' : ''}
                  <span class="badge">${routine.items.length} ex · ${totalSets} séries</span>
                </div>
                <div>
                  <h3 class="routine-title">${esc(routine.name)}</h3>
                  <div class="section-sub">${esc(routine.subtitle || '')}</div>
                </div>
                ${routine.preAssemblyNote ? `<p class="routine-note">${esc(routine.preAssemblyNote)}</p>` : ''}
                <ul class="routine-preview-list">
                  ${routine.items
                    .map((it, itemIdx) => {
                      const ex = state.exerciseMap.get(it.exerciseId);
                      const ceiling = evaluateKitCeiling({
                        exerciseId: it.exerciseId,
                        exerciseName: ex?.name || '',
                        muscle: ex?.muscle || '',
                        trackingType: it.trackingType || ex?.trackingType || 'weight_reps',
                        plateMode: it.plateMode ?? ex?.plateMode ?? 'none',
                        repsTarget: it.repsTarget || '',
                        sessions: state.sessions,
                        lastSessionIndex
                      });
                      const tipKey = `preview-${routine.id}-${itemIdx}`;
                      const isExpanded = ceiling.reached && state.expandedCeilingTips.has(tipKey);
                      return `
                        <li class="${ceiling.reached ? 'has-ceiling-tip' : ''}">
                          <div class="routine-preview-row">
                            <span class="routine-preview-name">${esc(ex?.name || 'Exercício')}</span>
                            <span class="routine-preview-meta">${it.sets}× ${esc(it.repsTarget || '')}</span>
                          </div>
                          ${
                            ceiling.reached
                              ? `
                            <button type="button" class="ceiling-tag-btn is-compact" data-toggle-ceiling="${esc(tipKey)}" aria-expanded="${isExpanded}">
                              <span>⚡ Teto atingido — Dica de progressão</span>
                              <span class="ceiling-chevron">${isExpanded ? '▴' : '▾'}</span>
                            </button>
                            <div class="ceiling-tips-slot ${isExpanded ? '' : 'hidden'}" data-ceiling-slot="${esc(tipKey)}">
                              ${renderCeilingTipsPanelHtml(ceiling)}
                            </div>
                          `
                              : ''
                          }
                        </li>
                      `;
                    })
                    .join('')}
                </ul>
                <div class="routine-actions">
                  <button type="button" class="btn btn-primary" style="flex:1;" data-start-routine="${esc(routine.id)}">
                    ▶ Iniciar Treino
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" data-edit-routine-direct="${esc(routine.id)}">
                    Editar
                  </button>
                </div>
              </article>
            `;
          })
          .join('')}
      </section>
    </div>
  `;

  document.getElementById('btn-phase-edit-date')?.addEventListener('click', openSettingsModal);
  document.getElementById('btn-goto-builder')?.addEventListener('click', () => {
    state.tab = 'builder';
    state.builderSubTab = 'routines';
    startNewRoutineEditor();
  });

  dom.main.querySelectorAll('[data-toggle-ceiling]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.toggleCeiling;
      const slot = dom.main.querySelector(`[data-ceiling-slot="${CSS.escape(key)}"]`);
      const expanded = !state.expandedCeilingTips.has(key);
      if (expanded) state.expandedCeilingTips.add(key);
      else state.expandedCeilingTips.delete(key);
      btn.setAttribute('aria-expanded', String(expanded));
      const chev = btn.querySelector('.ceiling-chevron');
      if (chev) chev.textContent = expanded ? '▴' : '▾';
      slot?.classList.toggle('hidden', !expanded);
    });
  });

  dom.main.querySelectorAll('[data-start-routine]').forEach((btn) => {
    btn.addEventListener('click', () => startWorkout(btn.dataset.startRoutine));
  });
  dom.main.querySelectorAll('[data-edit-routine-direct]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = 'builder';
      state.builderSubTab = 'routines';
      openRoutineEditor(btn.dataset.editRoutineDirect);
    });
  });
}

function renderWarmupBarHtml(wk) {
  const isWarmedUp = Boolean(wk && state.warmedUpSessionStartedAt === wk.startedAt);
  if (isWarmedUp) {
    return `
      <div class="warmup-bar is-warmed" id="active-warmup-bar">
        <div class="warmup-bar-left">
          <span class="badge badge-success warmup-done-badge">Aquecido ✓</span>
          <span class="warmup-bar-sub">Mobilidade e core ativados</span>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-open-warmup">Repetir (3 min)</button>
      </div>
    `;
  }
  return `
    <div class="warmup-bar" id="active-warmup-bar">
      <button type="button" class="warmup-trigger-btn" id="btn-open-warmup">
        <span class="warmup-trigger-title">🔥 Aquecimento Express (3 min)</span>
        <span class="warmup-trigger-meta">Opcional · Coluna segura ▸</span>
      </button>
    </div>
  `;
}

function stopWarmupTimer() {
  const wt = state.warmupTimer;
  if (wt.intervalId) {
    clearInterval(wt.intervalId);
    wt.intervalId = null;
  }
  wt.active = false;
  wt.paused = false;
}

function refreshActiveWarmupBarDOM() {
  const bar = document.getElementById('active-warmup-bar');
  if (!bar || !state.activeWorkout) return;
  bar.outerHTML = renderWarmupBarHtml(state.activeWorkout);
  document.getElementById('btn-open-warmup')?.addEventListener('click', openWarmupExpressModal);
}

function openWarmupExpressModal() {
  stopWarmupTimer();
  const wt = state.warmupTimer;
  wt.active = true;
  wt.paused = false;
  wt.stageIdx = 0;
  wt.stageElapsedMs = 0;
  wt.lastTickMs = Date.now();
  wt.halfwayNotified = false;

  function getTotalElapsedSec() {
    let prior = 0;
    for (let i = 0; i < wt.stageIdx; i++) {
      prior += WARMUP_EXPRESS_STAGES[i].durationSec;
    }
    const currDur = WARMUP_EXPRESS_STAGES[wt.stageIdx]?.durationSec || 0;
    return Math.min(WARMUP_TOTAL_SECONDS, prior + Math.min(currDur, wt.stageElapsedMs / 1000));
  }

  function finishWarmupFlow() {
    stopWarmupTimer();
    playTimerBeep('warmup-done');
    triggerVibration([120, 60, 120, 60, 180]);
    if (state.activeWorkout) {
      state.warmedUpSessionStartedAt = state.activeWorkout.startedAt;
      refreshActiveWarmupBarDOM();
    }
    dom.modalBody.innerHTML = `
      <div class="warmup-complete-box">
        <div class="warmup-complete-icon" aria-hidden="true">🔥</div>
        <h3>Aquecido ✓</h3>
        <p>Ombros, coluna, quadril e core ativados com segurança. Bom treino!</p>
        <button type="button" class="btn btn-success btn-block" id="btn-warmup-start-training">Ir para o treino 💪</button>
      </div>
    `;
    document.getElementById('btn-warmup-start-training')?.addEventListener('click', closeModal);
  }

  function advanceWarmupStage(fromSkip = false) {
    if (wt.stageIdx + 1 >= WARMUP_EXPRESS_STAGES.length) {
      finishWarmupFlow();
      return;
    }
    wt.stageIdx += 1;
    wt.stageElapsedMs = 0;
    wt.lastTickMs = Date.now();
    wt.halfwayNotified = false;
    if (!fromSkip) {
      playTimerBeep('warmup-step');
      triggerVibration([110, 60, 110]);
    }
    renderWarmupModalBody();
  }

  function renderWarmupModalBody() {
    const stage = WARMUP_EXPRESS_STAGES[wt.stageIdx];
    if (!stage) {
      finishWarmupFlow();
      return;
    }

    const stageElapsedSec = Math.min(stage.durationSec, wt.stageElapsedMs / 1000);
    const stageRemainingSec = Math.max(0, Math.ceil(stage.durationSec - stageElapsedSec));
    const stagePct = Math.min(100, Math.round((stageElapsedSec / stage.durationSec) * 100));
    const totalElapsed = getTotalElapsedSec();
    const totalRemainingSec = Math.max(0, Math.ceil(WARMUP_TOTAL_SECONDS - totalElapsed));
    const totalPct = Math.min(100, Math.round((totalElapsed / WARMUP_TOTAL_SECONDS) * 100));
    const showHalfway = Boolean(stage.halfwayCue && stageElapsedSec >= stage.durationSec / 2);

    dom.modalBody.innerHTML = `
      <div class="warmup-modal-stack">
        <div class="warmup-overall-head">
          <span class="badge badge-warning">Bloco ${wt.stageIdx + 1} de ${WARMUP_EXPRESS_STAGES.length} · ${esc(stage.rangeLabel)}</span>
          <span class="warmup-total-rem" id="warmup-total-rem">Total restante: ${formatClock(totalRemainingSec)}</span>
        </div>

        <div class="progress-track">
          <div class="progress-fill warmup-progress-fill" id="warmup-total-bar" style="width:${totalPct}%"></div>
        </div>

        <div class="warmup-stage-card">
          <div class="warmup-stage-top">
            <span class="warmup-stage-icon" aria-hidden="true">${stage.icon}</span>
            <div class="warmup-stage-heading">
              <h3>${esc(stage.title)}</h3>
              <span class="warmup-stage-status" id="warmup-status-label">${wt.paused ? '⏸ Pausado' : 'Em andamento · Coluna segura'}</span>
            </div>
            <strong class="warmup-clock" id="warmup-stage-clock">${formatClock(stageRemainingSec)}</strong>
          </div>

          <p class="warmup-instruction">${esc(stage.instruction)}</p>

          <div class="warmup-halfway-cue ${showHalfway ? '' : 'hidden'}" id="warmup-halfway-cue">
            ↻ ${esc(stage.halfwayCue || '')}
          </div>

          <div class="warmup-stage-track">
            <div class="warmup-stage-fill" id="warmup-stage-bar" style="width:${stagePct}%"></div>
          </div>
        </div>

        <div class="warmup-controls">
          <button type="button" class="btn btn-primary" id="btn-warmup-toggle-pause">${wt.paused ? '▶ Retomar' : '⏸ Pausar'}</button>
          <button type="button" class="btn btn-secondary" id="btn-warmup-skip">Pular etapa ⏭</button>
          <button type="button" class="btn btn-ghost" id="btn-warmup-close">Fechar</button>
        </div>

        <ol class="warmup-timeline">
          ${WARMUP_EXPRESS_STAGES.map((st, idx) => {
            const cls = idx < wt.stageIdx ? 'is-done' : idx === wt.stageIdx ? 'is-current' : '';
            const marker = idx < wt.stageIdx ? '✓' : idx === wt.stageIdx ? '▶' : String(idx + 1);
            return `
              <li class="${cls}">
                <span class="warmup-tl-marker">${marker}</span>
                <div class="warmup-tl-body">
                  <strong>${esc(st.title)}</strong>
                  <span>${esc(st.rangeLabel)} (${st.durationSec}s)</span>
                </div>
              </li>
            `;
          }).join('')}
        </ol>
      </div>
    `;

    document.getElementById('btn-warmup-toggle-pause')?.addEventListener('click', () => {
      wt.paused = !wt.paused;
      wt.lastTickMs = Date.now();
      const pauseBtn = document.getElementById('btn-warmup-toggle-pause');
      if (pauseBtn) pauseBtn.textContent = wt.paused ? '▶ Retomar' : '⏸ Pausar';
      const statusEl = document.getElementById('warmup-status-label');
      if (statusEl) statusEl.textContent = wt.paused ? '⏸ Pausado' : 'Em andamento · Coluna segura';
    });

    document.getElementById('btn-warmup-skip')?.addEventListener('click', () => {
      advanceWarmupStage(true);
    });

    document.getElementById('btn-warmup-close')?.addEventListener('click', closeModal);
  }

  function tickWarmup() {
    if (!wt.active || wt.paused) return;
    const now = Date.now();
    const dt = Math.max(0, now - wt.lastTickMs);
    wt.lastTickMs = now;
    wt.stageElapsedMs += dt;

    const stage = WARMUP_EXPRESS_STAGES[wt.stageIdx];
    if (!stage) {
      finishWarmupFlow();
      return;
    }

    const stageDurMs = stage.durationSec * 1000;
    if (wt.stageElapsedMs >= stageDurMs) {
      advanceWarmupStage(false);
      return;
    }

    const stageElapsedSec = wt.stageElapsedMs / 1000;
    const stageRemainingSec = Math.max(0, Math.ceil(stage.durationSec - stageElapsedSec));
    const stagePct = Math.min(100, Math.round((stageElapsedSec / stage.durationSec) * 100));
    const totalElapsed = getTotalElapsedSec();
    const totalRemainingSec = Math.max(0, Math.ceil(WARMUP_TOTAL_SECONDS - totalElapsed));
    const totalPct = Math.min(100, Math.round((totalElapsed / WARMUP_TOTAL_SECONDS) * 100));

    const clockEl = document.getElementById('warmup-stage-clock');
    if (clockEl) clockEl.textContent = formatClock(stageRemainingSec);
    const totalRemEl = document.getElementById('warmup-total-rem');
    if (totalRemEl) totalRemEl.textContent = `Total restante: ${formatClock(totalRemainingSec)}`;
    const totalBarEl = document.getElementById('warmup-total-bar');
    if (totalBarEl) totalBarEl.style.width = `${totalPct}%`;
    const stageBarEl = document.getElementById('warmup-stage-bar');
    if (stageBarEl) stageBarEl.style.width = `${stagePct}%`;

    if (stage.halfwayCue && !wt.halfwayNotified && stageElapsedSec >= stage.durationSec / 2) {
      wt.halfwayNotified = true;
      playTimerBeep('iso-prep-tick');
      triggerVibration(60);
      document.getElementById('warmup-halfway-cue')?.classList.remove('hidden');
    }
  }

  openModal('🔥 Aquecimento Express (3 min)', '', stopWarmupTimer);
  playTimerBeep('iso-prep-start');
  triggerVibration(50);
  renderWarmupModalBody();
  wt.intervalId = setInterval(tickWarmup, 200);
}

function updateGhostRowDOM(exIdx, setIdx) {
  const wk = state.activeWorkout;
  const ex = wk?.exercises?.[exIdx];
  const setObj = ex?.sets?.[setIdx];
  if (!ex || !setObj) return;

  const ghostEl = dom.main.querySelector(`[data-ghost-row="${exIdx}-${setIdx}"]`);
  if (!ghostEl) return;

  const lastEntry = getLastCompletedSetsForExercise(state.sessions, ex.exerciseId, state.activeLastSessionIndex);
  const ghostSet = getGhostSetForIndex(lastEntry, setIdx);
  if (!ghostSet) return;

  const isIso = isIsometricExercise(ex);
  const beat = didBeatGhostSet(ghostSet, setObj, ex.trackingType, isIso);
  ghostEl.classList.toggle('is-beaten', beat);
  const beatEl = ghostEl.querySelector('.set-ghost-beat');
  if (beatEl) {
    beatEl.textContent = beat ? '↑ Superou' : '';
  }
}

function renderActiveWorkoutView() {
  const wk = state.activeWorkout;
  const totalSets = wk.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const doneSets = wk.exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.done).length, 0);
  const progressPct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;
  const elapsedSec = Math.floor((Date.now() - wk.startedAt) / 1000);
  const lastSessionIndex = buildLastExerciseSessionIndex(state.sessions);
  state.activeLastSessionIndex = lastSessionIndex;

  dom.main.innerHTML = `
    <div class="section-stack">
      <section class="active-banner">
        <div class="active-banner-top">
          <div>
            <h2 class="active-workout-title">${esc(wk.routineName)}</h2>
            <div class="active-meta-row">
              <span>⏱ <strong id="active-elapsed-clock">${formatClock(elapsedSec)}</strong></span>
              <span>·</span>
              <span id="active-sets-counter"><strong>${doneSets}/${totalSets}</strong> séries</span>
            </div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="wake-pill ${state.settings?.keepScreenAwake ? 'is-on' : ''}" id="btn-toggle-wakelock">
              ☀ Tela acesa
            </button>
            <button type="button" class="btn btn-success btn-sm" id="btn-finish-workout">Finalizar</button>
          </div>
        </div>
        <div class="progress-track">
          <div class="progress-fill" id="active-progress-fill" style="width:${progressPct}%"></div>
        </div>
      </section>

      ${renderWarmupBarHtml(wk)}

      ${wk.preAssemblyNote ? `<div class="routine-note">${esc(wk.preAssemblyNote)}</div>` : ''}

      ${wk.exercises
        .map((ex, exIdx) => {
          const lastRef = getLastSessionReference(ex.exerciseId, ex.trackingType, lastSessionIndex);
          const lastEntry = getLastCompletedSetsForExercise(state.sessions, ex.exerciseId, lastSessionIndex);
          const allDone = ex.sets.length > 0 && ex.sets.every((s) => s.done);
          const firstWeight = ex.sets[0]?.weight ?? 0;
          const plateText = getPlateBadgeText(ex.plateMode, firstWeight);
          const plateRes = ex.plateMode && ex.plateMode !== 'none' ? resolvePlates(ex.plateMode, firstWeight) : null;
          const ceiling = evaluateKitCeiling({
            exerciseId: ex.exerciseId,
            exerciseName: ex.exerciseName,
            muscle: ex.muscle,
            trackingType: ex.trackingType,
            plateMode: ex.plateMode,
            repsTarget: ex.repsTarget,
            sessions: state.sessions,
            lastSessionIndex
          });
          const ceilingKey = `active-${ex.exerciseId}-${exIdx}`;
          const ceilingOpen = ceiling.reached && state.expandedCeilingTips.has(ceilingKey);

          return `
            <article class="card workout-ex-card ${allDone ? 'is-all-done' : ''}" data-ex-idx="${exIdx}">
              <div class="workout-ex-header">
                <div>
                  <h3 class="workout-ex-title">${exIdx + 1}. ${esc(ex.exerciseName)}</h3>
                  <div class="badge-row" style="margin-top:5px;">
                    <span class="badge badge-primary">${esc(ex.repsTarget)}</span>
                    ${ex.cadence ? `<span class="badge">Cadência ${esc(ex.cadence)}</span>` : ''}
                    ${ex.rir ? `<span class="badge badge-purple">${esc(ex.rir)}</span>` : ''}
                    <span class="badge">Descanso ${ex.restSec}s</span>
                  </div>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-ex-info="${esc(ex.exerciseId)}" data-ex-tip="${esc(ex.tip)}">
                  Vídeo / Dica
                </button>
              </div>

              ${lastRef ? `<div class="last-session-pill">🕘 ${esc(lastRef)}</div>` : ''}

              ${
                ceiling.reached
                  ? `
                <div class="ceiling-tip-wrap">
                  <button type="button" class="ceiling-tag-btn" data-toggle-ceiling="${esc(ceilingKey)}" aria-expanded="${ceilingOpen}">
                    <span>⚡ Teto atingido — Dica de progressão</span>
                    <span class="ceiling-chevron">${ceilingOpen ? '▴' : '▾'}</span>
                  </button>
                  <div class="ceiling-tips-slot ${ceilingOpen ? '' : 'hidden'}" data-ceiling-slot="${esc(ceilingKey)}">
                    ${renderCeilingTipsPanelHtml(ceiling)}
                  </div>
                </div>
              `
                  : ''
              }

              ${
                plateRes
                  ? `
                <button type="button" class="plate-trigger-btn ${!plateRes.exact ? 'is-warn' : ''}" data-open-plates-ex="${exIdx}">
                  <span id="plate-badge-${exIdx}">🏋️ ${esc(plateText)}</span>
                  <span style="font-size:0.74rem;opacity:0.85;">Ver anilhas ▸</span>
                </button>
              `
                  : ''
              }

              ${ex.tip ? `<div class="tip-box">${esc(ex.tip)}</div>` : ''}

              <div class="sets-table">
                ${ex.sets
                  .map((s, setIdx) => {
                    const isSingle = ex.trackingType !== 'weight_reps';
                    const isIso = isIsometricExercise(ex);
                    const isThisIsoRunning =
                      state.isoTimer.active && state.isoTimer.exIdx === exIdx && state.isoTimer.setIdx === setIdx;
                    const isThisIsoTargetHit =
                      isThisIsoRunning &&
                      state.isoTimer.phase === 'work' &&
                      state.isoTimer.elapsedSec >= state.isoTimer.targetMinSec;
                    const ghostSet = getGhostSetForIndex(lastEntry, setIdx);
                    const ghostText = formatGhostSetText(ghostSet, ex.trackingType, isIso);
                    const beatGhost = ghostText ? didBeatGhostSet(ghostSet, s, ex.trackingType, isIso) : false;

                    return `
                      <div class="set-row ${isSingle ? 'single-metric' : ''} ${isIso ? 'has-iso-timer' : ''} ${s.done ? 'is-done' : ''}" data-set-row="${exIdx}-${setIdx}">
                        <div class="set-index">${setIdx + 1}</div>
                        ${
                          ex.trackingType === 'weight_reps'
                            ? `
                          <div class="set-input-group">
                            <label>Carga (kg)</label>
                            <input type="number" inputmode="decimal" step="0.5" min="0" max="50" class="set-input" data-field="weight" data-ex="${exIdx}" data-set="${setIdx}" value="${s.weight}" />
                          </div>
                          <div class="set-input-group">
                            <label>Reps</label>
                            <input type="number" inputmode="numeric" step="1" min="0" max="200" class="set-input" data-field="reps" data-ex="${exIdx}" data-set="${setIdx}" value="${s.reps}" />
                          </div>
                        `
                            : ex.trackingType === 'reps_only'
                            ? `
                          <div class="set-input-group">
                            <label>${isIso ? 'Tempo (segundos)' : 'Repetições'}</label>
                            <input type="number" inputmode="numeric" step="1" min="0" max="600" class="set-input" data-field="reps" data-ex="${exIdx}" data-set="${setIdx}" value="${s.reps}" />
                          </div>
                        `
                            : `
                          <div class="set-input-group">
                            <label>Tempo (segundos)</label>
                            <input type="number" inputmode="numeric" step="1" min="0" max="600" class="set-input" data-field="seconds" data-ex="${exIdx}" data-set="${setIdx}" value="${s.seconds}" />
                          </div>
                        `
                        }
                        ${
                          isIso
                            ? `
                          <button
                            type="button"
                            class="iso-play-btn ${isThisIsoRunning ? 'is-running' : ''} ${isThisIsoTargetHit ? 'is-target-hit' : ''}"
                            data-iso-start="${exIdx}-${setIdx}"
                            title="Cronômetro de isometria (5s preparo + contagem)"
                            aria-label="${isThisIsoRunning ? 'Parar cronômetro de isometria' : 'Iniciar cronômetro de isometria'}"
                          >${isThisIsoRunning ? '■' : '▶'}</button>
                        `
                            : ''
                        }
                        <button
                          type="button"
                          class="set-check-btn ${s.done ? 'is-done' : ''}"
                          data-toggle-set="${exIdx}-${setIdx}"
                          aria-label="Marcar série ${setIdx + 1} como concluída"
                          aria-pressed="${s.done}"
                        >
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                        </button>
                        ${
                          ghostText
                            ? `
                          <div class="set-ghost-row ${beatGhost ? 'is-beaten' : ''}" data-ghost-row="${exIdx}-${setIdx}">
                            <span class="set-ghost-label">${esc(ghostText)}</span>
                            <span class="set-ghost-beat">${beatGhost ? '↑ Superou' : ''}</span>
                          </div>
                        `
                            : ''
                        }
                        ${isThisIsoRunning ? buildIsoTimerPanelHtml() : ''}
                        ${
                          s.isPR
                            ? `<div class="set-pr-row"><span class="badge badge-pr">🏆 Novo PR! (${formatSetRecordLabel(s, ex.trackingType)})</span></div>`
                            : ''
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>

              <div class="set-footer-actions">
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-ghost btn-sm" data-add-set="${exIdx}">+ Série</button>
                  ${ex.sets.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-remove-set="${exIdx}">- Série</button>` : ''}
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-manual-rest="${exIdx}">⏱ Descanso ${ex.restSec}s</button>
              </div>
            </article>
          `;
        })
        .join('')}

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;">
        <button type="button" class="btn btn-success" style="flex:2;" id="btn-finish-workout-bottom">✓ Finalizar e Gerar Relatório</button>
        <button type="button" class="btn btn-danger" style="flex:1;" id="btn-discard-workout">Descartar</button>
      </div>
    </div>
  `;

  updateWakeLockIndicator();
  bindActiveWorkoutEvents();
}

function scheduleActiveWorkoutSave() {
  if (state.saveWorkoutTimer) clearTimeout(state.saveWorkoutTimer);
  state.saveWorkoutTimer = setTimeout(() => {
    state.saveWorkoutTimer = null;
    if (state.activeWorkout) storage.saveActiveWorkout(state.activeWorkout);
  }, 180);
}

function renderResumeWorkoutBannerIfNeeded() {
  if (!state.activeWorkout || state.tab === 'train') return '';
  const doneSets = state.activeWorkout.exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.done).length, 0);
  const totalSets = state.activeWorkout.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  return `
    <div class="resume-workout-bar">
      <div style="min-width:0;">
        <strong style="font-size:0.88rem;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">▶ Treino ativo: ${esc(state.activeWorkout.routineName)}</strong>
        <span style="font-size:0.75rem;color:var(--text-muted);">${doneSets}/${totalSets} séries concluídas</span>
      </div>
      <button type="button" class="btn btn-success btn-sm" id="btn-resume-active-workout">Voltar ao treino</button>
    </div>
  `;
}

function updateActiveWorkoutSummaryDOM() {
  const wk = state.activeWorkout;
  if (!wk) return;
  const totalSets = wk.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  const doneSets = wk.exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.done).length, 0);
  const progressPct = totalSets > 0 ? Math.round((doneSets / totalSets) * 100) : 0;

  const counterEl = document.getElementById('active-sets-counter');
  if (counterEl) counterEl.innerHTML = `<strong>${doneSets}/${totalSets}</strong> séries`;
  const fillEl = document.getElementById('active-progress-fill');
  if (fillEl) fillEl.style.width = `${progressPct}%`;
}

function syncExerciseSetRowsDOM(exIdx) {
  const wk = state.activeWorkout;
  const ex = wk?.exercises[exIdx];
  if (!ex) return;

  const card = dom.main.querySelector(`.workout-ex-card[data-ex-idx="${exIdx}"]`);
  if (!card) return;
  const allDone = ex.sets.length > 0 && ex.sets.every((s) => s.done);
  card.classList.toggle('is-all-done', allDone);

  ex.sets.forEach((s, setIdx) => {
    const row = card.querySelector(`[data-set-row="${exIdx}-${setIdx}"]`);
    if (!row) return;
    row.classList.toggle('is-done', s.done);
    const checkBtn = row.querySelector(`[data-toggle-set="${exIdx}-${setIdx}"]`);
    if (checkBtn) {
      checkBtn.classList.toggle('is-done', s.done);
      checkBtn.setAttribute('aria-pressed', String(s.done));
    }
    const existingPr = row.querySelector('.set-pr-row');
    if (s.isPR) {
      const prHtml = `<span class="badge badge-pr">🏆 Novo PR! (${formatSetRecordLabel(s, ex.trackingType)})</span>`;
      if (existingPr) {
        existingPr.innerHTML = prHtml;
      } else {
        const div = document.createElement('div');
        div.className = 'set-pr-row';
        div.innerHTML = prHtml;
        row.appendChild(div);
      }
    } else if (existingPr) {
      existingPr.remove();
    }
  });

  updateActiveWorkoutSummaryDOM();
}

function bindActiveWorkoutEvents() {
  const wk = state.activeWorkout;
  if (!wk) return;

  document.getElementById('btn-toggle-wakelock')?.addEventListener('click', async () => {
    const next = !state.settings.keepScreenAwake;
    state.settings = await storage.saveSettings({ keepScreenAwake: next });
    if (next) {
      await requestWakeLock();
      showToast('Tela sempre acesa ativada.', 'success');
    } else {
      await releaseWakeLock();
      showToast('Tela sempre acesa desativada.', 'info');
    }
  });

  document.getElementById('btn-open-warmup')?.addEventListener('click', openWarmupExpressModal);

  dom.main.querySelectorAll('[data-toggle-ceiling]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.toggleCeiling;
      const slot = dom.main.querySelector(`[data-ceiling-slot="${CSS.escape(key)}"]`);
      const expanded = !state.expandedCeilingTips.has(key);
      if (expanded) state.expandedCeilingTips.add(key);
      else state.expandedCeilingTips.delete(key);
      btn.setAttribute('aria-expanded', String(expanded));
      const chev = btn.querySelector('.ceiling-chevron');
      if (chev) chev.textContent = expanded ? '▴' : '▾';
      slot?.classList.toggle('hidden', !expanded);
    });
  });

  document.getElementById('btn-finish-workout')?.addEventListener('click', openFinishWorkoutModal);
  document.getElementById('btn-finish-workout-bottom')?.addEventListener('click', openFinishWorkoutModal);

  document.getElementById('btn-discard-workout')?.addEventListener('click', async () => {
    if (!confirm('Descartar o treino em andamento sem salvar?')) return;
    await stopIsoTimer({ applyResult: false, markDone: false });
    state.activeWorkout = null;
    await storage.clearActiveWorkout();
    stopRestTimer(true);
    await releaseWakeLock();
    if (state.elapsedIntervalId) clearInterval(state.elapsedIntervalId);
    renderApp();
    showToast('Treino descartado.', 'info');
  });

  dom.main.querySelectorAll('[data-iso-start]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [exIdx, setIdx] = btn.dataset.isoStart.split('-').map(Number);
      startIsoTimer(exIdx, setIdx);
    });
  });

  if (state.isoTimer.active) {
    bindIsoTimerPanelButtons();
  }

  dom.main.querySelectorAll('[data-ex-info]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openExerciseDetailModal(btn.dataset.exInfo, btn.dataset.exTip);
    });
  });

  dom.main.querySelectorAll('[data-open-plates-ex]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const exIdx = Number(btn.dataset.openPlatesEx);
      const ex = wk.exercises[exIdx];
      const currentW = ex.sets[0]?.weight || 6;
      openPlateVisualizerModal(ex.plateMode, currentW, async (chosenKg, chosenMode) => {
        ex.plateMode = chosenMode;
        ex.sets.forEach((s) => {
          if (!s.done) s.weight = chosenKg;
        });
        // Se todas já estiverem marcadas ou nenhuma, atualiza a 1ª se ainda não feita
        if (ex.sets.every((s) => s.done)) {
          ex.sets[ex.sets.length - 1].weight = chosenKg;
        }
        recomputeWorkoutExercisePRs(ex);
        await storage.saveActiveWorkout(wk);
        renderActiveWorkoutView();
        showToast(`Carga ajustada para ${formatKg(chosenKg)} kg.`, 'success');
      });
    });
  });

  // Atualização cirúrgica ao digitar nos inputs (não re-renderiza e não perde foco!)
  dom.main.querySelectorAll('.set-input').forEach((input) => {
    input.addEventListener('input', () => {
      const exIdx = Number(input.dataset.ex);
      const setIdx = Number(input.dataset.set);
      const field = input.dataset.field;
      const val = Number(input.value);
      const ex = wk.exercises[exIdx];
      if (!ex || !ex.sets[setIdx]) return;

      ex.sets[setIdx][field] = Number.isFinite(val) && val >= 0 ? val : 0;

      // Atualiza badge de anilhas dinamicamente se editou carga
      if (field === 'weight' && ex.plateMode && ex.plateMode !== 'none') {
        const refWeight = ex.sets[setIdx].weight || ex.sets[0].weight;
        const badgeEl = document.getElementById(`plate-badge-${exIdx}`);
        const triggerBtn = badgeEl?.closest('.plate-trigger-btn');
        if (badgeEl && triggerBtn) {
          const res = resolvePlates(ex.plateMode, refWeight);
          badgeEl.textContent = `🏋️ ${getPlateBadgeText(ex.plateMode, refWeight)}`;
          triggerBtn.classList.toggle('is-warn', !res.exact);
        }
      }

      // Atualiza destaque do fantasma ao vivo sem perder foco
      updateGhostRowDOM(exIdx, setIdx);

      // Recalcula PR ao vivo se a série já estiver marcada como concluída
      if (ex.sets[setIdx].done) {
        recomputeWorkoutExercisePRs(ex);
        syncExerciseSetRowsDOM(exIdx);
      }

      scheduleActiveWorkoutSave();
    });
  });

  // Marcar / desmarcar série como concluída (atualização cirúrgica sem perder scroll!)
  dom.main.querySelectorAll('[data-toggle-set]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [exIdx, setIdx] = btn.dataset.toggleSet.split('-').map(Number);
      const ex = wk.exercises[exIdx];
      const setObj = ex?.sets[setIdx];
      if (!setObj) return;

      const wasDone = setObj.done;
      setObj.done = !wasDone;
      recomputeWorkoutExercisePRs(ex);
      await storage.saveActiveWorkout(wk);

      syncExerciseSetRowsDOM(exIdx);

      if (setObj.done) {
        startRestTimer(ex.restSec, ex.exerciseName);
        if (setObj.isPR) {
          showToast(`🏆 Novo PR em ${ex.exerciseName}: ${formatSetRecordLabel(setObj, ex.trackingType)}!`, 'pr');
        }
      }
    });
  });

  dom.main.querySelectorAll('[data-add-set]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await stopIsoTimer({ applyResult: false, markDone: false });
      const exIdx = Number(btn.dataset.addSet);
      const ex = wk.exercises[exIdx];
      const last = ex.sets[ex.sets.length - 1] || { weight: 0, reps: 10, seconds: 30 };
      ex.sets.push({ weight: last.weight, reps: last.reps, seconds: last.seconds, done: false, isPR: false });
      await storage.saveActiveWorkout(wk);
      renderActiveWorkoutView();
    });
  });

  dom.main.querySelectorAll('[data-remove-set]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await stopIsoTimer({ applyResult: false, markDone: false });
      const exIdx = Number(btn.dataset.removeSet);
      const ex = wk.exercises[exIdx];
      if (ex.sets.length <= 1) return;
      ex.sets.pop();
      recomputeWorkoutExercisePRs(ex);
      await storage.saveActiveWorkout(wk);
      renderActiveWorkoutView();
    });
  });

  dom.main.querySelectorAll('[data-manual-rest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = wk.exercises[Number(btn.dataset.manualRest)];
      if (ex) startRestTimer(ex.restSec, ex.exerciseName);
    });
  });
}

function renderSessionTonnageHighlightHtml(tonnageComp) {
  if (!tonnageComp) return '';
  if (tonnageComp.isBodyweightOnly) {
    return `
      <div class="tonnage-session-box is-bodyweight">
        <div class="tonnage-session-icon" aria-hidden="true">🤸</div>
        <div class="tonnage-session-text">
          <span class="tonnage-session-kicker">Tonelagem da Sessão · 0 kg de carga externa</span>
          <strong>${esc(tonnageComp.sessionSentence)}</strong>
        </div>
      </div>
    `;
  }
  return `
    <div class="tonnage-session-box">
      <div class="tonnage-session-icon" aria-hidden="true">${tonnageComp.unit.emoji}</div>
      <div class="tonnage-session-text">
        <span class="tonnage-session-kicker">Tonelagem em Unidades Brasileiras</span>
        <strong>${esc(tonnageComp.sessionSentence)}</strong>
      </div>
    </div>
  `;
}

function renderNewlyUnlockedAchievementsHtml(newlyUnlocked = []) {
  if (!Array.isArray(newlyUnlocked) || newlyUnlocked.length === 0) return '';
  const heading =
    newlyUnlocked.length === 1
      ? '🏆 Nova Conquista Desbloqueada!'
      : `🏆 ${newlyUnlocked.length} Novas Conquistas Desbloqueadas!`;

  return `
    <div class="unlock-celebration-box" role="status">
      <strong class="unlock-celebration-title">${heading}</strong>
      <div class="unlock-celebration-list">
        ${newlyUnlocked
          .map(
            (ach) => `
          <div class="unlock-celebration-item">
            <span class="unlock-celebration-icon" aria-hidden="true">${ach.icon}</span>
            <div class="unlock-celebration-meta">
              <strong>${esc(ach.title)}</strong>
              <span>${esc(ach.description)}</span>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderSessionXpBreakdownHtml(xpEval) {
  return `
    ${
      xpEval.leveledUp
        ? `
      <div class="level-up-banner" role="status">
        <strong>🎉 LEVEL UP! Nível ${xpEval.before.level} → Nível ${xpEval.after.level}</strong>
        <span>${xpEval.after.rankIcon} Patente ${xpEval.rankUp ? 'desbloqueada: ' : 'atual: '}<strong>${esc(xpEval.after.rank)}</strong></span>
      </div>
    `
        : ''
    }
    ${renderNewlyUnlockedAchievementsHtml(xpEval.newlyUnlockedAchievements)}
    ${renderSessionTonnageHighlightHtml(xpEval.sessionTonnageComparison)}
    <div class="xp-session-box">
      <div class="xp-session-head">
        <strong style="font-size:0.9rem;">Recompensa de XP da Sessão</strong>
        <span class="xp-session-gain">+${xpEval.totalGain} XP</span>
      </div>
      <div class="xp-session-lines">
        <span class="badge badge-primary">+${xpEval.workoutXp} XP Treino</span>
        ${
          xpEval.completedExercisesCount > 0
            ? `<span class="badge">+${xpEval.exercisesXp} XP (${xpEval.completedExercisesCount} ex. completos)</span>`
            : ''
        }
        ${
          xpEval.prsCount > 0
            ? `<span class="badge badge-pr">🏆 +${xpEval.prsXp} XP (${xpEval.prsCount} PR${xpEval.prsCount > 1 ? 's' : ''})</span>`
            : ''
        }
        ${
          xpEval.weeklyBonusXp > 0
            ? `<span class="badge badge-success">🔥 +${xpEval.weeklyBonusXp} XP Meta Semanal</span>`
            : ''
        }
      </div>
      <div style="font-size:0.78rem;color:var(--text-muted);">
        Após salvar: <strong>Nv. ${xpEval.after.level} (${xpEval.after.rankIcon} ${esc(xpEval.after.rank)})</strong> · ${xpEval.after.xpIntoLevel}/${xpEval.after.xpNeededForNext} XP (${xpEval.after.progressPct}%)
      </div>
      <div class="xp-progress-track">
        <div class="xp-progress-fill" style="width:${xpEval.after.progressPct}%"></div>
      </div>
    </div>
  `;
}

async function openShareCardModal(session, explicitXpEval = null) {
  if (!session) return;
  try {
    const gam = computeGamification(state.sessions, state.weights);
    let xpGain = 0;
    let newlyUnlocked = [];

    if (explicitXpEval) {
      xpGain = explicitXpEval.totalGain || 0;
      newlyUnlocked = explicitXpEval.newlyUnlockedAchievements || [];
    } else {
      const idx = state.sessions.findIndex((s) => s.id === session.id);
      const priorSessions = idx >= 0 ? state.sessions.slice(idx + 1) : state.sessions;
      const evalRes = evaluateSessionXpGain(priorSessions, state.weights, session);
      xpGain = evalRes.totalGain || 0;
      newlyUnlocked = evalRes.newlyUnlockedAchievements || [];
    }

    const model = buildShareCardModel({
      session,
      gamification: gam,
      xpGain,
      newlyUnlockedAchievements: newlyUnlocked
    });
    const rendered = await generateWorkoutShareCardImage(model);
    const nativeShare = canNativeSharePng() && Boolean(rendered.blob);

    openModal(
      '📸 Card de Resumo do Treino',
      `
        <div class="share-card-preview-wrap">
          <img
            src="${rendered.dataUrl}"
            alt="Card de resumo — ${esc(model.routineName)}"
            class="share-card-preview-img"
            width="1080"
            height="1350"
          />
        </div>
        <div class="share-card-actions ${nativeShare ? 'has-native-share' : ''}">
          ${
            nativeShare
              ? `<button type="button" class="btn btn-primary" id="btn-share-card-native">📤 Compartilhar Card</button>`
              : ''
          }
          <button type="button" class="btn ${nativeShare ? 'btn-secondary' : 'btn-primary'}" id="btn-download-card-png">
            ⬇ Baixar Card (PNG)
          </button>
        </div>
        <div style="font-size:0.76rem;color:var(--text-muted);text-align:center;">
          Formato 4:5 (1080×1350) · Pronto para WhatsApp e Stories (100% offline).
        </div>
      `
    );

    document.getElementById('btn-download-card-png')?.addEventListener('click', () => {
      downloadShareCardPng(rendered);
      showToast('Card PNG baixado!', 'success');
    });

    document.getElementById('btn-share-card-native')?.addEventListener('click', async () => {
      const res = await shareCardPngNative(rendered, model);
      if (res.ok) {
        showToast('Card compartilhado!', 'success');
      } else if (res.reason !== 'cancelled') {
        downloadShareCardPng(rendered);
        showToast('Compartilhamento indisponível — card baixado em PNG.', 'info');
      }
    });
  } catch (err) {
    showToast(err?.message || 'Não foi possível gerar o card em imagem.', 'error');
  }
}

function openFinishWorkoutModal() {
  const wk = state.activeWorkout;
  if (!wk) return;

  stopIsoTimer({ applyResult: false, markDone: false });

  // Recalcula PRs de todos os exercícios antes do relatório
  const prsAchieved = [];
  let totalSets = 0;
  let completedSets = 0;
  let totalVolume = 0;

  wk.exercises.forEach((ex) => {
    recomputeWorkoutExercisePRs(ex);
    totalSets += ex.sets.length;
    let bestPRInEx = null;
    ex.sets.forEach((s) => {
      if (s.done) {
        completedSets++;
        if (ex.trackingType === 'weight_reps') {
          const multiplier = ex.plateMode === 'double_dumbbell' ? 2 : 1;
          totalVolume += (Number(s.weight) || 0) * multiplier * (Number(s.reps) || 0);
        }
        if (s.isPR) bestPRInEx = s;
      }
    });
    if (bestPRInEx) {
      prsAchieved.push({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        trackingType: ex.trackingType,
        label: formatSetRecordLabel(bestPRInEx, ex.trackingType)
      });
    }
  });

  const durationMin = Math.max(1, Math.round((Date.now() - wk.startedAt) / 60000));
  let selectedEffort = 4;
  let selectedLumbar = 'Sem dor';

  const candidateSession = {
    date: toLocalIsoDate(new Date()),
    prs: prsAchieved,
    exercises: wk.exercises
  };
  const xpPreview = evaluateSessionXpGain(state.sessions, state.weights, candidateSession);

  openModal(
    'Finalizar Treino & Relatório',
    `
      <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);">
        <div class="kpi-card">
          <span class="kpi-label">Duração</span>
          <strong class="kpi-value">${durationMin} min</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Séries</span>
          <strong class="kpi-value">${completedSets}/${totalSets}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Tonelagem</span>
          <strong class="kpi-value">${formatTonnageKg(xpPreview.sessionTonnageKg)}</strong>
        </div>
      </div>

      ${renderSessionXpBreakdownHtml(xpPreview)}

      ${
        prsAchieved.length > 0
          ? `
        <div class="alert-box alert-warning">
          <strong>🏆 ${prsAchieved.length} Novo(s) Recorde(s) Pessoal(is)!</strong>
          <ul style="margin:6px 0 0;padding-left:18px;">
            ${prsAchieved.map((p) => `<li><strong>${esc(p.exerciseName)}</strong>: ${esc(p.label)}</li>`).join('')}
          </ul>
        </div>
      `
          : ''
      }

      ${
        completedSets === 0
          ? `<div class="alert-box alert-danger">Nenhuma série foi marcada como concluída. Você pode voltar e marcar as séries ou salvar mesmo assim.</div>`
          : ''
      }

      <div class="field">
        <label>Esforço / Energia na sessão (1 = leve · 5 = máximo)</label>
        <div class="choice-row" id="effort-picker">
          ${[1, 2, 3, 4, 5]
            .map((n) => `<button type="button" class="choice-btn ${n === selectedEffort ? 'active' : ''}" data-effort="${n}">${n}</button>`)
            .join('')}
        </div>
      </div>

      <div class="field">
        <label>Check de Conforto Lombar</label>
        <div class="choice-col-3" id="lumbar-picker">
          <button type="button" class="choice-btn lumbar-ok active" data-lumbar="Sem dor">✓ Sem dor</button>
          <button type="button" class="choice-btn lumbar-mild" data-lumbar="Leve desconforto">⚠ Leve desconforto</button>
          <button type="button" class="choice-btn lumbar-pain" data-lumbar="Dor — parei exercício">✕ Dor — parei exercício</button>
        </div>
      </div>

      <div class="field">
        <label for="finish-notes">Notas da sessão (opcional)</label>
        <textarea id="finish-notes" class="textarea" placeholder="Ex.: Pump ótimo, aumentei para 8 kg na remada, atenção ao encaixe lombar..."></textarea>
      </div>

      <button type="button" class="btn btn-success btn-block" id="btn-confirm-save-session">Salvar Relatório da Sessão</button>
    `
  );

  dom.modalBody.querySelectorAll('[data-effort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedEffort = Number(btn.dataset.effort);
      dom.modalBody.querySelectorAll('[data-effort]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  dom.modalBody.querySelectorAll('[data-lumbar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedLumbar = btn.dataset.lumbar;
      dom.modalBody.querySelectorAll('[data-lumbar]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.getElementById('btn-confirm-save-session')?.addEventListener('click', async () => {
    const notes = document.getElementById('finish-notes').value.trim();
    const prevSessions = [...state.sessions];
    const session = {
      date: toLocalIsoDate(new Date()),
      startedAt: new Date(wk.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      routineId: wk.routineId,
      routineName: wk.routineName,
      durationMin,
      totalSets,
      completedSets,
      totalVolumeKg: Math.round(totalVolume),
      effort: selectedEffort,
      lumbarStatus: selectedLumbar,
      notes,
      prs: prsAchieved,
      exercises: wk.exercises.map((ex) => ({
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName,
        trackingType: ex.trackingType,
        plateMode: ex.plateMode,
        sets: ex.sets
      }))
    };

    const xpEarned = evaluateSessionXpGain(prevSessions, state.weights, session);

    const savedSession = await storage.saveSession(session);
    state.sessions = await storage.getSessions();
    state.activeWorkout = null;
    await storage.clearActiveWorkout();
    stopRestTimer(true);
    await releaseWakeLock();
    if (state.elapsedIntervalId) clearInterval(state.elapsedIntervalId);

    state.tab = 'reports';
    renderApp();

    if (xpEarned.leveledUp) {
      triggerVibration([120, 70, 180]);
    }

    openModal(
      xpEarned.leveledUp
        ? '🎉 Level Up & Treino Salvo!'
        : xpEarned.newlyUnlockedAchievements.length > 0
        ? '🏆 Treino Concluído & Nova Conquista!'
        : 'Treino Concluído!',
      `
        ${renderSessionXpBreakdownHtml(xpEarned)}
        <div class="card-subtle" style="font-size:0.84rem;color:var(--text-muted);display:flex;flex-direction:column;gap:4px;">
          <strong style="color:var(--text);">${esc(savedSession.routineName)}</strong>
          <span>${formatBrDate(savedSession.date)} · ${savedSession.durationMin} min · ${savedSession.completedSets}/${savedSession.totalSets} séries · ${formatTonnageKg(xpEarned.sessionTonnageKg)}</span>
          <span>Lombar: ${esc(savedSession.lumbarStatus)} · Esforço: ${savedSession.effort}/5</span>
        </div>
        <div class="post-workout-actions">
          <button type="button" class="btn btn-primary btn-sm" id="btn-post-share-card">📸 Baixar Card</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-post-copy-session">📋 Copiar Sessão</button>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-post-close-reports">Ver Relatórios</button>
        </div>
      `
    );

    document.getElementById('btn-post-share-card')?.addEventListener('click', () => {
      openShareCardModal(savedSession, xpEarned);
    });

    document.getElementById('btn-post-copy-session')?.addEventListener('click', async () => {
      const ok = await copyTextToClipboard(formatSessionSummaryText(savedSession));
      showToast(ok ? 'Resumo copiado!' : 'Não foi possível copiar o resumo.', ok ? 'success' : 'error');
    });

    document.getElementById('btn-post-close-reports')?.addEventListener('click', closeModal);

    showToast(
      xpEarned.leveledUp
        ? `🎉 Level Up! Nv. ${xpEarned.after.level} (${xpEarned.after.rankIcon} ${xpEarned.after.rank}) · +${xpEarned.totalGain} XP!`
        : xpEarned.newlyUnlockedAchievements.length > 0
        ? `🏆 ${xpEarned.newlyUnlockedAchievements.length} nova(s) conquista(s) e +${xpEarned.totalGain} XP!`
        : prsAchieved.length > 0
        ? `Sessão salva (+${xpEarned.totalGain} XP) com ${prsAchieved.length} PR(s)! 🏆`
        : `Sessão salva! +${xpEarned.totalGain} XP ganhos.`,
      xpEarned.leveledUp || xpEarned.newlyUnlockedAchievements.length > 0 || prsAchieved.length > 0 ? 'pr' : 'success'
    );
  });
}

// ============================================================================
// ABA 2: MONTAR & BIBLIOTECA (EXERCÍCIOS + EDITOR LIVRE DE TREINOS)
// ============================================================================
function renderBuilderTab() {
  if (state.editingRoutine) {
    renderRoutineEditorView();
    return;
  }

  dom.main.innerHTML = `
    <div class="section-stack">
      <div class="section-header">
        <div>
          <h2>Montar &amp; Biblioteca</h2>
          <p class="section-sub">${state.exercises.length} exercícios catalogados e editor livre de treinos.</p>
        </div>
      </div>

      <div class="segmented">
        <button type="button" class="segmented-btn ${state.builderSubTab === 'library' ? 'active' : ''}" data-bsub="library">
          Biblioteca (${state.exercises.length})
        </button>
        <button type="button" class="segmented-btn ${state.builderSubTab === 'routines' ? 'active' : ''}" data-bsub="routines">
          Editor de Treinos (${state.routines.length})
        </button>
      </div>

      <div id="builder-sub-content"></div>
    </div>
  `;

  dom.main.querySelectorAll('[data-bsub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.builderSubTab = btn.dataset.bsub;
      renderBuilderTab();
    });
  });

  if (state.builderSubTab === 'library') {
    renderExerciseLibrarySubView();
  } else {
    renderRoutinesManagerSubView();
  }
}

function renderExerciseLibrarySubView() {
  const container = document.getElementById('builder-sub-content');
  if (!container) return;

  container.innerHTML = `
    <div class="section-stack">
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="filter-bar">
          <input type="search" id="lib-search" class="input" placeholder="Buscar exercício..." value="${esc(state.libSearch)}" />
          <select id="lib-muscle" class="select">
            <option value="all">Todos músculos</option>
            ${MUSCLE_GROUPS.map((m) => `<option value="${esc(m)}" ${state.libMuscle === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
          </select>
          <select id="lib-equipment" class="select">
            <option value="all">Todos equipamentos</option>
            ${EQUIPMENT_TYPES.map((eq) => `<option value="${esc(eq)}" ${state.libEquipment === eq ? 'selected' : ''}>${esc(eq)}</option>`).join('')}
          </select>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <label style="display:inline-flex;align-items:center;gap:8px;font-size:0.84rem;color:var(--text-muted);cursor:pointer;">
            <input type="checkbox" id="lib-lumbar-only" ${state.libLumbarOnly ? 'checked' : ''} style="width:17px;height:17px;" />
            Apenas amigáveis para lombar
          </label>
          <button type="button" class="btn btn-primary btn-sm" id="btn-new-exercise">+ Novo Exercício</button>
        </div>
      </div>

      <div id="library-results-count" style="font-size:0.82rem;color:var(--text-muted);"></div>
      <div id="library-results-grid" class="exercise-grid"></div>
    </div>
  `;

  const gridEl = document.getElementById('library-results-grid');
  gridEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-ex-detail]');
    if (btn) openExerciseDetailModal(btn.dataset.openExDetail);
  });

  function updateLibraryGrid() {
    const q = state.libSearch.trim().toLowerCase();
    const filtered = state.exercises.filter((ex) => {
      if (state.libMuscle !== 'all' && ex.muscle !== state.libMuscle) return false;
      if (state.libEquipment !== 'all' && ex.equipment !== state.libEquipment) return false;
      if (state.libLumbarOnly && !ex.lumbarFriendly) return false;
      if (q && !`${ex.name} ${ex.muscle} ${ex.equipment} ${ex.tips}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const countEl = document.getElementById('library-results-count');
    if (!countEl || !gridEl) return;

    countEl.textContent = `Mostrando ${filtered.length} de ${state.exercises.length} exercícios`;
    if (filtered.length === 0) {
      gridEl.innerHTML = `<div class="chart-empty" style="grid-column:1/-1;">Nenhum exercício encontrado com esses filtros.</div>`;
      return;
    }

    gridEl.innerHTML = filtered
      .map((ex) => {
        const hasVideo = Boolean(extractYouTubeId(ex.videoUrl));
        return `
          <article class="card exercise-card">
            <div class="exercise-card-top">
              <h3>${esc(ex.name)}</h3>
              ${hasVideo ? '<span class="badge badge-danger">▶ Vídeo</span>' : ''}
            </div>
            <div class="badge-row">
              <span class="badge badge-primary">${esc(ex.muscle)}</span>
              <span class="badge">${esc(ex.equipment)}</span>
              ${ex.lumbarFriendly ? '<span class="badge badge-success">🛡 Amigável para lombar</span>' : ''}
            </div>
            <p class="exercise-tip-preview">${esc(ex.tips)}</p>
            <div style="display:flex;gap:8px;margin-top:auto;">
              <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-open-ex-detail="${esc(ex.id)}">
                Dicas &amp; Vídeo
              </button>
              <a href="${esc(getYouTubeSearchUrl(ex.name))}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">
                YouTube ↗
              </a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  document.getElementById('lib-search')?.addEventListener('input', (e) => {
    state.libSearch = e.target.value;
    updateLibraryGrid();
  });
  document.getElementById('lib-muscle')?.addEventListener('change', (e) => {
    state.libMuscle = e.target.value;
    updateLibraryGrid();
  });
  document.getElementById('lib-equipment')?.addEventListener('change', (e) => {
    state.libEquipment = e.target.value;
    updateLibraryGrid();
  });
  document.getElementById('lib-lumbar-only')?.addEventListener('change', (e) => {
    state.libLumbarOnly = e.target.checked;
    updateLibraryGrid();
  });
  document.getElementById('btn-new-exercise')?.addEventListener('click', openNewExerciseModal);

  updateLibraryGrid();
}

function renderRoutinesManagerSubView() {
  const container = document.getElementById('builder-sub-content');
  if (!container) return;

  container.innerHTML = `
    <div class="section-stack">
      <button type="button" class="btn btn-primary btn-block" id="btn-create-routine">+ Criar Novo Treino do Zero</button>
      <div class="routines-grid">
        ${state.routines
          .map(
            (r) => `
          <article class="card routine-card">
            <div class="badge-row">
              <span class="badge badge-primary">${esc(r.phaseTag || 'Personalizado')}</span>
              <span class="badge">${r.items.length} exercícios</span>
            </div>
            <div>
              <h3 class="routine-title">${esc(r.name)}</h3>
              <div class="section-sub">${esc(r.subtitle || '')}</div>
            </div>
            <div class="routine-actions">
              <button type="button" class="btn btn-secondary btn-sm" style="flex:1;" data-edit-routine="${esc(r.id)}">Editar</button>
              <button type="button" class="btn btn-ghost btn-sm" data-dup-routine="${esc(r.id)}">Duplicar</button>
              <button type="button" class="btn btn-danger btn-sm" data-del-routine="${esc(r.id)}">Excluir</button>
            </div>
          </article>
        `
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-create-routine')?.addEventListener('click', startNewRoutineEditor);
  container.querySelectorAll('[data-edit-routine]').forEach((btn) => {
    btn.addEventListener('click', () => openRoutineEditor(btn.dataset.editRoutine));
  });
  container.querySelectorAll('[data-dup-routine]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await storage.duplicateRoutine(btn.dataset.dupRoutine);
      state.routines = await storage.getRoutines();
      showToast('Treino duplicado!', 'success');
      renderBuilderTab();
    });
  });
  container.querySelectorAll('[data-del-routine]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (state.routines.length <= 1) {
        showToast('Mantenha pelo menos 1 treino cadastrado.', 'error');
        return;
      }
      if (!confirm('Excluir esta rotina de treino?')) return;
      await storage.deleteRoutine(btn.dataset.delRoutine);
      state.routines = await storage.getRoutines();
      showToast('Treino excluído.', 'info');
      renderBuilderTab();
    });
  });
}

function startNewRoutineEditor() {
  state.editingRoutine = {
    id: null,
    name: '',
    phaseTag: 'Personalizado',
    subtitle: 'Treino em casa · Kit Fernweh',
    preAssemblyNote: '',
    isDefault: false,
    items: []
  };
  renderApp();
}

function openRoutineEditor(routineId) {
  const found = state.routines.find((r) => r.id === routineId);
  if (!found) return;
  state.editingRoutine = JSON.parse(JSON.stringify(found));
  renderApp();
}

function renderRoutineEditorView() {
  const r = state.editingRoutine;
  dom.main.innerHTML = `
    <div class="section-stack">
      <div class="section-header">
        <div>
          <h2>${r.id ? 'Editar Treino' : 'Criar Novo Treino'}</h2>
          <p class="section-sub">Configure exercícios, ordem, séries, reps, cadência, RIR, descanso e carga.</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" id="btn-cancel-routine-editor">Voltar</button>
      </div>

      <section class="card form-grid">
        <div class="field">
          <label for="ed-r-name">Nome da rotina *</label>
          <input id="ed-r-name" class="input" placeholder="Ex.: Treino C — Braços & Core" value="${esc(r.name)}" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="ed-r-phase">Etiqueta / Fase</label>
            <input id="ed-r-phase" class="input" placeholder="Ex.: Fase 2 / Personalizado" value="${esc(r.phaseTag || '')}" />
          </div>
          <div class="field">
            <label for="ed-r-sub">Resumo / Subtítulo</label>
            <input id="ed-r-sub" class="input" placeholder="Ex.: 3x/sem · 0-1 RIR" value="${esc(r.subtitle || '')}" />
          </div>
        </div>
        <div class="field">
          <label for="ed-r-note">Nota de pré-montagem (opcional)</label>
          <input id="ed-r-note" class="input" placeholder="Ex.: Halter 8 kg + Kettlebell 6 kg" value="${esc(r.preAssemblyNote || '')}" />
        </div>
      </section>

      <div class="section-header">
        <h2>Exercícios (${r.items.length})</h2>
        <button type="button" class="btn btn-primary btn-sm" id="btn-picker-add-ex">+ Adicionar da Biblioteca</button>
      </div>

      <div class="section-stack" id="editor-items-list">
        ${
          r.items.length === 0
            ? `<div class="chart-empty">Adicione exercícios da biblioteca para montar sua rotina.</div>`
            : r.items
                .map((item, idx) => {
                  const ex = state.exerciseMap.get(item.exerciseId);
                  return `
                    <div class="builder-item-card" data-ed-item="${idx}">
                      <div class="builder-item-head">
                        <div>
                          <strong>${idx + 1}. ${esc(ex?.name || 'Exercício')}</strong>
                          <div style="font-size:0.75rem;color:var(--text-muted);">${esc(ex?.muscle || '')} · ${esc(ex?.equipment || '')}</div>
                        </div>
                        <div class="builder-item-controls">
                          <button type="button" class="icon-btn" data-move-up="${idx}" ${idx === 0 ? 'disabled style="opacity:0.35"' : ''} aria-label="Subir">↑</button>
                          <button type="button" class="icon-btn" data-move-down="${idx}" ${idx === r.items.length - 1 ? 'disabled style="opacity:0.35"' : ''} aria-label="Descer">↓</button>
                          <button type="button" class="icon-btn" data-remove-ed-item="${idx}" aria-label="Remover" style="color:#fca5a5;">✕</button>
                        </div>
                      </div>

                      <div class="form-grid-2">
                        <div class="field">
                          <label>Séries</label>
                          <input type="number" min="1" max="10" class="input" data-ed-field="sets" data-idx="${idx}" value="${item.sets}" />
                        </div>
                        <div class="field">
                          <label>Reps / Tempo alvo</label>
                          <input type="text" class="input" data-ed-field="repsTarget" data-idx="${idx}" value="${esc(item.repsTarget || '')}" placeholder="10-15 ou 45s" />
                        </div>
                      </div>

                      <div class="form-grid-2">
                        <div class="field">
                          <label>Carga inicial (kg)</label>
                          <input type="number" step="0.5" min="0" max="30" class="input" data-ed-field="load" data-idx="${idx}" value="${item.load ?? 0}" />
                        </div>
                        <div class="field">
                          <label>Descanso (seg)</label>
                          <input type="number" step="5" min="15" max="300" class="input" data-ed-field="restSec" data-idx="${idx}" value="${item.restSec ?? 75}" />
                        </div>
                      </div>

                      <div class="form-grid-2">
                        <div class="field">
                          <label>Cadência</label>
                          <input type="text" class="input" data-ed-field="cadence" data-idx="${idx}" value="${esc(item.cadence || '')}" placeholder="3-1-1-0" />
                        </div>
                        <div class="field">
                          <label>RIR</label>
                          <input type="text" class="input" data-ed-field="rir" data-idx="${idx}" value="${esc(item.rir || '')}" placeholder="0-1 RIR" />
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>

      <div style="display:flex;gap:10px;">
        <button type="button" class="btn btn-success" style="flex:1;" id="btn-save-routine">Salvar Treino</button>
        <button type="button" class="btn btn-ghost" id="btn-cancel-routine-editor-bottom">Cancelar</button>
      </div>
    </div>
  `;

  function syncHeaderFields() {
    r.name = document.getElementById('ed-r-name')?.value || '';
    r.phaseTag = document.getElementById('ed-r-phase')?.value || '';
    r.subtitle = document.getElementById('ed-r-sub')?.value || '';
    r.preAssemblyNote = document.getElementById('ed-r-note')?.value || '';
  }

  ['ed-r-name', 'ed-r-phase', 'ed-r-sub', 'ed-r-note'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', syncHeaderFields);
  });

  dom.main.querySelectorAll('[data-ed-field]').forEach((input) => {
    input.addEventListener('input', () => {
      const idx = Number(input.dataset.idx);
      const field = input.dataset.edField;
      if (field === 'sets' || field === 'load' || field === 'restSec') {
        r.items[idx][field] = Number(input.value) || 0;
      } else {
        r.items[idx][field] = input.value;
      }
    });
  });

  dom.main.querySelectorAll('[data-move-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncHeaderFields();
      const idx = Number(btn.dataset.moveUp);
      if (idx > 0) {
        [r.items[idx - 1], r.items[idx]] = [r.items[idx], r.items[idx - 1]];
        renderRoutineEditorView();
      }
    });
  });

  dom.main.querySelectorAll('[data-move-down]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncHeaderFields();
      const idx = Number(btn.dataset.moveDown);
      if (idx < r.items.length - 1) {
        [r.items[idx + 1], r.items[idx]] = [r.items[idx], r.items[idx + 1]];
        renderRoutineEditorView();
      }
    });
  });

  dom.main.querySelectorAll('[data-remove-ed-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncHeaderFields();
      r.items.splice(Number(btn.dataset.removeEdItem), 1);
      renderRoutineEditorView();
    });
  });

  document.getElementById('btn-picker-add-ex')?.addEventListener('click', () => {
    syncHeaderFields();
    openExercisePickerModal((ex) => {
      r.items.push({
        exerciseId: ex.id,
        sets: 3,
        repsTarget: ex.trackingType === 'time_seconds' ? '40s' : '10-15',
        cadence: '3-1-1-0',
        rir: '1 RIR',
        restSec: 75,
        load: ex.defaultLoad || 0,
        loadNote: '',
        plateMode: ex.plateMode || 'none',
        trackingType: ex.trackingType || 'weight_reps',
        tipOverride: ''
      });
      renderRoutineEditorView();
      showToast(`Adicionado: ${ex.name}`, 'success');
    });
  });

  const cancelFn = () => {
    state.editingRoutine = null;
    state.builderSubTab = 'routines';
    renderBuilderTab();
  };
  document.getElementById('btn-cancel-routine-editor')?.addEventListener('click', cancelFn);
  document.getElementById('btn-cancel-routine-editor-bottom')?.addEventListener('click', cancelFn);

  document.getElementById('btn-save-routine')?.addEventListener('click', async () => {
    syncHeaderFields();
    if (!r.name.trim()) {
      showToast('Informe um nome para a rotina.', 'error');
      return;
    }
    if (r.items.length === 0) {
      showToast('Adicione pelo menos 1 exercício à rotina.', 'error');
      return;
    }
    await storage.saveRoutine(r);
    state.routines = await storage.getRoutines();
    state.editingRoutine = null;
    state.builderSubTab = 'routines';
    showToast('Treino salvo com sucesso!', 'success');
    renderApp();
  });
}

function openExercisePickerModal(onPick) {
  let query = '';
  let muscle = 'all';

  openModal(
    'Adicionar Exercício ao Treino',
    `
      <div class="form-grid-2">
        <input type="search" id="picker-search" class="input" placeholder="Buscar..." />
        <select id="picker-muscle" class="select">
          <option value="all">Todos músculos</option>
          ${MUSCLE_GROUPS.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
        </select>
      </div>
      <div id="picker-list" style="display:flex;flex-direction:column;gap:8px;max-height:54dvh;overflow-y:auto;"></div>
    `
  );

  function renderPickerList() {
    const listEl = document.getElementById('picker-list');
    if (!listEl) return;
    const q = query.trim().toLowerCase();
    const list = state.exercises.filter((ex) => {
      if (muscle !== 'all' && ex.muscle !== muscle) return false;
      if (q && !`${ex.name} ${ex.muscle} ${ex.equipment}`.toLowerCase().includes(q)) return false;
      return true;
    });
    listEl.innerHTML = list
      .map(
        (ex) => `
      <button type="button" class="weight-row" style="text-align:left;width:100%;" data-pick-ex="${esc(ex.id)}">
        <div>
          <strong style="font-size:0.9rem;">${esc(ex.name)}</strong>
          <div style="font-size:0.76rem;color:var(--text-muted);">${esc(ex.muscle)} · ${esc(ex.equipment)}</div>
        </div>
        <span class="badge badge-primary">+ Add</span>
      </button>
    `
      )
      .join('');

    listEl.querySelectorAll('[data-pick-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ex = state.exerciseMap.get(btn.dataset.pickEx);
        if (ex) {
          onPick(ex);
          closeModal();
        }
      });
    });
  }

  document.getElementById('picker-search')?.addEventListener('input', (e) => {
    query = e.target.value;
    renderPickerList();
  });
  document.getElementById('picker-muscle')?.addEventListener('change', (e) => {
    muscle = e.target.value;
    renderPickerList();
  });
  renderPickerList();
}

// ============================================================================
// ABA 3: RELATÓRIOS (CONSISTÊNCIA, XP, COPIAR RESUMO, HEATMAP, PRs E HISTÓRICO)
// ============================================================================
function formatSessionSetsInlineText(ex) {
  const done = (ex.sets || []).filter((s) => s.done);
  if (done.length === 0) return '';
  return done
    .map((s) => `${formatSetRecordLabel(s, ex.trackingType)}${s.isPR ? ' (PR)' : ''}`)
    .join(', ');
}

function formatSessionSummaryText(sess) {
  const lines = [];
  lines.push(`🏋️ FernwehTrack — Sessão de Treino`);
  lines.push(`Treino: ${sess.routineName}`);
  lines.push(
    `Data: ${formatBrDate(sess.date)} | Duração: ${sess.durationMin || 1} min | Séries: ${sess.completedSets}/${sess.totalSets} | Volume: ${sess.totalVolumeKg || 0} kg`
  );
  lines.push(`Esforço: ${sess.effort || 3}/5 | Lombar: ${sess.lumbarStatus || 'Sem dor'}`);

  if (sess.prs && sess.prs.length > 0) {
    lines.push(`PRs batidos: ${sess.prs.map((p) => `${p.exerciseName} (${p.label})`).join('; ')}`);
  }

  const exLines = (sess.exercises || [])
    .map((ex) => {
      const setsStr = formatSessionSetsInlineText(ex);
      return setsStr ? `• ${ex.exerciseName}: ${setsStr}` : '';
    })
    .filter(Boolean);

  if (exLines.length > 0) {
    lines.push('');
    lines.push('Exercícios:');
    lines.push(...exLines);
  }

  if (sess.notes) {
    lines.push('');
    lines.push(`Notas: ${sess.notes}`);
  }

  return lines.join('\n');
}

function formatReportsSummaryText() {
  const gam = computeGamification(state.sessions, state.weights);
  const phase = getPhaseStatus();
  const lines = [];

  lines.push(`📊 Resumo FernwehTrack (${formatBrDate(toLocalIsoDate(new Date()))})`);
  lines.push(
    `Nível ${gam.level} · ${gam.rankIcon} ${gam.rank} · ${gam.totalXp.toLocaleString('pt-BR')} XP acumulados (${gam.xpIntoLevel}/${gam.xpNeededForNext} XP p/ Nv. ${gam.level + 1})`
  );
  const streakUnit = gam.streak.currentStreak === 1 ? 'semana' : 'semanas';
  const bestUnit = gam.streak.bestStreak === 1 ? 'semana' : 'semanas';
  lines.push(
    `🔥 Streak Semanal: ${gam.streak.currentStreak} ${streakUnit} (Recorde: ${gam.streak.bestStreak} ${bestUnit}) · ${gam.streak.statusText}`
  );
  if (gam.totalTonnageKg > 0) {
    lines.push(
      `🏋️ Tonelagem Acumulada: ${formatTonnageKg(gam.totalTonnageKg)} (${gam.tonnageComparison.totalSentence})`
    );
  }
  lines.push(`🏆 Conquistas: ${gam.unlockedAchievementsCount}/${gam.totalAchievementsCount}`);
  lines.push(`Fase atual: ${phase.title}`);

  const recentSessions = state.sessions.slice(0, 5);
  lines.push('');
  if (recentSessions.length === 0) {
    lines.push('Últimas sessões: nenhum treino concluído registrado ainda.');
  } else {
    lines.push(`Últimas ${recentSessions.length} sessões:`);
    recentSessions.forEach((sess, idx) => {
      const prText =
        sess.prs && sess.prs.length > 0
          ? ` | PRs: ${sess.prs.map((p) => `${p.exerciseName} (${p.label})`).join(', ')}`
          : '';
      lines.push(
        `\n${idx + 1}) ${formatBrDate(sess.date)} — ${sess.routineName} (${sess.durationMin || 1} min, Lombar: ${sess.lumbarStatus || 'Sem dor'})${prText}`
      );
      const exLines = (sess.exercises || [])
        .map((ex) => {
          const setsStr = formatSessionSetsInlineText(ex);
          return setsStr ? `   • ${ex.exerciseName}: ${setsStr}` : '';
        })
        .filter(Boolean);
      if (exLines.length > 0) {
        lines.push(...exLines);
      } else {
        lines.push('   • Nenhuma série marcada.');
      }
    });
  }

  const sortedWeights = [...state.weights].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0)
  );
  lines.push('');
  if (sortedWeights.length === 0) {
    lines.push('Peso corporal: nenhum registro salvo.');
  } else {
    const first = sortedWeights[0];
    const latest = sortedWeights[sortedWeights.length - 1];
    const prev = sortedWeights.length >= 2 ? sortedWeights[sortedWeights.length - 2] : null;
    const totalDelta = Number(latest.weightKg) - Number(first.weightKg);
    const recentDelta = prev ? Number(latest.weightKg) - Number(prev.weightKg) : null;
    const ma7 = compute7DayMovingAverage(sortedWeights);
    const latestMa7 = ma7.length > 0 ? ma7[ma7.length - 1] : null;
    const goalKg = state.settings?.weightGoalKg ? Number(state.settings.weightGoalKg) : null;

    lines.push('Evolução do peso corporal:');
    lines.push(`• Peso atual (${formatBrDate(latest.date)}): ${formatDecimal(latest.weightKg, 1)} kg`);
    if (recentDelta !== null) {
      lines.push(`• Variação recente (vs ${formatBrDate(prev.date)}): ${formatSignedKg(recentDelta)}`);
    }
    if (sortedWeights.length >= 2) {
      lines.push(`• Variação total (desde ${formatBrDate(first.date)}): ${formatSignedKg(totalDelta)}`);
    }
    if (latestMa7 !== null) {
      lines.push(`• Média móvel 7 dias: ${formatDecimal(latestMa7, 1)} kg`);
    }
    if (goalKg !== null) {
      const rem = goalKg - Number(latest.weightKg);
      lines.push(
        `• Meta: ${formatDecimal(goalKg, 1)} kg (${rem <= 0 ? 'atingida!' : `faltam ${formatDecimal(rem, 1)} kg`})`
      );
    }
  }

  const measurementsSummary = formatBodyMeasurementsClipboardSummary(state.bodyMeasurements);
  if (measurementsSummary) {
    lines.push('');
    lines.push(measurementsSummary);
  }

  return lines.join('\n');
}

function renderTonnageTotalBoxInnerHtml(gam, variantIdx = 0) {
  const hasSessions = state.sessions.length > 0;
  const comp = formatBrazilianTonnageComparison(gam.totalTonnageKg, { variantIndex: variantIdx });
  const canSwap = !comp.isBodyweightOnly && comp.compatibleUnits.length > 1;
  const headline = comp.isBodyweightOnly
    ? hasSessions
      ? comp.totalSentence
      : 'Complete treinos com carga para ver sua tonelagem em unidades brasileiras!'
    : `${comp.unit.emoji} ${comp.totalSentence}`;

  return `
    <div class="tonnage-total-main">
      <div class="tonnage-total-kicker">Tonelagem Total Acumulada</div>
      <div class="tonnage-total-row">
        <strong class="tonnage-total-value">${formatTonnageKg(gam.totalTonnageKg)}</strong>
        ${
          canSwap
            ? `<button type="button" class="tonnage-swap-btn" id="btn-swap-tonnage-unit" title="Sortear outra unidade brasileira compatível">↻ Outra comparação</button>`
            : ''
        }
      </div>
      <div class="tonnage-total-equiv">${esc(headline)}</div>
    </div>
  `;
}

function renderXpReportsBreakdownCardHtml(gam) {
  const b = gam.breakdown;
  const streak = gam.streak;
  return `
    <section class="card xp-card" aria-label="Progresso de Nível, Streak e fontes de XP">
      <div class="xp-card-top">
        <div class="xp-level-identity">
          <div class="xp-level-badge">
            <small>Nv.</small>
            <strong>${gam.level}</strong>
          </div>
          <div>
            <h2 style="margin:0;font-size:1.05rem;font-weight:800;">${gam.rankIcon} ${esc(gam.rank)}</h2>
            <div class="xp-total-sub">${gam.totalXp.toLocaleString('pt-BR')} XP acumulados · ${gam.xpIntoLevel}/${gam.xpNeededForNext} XP p/ Nv. ${gam.level + 1}</div>
          </div>
        </div>
        <span class="xp-weekly-pill ${gam.weeklyBonusAchievedThisWeek ? 'is-complete' : ''}">
          ${
            gam.weeklyBonusAchievedThisWeek
              ? `✓ Meta semanal batida (+${XP_RULES.WEEKLY_GOAL_BONUS} XP)`
              : `Semana ISO: ${gam.currentWeekWorkouts}/${gam.weeklyBonusTarget} (+${XP_RULES.WEEKLY_GOAL_BONUS} XP)`
          }
        </span>
      </div>

      <div class="xp-progress-track">
        <div class="xp-progress-fill" style="width:${gam.progressPct}%"></div>
      </div>

      <div class="gamification-highlights-grid">
        <div class="streak-summary-box ${streak.isCurrentWeekSecured ? 'is-secured' : ''}">
          <div class="streak-summary-top">
            <span class="streak-summary-label">🔥 Streak Semanal</span>
            <span class="streak-best-badge">Recorde: ${streak.bestStreak} ${streak.bestStreak === 1 ? 'sem.' : 'sem.'}</span>
          </div>
          <div class="streak-summary-val">
            <strong>${streak.currentStreak}</strong>
            <span>${streak.currentStreak === 1 ? 'semana seguida' : 'semanas seguidas'}</span>
          </div>
          <div class="streak-summary-status">${esc(streak.statusText)}</div>
        </div>

        <div class="tonnage-total-box" id="reports-tonnage-total-box">
          ${renderTonnageTotalBoxInnerHtml(gam, state.tonnageComparisonIdx)}
        </div>
      </div>

      <div class="xp-sources-grid">
        <div class="xp-source-item">
          <span class="xp-source-label">Treinos</span>
          <strong class="xp-source-val">+${b.workoutsXp} XP</strong>
          <span class="xp-source-sub">${b.workoutsCount} × ${XP_RULES.WORKOUT_COMPLETED} XP</span>
        </div>
        <div class="xp-source-item">
          <span class="xp-source-label">Exercícios</span>
          <strong class="xp-source-val">+${b.exercisesXp} XP</strong>
          <span class="xp-source-sub">${b.completedExercisesCount} × ${XP_RULES.EXERCISE_COMPLETED} XP</span>
        </div>
        <div class="xp-source-item">
          <span class="xp-source-label">PRs Batidos</span>
          <strong class="xp-source-val">+${b.prsXp} XP</strong>
          <span class="xp-source-sub">${b.prsCount} × ${XP_RULES.PERSONAL_RECORD} XP</span>
        </div>
        <div class="xp-source-item">
          <span class="xp-source-label">Metas Semanais</span>
          <strong class="xp-source-val">+${b.weeklyBonusesXp} XP</strong>
          <span class="xp-source-sub">${b.weeklyBonusesCount} × ${XP_RULES.WEEKLY_GOAL_BONUS} XP</span>
        </div>
        <div class="xp-source-item">
          <span class="xp-source-label">Pesagens (1/dia)</span>
          <strong class="xp-source-val">+${b.weightsXp} XP</strong>
          <span class="xp-source-sub">${b.scoredWeightDaysCount} × ${XP_RULES.WEIGHT_LOG_DAILY} XP</span>
        </div>
      </div>
    </section>
  `;
}

function renderAchievementsGalleryInnerHtml(gam, filter = 'all') {
  const all = gam.achievements || [];
  let list;
  if (filter === 'unlocked') {
    list = all.filter((a) => a.unlocked);
  } else if (filter === 'locked') {
    list = all.filter((a) => !a.unlocked);
  } else {
    // Em "Todas", conquistas desbloqueadas aparecem primeiro
    list = [...all.filter((a) => a.unlocked), ...all.filter((a) => !a.unlocked)];
  }

  if (list.length === 0) {
    const emptyMsg =
      filter === 'unlocked'
        ? 'Nenhuma conquista desbloqueada ainda. Complete seu 1º treino para começar!'
        : 'Parabéns! Você desbloqueou todas as 18 conquistas! 🦍🏆';
    return `<div class="chart-empty">${emptyMsg}</div>`;
  }

  return `
    <div class="achievements-grid">
      ${list
        .map(
          (ach) => `
        <article class="achievement-card ${ach.unlocked ? 'is-unlocked' : 'is-locked'}">
          <div class="achievement-card-head">
            <div class="achievement-icon" aria-hidden="true">${ach.icon}</div>
            <div class="achievement-title-wrap">
              <h3 class="achievement-title">${esc(ach.title)}</h3>
              <span class="achievement-category">${esc(ach.category)}</span>
            </div>
            ${
              ach.unlocked
                ? `<span class="achievement-check-badge" title="Conquista desbloqueada">✓</span>`
                : `<span class="achievement-lock-badge" aria-hidden="true">🔒</span>`
            }
          </div>
          <p class="achievement-desc">${esc(ach.description)}</p>
          ${
            ach.unlocked
              ? `
            <div class="achievement-done-row">
              <span class="badge badge-success">✓ Concluída</span>
              <span class="achievement-progress-text">${esc(ach.progressLabel)}</span>
            </div>
          `
              : `
            <div class="achievement-progress-wrap">
              <div class="achievement-progress-meta">
                <span>Progresso</span>
                <strong>${esc(ach.progressLabel)}</strong>
              </div>
              <div class="achievement-progress-track" role="progressbar" aria-valuenow="${ach.progressPct}" aria-valuemin="0" aria-valuemax="100">
                <div class="achievement-progress-fill" style="width:${ach.progressPct}%"></div>
              </div>
            </div>
          `
          }
        </article>
      `
        )
        .join('')}
    </div>
  `;
}

function renderAchievementsSectionHtml(gam) {
  const unlocked = gam.unlockedAchievementsCount;
  const total = gam.totalAchievementsCount;
  const locked = total - unlocked;
  const f = state.achievementFilter;

  return `
    <section class="card achievements-section" aria-label="Galeria de Conquistas">
      <div class="achievements-header">
        <div>
          <h2>🏆 Conquistas (${unlocked} / ${total})</h2>
          <p class="section-sub">Desbloqueie troféus com consistência, PRs, tonelagem, isometria e balança.</p>
        </div>
        <div class="achievement-filters" role="group" aria-label="Filtrar conquistas">
          <button type="button" class="ach-filter-btn ${f === 'all' ? 'active' : ''}" data-ach-filter="all">
            Todas (${total})
          </button>
          <button type="button" class="ach-filter-btn ${f === 'unlocked' ? 'active' : ''}" data-ach-filter="unlocked">
            Desbloqueadas (${unlocked})
          </button>
          <button type="button" class="ach-filter-btn ${f === 'locked' ? 'active' : ''}" data-ach-filter="locked">
            Faltam (${locked})
          </button>
        </div>
      </div>
      <div id="achievements-gallery-body">
        ${renderAchievementsGalleryInnerHtml(gam, f)}
      </div>
    </section>
  `;
}

function renderReportsTab() {
  const consistency = computeConsistencyStats();
  const prs = computeAllPersonalRecords();
  const gam = computeGamification(state.sessions, state.weights);

  // Seleciona automaticamente o primeiro exercício com dados no histórico
  if (!state.reportExerciseId || !state.exerciseMap.has(state.reportExerciseId)) {
    state.reportExerciseId = prs[0]?.exerciseId || state.exercises[0]?.id || '';
  }

  const selectedEx = state.exerciseMap.get(state.reportExerciseId);
  const progressionPoints = buildExerciseProgressionPoints(state.reportExerciseId, selectedEx?.trackingType || 'weight_reps');
  const metricMeta = getProgressionMetricMeta(selectedEx?.trackingType || 'weight_reps');

  dom.main.innerHTML = `
    <div class="section-stack">
      <div class="section-header">
        <div>
          <h2>Relatórios &amp; Consistência</h2>
          <p class="section-sub">Acompanhe sua regularidade, XP, recordes pessoais e histórico de sessões.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-copy-full-summary">📋 Copiar Resumo</button>
      </div>

      <!-- Resumo detalhado de Nível & Fontes de XP -->
      ${renderXpReportsBreakdownCardHtml(gam)}

      <!-- KPIs -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Esta Semana</span>
          <strong class="kpi-value ${consistency.thisWeekCount >= consistency.weeklyGoal ? 'text-success' : 'text-primary'}">
            ${consistency.thisWeekCount} / ${consistency.weeklyGoal}
          </strong>
          <span class="kpi-sub">treinos concluídos</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Streak Semanal</span>
          <strong class="kpi-value text-warning">🔥 ${gam.streak.currentStreak} sem.</strong>
          <span class="kpi-sub">recorde: ${gam.streak.bestStreak} sem.</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Sessões Totais</span>
          <strong class="kpi-value">${state.sessions.length}</strong>
          <span class="kpi-sub">treinos registrados</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Exercícios com PR</span>
          <strong class="kpi-value text-success">${prs.length}</strong>
          <span class="kpi-sub">recordes catalogados</span>
        </div>
      </section>

      <!-- Galeria de Conquistas / Troféus -->
      ${renderAchievementsSectionHtml(gam)}

      <!-- Heatmap de Consistência -->
      <section class="card">
        <div class="section-header" style="margin-bottom:10px;">
          <div>
            <h2>Heatmap de Consistência</h2>
            <p class="section-sub">Últimas 16 semanas — toque em qualquer dia para ver o treino.</p>
          </div>
        </div>
        ${renderConsistencyHeatmap(state.sessions, 16)}
      </section>

      <!-- Gráfico de Progressão por Exercício -->
      <section class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="section-header">
          <div>
            <h2>Progressão por Exercício</h2>
            <p class="section-sub">Evolução de carga máxima ou volume total por sessão.</p>
          </div>
        </div>
        <div class="rep-controls-grid">
          <select id="rep-ex-select" class="select">
            ${state.exercises
              .map((ex) => {
                const hasData = prs.some((p) => p.exerciseId === ex.id);
                return `<option value="${esc(ex.id)}" ${ex.id === state.reportExerciseId ? 'selected' : ''}>${hasData ? '★ ' : ''}${esc(ex.name)}</option>`;
              })
              .join('')}
          </select>
          ${
            selectedEx?.trackingType === 'weight_reps'
              ? `
            <div class="segmented">
              <button type="button" class="segmented-btn ${state.reportMetric === 'max_weight' ? 'active' : ''}" data-rep-metric="max_weight">Carga Máx</button>
              <button type="button" class="segmented-btn ${state.reportMetric === 'volume' ? 'active' : ''}" data-rep-metric="volume">Volume</button>
            </div>
          `
              : `<div class="badge" style="justify-content:center;min-height:44px;">${esc(metricMeta.label)}</div>`
          }
        </div>
        ${renderExerciseProgressionChart(progressionPoints, metricMeta.label, metricMeta.unit)}
      </section>

      <!-- Mural de Recordes Pessoais (PRs) -->
      <section class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="section-header">
          <h2>🏆 Mural de Recordes Pessoais (PRs)</h2>
        </div>
        ${
          prs.length === 0
            ? `<div class="chart-empty">Complete sua primeira sessão para inaugurar o mural de PRs.</div>`
            : `
          <div class="pr-grid">
            ${prs
              .map(
                (pr) => `
              <div class="pr-item">
                <div>
                  <div class="pr-name">${esc(pr.exerciseName)}</div>
                  <div class="pr-date">${formatBrDate(pr.date)}</div>
                </div>
                <div class="pr-val">${formatSetRecordLabel(pr, pr.trackingType)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }
      </section>

      <!-- Histórico de Sessões -->
      <section class="section-stack">
        <div class="section-header">
          <h2>Histórico de Sessões</h2>
        </div>
        ${
          state.sessions.length === 0
            ? `<div class="chart-empty">Nenhum treino finalizado ainda. Inicie um treino na aba "Treinar".</div>`
            : state.sessions
                .map((sess) => {
                  const isOpen = state.expandedSessions.has(sess.id);
                  const lumbarClass =
                    sess.lumbarStatus === 'Sem dor'
                      ? 'badge-success'
                      : sess.lumbarStatus === 'Leve desconforto'
                      ? 'badge-warning'
                      : 'badge-danger';
                  return `
                    <article class="history-item">
                      <div class="history-summary-wrap">
                        <button type="button" class="history-summary" data-toggle-session="${esc(sess.id)}" aria-expanded="${isOpen}">
                          <div>
                            <strong style="font-size:0.96rem;">${esc(sess.routineName)}</strong>
                            <div style="font-size:0.78rem;color:var(--text-muted);margin-top:2px;">
                              ${formatBrDate(sess.date)} · ${sess.durationMin || 1} min · ${sess.completedSets}/${sess.totalSets} séries · ${sess.totalVolumeKg || 0} kg
                            </div>
                            <div class="badge-row" style="margin-top:6px;">
                              <span class="badge ${lumbarClass}">Lombar: ${esc(sess.lumbarStatus || 'Sem dor')}</span>
                              <span class="badge">Esforço ${sess.effort || 3}/5</span>
                              ${sess.prs?.length ? `<span class="badge badge-pr">🏆 ${sess.prs.length} PR</span>` : ''}
                            </div>
                          </div>
                          <span style="font-size:1.1rem;color:var(--text-muted);">${isOpen ? '▴' : '▾'}</span>
                        </button>
                        <div class="history-action-btns">
                          <button type="button" class="history-copy-btn" data-card-session="${esc(sess.id)}" title="Gerar card em imagem estilo Strava" aria-label="Gerar card da sessão ${esc(sess.routineName)}">📸 Card</button>
                          <button type="button" class="history-copy-btn" data-copy-session="${esc(sess.id)}" title="Copiar resumo desta sessão" aria-label="Copiar resumo da sessão ${esc(sess.routineName)}">📋 Copiar</button>
                        </div>
                      </div>
                      ${
                        isOpen
                          ? `
                        <div class="history-details">
                          ${sess.notes ? `<div class="tip-box"><strong>Notas:</strong> ${esc(sess.notes)}</div>` : ''}
                          ${(sess.exercises || [])
                            .map((ex) => {
                              const done = (ex.sets || []).filter((s) => s.done);
                              if (done.length === 0) return '';
                              return `
                                <div class="history-ex-block">
                                  <h4>${esc(ex.exerciseName)}</h4>
                                  <div class="history-sets-inline">
                                    ${done
                                      .map(
                                        (s, idx) =>
                                          `<span class="badge ${s.isPR ? 'badge-pr' : ''}">S${idx + 1}: ${formatSetRecordLabel(s, ex.trackingType)}${s.isPR ? ' 🏆' : ''}</span>`
                                      )
                                      .join('')}
                                  </div>
                                </div>
                              `;
                            })
                            .join('')}
                          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding-top:6px;">
                            <button type="button" class="btn btn-primary btn-sm" data-card-session="${esc(sess.id)}">📸 Card</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-copy-session="${esc(sess.id)}">📋 Copiar sessão</button>
                            <button type="button" class="btn btn-danger btn-sm" data-delete-session="${esc(sess.id)}">Excluir sessão</button>
                          </div>
                        </div>
                      `
                          : ''
                      }
                    </article>
                  `;
                })
                .join('')
        }
      </section>
    </div>
  `;

  document.getElementById('btn-copy-full-summary')?.addEventListener('click', async () => {
    const ok = await copyTextToClipboard(formatReportsSummaryText());
    showToast(ok ? 'Resumo copiado!' : 'Não foi possível copiar o resumo.', ok ? 'success' : 'error');
  });

  function bindSwapTonnageButton() {
    document.getElementById('btn-swap-tonnage-unit')?.addEventListener('click', () => {
      const box = document.getElementById('reports-tonnage-total-box');
      if (!box) return;
      state.tonnageComparisonIdx = (state.tonnageComparisonIdx + 1) % 1000;
      box.innerHTML = renderTonnageTotalBoxInnerHtml(gam, state.tonnageComparisonIdx);
      bindSwapTonnageButton();
    });
  }
  bindSwapTonnageButton();

  dom.main.querySelectorAll('[data-ach-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.achievementFilter = btn.dataset.achFilter;
      dom.main.querySelectorAll('[data-ach-filter]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      const galleryBody = document.getElementById('achievements-gallery-body');
      if (galleryBody) {
        galleryBody.innerHTML = renderAchievementsGalleryInnerHtml(gam, state.achievementFilter);
      }
    });
  });

  dom.main.querySelectorAll('[data-card-session]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sess = state.sessions.find((s) => s.id === btn.dataset.cardSession);
      if (sess) openShareCardModal(sess);
    });
  });

  dom.main.querySelectorAll('[data-copy-session]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const sess = state.sessions.find((s) => s.id === btn.dataset.copySession);
      if (!sess) return;
      const ok = await copyTextToClipboard(formatSessionSummaryText(sess));
      showToast(ok ? 'Resumo copiado!' : 'Não foi possível copiar o resumo.', ok ? 'success' : 'error');
    });
  });

  document.getElementById('rep-ex-select')?.addEventListener('change', (e) => {
    state.reportExerciseId = e.target.value;
    renderReportsTab();
  });

  dom.main.querySelectorAll('[data-rep-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.reportMetric = btn.dataset.repMetric;
      renderReportsTab();
    });
  });

  dom.main.querySelectorAll('[data-toggle-session]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.toggleSession;
      if (state.expandedSessions.has(id)) state.expandedSessions.delete(id);
      else state.expandedSessions.add(id);
      renderReportsTab();
    });
  });

  dom.main.querySelectorAll('[data-delete-session]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Excluir esta sessão do histórico?')) return;
      await storage.deleteSession(btn.dataset.deleteSession);
      state.sessions = await storage.getSessions();
      showToast('Sessão removida.', 'info');
      renderReportsTab();
    });
  });

  bindChartInteractions();
}

function getProgressionMetricMeta(trackingType) {
  if (trackingType === 'reps_only') return { label: 'Máx Reps / Série', unit: 'reps' };
  if (trackingType === 'time_seconds') return { label: 'Máx Tempo / Série', unit: 's' };
  if (state.reportMetric === 'volume') return { label: 'Volume Total', unit: 'kg' };
  return { label: 'Carga Máxima', unit: 'kg' };
}

function buildExerciseProgressionPoints(exerciseId, trackingType) {
  const ordered = [...state.sessions].reverse();
  const points = [];

  for (const sess of ordered) {
    const exLog = (sess.exercises || []).find((e) => e.exerciseId === exerciseId);
    if (!exLog) continue;
    const done = (exLog.sets || []).filter((s) => s.done);
    if (done.length === 0) continue;

    let value = 0;
    let detail = '';
    if (trackingType === 'reps_only') {
      value = Math.max(...done.map((s) => Number(s.reps) || 0));
      detail = `${done.map((s) => s.reps).join(', ')} reps`;
    } else if (trackingType === 'time_seconds') {
      value = Math.max(...done.map((s) => Number(s.seconds) || 0));
      detail = `${done.map((s) => `${s.seconds}s`).join(', ')}`;
    } else if (state.reportMetric === 'volume') {
      const mult = exLog.plateMode === 'double_dumbbell' ? 2 : 1;
      value = done.reduce((acc, s) => acc + (Number(s.weight) || 0) * mult * (Number(s.reps) || 0), 0);
      detail = `${done.length} séries`;
    } else {
      value = Math.max(...done.map((s) => Number(s.weight) || 0));
      detail = done.map((s) => `${formatKg(s.weight)}kg×${s.reps}`).join(', ');
    }

    points.push({ date: sess.date, value, detail });
  }
  return points;
}

// ============================================================================
// ABA 4: PESO (GANHO DE PESO ACUMULADO + MÉDIA MÓVEL 7 DIAS)
// ============================================================================
function renderWeightTab() {
  const sorted = [...state.weights].sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  const goalKg = state.settings?.weightGoalKg ? Number(state.settings.weightGoalKg) : null;

  const first = sorted[0] || null;
  const latest = sorted[sorted.length - 1] || null;
  const totalGain = first && latest ? Number(latest.weightKg) - Number(first.weightKg) : null;
  const ma7Series = sorted.length > 0 ? compute7DayMovingAverage(sorted) : [];
  const latestMa7 = ma7Series.length > 0 ? ma7Series[ma7Series.length - 1] : null;
  const remainingGoal = goalKg && latest ? goalKg - Number(latest.weightKg) : null;

  const editingEntry = state.editingWeightId ? sorted.find((w) => w.id === state.editingWeightId) : null;

  dom.main.innerHTML = `
    <div class="section-stack">
      <div class="section-header">
        <div>
          <h2>Evolução de Peso</h2>
          <p class="section-sub">Acompanhe o ganho acumulado desde a primeira pesagem e a média de 7 dias.</p>
        </div>
      </div>

      <!-- 4 Cards de Resumo -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Ganho Total</span>
          <strong class="kpi-value ${totalGain !== null && totalGain >= 0 ? 'text-success' : 'text-warning'}">
            ${totalGain !== null ? formatSignedKg(totalGain) : '—'}
          </strong>
          <span class="kpi-sub">${first ? `Desde ${formatBrDate(first.date)}` : 'Sem pesagens'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Peso Atual</span>
          <strong class="kpi-value text-primary">${latest ? `${formatDecimal(latest.weightKg, 1)} kg` : '—'}</strong>
          <span class="kpi-sub">${latest ? formatBrDate(latest.date) : 'Registre abaixo'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Média 7 Dias</span>
          <strong class="kpi-value text-warning">${latestMa7 !== null ? `${formatDecimal(latestMa7, 1)} kg` : '—'}</strong>
          <span class="kpi-sub">tendência sem ruído</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Falta p/ Meta</span>
          <strong class="kpi-value ${remainingGoal !== null && remainingGoal <= 0 ? 'text-success' : ''}">
            ${
              goalKg === null
                ? 'Sem meta'
                : remainingGoal === null
                ? `${formatDecimal(goalKg, 1)} kg`
                : remainingGoal <= 0
                ? 'Atingida! 🎉'
                : `${formatDecimal(remainingGoal, 1)} kg`
            }
          </strong>
          <span class="kpi-sub">${goalKg ? `Alvo: ${formatDecimal(goalKg, 1)} kg` : 'Defina abaixo'}</span>
        </div>
      </section>

      <!-- Gráfico Principal -->
      <section class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="segmented">
          <button type="button" class="segmented-btn ${state.weightChartMode === 'cumulative' ? 'active' : ''}" data-wmode="cumulative">
            Ganho Acumulado (+kg)
          </button>
          <button type="button" class="segmented-btn ${state.weightChartMode === 'bodyweight' ? 'active' : ''}" data-wmode="bodyweight">
            Peso + Média 7d
          </button>
        </div>

        ${renderWeightChart(sorted, { mode: state.weightChartMode, goalKg })}
      </section>

      <!-- Formulário de Pesagem + Meta -->
      <div class="weight-forms-grid">
        <section class="card">
          <h3 style="margin:0 0 10px;font-size:1rem;">${editingEntry ? 'Editar Pesagem' : 'Registrar Pesagem'}</h3>
          <form id="weight-form" class="form-grid">
            <div class="form-grid-2">
              <div class="field">
                <label for="wt-kg">Peso (kg) *</label>
                <input id="wt-kg" type="number" inputmode="decimal" step="0.1" min="25" max="250" class="input" required placeholder="Ex.: 74.5" value="${editingEntry ? editingEntry.weightKg : ''}" />
              </div>
              <div class="field">
                <label for="wt-date">Data *</label>
                <input id="wt-date" type="date" class="input" required value="${editingEntry ? editingEntry.date : toLocalIsoDate(new Date())}" />
              </div>
            </div>
            <div class="field">
              <label for="wt-note">Nota opcional</label>
              <input id="wt-note" type="text" class="input" placeholder="Ex.: em jejum, após treino..." value="${esc(editingEntry?.note || '')}" />
            </div>
            <div style="display:flex;gap:8px;">
              <button type="submit" class="btn btn-primary" style="flex:1;">${editingEntry ? 'Atualizar Pesagem' : '+ Salvar Pesagem'}</button>
              ${editingEntry ? `<button type="button" class="btn btn-ghost" id="btn-cancel-edit-wt">Cancelar</button>` : ''}
            </div>
          </form>
        </section>

        <section class="card">
          <h3 style="margin:0 0 10px;font-size:1rem;">Meta de Peso</h3>
          <form id="weight-goal-form" style="display:flex;gap:8px;align-items:flex-end;">
            <div class="field" style="flex:1;">
              <label for="wt-goal-input">Meta desejada (kg)</label>
              <input id="wt-goal-input" type="number" inputmode="decimal" step="0.1" min="30" max="250" class="input" placeholder="Ex.: 80.0" value="${goalKg ?? ''}" />
            </div>
            <button type="submit" class="btn btn-success">Salvar Meta</button>
          </form>
        </section>
      </div>

      <!-- Histórico de Pesagens -->
      <section class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="section-header">
          <h2>Histórico de Pesagens (${sorted.length})</h2>
        </div>
        ${
          sorted.length === 0
            ? `<div class="chart-empty">Nenhuma pesagem registrada ainda.</div>`
            : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${[...sorted]
              .reverse()
              .map((w) => {
                const delta = first ? Number(w.weightKg) - Number(first.weightKg) : 0;
                return `
                  <div class="weight-row">
                    <div class="weight-row-main">
                      <div>
                        <span class="weight-row-kg">${formatDecimal(w.weightKg, 1)} kg</span>
                        <span class="badge ${delta >= 0 ? 'badge-success' : 'badge-warning'}" style="margin-left:6px;">${formatSignedKg(delta)}</span>
                      </div>
                      <div class="weight-row-sub">${formatBrDate(w.date)}${w.note ? ` · ${esc(w.note)}` : ''}</div>
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn btn-ghost btn-sm" data-edit-wt="${esc(w.id)}">Editar</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-wt="${esc(w.id)}">✕</button>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        }
      </section>

      ${renderBodyMeasurementsSectionHtml()}
    </div>
  `;

  dom.main.querySelectorAll('[data-wmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.weightChartMode = btn.dataset.wmode;
      renderWeightTab();
    });
  });

  document.getElementById('weight-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const kg = Number(document.getElementById('wt-kg').value);
    const date = document.getElementById('wt-date').value;
    const note = document.getElementById('wt-note').value;
    if (!Number.isFinite(kg) || kg <= 0 || !date) return;

    await storage.saveWeight({
      id: state.editingWeightId || undefined,
      weightKg: kg,
      date,
      note
    });
    state.weights = await storage.getWeights();
    state.editingWeightId = null;
    showToast('Pesagem salva!', 'success');
    renderWeightTab();
  });

  document.getElementById('btn-cancel-edit-wt')?.addEventListener('click', () => {
    state.editingWeightId = null;
    renderWeightTab();
  });

  document.getElementById('weight-goal-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = document.getElementById('wt-goal-input').value;
    const nextGoal = val ? Number(val) : null;
    state.settings = await storage.saveSettings({ weightGoalKg: nextGoal });
    showToast(nextGoal ? `Meta definida para ${formatDecimal(nextGoal, 1)} kg!` : 'Meta removida.', 'success');
    renderWeightTab();
  });

  dom.main.querySelectorAll('[data-edit-wt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingWeightId = btn.dataset.editWt;
      renderWeightTab();
      document.getElementById('wt-kg')?.focus();
    });
  });

  dom.main.querySelectorAll('[data-del-wt]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Excluir este registro de peso?')) return;
      await storage.deleteWeight(btn.dataset.delWt);
      state.weights = await storage.getWeights();
      if (state.editingWeightId === btn.dataset.delWt) state.editingWeightId = null;
      showToast('Registro excluído.', 'info');
      renderWeightTab();
    });
  });

  bindBodyMeasurementsEvents();
  bindChartInteractions();
}

function renderBodyMeasurementsSectionHtml() {
  const stats = computeBodyMeasurementStats(state.bodyMeasurements);
  const isOpen = state.measurementsExpanded;
  const sortedNewest = [...state.bodyMeasurements].sort(
    (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.createdAt || 0) - (a.createdAt || 0)
  );

  const compactPreview =
    stats.activeParts.length > 0
      ? stats.activeParts
          .map((p) => `${p.shortLabel}: ${p.formattedLatest}${p.formattedDelta ? ` (${p.formattedDelta})` : ''}`)
          .join(' · ')
      : 'Registro periódico (a cada 2–4 semanas) — todos os campos são opcionais.';

  return `
    <section class="card measurements-card" aria-label="Medidas Corporais em centímetros">
      <button type="button" class="measurements-toggle" id="btn-toggle-measurements" aria-expanded="${isOpen}">
        <div class="measurements-toggle-left">
          <div class="measurements-title-row">
            <h2>📏 Medidas Corporais (cm)</h2>
            <span class="badge ${stats.totalEntries > 0 ? 'badge-primary' : ''}">
              ${stats.totalEntries > 0 ? `${stats.totalEntries} reg.` : 'Opcional'}
            </span>
          </div>
          <div class="measurements-preview">${esc(compactPreview)}</div>
        </div>
        <span class="measurements-chevron" aria-hidden="true">${isOpen ? '▴' : '▾'}</span>
      </button>

      ${
        isOpen
          ? `
        <div class="measurements-body">
          ${
            stats.activeParts.length > 0
              ? `
            <div class="measurements-summary-grid">
              ${stats.parts
                .map((p) => {
                  const deltaClass =
                    p.deltaCm === null
                      ? ''
                      : p.key === 'waistCm'
                      ? p.deltaCm <= 0
                        ? 'badge-success'
                        : 'badge-warning'
                      : p.deltaCm >= 0
                      ? 'badge-success'
                      : 'badge-warning';
                  return `
                    <div class="measurement-stat-tile">
                      <span class="measurement-stat-label">${esc(p.shortLabel)}</span>
                      <strong class="measurement-stat-val">${esc(p.formattedLatest)}</strong>
                      ${
                        p.deltaCm !== null
                          ? `<span class="badge ${deltaClass} measurement-delta-badge">${esc(p.formattedDelta)}</span>`
                          : `<span class="measurement-stat-sub">${p.hasData ? `1º reg. (${formatBrDate(p.latestDate)})` : 'Sem registro'}</span>`
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          `
              : ''
          }

          <form id="measurements-form" class="form-grid card-subtle">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong style="font-size:0.9rem;">Nova medição (preencha só o que mediu hoje)</strong>
              <span style="font-size:0.74rem;color:var(--text-muted);">Todos os campos são opcionais</span>
            </div>

            <div class="field">
              <label for="bm-date">Data</label>
              <input id="bm-date" type="date" class="input" required value="${toLocalIsoDate(new Date())}" />
            </div>

            <div class="form-grid-2">
              ${BODY_MEASUREMENT_FIELDS.map(
                (f) => `
                <div class="field">
                  <label for="bm-${f.key}">${esc(f.label)} (cm)</label>
                  <input id="bm-${f.key}" type="number" inputmode="decimal" step="0.1" min="10" max="250" class="input" placeholder="${esc(f.placeholder)}" />
                </div>
              `
              ).join('')}
            </div>

            <div class="field">
              <label for="bm-note">Nota opcional</label>
              <input id="bm-note" type="text" class="input" placeholder="Ex.: braço relaxado, jejum, pós-treino..." />
            </div>

            <button type="submit" class="btn btn-primary btn-block">+ Salvar Medidas</button>
          </form>

          <div class="measurements-history-wrap">
            <div class="measurements-history-head">
              <strong>Histórico de Medições (${sortedNewest.length})</strong>
            </div>
            ${
              sortedNewest.length === 0
                ? `<div class="chart-empty">Nenhuma medida corporal salva ainda.</div>`
                : `
              <div class="measurements-history-list">
                ${sortedNewest
                  .map((m) => {
                    const chips = BODY_MEASUREMENT_FIELDS.filter(
                      (f) => m[f.key] !== null && m[f.key] !== undefined && Number(m[f.key]) > 0
                    ).map((f) => `<span class="badge">${esc(f.shortLabel)}: ${formatCmPtBr(m[f.key])} cm</span>`);

                    return `
                      <div class="measurement-history-row">
                        <div class="measurement-history-main">
                          <div class="measurement-history-date">${formatBrDate(m.date)}</div>
                          <div class="badge-row">${chips.join('')}</div>
                          ${m.note ? `<div class="weight-row-sub">${esc(m.note)}</div>` : ''}
                        </div>
                        <button type="button" class="btn btn-danger btn-sm" data-del-bm="${esc(m.id)}" aria-label="Excluir medição de ${formatBrDate(m.date)}">✕</button>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            }
          </div>
        </div>
      `
          : ''
      }
    </section>
  `;
}

function bindBodyMeasurementsEvents() {
  document.getElementById('btn-toggle-measurements')?.addEventListener('click', () => {
    state.measurementsExpanded = !state.measurementsExpanded;
    renderWeightTab();
  });

  document.getElementById('measurements-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = document.getElementById('bm-date')?.value || toLocalIsoDate(new Date());
    const waistCm = document.getElementById('bm-waistCm')?.value;
    const chestCm = document.getElementById('bm-chestCm')?.value;
    const armCm = document.getElementById('bm-armCm')?.value;
    const thighCm = document.getElementById('bm-thighCm')?.value;
    const note = document.getElementById('bm-note')?.value || '';

    const hasAny = [waistCm, chestCm, armCm, thighCm].some((v) => v !== '' && Number(v) > 0);
    if (!hasAny) {
      showToast('Preencha pelo menos uma medida (em cm) para salvar.', 'error');
      return;
    }

    await storage.saveBodyMeasurement({
      date,
      waistCm: waistCm || null,
      chestCm: chestCm || null,
      armCm: armCm || null,
      thighCm: thighCm || null,
      note
    });
    state.bodyMeasurements = await storage.getBodyMeasurements();
    showToast('Medidas corporais salvas!', 'success');
    renderWeightTab();
  });

  dom.main.querySelectorAll('[data-del-bm]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Excluir este registro de medidas corporais?')) return;
      await storage.deleteBodyMeasurement(btn.dataset.delBm);
      state.bodyMeasurements = await storage.getBodyMeasurements();
      showToast('Registro de medidas excluído.', 'info');
      renderWeightTab();
    });
  });
}

// ============================================================================
// INTERAÇÕES DE GRÁFICOS E HEATMAP (TOQUE + MOUSE)
// ============================================================================
function bindChartInteractions() {
  dom.main.querySelectorAll('[data-chart-interactive="true"]').forEach((wrap) => {
    const tipEl = wrap.querySelector('.chart-tooltip');
    if (!tipEl) return;
    wrap.querySelectorAll('.chart-point').forEach((pt) => {
      const show = () => { tipEl.textContent = pt.dataset.tip || ''; };
      pt.addEventListener('mouseenter', show);
      pt.addEventListener('focus', show);
      pt.addEventListener('click', show);
    });
  });

  dom.main.querySelectorAll('[data-heatmap-interactive="true"]').forEach((box) => {
    const tipEl = box.querySelector('.heatmap-tooltip');
    if (!tipEl) return;
    box.querySelectorAll('.heatmap-cell[data-tip]').forEach((cell) => {
      const show = () => { tipEl.textContent = cell.dataset.tip || ''; };
      cell.addEventListener('mouseenter', show);
      cell.addEventListener('focus', show);
      cell.addEventListener('click', show);
    });
  });
}

// ============================================================================
// NAVEGAÇÃO E INICIALIZAÇÃO
// ============================================================================
function updateNavActiveState() {
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    const active = btn.dataset.tab === state.tab;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

function renderApp() {
  updateNavActiveState();
  if (state.tab === 'train') renderTrainTab();
  else if (state.tab === 'builder') renderBuilderTab();
  else if (state.tab === 'reports') renderReportsTab();
  else if (state.tab === 'weight') renderWeightTab();

  // Mostra barra discreta para voltar ao treino se usuário navegar para outra aba durante sessão ativa
  const resumeHtml = renderResumeWorkoutBannerIfNeeded();
  if (resumeHtml) {
    dom.main.insertAdjacentHTML('afterbegin', resumeHtml);
    document.getElementById('btn-resume-active-workout')?.addEventListener('click', () => {
      state.tab = 'train';
      renderApp();
    });
  }
}

async function loadAllData() {
  await storage.init();
  const [authUser, settings, exercises, routines, sessions, weights, bodyMeasurements, activeWorkout] = await Promise.all([
    storage.getAuthUser(),
    storage.getSettings(),
    storage.getExercises(),
    storage.getRoutines(),
    storage.getSessions(),
    storage.getWeights(),
    storage.getBodyMeasurements(),
    storage.getActiveWorkout()
  ]);
  state.authUser = authUser;
  state.syncStatus = storage.getSyncStatus();
  state.settings = settings;
  state.exercises = exercises;
  rebuildExerciseMap();
  state.routines = routines;
  state.sessions = sessions;
  state.weights = weights;
  state.bodyMeasurements = bodyMeasurements;
  state.activeWorkout = activeWorkout;
}

function bindGlobalControls() {
  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      if (state.tab !== 'builder') state.editingRoutine = null;
      renderApp();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });

  document.getElementById('btn-open-safety')?.addEventListener('click', openSafetyModal);
  document.getElementById('btn-open-plates-quick')?.addEventListener('click', () => openPlateVisualizerModal('single_dumbbell', 8));
  document.getElementById('btn-open-settings')?.addEventListener('click', openSettingsModal);

  document.getElementById('btn-timer-minus')?.addEventListener('click', () => adjustRestTimer(-15));
  document.getElementById('btn-timer-plus')?.addEventListener('click', () => adjustRestTimer(15));
  document.getElementById('btn-timer-skip')?.addEventListener('click', () => stopRestTimer(true));
}

function showPwaUpdateBanner() {
  state.pwaUpdateReady = true;
  const banner = dom.pwaUpdateBanner;
  if (!banner) return;

  banner.innerHTML = `
    <div class="pwa-update-actions" style="flex:1;justify-content:space-between;">
      <button type="button" class="btn btn-primary btn-sm" id="btn-pwa-update-now" style="flex:1;">Nova versão disponível — Atualizar</button>
      <button type="button" class="icon-btn" id="btn-pwa-update-dismiss" aria-label="Dispensar aviso" style="width:34px;height:34px;">✕</button>
    </div>
  `;
  banner.classList.remove('hidden');

  document.getElementById('btn-pwa-update-now')?.addEventListener('click', async () => {
    if (state.activeWorkout) {
      await storage.saveActiveWorkout(state.activeWorkout);
    }
    window.location.reload();
  });

  document.getElementById('btn-pwa-update-dismiss')?.addEventListener('click', () => {
    banner.classList.add('hidden');
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const hadController = Boolean(navigator.serviceWorker.controller);

    // Nunca recarrega automaticamente (especialmente durante treino ativo) — apenas exibe o banner discreto
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) {
        showPwaUpdateBanner();
      }
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./service-worker.js')
        .then((registration) => {
          if (registration.waiting && navigator.serviceWorker.controller) {
            showPwaUpdateBanner();
          }

          registration.addEventListener('updatefound', () => {
            const newWorker = registration.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                showPwaUpdateBanner();
              }
            });
          });
        })
        .catch((err) => {
          console.warn('[PWA] Service Worker não registrado:', err);
        });
    });
  }
}

async function bootstrap() {
  bindGlobalControls();

  storage.onAuthChange((user) => {
    state.authUser = user;
    renderHeaderAuth();
    if (!dom.modalOverlay.classList.contains('hidden') && document.getElementById('settings-form')) {
      openSettingsModal();
    }
  });

  storage.onSyncStatusChange((status) => {
    state.syncStatus = status;
    renderHeaderAuth();
    const pill = document.getElementById('settings-sync-pill');
    if (pill) {
      const meta = getSyncBadgeMeta(status);
      pill.className = `sync-pill ${meta.cls}`;
      pill.textContent = meta.full;
    }
  });

  storage.onDataUpdated(async () => {
    await loadAllData();
    renderHeaderAuth();
    renderApp();
    showToast('Dados sincronizados com a nuvem ☁️', 'success');
  });

  await loadAllData();
  renderHeaderAuth();
  if (state.activeWorkout) {
    startElapsedClockLoop();
    requestWakeLock();
  }
  renderApp();
  registerServiceWorker();
}

bootstrap();
