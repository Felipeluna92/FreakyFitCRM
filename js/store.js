/* FreakyFit — estado, persistência e cálculos de treino */
(function () {
  'use strict';
  const FF = window.FF;
  const U = FF.U;
  const KEY = 'freakyfit.v1';

  const blank = () => ({
    version: 1, onboarded: false, demo: false, savedAt: 0, lastBackupAt: null,
    profile: { name: '', height: null, startWeight: null, targetWeight: null, targetDate: '', weeklyGoal: 4 },
    settings: { rest: 90, bar: 20, increment: 2.5, sound: true },
    customExercises: [], routines: [], sessions: [], bodyLogs: [], measures: [], liftGoals: [], active: null,
    ownerId: null, ownerEmail: null, enviados: [], recusados: [], matricula: null,
  });

  function merge(raw) {
    const b = blank();
    return { ...b, ...raw, profile: { ...b.profile, ...(raw.profile || {}) }, settings: { ...b.settings, ...(raw.settings || {}) } };
  }

  function load() {
    try {
      const txt = localStorage.getItem(KEY);
      return txt ? merge(JSON.parse(txt)) : blank();
    } catch (err) {
      /* Nunca descarta silenciosamente: preserva o conteúdo ilegível para recuperação. */
      try { localStorage.setItem(`${KEY}.corrompido`, localStorage.getItem(KEY) || ''); } catch (_) { /* sem espaço */ }
      return blank();
    }
  }

  /* Segunda cópia no IndexedDB: se o localStorage sumir ou corromper, os dados voltam daqui. */
  const MAX_SNAPSHOTS = 30;
  const TIMED_OUT = Symbol('timeout');
  let dbPromise = null, pending = null, timer = null, lastJson = null, snapDay = null;
  let hydrated = false, mirrorOk = true, mirrorLocked = false;

  function openDb() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB indisponível'));
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('freakyfit', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('snapshots')) db.createObjectStore('snapshots', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { dbPromise = null; };
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
    return dbPromise;
  }
  function tx(store, mode, fn) {
    return openDb().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const q = fn(t.objectStore(store));
      let out;
      if (q) q.onsuccess = () => { out = q.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!pending || mirrorLocked) return Promise.resolve(mirrorOk);
    const json = pending;
    pending = null;
    return tx('kv', 'readwrite', os => os.put(json, 'current'))
      .then(() => (mirrorOk = true))
      .catch(() => (mirrorOk = false));
  }
  async function putSnapshot(id, json) {
    if (!json) return;
    const doc = JSON.parse(json);
    if (!doc.onboarded || doc.demo) return;
    await tx('snapshots', 'readwrite', os => os.put({ id, at: Date.now(), sessions: doc.sessions.length, json }));
    const extra = (await S.snapshots()).slice(MAX_SNAPSHOTS);
    for (const s of extra) await tx('snapshots', 'readwrite', os => os.delete(s.id));
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  window.addEventListener('pagehide', flush);

  let ascCache = null;
  const S = (FF.S = {
    d: load(),
    save() {
      ascCache = null;
      S.d.savedAt = Math.max(Date.now(), (S.d.savedAt || 0) + 1);
      const json = JSON.stringify(S.d);
      /* A primeira alteração do dia guarda o estado anterior como cópia de segurança. */
      const day = U.dayKey();
      if (hydrated && lastJson && snapDay !== day) { snapDay = day; putSnapshot(day, lastJson).catch(() => {}); }
      let localOk = true;
      try { localStorage.setItem(KEY, json); } catch (err) { localOk = false; }
      lastJson = json;
      pending = json;
      if (localOk) {
        clearTimeout(timer);
        timer = setTimeout(flush, 200);
        return true;
      }
      flush().then(ok => { if (!ok && FF.UI) FF.UI.toast('Não foi possível salvar. Exporte um backup em Ajustes.', 'bad'); });
      return true;
    },
    replace(data) { S.d = merge(data); S.save(); },
    async reset() {
      clearTimeout(timer);
      pending = null; lastJson = null; snapDay = null;
      S.d = blank();
      ascCache = null;
      try { localStorage.removeItem(KEY); } catch (_) { /* indisponível */ }
      const clear = Promise.all([tx('kv', 'readwrite', os => os.delete('current')), tx('snapshots', 'readwrite', os => os.clear())]).catch(() => {});
      await Promise.race([clear, new Promise(r => setTimeout(r, 1500))]);
    },

    /* Na abertura, usa a cópia mais recente entre os dois armazenamentos. */
    async hydrate() {
      try {
        const read = tx('kv', 'readonly', os => os.get('current'));
        const json = await Promise.race([read, new Promise(r => setTimeout(() => r(TIMED_OUT), 4000))]);
        if (json === TIMED_OUT) mirrorLocked = true;
        else if (json) {
          const mirror = JSON.parse(json);
          if ((mirror.savedAt || 0) > (S.d.savedAt || 0) && S.validBackup(mirror)) {
            S.d = merge(mirror);
            ascCache = null;
            try { localStorage.setItem(KEY, json); } catch (_) { /* segue pelo IndexedDB */ }
          }
        }
      } catch (_) { mirrorOk = false; }
      if (S.d.onboarded) {
        lastJson = JSON.stringify(S.d);
        pending = lastJson;
        await flush();
      }
      try {
        const today = U.dayKey();
        if ((await S.snapshots()).some(s => s.id === today)) snapDay = today;
      } catch (_) { /* sem cópias disponíveis */ }
      hydrated = true;
    },
    flush,
    kvGet: key => tx('kv', 'readonly', os => os.get(key)),
    kvPut: (key, value) => tx('kv', 'readwrite', os => os.put(value, key)),
    kvDelete: key => tx('kv', 'readwrite', os => os.delete(key)),
    async snapshots() {
      const all = await tx('snapshots', 'readonly', os => os.getAll());
      return (all || []).sort((a, b) => b.at - a.at);
    },
    snapshot: id => tx('snapshots', 'readonly', os => os.get(id)),
    async snapshotNow() {
      try { await putSnapshot(`${U.dayKey()}-antes-${Date.now()}`, lastJson); } catch (_) { /* segue sem cópia */ }
    },
    installed: () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    requestPersist() {
      if (navigator.storage && navigator.storage.persist) return navigator.storage.persist().catch(() => false);
      return Promise.resolve(false);
    },
    async protection() {
      let persisted = null;
      try { if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted(); } catch (_) { /* sem suporte */ }
      let copies = [];
      try { copies = await S.snapshots(); } catch (_) { /* sem cópias */ }
      await flush();
      return { persisted, mirror: mirrorOk && !mirrorLocked, copies: copies.length, installed: S.installed() };
    },
    validBackup(o) {
      return !!o && typeof o === 'object' && Array.isArray(o.sessions) && Array.isArray(o.routines) && Array.isArray(o.bodyLogs) && !!o.profile;
    },

    /* Exercícios */
    allExercises() { return [...FF.Data.LIBRARY, ...S.d.customExercises]; },
    ex(id) { return S.allExercises().find(e => e.id === id) || { id, name: 'Exercício removido', muscle: 'Outros', bar: false }; },
    routine(id) { return S.d.routines.find(r => r.id === id); },

    /* Sessões */
    asc() { return ascCache || (ascCache = [...S.d.sessions].sort((a, b) => a.startedAt - b.startedAt)); },
    desc() { return [...S.asc()].reverse(); },
    validSets: e => e.sets.filter(s => s.done && s.w >= 0 && s.r > 0),
    e1rm: (w, r) => (r <= 1 ? w : w * (1 + r / 30)),
    volume(session) { return session.exercises.reduce((t, e) => t + S.validSets(e).reduce((a, s) => a + s.w * s.r, 0), 0); },
    setCount(session) { return session.exercises.reduce((t, e) => t + S.validSets(e).length, 0); },

    entries(exId, excludeId) {
      const out = [];
      for (const s of S.asc()) {
        if (s.id === excludeId) continue;
        for (const e of s.exercises) {
          if (e.exerciseId !== exId) continue;
          const sets = S.validSets(e);
          if (!sets.length) continue;
          let top = sets[0], best = 0, vol = 0;
          for (const x of sets) {
            if (x.w > top.w || (x.w === top.w && x.r > top.r)) top = x;
            best = Math.max(best, S.e1rm(x.w, x.r));
            vol += x.w * x.r;
          }
          out.push({ sessionId: s.id, at: s.startedAt, sets, top, e1rm: best, volume: vol });
        }
      }
      return out;
    },
    bests(exId, excludeId) {
      const list = S.entries(exId, excludeId);
      if (!list.length) return null;
      return { w: Math.max(...list.map(x => x.top.w)), e1rm: Math.max(...list.map(x => x.e1rm)), volume: Math.max(...list.map(x => x.volume)), count: list.length };
    },
    repRecords(exId) {
      const marks = [1, 3, 5, 8, 10, 12];
      const entries = S.entries(exId);
      return marks.map(reps => {
        let best = null;
        for (const en of entries) for (const s of en.sets) {
          if (s.r >= reps && (!best || s.w > best.w)) best = { w: s.w, at: en.at };
        }
        return { reps, best };
      });
    },
    lastSets(exId) { const h = S.entries(exId); return h.length ? h[h.length - 1].sets : []; },

    /* Progressão dupla: bateu o topo das reps em todas as séries, sobe a carga. */
    suggest(exId, target) {
      const h = S.entries(exId);
      if (!h.length) return null;
      const last = h[h.length - 1];
      const repMin = target?.repMin || 8, repMax = target?.repMax || 12;
      const inc = S.d.settings.increment || 2.5;
      const topW = last.top.w;
      const work = last.sets.filter(s => s.w === topW);
      const round = v => Math.round(v / inc) * inc;
      const enough = work.length >= Math.min(target?.sets || 2, last.sets.length);

      if (enough && work.every(s => s.r >= repMax)) {
        return { w: topW + inc, reps: `${repMin}–${repMax}`, kind: 'up', msg: `Você bateu ${repMax} reps em tudo. Suba ${U.num(inc, 2)} kg.` };
      }
      if (work.some(s => s.r < repMin)) {
        const prev = h[h.length - 2];
        if (prev && prev.top.w >= topW && prev.sets.filter(s => s.w === prev.top.w).some(s => s.r < repMin)) {
          return { w: Math.max(0, round(topW * 0.92)), reps: `${repMin}–${repMax}`, kind: 'down', msg: 'Dois treinos abaixo da meta. Reduza a carga e recupere a técnica.' };
        }
        return { w: topW, reps: `${repMin}–${repMax}`, kind: 'hold', msg: `Mantenha a carga e busque ${repMin} reps em todas as séries.` };
      }
      return { w: topW, reps: `${repMin}–${repMax}`, kind: 'hold', msg: `Mantenha a carga e some reps até chegar a ${repMax}.` };
    },

    /* Recordes */
    allPRs() {
      const running = {}, out = [];
      for (const s of S.asc()) {
        for (const e of s.exercises) {
          const sets = S.validSets(e);
          if (!sets.length) continue;
          const top = sets.reduce((a, x) => (x.w > a.w || (x.w === a.w && x.r > a.r) ? x : a), sets[0]);
          const prev = running[e.exerciseId];
          if (prev !== undefined && top.w > prev) out.push({ exerciseId: e.exerciseId, w: top.w, r: top.r, gain: top.w - prev, at: s.startedAt, sessionId: s.id });
          running[e.exerciseId] = prev === undefined ? top.w : Math.max(prev, top.w);
        }
      }
      return out.reverse();
    },
    sessionPRs(id) { return S.allPRs().filter(p => p.sessionId === id); },

    /* Semanas */
    week(offset = 0) {
      const start = U.addDays(U.startOfWeek(), offset * 7), end = U.addDays(start, 7);
      const list = S.asc().filter(s => s.startedAt >= start.getTime() && s.startedAt < end.getTime());
      return { start, count: list.length, volume: list.reduce((t, s) => t + S.volume(s), 0), sets: list.reduce((t, s) => t + S.setCount(s), 0) };
    },
    weeks(n) { return Array.from({ length: n }, (_, i) => S.week(i - n + 1)); },
    streak() {
      const goal = S.d.profile.weeklyGoal || 3;
      let n = S.week(0).count >= goal ? 1 : 0;
      for (let i = -1; i > -260; i--) { if (S.week(i).count >= goal) n++; else break; }
      return n;
    },
    nextRoutine() {
      const rs = S.d.routines;
      if (!rs.length) return null;
      const last = S.desc().find(s => s.routineId && S.routine(s.routineId));
      if (!last) return rs[0];
      return rs[(rs.findIndex(r => r.id === last.routineId) + 1) % rs.length];
    },
    muscleVolume(days = 30) {
      const since = U.addDays(U.startOfDay(), -days).getTime(), map = {};
      for (const s of S.asc()) {
        if (s.startedAt < since) continue;
        for (const e of s.exercises) {
          const n = S.validSets(e).length;
          if (n) { const m = S.ex(e.exerciseId).muscle; map[m] = (map[m] || 0) + n; }
        }
      }
      return Object.entries(map).map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets);
    },

    /* Peso corporal */
    logs() { return [...S.d.bodyLogs].sort((a, b) => a.date.localeCompare(b.date)); },
    currentWeight() { const l = S.logs(); return l.length ? l[l.length - 1].weight : S.d.profile.startWeight; },
    avgSeries() {
      const l = S.logs();
      return l.map(p => {
        const t = U.parseDay(p.date).getTime();
        const w = l.filter(x => { const v = U.parseDay(x.date).getTime(); return v <= t && t - v < 7 * 864e5; });
        return { date: p.date, weight: w.reduce((a, x) => a + x.weight, 0) / w.length };
      });
    },
    trend() {
      const l = S.logs();
      if (l.length < 3) return null;
      const lastT = U.parseDay(l[l.length - 1].date).getTime();
      const win = l.filter(p => lastT - U.parseDay(p.date).getTime() <= 35 * 864e5);
      if (win.length < 3) return null;
      const xs = win.map(p => (U.parseDay(p.date).getTime() - lastT) / 864e5), ys = win.map(p => p.weight);
      if (xs[xs.length - 1] - xs[0] < 7) return null;
      const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
      let num = 0, den = 0;
      xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
      return den ? { perDay: num / den, perWeek: (num / den) * 7 } : null;
    },
    goal() {
      const p = S.d.profile, cur = S.currentWeight(), target = p.targetWeight;
      const logs = S.logs();
      const start = p.startWeight ?? (logs[0] && logs[0].weight);
      if (!target || cur == null || start == null) return null;
      const total = Math.abs(start - target);
      const direction = target < start ? -1 : target > start ? 1 : 0;
      const done = direction === 0 ? 0 : (cur - start) * direction;
      const pct = total ? U.clamp((done / total) * 100, 0, 100) : 100;
      const left = Math.abs(cur - target);
      const reached = direction === 0 ? left < 0.05 : (target - cur) * direction <= 0;
      const trend = S.trend();
      let eta = null;
      if (!reached && trend && trend.perDay * direction > 0.005) {
        const days = Math.ceil(left / Math.abs(trend.perDay));
        if (days < 1500) eta = U.addDays(new Date(), days);
      }
      return { start, cur, target, pct, left, reached, direction, trend, eta };
    },
    bmi() {
      const h = S.d.profile.height, w = S.currentWeight();
      return h && w ? w / (h / 100) ** 2 : null;
    },
  });
})();
