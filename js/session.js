/* FreakyFit — treino ao vivo, seletor de exercícios e editor de fichas */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, S, UI } = FF;
  const A = () => S.d.active;
  const REST_C = 2 * Math.PI * 25;
  let ticker = null;

  const fmtInput = v => (v === '' || v === null || v === undefined ? '' : String(v).replace('.', ','));

  function makeExercise(exerciseId, target) {
    const t = target || { sets: 3, repMin: 8, repMax: 12, rest: S.d.settings.rest };
    const n = Math.min(20, Math.max(1, Math.round(Number(t.sets)) || 1)); // ficha vem de fora: nunca trava a tela
    return {
      exerciseId,
      target: { sets: t.sets, repMin: t.repMin, repMax: t.repMax, rest: t.rest },
      sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })),
    };
  }

  function placeholders(e, j) {
    const last = S.lastSets(e.exerciseId);
    const prev = last[j] || last[last.length - 1];
    const sug = S.suggest(e.exerciseId, e.target);
    return {
      prev,
      w: sug ? sug.w : '',
      r: sug && sug.kind !== 'up' && prev ? prev.r : e.target.repMin,
    };
  }

  function setRow(e, i, s, j) {
    const ph = placeholders(e, j);
    return `<div class="set-row ${s.done ? 'done' : ''} ${s.pr ? 'is-pr' : ''}" data-ex="${i}" data-set="${j}">
      <span class="set-n">${j + 1}</span>
      <span class="set-prev">${ph.prev ? `${U.num(ph.prev.w, 2)} × ${U.esc(ph.prev.r)}` : '—'}</span>
      <input class="set-input" data-field="w" inputmode="decimal" autocomplete="off" placeholder="${fmtInput(ph.w)}" value="${fmtInput(s.w)}" aria-label="Carga da série ${j + 1} em quilos" ${U.coarse() ? 'readonly data-act="set-sheet"' : ''}>
      <input class="set-input" data-field="r" inputmode="numeric" autocomplete="off" placeholder="${U.esc(ph.r)}" value="${fmtInput(s.r)}" aria-label="Repetições da série ${j + 1}" ${U.coarse() ? 'readonly data-act="set-sheet"' : ''}>
      <button class="set-check" data-act="set-toggle" aria-pressed="${s.done}" aria-label="Concluir série ${j + 1}">${I('check')}</button>
    </div>`;
  }

  function exCard(e, i) {
    const x = S.ex(e.exerciseId), sug = S.suggest(e.exerciseId, e.target);
    const icon = sug ? (sug.kind === 'up' ? 'trend' : sug.kind === 'down' ? 'down' : 'target') : 'bolt';
    const hint = sug
      ? `<b>${U.num(sug.w, 2)} kg × ${sug.reps}</b> <span>${U.esc(sug.msg)}</span>`
      : `<span>Primeira vez aqui. Escolha uma carga em que consiga <b>${U.esc(e.target.repMin)}–${U.esc(e.target.repMax)} reps</b> com boa técnica.</span>`;
    return `<section class="card ex-card reveal ${e.sets.every(s => s.done) ? 'complete' : ''}" data-card="${i}">
      <div class="ex-head">
        <div><h3 class="ex-name">${U.esc(x.name)}</h3><span class="small dim">${U.esc(x.muscle)} · descanso ${U.clock(e.target.rest)}</span></div>
        <div class="row" style="gap:2px">
          ${x.bar ? `<button class="icon-btn" data-act="s-plates" data-i="${i}" aria-label="Ver anilhas">${I('plate')}</button>` : ''}
          <button class="icon-btn" data-act="s-ex-up" data-i="${i}" aria-label="Mover para cima" ${i === 0 ? 'disabled style="opacity:.3"' : ''}>${I('up')}</button>
          <button class="icon-btn danger" data-act="s-ex-del" data-i="${i}" aria-label="Remover exercício">${I('trash')}</button>
        </div>
      </div>
      <div class="suggest">${I(icon)}<div>${hint}</div></div>
      <div class="set-grid">
        <div class="set-labels"><span>#</span><span>Anterior</span><span>kg</span><span>Reps</span><span></span></div>
        ${e.sets.map((s, j) => setRow(e, i, s, j)).join('')}
      </div>
      <div class="ex-actions">
        <button class="btn btn-ghost" data-act="s-add-set" data-i="${i}">${I('plus')} Série</button>
        ${e.sets.length > 1 ? `<button class="btn btn-ghost" data-act="s-del-set" data-i="${i}">Remover última</button>` : ''}
      </div>
    </section>`;
  }

  function counts() {
    const a = A();
    let total = 0, done = 0, vol = 0;
    a.exercises.forEach(e => e.sets.forEach(s => { total++; if (s.done) { done++; vol += s.w * s.r; } }));
    return { total, done, vol };
  }

  function updateHead() {
    const a = A(), root = UI.$('.session');
    if (!a || !root) return;
    const c = counts();
    root.querySelector('.session-bar i').style.width = `${c.total ? (c.done / c.total) * 100 : 0}%`;
    root.querySelector('[data-sum]').textContent = `${c.done}/${c.total} séries · ${U.tons(c.vol)}`;
  }

  function tick() {
    const a = A();
    if (!a) { clearInterval(ticker); ticker = null; return; }
    const elapsed = (Date.now() - a.startedAt) / 1000;
    const clock = document.querySelector('[data-clock]');
    if (clock) clock.textContent = U.clock(elapsed);
    const pill = document.querySelector('[data-pill-clock]');
    if (pill) pill.textContent = U.clock(elapsed);
    const dock = document.querySelector('.rest-dock');
    if (a.rest) {
      const left = (a.rest.endsAt - Date.now()) / 1000;
      if (left <= 0) {
        a.rest = null; S.save();
        UI.beep();
        navigator.vibrate && navigator.vibrate([120, 60, 120]);
        UI.toast('Descanso concluído. Próxima série!');
        dock && dock.classList.remove('show');
        document.querySelector('.rest-full')?.classList.remove('show');
        return;
      }
      const ratio = U.clamp(left / a.rest.total, 0, 1);
      if (dock) {
        dock.classList.add('show');
        dock.querySelector('.rest-time').textContent = U.clock(Math.ceil(left));
        dock.querySelector('.fg').setAttribute('stroke-dashoffset', REST_C * (1 - ratio));
      }
      const full = document.querySelector('.rest-full');
      if (full) {
        full.querySelector('.rf-time').textContent = U.clock(Math.ceil(left));
        full.querySelector('.rf-liquid').style.height = `${(1 - ratio) * 100}%`;
      }
    } else {
      if (dock) dock.classList.remove('show');
      document.querySelector('.rest-full')?.classList.remove('show');
    }
  }

  function nextUp() {
    const a = A();
    for (const e of a.exercises) {
      const j = e.sets.findIndex(s => !s.done);
      if (j < 0) continue;
      const ph = placeholders(e, j), w = e.sets[j].w !== '' ? e.sets[j].w : ph.w;
      return `<b>${U.esc(S.ex(e.exerciseId).name)}</b>Série ${j + 1} de ${e.sets.length}${w !== '' ? ` · ${U.num(w, 2)} kg` : ''} · ${U.esc(e.target.repMin)}–${U.esc(e.target.repMax)} reps`;
    }
    return '<b>Última série feita</b>Conclua o treino quando estiver pronto';
  }

  const startTicker = () => { if (!ticker) ticker = setInterval(tick, 250); tick(); };

  function rerenderCard(i) {
    const a = A(), el = document.querySelector(`[data-card="${i}"]`);
    if (!el) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = exCard(a.exercises[i], i);
    const next = wrap.firstElementChild;
    next.classList.remove('reveal');
    el.replaceWith(next);
    updateHead();
  }

  function renderBody() {
    const a = A(), body = UI.$('.session-body');
    if (!body) return;
    body.innerHTML = `${a.exercises.length ? a.exercises.map(exCard).join('') : `<div class="card"><div class="empty"><span class="empty-ico">${I('dumbbell')}</span><strong>Treino vazio</strong><span>Adicione o primeiro exercício para começar.</span></div></div>`}
      <button class="btn btn-block" data-act="s-add-ex" style="min-height:50px">${I('plus')} Adicionar exercício</button>
      <button class="btn btn-ghost btn-block" data-act="s-cancel" style="color:var(--danger)">Descartar treino</button>`;
    UI.stagger(body);
    updateHead();
  }

  const Session = (FF.Session = {
    start(routineId) {
      if (A()) { Session.open(); UI.toast('Você já tem um treino em andamento.'); return; }
      if (!FF.Matricula.podeTreinar()) { UI.toast('Você precisa estar matriculado numa academia para treinar.', 'bad'); return; }
      const r = routineId ? S.routine(routineId) : null;
      S.d.active = {
        id: U.uid(), routineId: r ? r.id : null, name: r ? r.name : 'Treino livre', focus: r ? r.focus : '',
        startedAt: Date.now(), rest: null,
        exercises: r ? r.items.map(it => makeExercise(it.exerciseId, it)) : [],
      };
      S.save();
      Session.open();
    },
    open() {
      const a = A();
      if (!a) return;
      document.querySelector('.resume-pill')?.remove();
      UI.$('#session-root').innerHTML = `<div class="session" role="dialog" aria-label="Treino em andamento">
        <header class="session-head">
          <div class="session-head-in">
            <button class="icon-btn" data-act="s-min" aria-label="Minimizar treino">${I('min')}</button>
            <div class="session-name"><strong>${U.esc(a.name)}</strong><span class="session-clock"><span data-clock>00:00</span> · <span data-sum></span></span></div>
            <button class="btn btn-primary" data-act="s-finish">${I('check')} Concluir</button>
          </div>
          <div class="session-bar"><i></i></div>
        </header>
        <div class="session-body"></div>
      </div>
      <div class="rest-dock" role="timer" aria-label="Descanso">
        <div class="rest-ring"><svg viewBox="0 0 58 58"><circle class="bg" cx="29" cy="29" r="25"/><circle class="fg" cx="29" cy="29" r="25" stroke-dasharray="${REST_C}" stroke-dashoffset="0"/></svg><span class="rest-time">00:00</span></div>
        <button class="rest-info" data-act="rest-expand" aria-label="Abrir descanso em tela cheia"><strong>Descanso</strong><span>Toque para tela cheia</span></button>
        <button class="rest-btn opt" data-act="rest-add" data-v="-15">−15</button>
        <button class="rest-btn" data-act="rest-add" data-v="15">+15</button>
        <button class="rest-btn" data-act="rest-skip">Pular</button>
      </div>
      <div class="rest-full" role="timer" aria-label="Descanso em tela cheia">
        <div class="rf-liquid"><svg class="rf-wave b" viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20 Q150 0 300 20 T600 20 T900 20 T1200 20 V40 H0Z"/></svg><svg class="rf-wave" viewBox="0 0 1200 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20 Q150 40 300 20 T600 20 T900 20 T1200 20 V40 H0Z"/></svg></div>
        <button class="icon-btn rf-close" data-act="rest-collapse" aria-label="Fechar tela cheia">${I('min')}</button>
        <div class="rf-content"><span class="eyebrow">Descanso</span><div class="rf-time">00:00</div><p class="rf-next"></p></div>
        <div class="rf-actions"><button class="rest-btn" data-act="rest-add" data-v="-15">−15</button><button class="rest-btn" data-act="rest-add" data-v="15">+15</button><button class="rest-btn" data-act="rest-skip">Pular</button></div>
      </div>`;
      document.body.classList.add('locked');
      renderBody();
      startTicker();
    },
    minimize() {
      const el = UI.$('.session');
      if (!el) return;
      el.classList.add('closing');
      UI.$('.rest-dock')?.classList.remove('show');
      setTimeout(() => {
        UI.$('#session-root').innerHTML = '';
        if (!UI.hasModal()) document.body.classList.remove('locked');
        Session.pill();
      }, 170);
    },
    pill() {
      document.querySelector('.resume-pill')?.remove();
      if (!A() || !S.d.onboarded) return;
      const b = document.createElement('button');
      b.className = 'resume-pill';
      b.dataset.act = 's-open';
      b.setAttribute('aria-label', 'Voltar ao treino em andamento');
      b.innerHTML = `<span class="resume-dot"></span><span>${U.esc(A().name)}</span><span class="num" data-pill-clock>00:00</span>`;
      document.body.append(b);
      startTicker();
    },
    async finish() {
      const a = A(), c = counts();
      if (!c.done) {
        const ok = await UI.confirm({ title: 'Nenhuma série feita', text: 'Marque ao menos uma série para salvar. Deseja descartar este treino?', ok: 'Descartar', danger: true });
        if (ok) Session.discard();
        return;
      }
      if (c.done < c.total) {
        const ok = await UI.confirm({ title: 'Concluir treino?', text: `${U.plural(c.total - c.done, 'série não marcada será ignorada', 'séries não marcadas serão ignoradas')}.`, ok: 'Concluir' });
        if (!ok) return;
      }
      const session = {
        id: a.id, routineId: a.routineId, name: a.name, focus: a.focus, startedAt: a.startedAt, endedAt: Date.now(), notes: '',
        exercises: a.exercises
          .map(e => ({ exerciseId: e.exerciseId, sets: e.sets.filter(s => s.done).map(s => ({ w: s.w, r: s.r, done: true })) }))
          .filter(e => e.sets.length),
      };
      S.d.sessions.push(session);
      S.d.active = null;
      S.save();
      FF.Sync.enviar().catch(() => {});
      clearInterval(ticker); ticker = null;
      UI.$('#session-root').innerHTML = '';
      Session.summary(session);
    },
    summary(s) {
      const prs = S.sessionPRs(s.id);
      const fresh = FF.Game.syncBadges();
      const el = document.createElement('div');
      el.className = 'summary';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', 'Resumo do treino');
      const vol = S.volume(s);
      el.innerHTML = `<div class="summary-in">
        <div class="summary-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.6 4.6L19 7.5"/></svg></div>
        <span class="eyebrow">${U.esc(s.name)}</span>
        <h2 class="summary-title">Treino pago</h2>
        <div class="summary-stats">
          <div class="summary-stat"><strong>${U.tons(vol)}</strong><span>volume</span></div>
          <div class="summary-stat"><strong>${S.setCount(s)}</strong><span>séries</span></div>
          <div class="summary-stat"><strong>${U.duration(s.endedAt - s.startedAt)}</strong><span>duração</span></div>
        </div>
        ${prs.length ? `<div class="card" style="text-align:left;margin-bottom:14px"><div class="section-title" style="margin-bottom:6px">${U.plural(prs.length, 'novo recorde', 'novos recordes')}</div>
          <div class="list">${prs.map(p => `<div class="list-item"><span class="li-ico">${I('trophy')}</span><span class="li-main"><span class="li-title">${U.esc(S.ex(p.exerciseId).name)}</span><span class="li-sub">+${U.num(p.gain, 2)} kg sobre o recorde anterior</span></span><span class="li-end"><strong>${U.num(p.w, 2)} kg</strong></span></div>`).join('')}</div></div>` : ''}
        ${fresh.length ? `<div class="section-title" style="margin-bottom:10px">${fresh.length === 1 ? 'Nova medalha' : 'Novas medalhas'}</div><div class="summary-badges">${fresh.map(b => `<div>${FF.Widgets.medal(b)}<span>${U.esc(b.name)}</span></div>`).join('')}</div>` : ''}
        <button class="btn btn-primary btn-lg btn-block" data-act="summary-close">Fechar</button>
        <button class="btn btn-ghost btn-block" data-act="share-card" data-id="${U.esc(s.id)}" style="margin-top:8px">${I('upload')} Compartilhar card do treino</button>
      </div>`;
      document.body.append(el);
      document.body.classList.add('locked');
      el.querySelector('button').focus({ preventScroll: true });
      setTimeout(() => UI.burst(innerWidth / 2, innerHeight * 0.22, prs.length ? 150 : 80), 240);
    },
    discard() {
      S.d.active = null;
      S.save();
      clearInterval(ticker); ticker = null;
      UI.$('#session-root').innerHTML = '';
      document.querySelector('.resume-pill')?.remove();
      if (!UI.hasModal()) document.body.classList.remove('locked');
      FF.refresh();
    },
    commitSet(i, j, w, r) {
      const a = A();
      if (!a) return;
      const set = a.exercises[i].sets[j], row = document.querySelector(`.set-row[data-ex="${i}"][data-set="${j}"]`);
      if (!row) return;
      row.querySelector('[data-field=w]').value = fmtInput(w);
      row.querySelector('[data-field=r]').value = fmtInput(r);
      if (set.done) { set.w = w; set.r = r; S.save(); updateHead(); return; }
      set.w = w; set.r = r;
      toggleSet(row.querySelector('.set-check'));
    },
    onInput(input) {
      const row = input.closest('.set-row');
      const a = A();
      if (!row || !a) return;
      const set = a.exercises[+row.dataset.ex].sets[+row.dataset.set], f = input.dataset.field;
      if (set.done) {
        const v = U.parseNum(input.value);
        if (isFinite(v) && (f === 'w' ? v >= 0 : Number.isInteger(v) && v > 0)) { set[f] = v; S.save(); updateHead(); }
      } else {
        set[f] = input.value;
        S.save();
      }
    },
    onChange(input) {
      const row = input.closest('.set-row');
      const a = A();
      if (!row || !a) return;
      const set = a.exercises[+row.dataset.ex].sets[+row.dataset.set];
      if (set.done) input.value = fmtInput(set[input.dataset.field]);
    },
    onKey(e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const row = e.target.closest('.set-row');
      if (e.target.dataset.field === 'w') row.querySelector('[data-field=r]').focus();
      else row.querySelector('.set-check').click();
    },
  });

  function toggleSet(btn) {
    const a = A(), row = btn.closest('.set-row'), i = +row.dataset.ex, j = +row.dataset.set, e = a.exercises[i], set = e.sets[j];
    if (set.done) {
      set.done = false; delete set.pr;
      row.classList.remove('done', 'is-pr');
      btn.setAttribute('aria-pressed', 'false');
      S.save(); updateHead();
      return;
    }
    const wI = row.querySelector('[data-field=w]'), rI = row.querySelector('[data-field=r]');
    const w = U.parseNum(wI.value || wI.placeholder), r = U.parseNum(rI.value || rI.placeholder);
    if (!isFinite(w) || w < 0 || w > 1500) { UI.fail(wI); return; }
    if (!Number.isInteger(r) || r <= 0 || r > 200) { UI.fail(rI); return; }
    set.w = w; set.r = r; set.done = true;
    wI.value = fmtInput(w); rI.value = fmtInput(r);
    row.classList.add('done');
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    btn.setAttribute('aria-pressed', 'true');

    const best = S.bests(e.exerciseId);
    const sessionTop = Math.max(0, ...e.sets.filter(s => s !== set && s.done).map(s => s.w));
    if (best && w > best.w && w > sessionTop) {
      set.pr = true;
      row.classList.add('is-pr');
      UI.celebrate(`${U.num(w, 2)} kg`, 'Novo recorde');
    }
    a.rest = { endsAt: Date.now() + e.target.rest * 1000, total: e.target.rest };
    S.save(); updateHead(); tick();
    U.haptic(14);
    const nextText = document.querySelector('.rf-next');
    if (nextText) nextText.innerHTML = nextUp();

    const next = e.sets.findIndex(s => !s.done);
    if (next >= 0 && window.innerWidth > 860) {
      document.querySelector(`[data-ex="${i}"][data-set="${next}"] [data-field=w]`)?.focus({ preventScroll: true });
    }
    if (next < 0) {
      document.querySelector(`[data-card="${i}"]`)?.classList.add('complete');
      const after = a.exercises.findIndex(x => x.sets.some(s => !s.done));
      if (after >= 0) setTimeout(() => document.querySelector(`[data-card="${after}"]`)?.scrollIntoView({ behavior: U.reduced() ? 'auto' : 'smooth', block: 'start' }), 420);
    }
  }

  Object.assign(FF.actions, {
    's-open': () => Session.open(),
    's-min': () => Session.minimize(),
    's-finish': () => Session.finish(),
    's-start': el => Session.start(el.dataset.id || null),
    'set-toggle': toggleSet,
    'set-sheet': el => { const row = el.closest('.set-row'); FF.openSetSheet(+row.dataset.ex, +row.dataset.set); },
    'rest-expand': () => {
      const full = document.querySelector('.rest-full');
      if (!full) return;
      full.querySelector('.rf-next').innerHTML = nextUp();
      full.classList.add('show');
      tick();
    },
    'rest-collapse': () => document.querySelector('.rest-full')?.classList.remove('show'),
    'summary-close': () => {
      UI.$('.summary')?.remove();
      document.body.classList.remove('locked');
      location.hash = '#/';
      FF.render(true);
    },
    's-add-set': el => {
      const e = A().exercises[+el.dataset.i], last = e.sets[e.sets.length - 1];
      e.sets.push({ w: last && last.done ? last.w : '', r: '', done: false });
      S.save(); rerenderCard(+el.dataset.i);
    },
    's-del-set': el => {
      const e = A().exercises[+el.dataset.i];
      if (e.sets.length > 1) { e.sets.pop(); S.save(); rerenderCard(+el.dataset.i); }
    },
    's-ex-up': el => {
      const i = +el.dataset.i, list = A().exercises;
      if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; S.save(); renderBody(); }
    },
    's-ex-del': async el => {
      const i = +el.dataset.i, e = A().exercises[i];
      if (e.sets.some(s => s.done)) {
        const ok = await UI.confirm({ title: 'Remover exercício?', text: `As séries feitas em ${S.ex(e.exerciseId).name} serão perdidas.`, ok: 'Remover', danger: true });
        if (!ok) return;
      }
      A().exercises.splice(i, 1); S.save(); renderBody();
    },
    's-add-ex': () => FF.Picker.open(id => { A().exercises.push(makeExercise(id)); S.save(); renderBody(); setTimeout(() => { const b = UI.$('.session-body'); b && b.querySelector(`[data-card="${A().exercises.length - 1}"]`)?.scrollIntoView({ behavior: U.reduced() ? 'auto' : 'smooth', block: 'center' }); }, 60); }),
    's-cancel': async () => {
      const ok = await UI.confirm({ title: 'Descartar treino?', text: 'Tudo o que foi registrado nesta sessão será perdido.', ok: 'Descartar', danger: true });
      if (ok) Session.discard();
    },
    's-plates': el => {
      const e = A().exercises[+el.dataset.i];
      const done = [...e.sets].reverse().find(s => s.done);
      const sug = S.suggest(e.exerciseId, e.target);
      FF.openPlates(done ? done.w : sug ? sug.w : S.d.settings.bar + 40);
    },
    'rest-add': el => {
      const a = A();
      if (!a || !a.rest) return;
      const d = +el.dataset.v;
      a.rest.endsAt = Math.max(Date.now() + 1000, a.rest.endsAt + d * 1000);
      a.rest.total = Math.max(a.rest.total, (a.rest.endsAt - Date.now()) / 1000);
      S.save(); tick();
    },
    'rest-skip': () => { const a = A(); if (a) { a.rest = null; S.save(); tick(); } },
  });

  /* ---------- Calculadoras ---------- */
  FF.openPlates = (initial = 60) => {
    UI.modal({
      title: 'Anilhas', width: 520,
      body: `<div class="form-grid keep">
          <label class="field"><span>Carga total (kg)</span><input class="input" id="pl-total" inputmode="decimal" value="${fmtInput(initial)}"></label>
          <label class="field"><span>Barra (kg)</span><input class="input" id="pl-bar" inputmode="decimal" value="${fmtInput(S.d.settings.bar)}"></label>
        </div><canvas class="bar3d" data-kg="${Number(initial) || 20}" data-bar="${S.d.settings.bar}" role="img" aria-label="Barra carregada; arraste para girar" style="margin-top:8px"></canvas><div id="pl-out"></div>`,
      onOpen(l) {
        FF.FX.mount(l);
        const t = l.querySelector('#pl-total'), b = l.querySelector('#pl-bar'), out = l.querySelector('#pl-out'), bar = l.querySelector('.bar3d');
        const draw = () => {
          const tv = U.parseNum(t.value), bv = U.parseNum(b.value);
          if (!isFinite(tv) || !isFinite(bv) || tv < 0 || bv < 0 || tv > 1500) { out.innerHTML = '<p class="small dim" style="text-align:center">Informe a carga e a barra.</p>'; return; }
          bar._bar.set(tv, bv);
          out.innerHTML = UI.plateLegend(tv, bv);
        };
        t.addEventListener('input', draw); b.addEventListener('input', draw); draw();
      },
    });
  };

  FF.openOneRM = () => {
    UI.modal({
      title: 'Calculadora de 1RM', width: 480,
      body: `<div class="form-grid keep">
          <label class="field"><span>Carga (kg)</span><input class="input" id="rm-w" inputmode="decimal" value="80"></label>
          <label class="field"><span>Repetições</span><input class="input" id="rm-r" inputmode="numeric" value="8"></label>
        </div><div id="rm-out" class="mt"></div>`,
      onOpen(l) {
        const w = l.querySelector('#rm-w'), r = l.querySelector('#rm-r'), out = l.querySelector('#rm-out');
        const draw = () => {
          const a = U.parseNum(w.value), b = U.parseNum(r.value);
          if (!(a > 0) || !Number.isInteger(b) || b < 1 || b > 30) { out.innerHTML = '<p class="small dim" style="text-align:center">Use de 1 a 30 repetições.</p>'; return; }
          const rm = S.e1rm(a, b);
          out.innerHTML = `<div style="text-align:center;margin-bottom:12px"><div class="stat-val">${U.num(rm, 1)}<small>kg</small></div><span class="small dim">1RM estimado pela fórmula de Epley</span></div>
            <div class="table-wrap"><table><thead><tr><th>Intensidade</th><th>Carga</th><th>Reps aprox.</th></tr></thead><tbody>
            ${[[95, 2], [90, 4], [85, 6], [80, 8], [75, 10], [70, 12], [65, 15]].map(([p, reps]) => `<tr><td>${p}%</td><td>${U.num(Math.round((rm * p) / 100 / 0.5) * 0.5, 1)} kg</td><td>${reps}</td></tr>`).join('')}
            </tbody></table></div>`;
        };
        w.addEventListener('input', draw); r.addEventListener('input', draw); draw();
      },
    });
  };

  /* ---------- Seletor de exercícios ---------- */
  FF.Picker = {
    open(onPick, title = 'Adicionar exercício') {
      let q = '', muscle = '';
      UI.modal({
        title, width: 540,
        body: `<input class="input" id="pk-q" placeholder="Buscar exercício" autocomplete="off" aria-label="Buscar exercício">
          <div class="chips" id="pk-chips"></div><div class="picker-list" id="pk-list"></div>
          <button class="btn btn-block mt" id="pk-new">${I('plus')} Criar exercício próprio</button>`,
        onOpen(l) {
          const list = l.querySelector('#pk-list'), chips = l.querySelector('#pk-chips');
          const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
          const drawChips = () => {
            chips.innerHTML = ['', ...FF.Data.MUSCLES].map(m => `<button class="chip ${m === muscle ? 'on' : ''}" data-m="${U.esc(m)}">${m || 'Todos'}</button>`).join('');
          };
          const draw = () => {
            const nq = norm(q);
            const items = S.allExercises().filter(x => (!muscle || x.muscle === muscle) && (!nq || norm(x.name).includes(nq)));
            list.innerHTML = items.length
              ? items.map(x => `<button class="list-item" data-id="${U.esc(x.id)}"><span class="li-ico">${I('dumbbell')}</span><span class="li-main"><span class="li-title">${U.esc(x.name)}</span><span class="li-sub">${U.esc(x.muscle)}</span></span>${I('plus', 'width="18" height="18" style="color:var(--blue-2);flex:none"')}</button>`).join('')
              : '<div class="empty"><strong>Nada encontrado</strong><span>Crie esse exercício com o botão abaixo.</span></div>';
          };
          l.querySelector('#pk-q').addEventListener('input', e => { q = e.target.value; draw(); });
          chips.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) { muscle = b.dataset.m; drawChips(); draw(); } });
          list.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) { UI.closeModal(); onPick(b.dataset.id); } });
          l.querySelector('#pk-new').addEventListener('click', () => {
            UI.closeModal();
            FF.Picker.create(q, muscle, onPick);
          });
          drawChips(); draw();
        },
      });
    },
    create(name, muscle, onPick) {
      UI.modal({
        title: 'Novo exercício', width: 440,
        body: `<form data-form="custom-ex" class="form-grid">
          <label class="field full"><span>Nome</span><input class="input" name="name" maxlength="60" value="${U.esc(name)}" required></label>
          <label class="field full"><span>Grupo muscular</span><select class="input" name="muscle">${FF.Data.MUSCLES.map(m => `<option ${m === muscle ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
          <label class="row between full"><span class="label">Usa barra com anilhas</span><span class="switch"><input type="checkbox" name="bar"><i></i></span></label>
          <button class="btn btn-primary full">Criar e adicionar</button></form>`,
      });
      FF.forms['custom-ex'] = (v, form) => {
        const nm = v.name.trim();
        if (!nm) return UI.fail(form.elements.name, 'Dê um nome ao exercício.');
        const id = `c-${U.uid()}`;
        S.d.customExercises.push({ id, name: nm, muscle: v.muscle, bar: !!v.bar, custom: true });
        S.save();
        UI.closeModal();
        onPick(id);
      };
    },
  };

  /* ---------- Editor de fichas ---------- */
  FF.openRoutine = id => {
    const src = id ? S.routine(id) : null;
    const draft = src ? JSON.parse(JSON.stringify(src)) : { id: `r-${U.uid()}`, name: `Treino ${String.fromCharCode(65 + S.d.routines.length)}`, focus: '', items: [] };
    let host;
    const read = () => {
      host.querySelectorAll('.editor-item').forEach((row, i) => {
        ['sets', 'repMin', 'repMax', 'rest'].forEach(k => { const v = U.parseNum(row.querySelector(`[data-k=${k}]`).value); if (isFinite(v)) draft.items[i][k] = Math.round(v); });
      });
    };
    const draw = () => {
      host.innerHTML = draft.items.length ? draft.items.map((it, i) => `<div class="editor-item">
        <div class="row between"><strong style="min-width:0">${U.esc(S.ex(it.exerciseId).name)}</strong>
          <span class="row" style="gap:0;flex:none">
            <button type="button" class="icon-btn" data-m="up" data-i="${i}" aria-label="Subir">${I('up')}</button>
            <button type="button" class="icon-btn" data-m="down" data-i="${i}" aria-label="Descer">${I('down')}</button>
            <button type="button" class="icon-btn danger" data-m="del" data-i="${i}" aria-label="Remover">${I('trash')}</button>
          </span></div>
        <div class="editor-nums">
          <label class="field"><span>Séries</span><input class="input" data-k="sets" inputmode="numeric" value="${it.sets}"></label>
          <label class="field"><span>Reps mín.</span><input class="input" data-k="repMin" inputmode="numeric" value="${it.repMin}"></label>
          <label class="field"><span>Reps máx.</span><input class="input" data-k="repMax" inputmode="numeric" value="${it.repMax}"></label>
          <label class="field"><span>Descanso (s)</span><input class="input" data-k="rest" inputmode="numeric" value="${it.rest}"></label>
        </div></div>`).join('') : '<div class="empty"><strong>Nenhum exercício ainda</strong><span>Adicione os exercícios desta ficha.</span></div>';
    };
    UI.modal({
      title: src ? 'Editar ficha' : 'Nova ficha', width: 640,
      body: `<div class="form-grid">
          <label class="field"><span>Nome</span><input class="input" id="rt-name" maxlength="30" value="${U.esc(draft.name)}"></label>
          <label class="field"><span>Foco</span><input class="input" id="rt-focus" maxlength="50" placeholder="Ex: Peito e tríceps" value="${U.esc(draft.focus)}"></label>
        </div><div id="rt-items" class="mt"></div>
        <button type="button" class="btn btn-block" id="rt-add">${I('plus')} Adicionar exercício</button>`,
      foot: `<button class="btn btn-ghost" data-act="modal-close">Cancelar</button><button class="btn btn-primary" id="rt-save">Salvar ficha</button>`,
      onOpen(l) {
        host = l.querySelector('#rt-items');
        draw();
        host.addEventListener('click', e => {
          const b = e.target.closest('[data-m]');
          if (!b) return;
          read();
          const i = +b.dataset.i, m = b.dataset.m, list = draft.items;
          if (m === 'del') list.splice(i, 1);
          if (m === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
          if (m === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
          draw();
        });
        l.querySelector('#rt-add').addEventListener('click', () => {
          read();
          FF.Picker.open(exId => { draft.items.push({ exerciseId: exId, sets: 3, repMin: 8, repMax: 12, rest: S.d.settings.rest }); draw(); });
        });
        l.querySelector('#rt-save').addEventListener('click', () => {
          read();
          const nameI = l.querySelector('#rt-name');
          draft.name = nameI.value.trim();
          draft.focus = l.querySelector('#rt-focus').value.trim();
          if (!draft.name) return UI.fail(nameI, 'Dê um nome à ficha.');
          if (!draft.items.length) return UI.toast('Adicione ao menos um exercício.', 'bad');
          for (const it of draft.items) {
            it.sets = U.clamp(it.sets || 1, 1, 12);
            it.repMin = U.clamp(it.repMin || 1, 1, 100);
            it.repMax = Math.max(it.repMin, U.clamp(it.repMax || it.repMin, 1, 100));
            it.rest = U.clamp(it.rest || 60, 10, 900);
          }
          const at = S.d.routines.findIndex(r => r.id === draft.id);
          if (at >= 0) S.d.routines[at] = draft; else S.d.routines.push(draft);
          S.save();
          UI.closeModal();
          UI.toast('Ficha salva.');
          FF.refresh();
        });
      },
    });
  };
})();
