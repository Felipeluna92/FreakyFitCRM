/* FreakyFit — roteador e inicialização */
(function () {
  'use strict';
  const FF = window.FF;
  const { I, S, UI } = FF;

  const ROUTES = { '': 'home', treinar: 'train', progresso: 'progress', corpo: 'body', historico: 'history', ajustes: 'settings' };
  const NAV = [['', 'Início', 'home'], ['treinar', 'Treinar', 'dumbbell'], ['progresso', 'Progresso', 'chart'], ['corpo', 'Corpo', 'body'], ['historico', 'Histórico', 'calendar'], ['ajustes', 'Ajustes', 'settings']];
  const TABS = [['', 'Início', 'home'], ['progresso', 'Progresso', 'chart'], ['treinar', 'Treinar', 'dumbbell', true], ['corpo', 'Corpo', 'body'], ['historico', 'Histórico', 'calendar']];

  const view = UI.$('#view');
  const route = () => { const r = location.hash.replace(/^#\/?/, '').split('/')[0]; return r in ROUTES ? r : ''; };
  let leaving = null;
  let lastIndex = NAV.findIndex(n => n[0] === route());

  function buildNav() {
    UI.$('#rail-nav').innerHTML = `<span class="nav-glider"></span>${NAV.map(([r, l, ic]) => `<a class="nav-link" href="#/${r}" data-r="${r}">${I(ic)}<span>${l}</span></a>`).join('')}`;
    UI.$('#tabbar').innerHTML = `<span class="tab-pill"></span>${TABS.map(([r, l, ic, main]) => `<a class="tab ${main ? 'main' : ''}" href="#/${r}" data-r="${r}"><span class="tab-ico">${I(ic)}</span><span>${l}</span></a>`).join('')}`;
  }

  function syncNav() {
    const r = route();
    document.querySelectorAll('[data-r]').forEach(a => {
      const on = a.dataset.r === r;
      a.classList.toggle('on', on);
      on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
    });
    const active = UI.$('#rail-nav .nav-link.on'), glider = UI.$('.nav-glider');
    if (active && glider) glider.style.transform = `translateY(${active.offsetTop}px)`;
    const tab = UI.$('#tabbar .tab.on'), pill = UI.$('.tab-pill');
    if (pill) {
      const show = tab && !tab.classList.contains('main');
      pill.style.opacity = show ? '1' : '0';
      if (tab) pill.style.transform = `translateX(${tab.offsetLeft + tab.offsetWidth / 2 - 27}px)`;
    }
    const streak = S.streak();
    UI.$('#rail-foot').innerHTML = `<div class="rail-streak">${I('flame')}<div><strong>${streak} ${streak === 1 ? 'semana' : 'semanas'}</strong><span>na meta</span></div></div>`;
  }

  function paint(animated) {
    const name = ROUTES[route()], V = FF.Views[name];
    view.classList.toggle('no-anim', !animated);
    view.innerHTML = V();
    UI.stagger(view);
    UI.animateRings(view, animated);
    V.after && V.after();
    FF.Widgets.mount(view);
    if (animated) UI.countUp(view);
    syncNav();
  }

  /* render(transição, manterRolagem) */
  FF.render = (animated = true, keep = false) => {
    clearTimeout(leaving);
    const y = window.scrollY;
    const page = view.firstElementChild;
    const order = NAV.map(n => n[0]), idx = order.indexOf(route());
    view.classList.toggle('go-left', animated && idx > lastIndex);
    view.classList.toggle('go-right', animated && idx < lastIndex);
    lastIndex = idx;
    if (animated && page && !keep) {
      page.classList.add('leaving');
      leaving = setTimeout(() => { paint(true); window.scrollTo(0, 0); }, 120);
      return;
    }
    paint(animated);
    if (keep) window.scrollTo(0, y);
  };
  FF.refresh = () => FF.render(false, true);

  FF.restart = async (removeAccount = false) => {
    if (removeAccount) {
      /* Encerra a sessão antes de apagar: se falhar, nada é perdido. */
      try { await FF.Auth.remove(); } catch (err) { UI.toast(err.message, 'bad'); return; }
    }
    const dono = { id: S.d.ownerId, email: S.d.ownerEmail };
    await S.reset();
    /* Continua a mesma conta logada: os dados novos têm o mesmo dono (a sincronização confere isso). */
    if (!removeAccount && dono.id) { S.d.ownerId = dono.id; S.d.ownerEmail = dono.email; S.save(); }
    document.querySelector('.resume-pill')?.remove();
    UI.$('#session-root').innerHTML = '';
    FF.Onboarding.step = 0;
    FF.Onboarding.draft = { name: '', weight: '', height: '', target: '', targetDate: '', weeklyGoal: 4 };
    location.hash = '#/';
    view.innerHTML = '';
    paint(false);
    if (removeAccount) FF.Auth.gate(enter);
    else FF.Onboarding.open();
  };

  /* Delegação de eventos */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && FF.actions[el.dataset.act]) FF.actions[el.dataset.act](el, e);
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const fn = FF.forms[form.dataset.form];
    if (fn) fn(Object.fromEntries(new FormData(form)), form);
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset && t.dataset.change && FF.changes[t.dataset.change]) FF.changes[t.dataset.change](t);
    if (t.classList && t.classList.contains('set-input')) FF.Session.onChange(t);
  });
  document.addEventListener('input', e => {
    if (e.target.classList && e.target.classList.contains('set-input')) FF.Session.onInput(e.target);
  });
  document.addEventListener('keydown', e => {
    if (e.target.classList && e.target.classList.contains('set-input')) FF.Session.onKey(e);
    if (e.key === 'Escape' && !FF.Auth.isLocked()) {
      if (UI.hasModal()) UI.closeModal();
      else if (UI.$('.session')) FF.Session.minimize();
    }
  });
  window.addEventListener('hashchange', () => FF.render(true));
  window.addEventListener('resize', syncNav);
  window.addEventListener('storage', e => { if (e.key === 'freakyfit.v1') location.reload(); });

  /* App instalado, proteção de armazenamento e uso offline */
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); FF.installPrompt = e; });
  window.addEventListener('appinstalled', () => { FF.installPrompt = null; if (S.d.onboarded) FF.refresh(); });
  document.addEventListener('pointerup', () => S.requestPersist(), { once: true });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    /* Nova versão entra sozinha, mas nunca recarrega no meio de um treino. */
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded || S.d.active || UI.hasModal()) return;
      reloaded = true;
      location.reload();
    });
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  /* Só desenha os dados depois que a conta foi liberada. */
  let entered = false;
  function enter() {
    if (!entered) {
      entered = true;
      UI.$('#app').hidden = false;
      paint(true);
    }
    if (!S.d.onboarded) { if (!UI.$('.onboard')) FF.Onboarding.open(); }
    else if (S.d.active) FF.Session.pill();
    sincronizar(true);
  }

  /* Matrícula e envio de treinos: sempre ao entrar; online/volta ao app no máximo a cada 60 s. */
  function sincronizar(sempre) {
    if (!entered) return;
    (sempre ? FF.Matricula.atualizar() : FF.Matricula.atualizarSePreciso()).catch(() => {});
    FF.Sync.enviar().catch(() => {});
  }
  window.addEventListener('online', () => sincronizar(false));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(false); });

  /* Inicialização */
  async function boot() {
    buildNav();
    if (!FF.FX.aurora(UI.$('#ambient'))) UI.ambient();
    UI.spotlight();
    FF.Widgets.init();
    await S.hydrate();
    if (S.d.onboarded) FF.Game.syncBadges();
    await FF.Auth.init();
    FF.Auth.gate(enter);

    const intro = UI.$('#intro');
    let seen = false;
    try { seen = sessionStorage.getItem('ff.intro') === '1'; sessionStorage.setItem('ff.intro', '1'); } catch (_) { /* navegação privada */ }
    if (seen || FF.U.reduced()) intro.remove();
    else {
      const out = () => { intro.classList.add('out'); setTimeout(() => intro.remove(), 460); };
      intro.addEventListener('click', out, { once: true });
      setTimeout(out, 1650);
    }
  }
  boot();
})();
