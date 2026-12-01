/* FreakyFit — administração da plataforma: o dono cadastra academias.
   Login mínimo (mesmas classes do painel); cadastro e recuperação de senha ficam no painel. */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, UI } = FF;
  const ORIENTACAO = 'Peça para o gestor criar a conta em /painel/ primeiro.';
  const SEM_CONTA = 'Nenhuma conta encontrada para este e-mail';

  const brand = '<div class="gate-brand"><span class="brand-mark"></span><span class="brand-word">FREAKY<b>FIT</b></span></div>';

  function show(html, focar = true) {
    const root = UI.$('#gate-root');
    root.innerHTML = `<div class="gate no-enter" role="dialog" aria-modal="true" aria-label="Administração FreakyFit"><div class="gate-card">${brand}<div class="gate-step">${html}</div></div></div>`;
    document.body.classList.add('gate-open');
    UI.$('#app').hidden = true;
    if (focar && window.innerWidth > 620) root.querySelector('input')?.focus();
  }
  function fechar() {
    UI.$('#gate-root').innerHTML = '';
    document.body.classList.remove('gate-open');
  }
  const formError = (form, msg) => {
    const box = form.querySelector('.gate-err');
    if (box) { box.textContent = msg; box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
    return false;
  };
  async function busy(form, fn) {
    const btn = form.querySelector('button:not([type=button])');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try { return await fn(); }
    catch (err) { if (err && err.sessaoPerdida) return false; formError(form, (err && err.message) || 'Algo deu errado. Tente novamente.'); return false; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('loading'); } }
  }

  const telas = {
    naoConfigurado() {
      show(`<span class="eyebrow">Atenção</span><h1 class="gate-title">Sistema não configurado</h1>
        <p class="muted">Esta página ainda não foi ligada ao servidor.</p>`, false);
    },
    login() {
      show(`<span class="eyebrow">Administração</span>
        <h1 class="gate-title">Entrar</h1>
        <form data-form="admin-login" class="stack gate-form" novalidate>
          <label class="field"><span>E-mail</span><input class="input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email"></label>
          <label class="field"><span>Senha</span><span class="pass-wrap"><input class="input" type="password" name="password" autocomplete="current-password" autocapitalize="off" spellcheck="false"><button type="button" class="pass-eye" data-act="admin-eye" aria-label="Mostrar senha">${I('eye')}</button></span></label>
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Entrar</button>
        </form>`);
    },
    restrito() {
      show(`<span class="eyebrow">Administração</span><h1 class="gate-title">Acesso restrito</h1>
        <p class="muted">Esta conta não é administradora da plataforma.</p>
        <button type="button" class="btn btn-block" data-act="admin-signout">Sair</button>`, false);
    },
  };

  /* ---------- Página ---------- */
  function pagina() {
    UI.$('#rail').innerHTML = `<a class="brand" href="./" aria-label="FreakyFit, administração">
        <span class="brand-mark"></span>
        <span><span class="brand-word">FREAKY<b>FIT</b></span><span class="rail-sub">Administração</span></span>
      </a>
      <div class="rail-foot"><button type="button" class="btn" data-act="admin-signout">Sair</button></div>`;
    UI.$('#view').innerHTML = `<div class="page-head"><div><span class="eyebrow">Plataforma</span><h1 class="page-title">Academias</h1></div></div>
      <div class="stack">
        <article class="card">
          <h2 class="section-title" style="margin-bottom:6px">Nova academia</h2>
          <p class="muted" style="margin-bottom:14px">O gestor precisa ter criado a conta em /painel/ com este e-mail.</p>
          <form data-form="admin-criar" class="stack" novalidate>
            <label class="field"><span>Nome da academia</span><input class="input" name="nome" maxlength="80" autocomplete="off"></label>
            <label class="field"><span>E-mail do gestor</span><input class="input" type="email" name="emailGestor" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email"></label>
            <p class="fi-erro" role="alert" hidden></p>
            <p class="muted" data-orientacao hidden>${U.esc(ORIENTACAO)}</p>
            <button class="btn btn-primary">Criar academia</button>
          </form>
        </article>
        <article class="card"><h2 class="section-title" style="margin-bottom:6px">Academias cadastradas</h2><div id="admin-lista"><p class="muted">Carregando…</p></div></article>
      </div>`;
    listar();
  }

  async function listar() {
    const box = UI.$('#admin-lista');
    try {
      const lista = await FF.Cloud.listarAcademias();
      if (!box.isConnected) return;
      box.innerHTML = lista.length
        ? lista.map(a => `<div class="membro"><div class="membro-info"><strong>${U.esc(a.nome)}</strong><span>Criada em ${U.esc(U.dateMed(a.criadaEm))}</span></div></div>`).join('')
        : '<p class="muted">Nenhuma academia cadastrada.</p>';
    } catch (err) { if (box.isConnected) box.innerHTML = `<p class="fi-erro">${U.esc(err.message)}</p>`; }
  }

  /* Sessão sumiu, venceu ou mudou de usuário (ex.: outra aba entrou/saiu): volta ao login com a página limpa. */
  function sessaoPerdida() {
    UI.$('#view').innerHTML = '';
    UI.$('#rail').innerHTML = '';
    if (UI.hasModal()) UI.closeModal();
    telas.login();
    UI.toast('Sua sessão terminou. Entre de novo.', 'bad');
  }

  async function carregar() {
    let sessao = null;
    try { sessao = await FF.Cloud.session(); } catch (_) { /* sem sessão legível */ }
    if (sessao) FF.Cloud.vigiarSessao(sessao.userId, sessaoPerdida);
    if (await FF.Cloud.souAdmin()) { fechar(); UI.$('#app').hidden = false; pagina(); }
    else telas.restrito();
  }

  async function iniciar() {
    if (!FF.Cloud.ready) { telas.naoConfigurado(); return; }
    let sessao = null;
    try { sessao = await FF.Cloud.session(); } catch (_) { /* sem sessão legível */ }
    if (!sessao) { telas.login(); return; }
    try { await carregar(); } catch (err) { if (err && err.sessaoPerdida) return; telas.login(); UI.toast(err.message, 'bad'); }
  }

  const forms = {
    'admin-login': (v, form) => {
      if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) { UI.fail(form.elements.email); return formError(form, 'Digite um e-mail válido.'); }
      if (!v.password) { UI.fail(form.elements.password); return formError(form, 'Digite sua senha.'); }
      return busy(form, async () => {
        await FF.Cloud.signIn(v.email.trim(), v.password);
        await carregar();
      });
    },
    'admin-criar': async (v, form) => {
      const erro = form.querySelector('.fi-erro'), dica = form.querySelector('[data-orientacao]');
      erro.hidden = true; dica.hidden = true;
      const nome = v.nome.trim(), email = v.emailGestor.trim();
      const falha = (msg, campo) => { UI.fail(form.elements[campo]); erro.textContent = msg; erro.hidden = false; };
      if (!nome) return falha('Informe o nome da academia.', 'nome');
      if (!/^\S+@\S+\.\S+$/.test(email)) return falha('Digite um e-mail válido.', 'emailGestor');
      const btn = form.querySelector('button:not([type=button])');
      btn.disabled = true;
      try {
        await FF.Cloud.criarAcademia(nome, email);
        form.reset();
        UI.toast('Academia criada.');
        listar();
      } catch (err) {
        if (err && err.sessaoPerdida) return;
        erro.textContent = (err && err.message) || 'Algo deu errado. Tente novamente.';
        erro.hidden = false;
        dica.hidden = !(err && err.message === SEM_CONTA);
      } finally { btn.disabled = false; }
    },
  };

  const actions = {
    'admin-eye': el => {
      const input = el.parentElement.querySelector('input'), mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      el.innerHTML = I(mostrar ? 'eyeOff' : 'eye');
      el.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
    },
    'admin-signout': async () => {
      try { await FF.Cloud.signOut(); }
      catch (err) { UI.toast(err.message, 'bad'); return; }
      UI.$('#view').innerHTML = '';
      UI.$('#rail').innerHTML = '';
      telas.login();
    },
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = actions[el.dataset.act] || (el.dataset.act === 'modal-close' ? FF.actions['modal-close'] : null);
    if (fn) fn(el, e);
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const fn = forms[form.dataset.form];
    if (fn) fn(Object.fromEntries(new FormData(form)), form);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && UI.hasModal()) UI.closeModal(); });
  document.addEventListener('DOMContentLoaded', iniciar);
})();
