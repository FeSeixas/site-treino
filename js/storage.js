/**
 * Camada de Persistência Híbrida Assíncrona (localStorage + Firebase Auth/Firestore)
 * -----------------------------------------------------------------------------
 * - localStorage atua como cache imediato (abertura instantânea e uso 100% offline).
 * - Quando `js/firebase-config.js` estiver configurado e o usuário fizer login com Google,
 *   cada coleção é sincronizada em `users/{uid}/data/{docId}` com timestamp `updatedAt`:
 *   docs: `settings`, `routines`, `exercises`, `sessions`, `weights`.
 * - Se `firebaseConfig` ainda estiver com placeholders, o app roda 100% local sem erros.
 */

import { DEFAULT_EXERCISES, DEFAULT_ROUTINES } from './data.js';
import { firebaseConfig, FIREBASE_SDK_VERSION, isFirebaseConfigured } from './firebase-config.js';

export const DEFAULT_START_DATE = '2027-01-01';

const STORAGE_KEYS = {
  settings: 'ft_v1_settings',
  exercises: 'ft_v1_exercises',
  routines: 'ft_v1_routines',
  sessions: 'ft_v1_sessions',
  weights: 'ft_v1_weights',
  bodyMeasurements: 'ft_v1_body_measurements',
  activeWorkout: 'ft_v1_active_workout',
  syncMeta: 'ft_v1_sync_meta'
};

const CLOUD_DOCS = ['settings', 'routines', 'exercises', 'sessions', 'weights', 'bodyMeasurements'];

function getDefaultSettings() {
  return {
    startDate: DEFAULT_START_DATE,
    weeklyGoal: 3,
    weightGoalKg: null,
    keepScreenAwake: true,
    timerSound: true
  };
}

function getDefaultSyncMeta() {
  return {
    updatedAt: {
      settings: 0,
      routines: 0,
      exercises: 0,
      sessions: 0,
      weights: 0,
      bodyMeasurements: 0
    },
    pendingSync: [],
    lastSyncedUid: null
  };
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function isOnlineNow() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

class HybridStorageProvider {
  constructor() {
    this.initialized = false;
    this.firebaseLoaded = false;
    this.fb = null; // { app, auth, db, modules: { authMod, fsMod } }
    this.authUser = null; // Firebase User convertido em objeto simples ou null
    this.syncStatus = 'local'; // 'local' | 'synced' | 'saving' | 'offline'
    this.syncInFlight = 0;
    this.syncingCloud = false;

    this.authListeners = new Set();
    this.syncListeners = new Set();
    this.dataListeners = new Set();
  }

  // --------------------------------------------------------------------------
  // Utilitários de leitura/escrita local
  // --------------------------------------------------------------------------
  _read(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return deepClone(fallback);
      return JSON.parse(raw);
    } catch {
      return deepClone(fallback);
    }
  }

  _write(key, value) {
    window.localStorage.setItem(key, JSON.stringify(value));
  }

  _getSyncMeta() {
    const def = getDefaultSyncMeta();
    const stored = this._read(STORAGE_KEYS.syncMeta, def);
    return {
      updatedAt: { ...def.updatedAt, ...(stored.updatedAt || {}) },
      pendingSync: Array.isArray(stored.pendingSync) ? [...new Set(stored.pendingSync)] : [],
      lastSyncedUid: stored.lastSyncedUid || null
    };
  }

  _saveSyncMeta(meta) {
    this._write(STORAGE_KEYS.syncMeta, meta);
  }

  _touchDoc(docId, timestamp = Date.now(), markPending = true) {
    const meta = this._getSyncMeta();
    meta.updatedAt[docId] = timestamp;
    if (markPending && !meta.pendingSync.includes(docId)) {
      meta.pendingSync.push(docId);
    }
    this._saveSyncMeta(meta);
    return timestamp;
  }

  _clearPending(docId) {
    const meta = this._getSyncMeta();
    meta.pendingSync = meta.pendingSync.filter((d) => d !== docId);
    this._saveSyncMeta(meta);
  }

  _setSyncStatus(nextStatus) {
    if (this.syncStatus === nextStatus) return;
    this.syncStatus = nextStatus;
    this.syncListeners.forEach((cb) => {
      try { cb(this.syncStatus); } catch { /* ignore */ }
    });
  }

  _emitAuthChange() {
    const user = this._getPublicUser();
    this.authListeners.forEach((cb) => {
      try { cb(user); } catch { /* ignore */ }
    });
  }

  _emitDataUpdated() {
    this.dataListeners.forEach((cb) => {
      try { cb(); } catch { /* ignore */ }
    });
  }

  _getPublicUser() {
    if (this.authUser) {
      return {
        isAuthenticated: true,
        uid: this.authUser.uid,
        displayName: this.authUser.displayName || 'Usuário Google',
        email: this.authUser.email || '',
        photoURL: this.authUser.photoURL || '',
        provider: 'google'
      };
    }
    return {
      isAuthenticated: false,
      uid: 'local-user',
      displayName: 'Modo Local (Offline)',
      email: '',
      photoURL: '',
      provider: 'localStorage'
    };
  }

  // --------------------------------------------------------------------------
  // Inicialização local + migração 2026 -> 2027 + Firebase opcional
  // --------------------------------------------------------------------------
  async init() {
    if (this.initialized) return true;

    const existingSessions = this._read(STORAGE_KEYS.sessions, null);
    const sessions = Array.isArray(existingSessions) ? existingSessions : [];
    if (!Array.isArray(existingSessions)) {
      this._write(STORAGE_KEYS.sessions, []);
    }

    const existingSettings = this._read(STORAGE_KEYS.settings, null);
    if (!existingSettings) {
      this._write(STORAGE_KEYS.settings, getDefaultSettings());
    } else if (existingSettings.startDate === '2026-01-01' && sessions.length === 0) {
      // Migração automática do padrão antigo para 2027-01-01 quando ainda não há treinos concluídos
      existingSettings.startDate = DEFAULT_START_DATE;
      this._write(STORAGE_KEYS.settings, existingSettings);
    }

    const existingExercises = this._read(STORAGE_KEYS.exercises, null);
    if (!Array.isArray(existingExercises) || existingExercises.length === 0) {
      this._write(STORAGE_KEYS.exercises, deepClone(DEFAULT_EXERCISES));
    } else {
      const byId = new Map(existingExercises.map((e) => [e.id, e]));
      let changed = false;
      for (const def of DEFAULT_EXERCISES) {
        if (!byId.has(def.id)) {
          existingExercises.push(deepClone(def));
          changed = true;
        }
      }
      if (changed) this._write(STORAGE_KEYS.exercises, existingExercises);
    }

    const existingRoutines = this._read(STORAGE_KEYS.routines, null);
    if (!Array.isArray(existingRoutines) || existingRoutines.length === 0) {
      this._write(STORAGE_KEYS.routines, deepClone(DEFAULT_ROUTINES));
    }

    const existingWeights = this._read(STORAGE_KEYS.weights, null);
    if (!Array.isArray(existingWeights)) {
      this._write(STORAGE_KEYS.weights, []);
    }

    const existingMeasurements = this._read(STORAGE_KEYS.bodyMeasurements, null);
    if (!Array.isArray(existingMeasurements)) {
      this._write(STORAGE_KEYS.bodyMeasurements, []);
    }

    this._bindNetworkEvents();
    this.initialized = true;

    // Inicializa Firebase em segundo plano apenas se o arquivo de config estiver preenchido
    if (isFirebaseConfigured()) {
      await this._initFirebaseSafe();
    } else {
      this._setSyncStatus('local');
    }

    return true;
  }

  _bindNetworkEvents() {
    if (typeof window === 'undefined') return;
    window.addEventListener('online', () => {
      if (this.authUser) {
        this.syncNow();
      }
    });
    window.addEventListener('offline', () => {
      if (this.authUser) {
        this._setSyncStatus('offline');
      }
    });
  }

  async _initFirebaseSafe() {
    if (this.firebaseLoaded || !isFirebaseConfigured()) return Boolean(this.fb);
    if (!isOnlineNow()) {
      this._setSyncStatus('offline');
      return false;
    }

    try {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-firestore.js`)
      ]);

      const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);

      this.fb = { app, auth, db, authMod, fsMod };
      this.firebaseLoaded = true;

      // Processa retorno de signInWithRedirect (mobile/PWA quando popup é bloqueado)
      try {
        await authMod.getRedirectResult(auth);
      } catch (redirErr) {
        console.warn('[Firebase Auth] Redirect result:', redirErr?.code || redirErr);
      }

      authMod.onAuthStateChanged(auth, async (user) => {
        if (user) {
          this.authUser = {
            uid: user.uid,
            displayName: user.displayName || '',
            email: user.email || '',
            photoURL: user.photoURL || ''
          };
          this._emitAuthChange();
          await this._syncWithCloudOnLogin();
        } else {
          this.authUser = null;
          this._setSyncStatus('local');
          this._emitAuthChange();
        }
      });

      return true;
    } catch (err) {
      console.warn('[Firebase] Não foi possível carregar SDK (usando modo local):', err);
      this._setSyncStatus(isOnlineNow() ? 'local' : 'offline');
      return false;
    }
  }

  // --------------------------------------------------------------------------
  // Autenticação Google (Popup com fallback automático para Redirect)
  // --------------------------------------------------------------------------
  async signInWithGoogle() {
    if (!isFirebaseConfigured()) {
      return {
        ok: false,
        reason: 'not_configured',
        message: 'Preencha suas credenciais em js/firebase-config.js para ativar o Login com Google e sincronização.'
      };
    }

    if (!isOnlineNow()) {
      return {
        ok: false,
        reason: 'offline',
        message: 'Sem conexão com a internet. O app continua salvando localmente.'
      };
    }

    const ready = await this._initFirebaseSafe();
    if (!ready || !this.fb) {
      return {
        ok: false,
        reason: 'sdk_error',
        message: 'Não foi possível conectar ao Firebase agora. Tente novamente em instantes.'
      };
    }

    const { auth, authMod } = this.fb;
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      await authMod.signInWithPopup(auth, provider);
      return { ok: true, method: 'popup' };
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, reason: 'cancelled', message: 'Login cancelado.' };
      }

      // Fallback automático para Redirect em navegadores mobile/PWA que bloqueiam popups
      const shouldRedirect =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported' ||
        code === 'auth/internal-error';

      if (shouldRedirect) {
        try {
          await authMod.signInWithRedirect(auth, provider);
          return { ok: true, method: 'redirect' };
        } catch (redirErr) {
          return {
            ok: false,
            reason: 'error',
            message: redirErr?.message || 'Erro ao redirecionar para login Google.'
          };
        }
      }

      return {
        ok: false,
        reason: 'error',
        message: err?.message || 'Erro ao autenticar com o Google.'
      };
    }
  }

  async signOutGoogle() {
    if (!this.fb || !this.authUser) {
      this.authUser = null;
      this._setSyncStatus('local');
      this._emitAuthChange();
      return { ok: true };
    }
    try {
      await this.fb.authMod.signOut(this.fb.auth);
      this.authUser = null;
      this._setSyncStatus('local');
      this._emitAuthChange();
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err?.message || 'Erro ao sair da conta.' };
    }
  }

  // --------------------------------------------------------------------------
  // Sincronização Cloud Firestore: users/{uid}/data/{docId}
  // --------------------------------------------------------------------------
  _getLocalDocData(docId) {
    if (docId === 'settings') return { ...getDefaultSettings(), ...this._read(STORAGE_KEYS.settings, getDefaultSettings()) };
    if (docId === 'routines') return this._read(STORAGE_KEYS.routines, DEFAULT_ROUTINES);
    if (docId === 'exercises') return this._read(STORAGE_KEYS.exercises, DEFAULT_EXERCISES);
    if (docId === 'sessions') return this._read(STORAGE_KEYS.sessions, []);
    if (docId === 'weights') return this._read(STORAGE_KEYS.weights, []);
    if (docId === 'bodyMeasurements') return this._read(STORAGE_KEYS.bodyMeasurements, []);
    return null;
  }

  _setLocalDocData(docId, data) {
    const key = STORAGE_KEYS[docId];
    if (!key) return;
    this._write(key, data);
  }

  _hasLocalUserData() {
    const sessions = this._getLocalDocData('sessions');
    const weights = this._getLocalDocData('weights');
    const bodyMeasurements = this._getLocalDocData('bodyMeasurements');
    const exercises = this._getLocalDocData('exercises');
    const routines = this._getLocalDocData('routines');
    const settings = this._getLocalDocData('settings');
    const meta = this._getSyncMeta();

    if (sessions.length > 0 || weights.length > 0 || bodyMeasurements.length > 0) return true;
    if (exercises.some((e) => e.isCustom || (e.videoUrl && e.videoUrl.trim()))) return true;
    if (routines.length !== DEFAULT_ROUTINES.length) return true;
    if (JSON.stringify(routines) !== JSON.stringify(DEFAULT_ROUTINES)) return true;
    if (settings.startDate !== DEFAULT_START_DATE || settings.weightGoalKg !== null || settings.weeklyGoal !== 3) return true;
    if (CLOUD_DOCS.some((d) => (meta.updatedAt[d] || 0) > 0)) return true;
    return false;
  }

  async _pushDocToCloud(docId, explicitData = null, explicitUpdatedAt = null) {
    if (!this.authUser || !this.fb) return false;
    if (!isOnlineNow()) {
      this._setSyncStatus('offline');
      return false;
    }

    const { db, fsMod } = this.fb;
    const data = explicitData !== null ? explicitData : this._getLocalDocData(docId);
    const meta = this._getSyncMeta();
    const updatedAt = explicitUpdatedAt || meta.updatedAt[docId] || Date.now();

    this.syncInFlight++;
    this._setSyncStatus('saving');

    try {
      const ref = fsMod.doc(db, 'users', this.authUser.uid, 'data', docId);
      await fsMod.setDoc(ref, {
        data,
        updatedAt,
        schemaVersion: 1
      });
      this._clearPending(docId);
      this.syncInFlight = Math.max(0, this.syncInFlight - 1);
      if (this.syncInFlight === 0) {
        this._setSyncStatus(isOnlineNow() ? 'synced' : 'offline');
      }
      return true;
    } catch {
      this.syncInFlight = Math.max(0, this.syncInFlight - 1);
      this._touchDoc(docId, updatedAt, true);
      this._setSyncStatus('offline');
      return false;
    }
  }

  _mergeArrayById(localArr, cloudArr, getItemTime) {
    const map = new Map();
    for (const item of cloudArr || []) {
      if (item && item.id) map.set(item.id, deepClone(item));
    }
    for (const item of localArr || []) {
      if (!item || !item.id) continue;
      if (!map.has(item.id)) {
        map.set(item.id, deepClone(item));
      } else {
        const existing = map.get(item.id);
        const localTs = getItemTime(item);
        const cloudTs = getItemTime(existing);
        if (localTs >= cloudTs) {
          map.set(item.id, deepClone(item));
        }
      }
    }
    return Array.from(map.values());
  }

  _mergeExercisesById(localArr, cloudArr) {
    const map = new Map();
    // Base padrão primeiro para garantir integridade da biblioteca
    for (const def of DEFAULT_EXERCISES) {
      map.set(def.id, deepClone(def));
    }
    for (const item of cloudArr || []) {
      if (item && item.id) map.set(item.id, { ...(map.get(item.id) || {}), ...deepClone(item) });
    }
    for (const item of localArr || []) {
      if (!item || !item.id) continue;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, deepClone(item));
      } else {
        const localTs = item.updatedAt || 0;
        const cloudTs = existing.updatedAt || 0;
        const merged = localTs >= cloudTs ? { ...existing, ...deepClone(item) } : { ...deepClone(item), ...existing };
        // Preserva link de vídeo caso exista em apenas um dos lados
        if (!merged.videoUrl && (item.videoUrl || existing.videoUrl)) {
          merged.videoUrl = item.videoUrl || existing.videoUrl;
        }
        map.set(item.id, merged);
      }
    }
    return Array.from(map.values());
  }

  async _syncWithCloudOnLogin() {
    if (!this.authUser || !this.fb || this.syncingCloud) return;
    if (!isOnlineNow()) {
      this._setSyncStatus('offline');
      return;
    }

    this.syncingCloud = true;
    this._setSyncStatus('saving');

    try {
      const { db, fsMod } = this.fb;
      const uid = this.authUser.uid;
      const meta = this._getSyncMeta();

      // Lê todos os 5 documentos em paralelo do Firestore
      const snapshots = await Promise.all(
        CLOUD_DOCS.map((docId) => fsMod.getDoc(fsMod.doc(db, 'users', uid, 'data', docId)))
      );

      const cloudMap = {};
      let hasCloudData = false;
      CLOUD_DOCS.forEach((docId, idx) => {
        const snap = snapshots[idx];
        if (snap.exists()) {
          const val = snap.data();
          if (val && val.data !== undefined) {
            cloudMap[docId] = { data: val.data, updatedAt: Number(val.updatedAt) || 0 };
            hasCloudData = true;
          }
        }
      });

      const hasLocalData = this._hasLocalUserData();
      const now = Date.now();
      let localChanged = false;
      const docsToPush = [];

      if (!hasCloudData) {
        // Caso 1: Nuvem vazia -> envia todos os dados locais para o Firestore
        for (const docId of CLOUD_DOCS) {
          const ts = meta.updatedAt[docId] || now;
          meta.updatedAt[docId] = ts;
          docsToPush.push({ docId, data: this._getLocalDocData(docId), updatedAt: ts });
        }
      } else if (!hasLocalData) {
        // Caso 2: Nuvem tem dados e local está vazio/padrão -> baixa tudo da nuvem
        for (const docId of CLOUD_DOCS) {
          if (cloudMap[docId]) {
            let incoming = cloudMap[docId].data;
            if (docId === 'settings') incoming = { ...getDefaultSettings(), ...incoming };
            if (docId === 'exercises') incoming = this._mergeExercisesById([], incoming);
            this._setLocalDocData(docId, incoming);
            meta.updatedAt[docId] = cloudMap[docId].updatedAt || now;
            localChanged = true;
          } else {
            docsToPush.push({ docId, data: this._getLocalDocData(docId), updatedAt: now });
            meta.updatedAt[docId] = now;
          }
        }
      } else {
        // Caso 3: Ambos têm dados -> merge inteligente por ID em sessions/weights/exercises
        // e prioridade pelo updatedAt mais recente em settings/routines
        for (const docId of CLOUD_DOCS) {
          const localData = this._getLocalDocData(docId);
          const localTs = meta.updatedAt[docId] || 0;
          const cloudEntry = cloudMap[docId];

          if (!cloudEntry) {
            const ts = localTs || now;
            meta.updatedAt[docId] = ts;
            docsToPush.push({ docId, data: localData, updatedAt: ts });
            continue;
          }

          const cloudData = cloudEntry.data;
          const cloudTs = cloudEntry.updatedAt || 0;

          if (docId === 'sessions') {
            const merged = this._mergeArrayById(localData, cloudData, (s) =>
              Number(s.updatedAt) || new Date(s.endedAt || s.date || 0).getTime() || 0
            );
            merged.sort((a, b) => new Date(b.endedAt || b.date) - new Date(a.endedAt || a.date));
            const mergedTs = Math.max(localTs, cloudTs, now);
            this._setLocalDocData('sessions', merged);
            meta.updatedAt.sessions = mergedTs;
            localChanged = true;
            if (JSON.stringify(merged) !== JSON.stringify(cloudData)) {
              docsToPush.push({ docId: 'sessions', data: merged, updatedAt: mergedTs });
            }
          } else if (docId === 'weights' || docId === 'bodyMeasurements') {
            const merged = this._mergeArrayById(localData, cloudData, (w) =>
              Number(w.updatedAt) || Number(w.createdAt) || 0
            );
            merged.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
            const mergedTs = Math.max(localTs, cloudTs, now);
            this._setLocalDocData(docId, merged);
            meta.updatedAt[docId] = mergedTs;
            localChanged = true;
            if (JSON.stringify(merged) !== JSON.stringify(cloudData)) {
              docsToPush.push({ docId, data: merged, updatedAt: mergedTs });
            }
          } else if (docId === 'exercises') {
            const merged = this._mergeExercisesById(localData, cloudData);
            const mergedTs = Math.max(localTs, cloudTs, now);
            this._setLocalDocData('exercises', merged);
            meta.updatedAt.exercises = mergedTs;
            localChanged = true;
            if (JSON.stringify(merged) !== JSON.stringify(cloudData)) {
              docsToPush.push({ docId: 'exercises', data: merged, updatedAt: mergedTs });
            }
          } else {
            // settings e routines: vence o updatedAt mais recente
            if (cloudTs > localTs) {
              const nextVal = docId === 'settings' ? { ...getDefaultSettings(), ...cloudData } : cloudData;
              this._setLocalDocData(docId, nextVal);
              meta.updatedAt[docId] = cloudTs;
              localChanged = true;
            } else if (localTs > cloudTs || meta.pendingSync.includes(docId)) {
              const pushTs = localTs || now;
              meta.updatedAt[docId] = pushTs;
              docsToPush.push({ docId, data: localData, updatedAt: pushTs });
            }
          }
        }
      }

      meta.lastSyncedUid = uid;
      meta.pendingSync = [];
      this._saveSyncMeta(meta);

      if (docsToPush.length > 0) {
        await Promise.all(
          docsToPush.map(({ docId, data, updatedAt }) => this._pushDocToCloud(docId, data, updatedAt))
        );
      }

      this._setSyncStatus(isOnlineNow() ? 'synced' : 'offline');
      if (localChanged) {
        this._emitDataUpdated();
      }
    } catch {
      this._setSyncStatus('offline');
    } finally {
      this.syncingCloud = false;
    }
  }

  async syncNow() {
    if (!this.authUser) return false;
    if (!isOnlineNow()) {
      this._setSyncStatus('offline');
      return false;
    }

    const meta = this._getSyncMeta();
    if (meta.pendingSync.length > 0) {
      await Promise.all(meta.pendingSync.map((docId) => this._pushDocToCloud(docId)));
    }
    await this._syncWithCloudOnLogin();
    return true;
  }

  _persistAndSync(docId, data) {
    this._setLocalDocData(docId, data);
    const ts = this._touchDoc(docId, Date.now(), true);
    if (this.authUser) {
      // Dispara envio sem bloquear a UI; mantém pendingSync se falhar offline
      this._pushDocToCloud(docId, data, ts);
    }
  }

  // --------------------------------------------------------------------------
  // API Pública (Assíncrona)
  // --------------------------------------------------------------------------
  async getAuthUser() {
    return this._getPublicUser();
  }

  getSyncStatus() {
    return this.syncStatus;
  }

  onAuthChange(cb) {
    this.authListeners.add(cb);
    return () => this.authListeners.delete(cb);
  }

  onSyncStatusChange(cb) {
    this.syncListeners.add(cb);
    return () => this.syncListeners.delete(cb);
  }

  onDataUpdated(cb) {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  async getSettings() {
    return { ...getDefaultSettings(), ...this._read(STORAGE_KEYS.settings, getDefaultSettings()) };
  }

  async saveSettings(partialOrFull) {
    const current = await this.getSettings();
    const merged = { ...current, ...partialOrFull };
    this._persistAndSync('settings', merged);
    return merged;
  }

  async getExercises() {
    return this._read(STORAGE_KEYS.exercises, DEFAULT_EXERCISES);
  }

  async saveExercise(exercise) {
    const list = await this.getExercises();
    const idx = list.findIndex((e) => e.id === exercise.id);
    const saved = { ...exercise, updatedAt: Date.now() };
    if (!saved.id) {
      saved.id = `ex-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      saved.isCustom = true;
    }
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...saved };
    } else {
      list.unshift(saved);
    }
    this._persistAndSync('exercises', list);
    return saved;
  }

  async updateExerciseVideo(exerciseId, videoUrl) {
    const list = await this.getExercises();
    const idx = list.findIndex((e) => e.id === exerciseId);
    if (idx < 0) return null;
    list[idx] = { ...list[idx], videoUrl: (videoUrl || '').trim(), updatedAt: Date.now() };
    this._persistAndSync('exercises', list);
    return list[idx];
  }

  async deleteExercise(exerciseId) {
    const list = await this.getExercises();
    const filtered = list.filter((e) => e.id !== exerciseId);
    this._persistAndSync('exercises', filtered);
    return filtered;
  }

  async getRoutines() {
    return this._read(STORAGE_KEYS.routines, DEFAULT_ROUTINES);
  }

  async saveRoutine(routine) {
    const list = await this.getRoutines();
    const saved = deepClone(routine);
    saved.updatedAt = Date.now();
    if (!saved.id) {
      saved.id = `routine-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    }
    const idx = list.findIndex((r) => r.id === saved.id);
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.push(saved);
    }
    this._persistAndSync('routines', list);
    return saved;
  }

  async duplicateRoutine(routineId) {
    const list = await this.getRoutines();
    const original = list.find((r) => r.id === routineId);
    if (!original) return null;
    const copy = deepClone(original);
    copy.id = `routine-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    copy.name = `${original.name} (Cópia)`;
    copy.isDefault = false;
    copy.updatedAt = Date.now();
    list.push(copy);
    this._persistAndSync('routines', list);
    return copy;
  }

  async deleteRoutine(routineId) {
    const list = await this.getRoutines();
    const filtered = list.filter((r) => r.id !== routineId);
    this._persistAndSync('routines', filtered);
    return filtered;
  }

  async getSessions() {
    const list = this._read(STORAGE_KEYS.sessions, []);
    return list.sort((a, b) => new Date(b.endedAt || b.date) - new Date(a.endedAt || a.date));
  }

  async saveSession(session) {
    const list = await this.getSessions();
    const saved = deepClone(session);
    saved.updatedAt = Date.now();
    if (!saved.id) {
      saved.id = `session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    }
    const idx = list.findIndex((s) => s.id === saved.id);
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.unshift(saved);
    }
    this._persistAndSync('sessions', list);
    return saved;
  }

  async deleteSession(sessionId) {
    const list = await this.getSessions();
    const filtered = list.filter((s) => s.id !== sessionId);
    this._persistAndSync('sessions', filtered);
    return filtered;
  }

  async getWeights() {
    const list = this._read(STORAGE_KEYS.weights, []);
    return list.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  }

  async saveWeight(entry) {
    const list = await this.getWeights();
    const now = Date.now();
    const saved = {
      id: entry.id || `wt-${now}-${Math.random().toString(36).slice(2, 6)}`,
      date: entry.date,
      weightKg: Math.round(Number(entry.weightKg) * 100) / 100,
      note: (entry.note || '').trim(),
      createdAt: entry.createdAt || now,
      updatedAt: now
    };
    const idx = list.findIndex((w) => w.id === saved.id);
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.push(saved);
    }
    list.sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    this._persistAndSync('weights', list);
    return saved;
  }

  async deleteWeight(weightId) {
    const list = await this.getWeights();
    const filtered = list.filter((w) => w.id !== weightId);
    this._persistAndSync('weights', filtered);
    return filtered;
  }

  async getBodyMeasurements() {
    const list = this._read(STORAGE_KEYS.bodyMeasurements, []);
    if (!Array.isArray(list)) return [];
    return list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.createdAt || 0) - (b.createdAt || 0));
  }

  async saveBodyMeasurement(entry) {
    const list = await this.getBodyMeasurements();
    const now = Date.now();
    const parseOptCm = (val) => {
      if (val === null || val === undefined || val === '') return null;
      const num = Number(val);
      return Number.isFinite(num) && num > 0 ? Math.round(num * 10) / 10 : null;
    };
    const saved = {
      id: entry.id || `bm-${now}-${Math.random().toString(36).slice(2, 6)}`,
      date: entry.date,
      waistCm: parseOptCm(entry.waistCm),
      chestCm: parseOptCm(entry.chestCm),
      armCm: parseOptCm(entry.armCm),
      thighCm: parseOptCm(entry.thighCm),
      note: (entry.note || '').trim(),
      createdAt: entry.createdAt || now,
      updatedAt: now
    };
    const idx = list.findIndex((m) => m.id === saved.id);
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.push(saved);
    }
    list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.createdAt || 0) - (b.createdAt || 0));
    this._persistAndSync('bodyMeasurements', list);
    return saved;
  }

  async deleteBodyMeasurement(measurementId) {
    const list = await this.getBodyMeasurements();
    const filtered = list.filter((m) => m.id !== measurementId);
    this._persistAndSync('bodyMeasurements', filtered);
    return filtered;
  }

  async getActiveWorkout() {
    return this._read(STORAGE_KEYS.activeWorkout, null);
  }

  async saveActiveWorkout(workoutState) {
    if (!workoutState) {
      window.localStorage.removeItem(STORAGE_KEYS.activeWorkout);
      return null;
    }
    this._write(STORAGE_KEYS.activeWorkout, workoutState);
    return workoutState;
  }

  async clearActiveWorkout() {
    window.localStorage.removeItem(STORAGE_KEYS.activeWorkout);
  }

  async exportBackup() {
    const [settings, exercises, routines, sessions, weights, bodyMeasurements] = await Promise.all([
      this.getSettings(),
      this.getExercises(),
      this.getRoutines(),
      this.getSessions(),
      this.getWeights(),
      this.getBodyMeasurements()
    ]);

    return {
      schemaVersion: 1,
      app: 'FernwehTrack',
      exportedAt: new Date().toISOString(),
      data: {
        settings,
        exercises,
        routines,
        sessions,
        weights,
        bodyMeasurements
      }
    };
  }

  async importBackup(payload) {
    if (!payload || typeof payload !== 'object' || !payload.data) {
      throw new Error('Arquivo de backup inválido. Selecione um JSON exportado pelo app.');
    }
    const { settings, exercises, routines, sessions, weights, bodyMeasurements } = payload.data;

    if (settings && typeof settings === 'object') {
      this._persistAndSync('settings', { ...getDefaultSettings(), ...settings });
    }
    if (Array.isArray(exercises) && exercises.length > 0) {
      this._persistAndSync('exercises', exercises);
    }
    if (Array.isArray(routines) && routines.length > 0) {
      this._persistAndSync('routines', routines);
    }
    if (Array.isArray(sessions)) {
      this._persistAndSync('sessions', sessions);
    }
    if (Array.isArray(weights)) {
      this._persistAndSync('weights', weights);
    }
    if (Array.isArray(bodyMeasurements)) {
      this._persistAndSync('bodyMeasurements', bodyMeasurements);
    }
    await this.clearActiveWorkout();

    return {
      exercisesCount: Array.isArray(exercises) ? exercises.length : 0,
      routinesCount: Array.isArray(routines) ? routines.length : 0,
      sessionsCount: Array.isArray(sessions) ? sessions.length : 0,
      weightsCount: Array.isArray(weights) ? weights.length : 0,
      bodyMeasurementsCount: Array.isArray(bodyMeasurements) ? bodyMeasurements.length : 0
    };
  }
}

const provider = new HybridStorageProvider();

export const storage = {
  init: () => provider.init(),
  isCloudConfigured: () => isFirebaseConfigured(),
  getAuthUser: () => provider.getAuthUser(),
  getSyncStatus: () => provider.getSyncStatus(),
  signInWithGoogle: () => provider.signInWithGoogle(),
  signOutGoogle: () => provider.signOutGoogle(),
  syncNow: () => provider.syncNow(),
  onAuthChange: (cb) => provider.onAuthChange(cb),
  onSyncStatusChange: (cb) => provider.onSyncStatusChange(cb),
  onDataUpdated: (cb) => provider.onDataUpdated(cb),
  getSettings: () => provider.getSettings(),
  saveSettings: (s) => provider.saveSettings(s),
  getExercises: () => provider.getExercises(),
  saveExercise: (e) => provider.saveExercise(e),
  updateExerciseVideo: (id, url) => provider.updateExerciseVideo(id, url),
  deleteExercise: (id) => provider.deleteExercise(id),
  getRoutines: () => provider.getRoutines(),
  saveRoutine: (r) => provider.saveRoutine(r),
  duplicateRoutine: (id) => provider.duplicateRoutine(id),
  deleteRoutine: (id) => provider.deleteRoutine(id),
  getSessions: () => provider.getSessions(),
  saveSession: (s) => provider.saveSession(s),
  deleteSession: (id) => provider.deleteSession(id),
  getWeights: () => provider.getWeights(),
  saveWeight: (w) => provider.saveWeight(w),
  deleteWeight: (id) => provider.deleteWeight(id),
  getBodyMeasurements: () => provider.getBodyMeasurements(),
  saveBodyMeasurement: (m) => provider.saveBodyMeasurement(m),
  deleteBodyMeasurement: (id) => provider.deleteBodyMeasurement(id),
  getActiveWorkout: () => provider.getActiveWorkout(),
  saveActiveWorkout: (w) => provider.saveActiveWorkout(w),
  clearActiveWorkout: () => provider.clearActiveWorkout(),
  exportBackup: () => provider.exportBackup(),
  importBackup: (json) => provider.importBackup(json)
};
