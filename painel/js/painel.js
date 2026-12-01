/* FreakyFit — painel da academia: acesso da equipe, escolha da academia, layout e rotas.
   As páginas se registram em FP.paginas[nome] = { titulo, papel?, render(params) → html, depois?() }. */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, UI } = FF;
  const CHAVE = 'ff.painel.academia';

  const FP = (window.FP = {
    academia: null,       // { id, nome, papeis }
    academias: [],        // todas as academias da conta
    sessao: null,         // { userId, email, nome }
    paginas: {},
    actions: {},
    forms: {},
    tem: papel => !!(FP.academia && FP.academia.papeis.includes(papel)),
    render: () => desenhar(),
  });

  /* ---------- Armazenamento local (pode estar indisponível) ---------- */
  const lembrada = () => { try { return localStorage.getItem(CHAVE); } catch (_) { return null; } };
  const lembrar = id => { try { if (id) localStorage.setItem(CHAVE, id); else localStorage.removeItem(CHAVE); } catch (_) { /* indisponível */ } };

  /* ---------- Telas de acesso (mesmo visual do gate do app) ---------- */
  const brand = '<div class="gate-brand"><span class="brand-mark"></span><span class="brand-word">FREAKY<b>FIT</b></span></div>';
  const emailField = () => '<label class="field"><span>E-mail</span><input class="input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email"></label>';
  const passField = (name, label, auto) => `<label class="field"><span>${label}</span><span class="pass-wrap"><input class="input" type="password" name="${name}" autocomplete="${auto}" autocapitalize="off" spellcheck="false"><button type="button" class="pass-eye" data-act="painel-eye" aria-label="Mostrar senha">${I('eye')}</button></span></label>`;

  function show(html, focar = true) {
    const root = UI.$('#gate-root');
    root.innerHTML = `<div class="gate no-enter" role="dialog" aria-modal="true" aria-label="Acesso ao painel FreakyFit"><div class="gate-card">${brand}<div class="gate-step">${html}</div></div></div>`;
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
        <p class="muted">Este painel ainda não foi ligado ao servidor.</p>`, false);
    },
    login() {
      show(`<span class="eyebrow">Painel da academia</span>
        <h1 class="gate-title">Entrar</h1>
        <form data-form="painel-login" class="stack gate-form" novalidate>
          ${emailField()}
          ${passField('password', 'Senha', 'current-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Entrar</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="painel-forgot">Esqueci minha senha</button>
        <button type="button" class="btn btn-block" data-act="painel-signup-open">Criar conta</button>`);
    },
    signup() {
      show(`<span class="eyebrow">Criar conta</span>
        <h1 class="gate-title">Comece agora</h1>
        <p class="muted">Crie sua conta e peça ao gestor da academia para adicionar você à equipe usando este e-mail.</p>
        <form data-form="painel-signup" class="stack gate-form" novalidate>
          <label class="field"><span>Seu nome</span><input class="input" name="name" maxlength="40" autocomplete="name"></label>
          ${emailField()}
          ${passField('password', 'Senha', 'new-password')}
          ${passField('confirm', 'Confirmar senha', 'new-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Criar conta</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="painel-back">Já tenho conta</button>`);
    },
    confirmar(email) {
      show(`<span class="eyebrow">Quase lá</span><h1 class="gate-title">Confirme seu e-mail</h1>
        <p class="muted">Enviamos um link para <strong>${U.esc(email)}</strong>. Abra o e-mail e toque no link para ativar sua conta.</p>
        <button type="button" class="btn btn-ghost btn-block" data-act="painel-back">Voltar para o login</button>`, false);
    },
    esqueci() {
      show(`<span class="eyebrow">Recuperar acesso</span><h1 class="gate-title">Esqueci minha senha</h1>
        <p class="muted">Digite seu e-mail. Enviaremos um link para você criar uma nova senha.</p>
        <form data-form="painel-forgot" class="stack gate-form" novalidate>
          ${emailField()}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Enviar link</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="painel-back">Voltar</button>`);
    },
    linkEnviado(email) {
      show(`<span class="eyebrow">Recuperar acesso</span><h1 class="gate-title">Verifique seu e-mail</h1>
        <p class="muted">Se existir uma conta para <strong>${U.esc(email)}</strong>, o link para criar uma nova senha já está a caminho.</p>
        <button type="button" class="btn btn-primary btn-lg btn-block" data-act="painel-back">Voltar para o login</button>`, false);
    },
    novaSenha() {
      show(`<span class="eyebrow">Recuperar acesso</span><h1 class="gate-title">Nova senha</h1>
        <p class="muted">Escolha a senha que você vai usar daqui para frente.</p>
        <form data-form="painel-newpass" class="stack gate-form" novalidate>
          ${passField('password', 'Nova senha', 'new-password')}
          ${passField('confirm', 'Confirmar senha', 'new-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Salvar senha</button>
        </form>`);
    },
    semAcademia() {
      show(`<span class="eyebrow">Painel da academia</span><h1 class="gate-title">Sem acesso</h1>
        <p class="muted">Sua conta não está ligada a nenhuma academia. Peça ao gestor da academia para adicionar o e-mail <strong>${U.esc((FP.sessao && FP.sessao.email) || '')}</strong> à equipe.</p>
        <button type="button" class="btn btn-block" data-act="painel-signout">Sair</button>`, false);
    },
    escolher() {
      show(`<span class="eyebrow">Painel da academia</span><h1 class="gate-title">Escolha a academia</h1>
        <div class="gate-list">${FP.academias.map(a => `<button type="button" class="btn btn-block" data-act="painel-escolher" data-id="${U.esc(a.id)}">${U.esc(a.nome)}</button>`).join('')}</div>
        <button type="button" class="btn btn-ghost btn-block" data-act="painel-signout">Sair</button>`, false);
    },
  };

  /* ---------- Fluxo de entrada ---------- */
  function usar(academia) {
    FP.academia = academia;
    lembrar(academia.id);
    fechar();
    UI.$('#app').hidden = false;
    desenhar();
  }

  /* Com sessão: descobre as academias e escolhe (ou pergunta). */
  /* Sessão sumiu, venceu ou mudou de usuário (ex.: outra aba entrou/saiu): volta ao login com a página limpa. */
  function sessaoPerdida() {
    FP.academia = null; FP.sessao = null; FP.academias = [];
    lembrar(null);
    if (UI.hasModal()) UI.closeModal();
    UI.$('#view').innerHTML = '';
    UI.$('#rail').innerHTML = '';
    document.title = 'FreakyFit · Painel';
    history.replaceState(null, '', location.pathname + location.search);
    telas.login();
    UI.toast('Sua sessão terminou. Entre de novo.', 'bad');
  }

  async function carregar(sessao) {
    if (sessao) FF.Cloud.vigiarSessao(sessao.userId, sessaoPerdida);
    FP.sessao = sessao;
    FP.academia = null;
    FP.academias = await FF.Cloud.minhasAcademias();
    if (!FP.academias.length) { lembrar(null); telas.semAcademia(); return; }
    const guardada = FP.academias.find(a => a.id === lembrada());
    if (guardada) return usar(guardada);
    if (FP.academias.length === 1) return usar(FP.academias[0]);
    lembrar(null);
    telas.escolher();
  }
  /* Erros de rede ao carregar viram mensagem na tela de acesso em vez de travar. */
  async function entrar(sessao) {
    try { await carregar(sessao); }
    catch (err) { if (err && err.sessaoPerdida) return; telas.login(); UI.toast(err.message, 'bad'); }
  }

  async function iniciar() {
    if (!FF.Cloud.ready) { telas.naoConfigurado(); return; }
    let sessao = null;
    try { sessao = await FF.Cloud.session(); } catch (_) { /* sem sessão legível */ }
    if (!sessao) { telas.login(); return; }
    if (FF.Cloud.emRecuperacao()) { FP.sessao = sessao; telas.novaSenha(); return; }
    await entrar(sessao);
  }

  const validarEmail = (form, v) => {
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) { UI.fail(form.elements.email); return formError(form, 'Digite um e-mail válido.'); }
    return true;
  };
  const senhaOk = (form, v) => {
    if (v.password.length < 8) { UI.fail(form.elements.password); return formError(form, 'A senha precisa ter ao menos 8 caracteres.'); }
    if (v.password !== v.confirm) { UI.fail(form.elements.confirm); return formError(form, 'As senhas não são iguais.'); }
    return true;
  };

  Object.assign(FP.forms, {
    'painel-login': (v, form) => {
      if (!validarEmail(form, v)) return false;
      if (!v.password) { UI.fail(form.elements.password); return formError(form, 'Digite sua senha.'); }
      return busy(form, async () => {
        await FF.Cloud.signIn(v.email.trim(), v.password);
        await carregar(await FF.Cloud.session());
      });
    },
    'painel-signup': (v, form) => {
      const nome = v.name.trim(), email = v.email.trim();
      if (!nome) { UI.fail(form.elements.name); return formError(form, 'Digite seu nome.'); }
      if (!validarEmail(form, v) || !senhaOk(form, v)) return false;
      return busy(form, async () => {
        const r = await FF.Cloud.signUp(email, v.password, nome);
        if (r.confirmar) { telas.confirmar(email); return; }
        await carregar(await FF.Cloud.session());
      });
    },
    'painel-forgot': (v, form) => {
      if (!validarEmail(form, v)) return false;
      return busy(form, async () => {
        await FF.Cloud.resetPassword(v.email.trim());
        telas.linkEnviado(v.email.trim());
      });
    },
    'painel-newpass': (v, form) => {
      if (!senhaOk(form, v)) return false;
      return busy(form, async () => {
        await FF.Cloud.atualizarSenha(v.password);
        await carregar(await FF.Cloud.session());
      });
    },
  });

  Object.assign(FP.actions, {
    'painel-eye': el => {
      const input = el.parentElement.querySelector('input'), mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      el.innerHTML = I(mostrar ? 'eyeOff' : 'eye');
      el.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
    },
    'painel-signup-open': () => telas.signup(),
    'painel-forgot': () => telas.esqueci(),
    'painel-back': () => telas.login(),
    'painel-escolher': el => {
      const a = FP.academias.find(x => x.id === el.dataset.id);
      if (a) usar(a);
    },
    'painel-trocar': () => telas.escolher(),
    'painel-signout': async () => {
      try { await FF.Cloud.signOut(); }
      catch (err) { UI.toast(err.message, 'bad'); return; }
      FP.academia = null; FP.sessao = null; FP.academias = [];
      lembrar(null);
      UI.$('#view').innerHTML = '';
      UI.$('#rail').innerHTML = '';
      document.title = 'FreakyFit · Painel';
      history.replaceState(null, '', location.pathname + location.search);
      telas.login();
    },
  });

  /* ---------- Layout e rotas ---------- */
  const NAV = [
    { rota: 'alunos', rotulo: 'Alunos', icone: 'list' },
    { rota: 'equipe', rotulo: 'Equipe', icone: 'face', papel: 'gestor' },
  ];

  function rotaAtual() {
    const [nome = '', ...params] = (location.hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
    return { nome, params };
  }
  const pagina = nome => {
    const pg = FP.paginas[nome];
    return pg && (!pg.papel || FP.tem(pg.papel)) ? pg : null;
  };

  function desenhar() {
    if (!FP.academia) return;
    const { nome, params } = rotaAtual();
    const pg = pagina(nome);
    if (!pg) { // rota desconhecida ou sem permissão: volta para Alunos
      if (location.hash !== '#/alunos') location.hash = '#/alunos'; // dispara hashchange, que desenha
      else desenhar2('alunos', []);
      return;
    }
    desenhar2(nome, params);
  }
  function desenhar2(nome, params) {
    const pg = FP.paginas[nome];
    const ativo = nome === 'aluno' ? 'alunos' : nome;
    const links = NAV.filter(n => !n.papel || FP.tem(n.papel)).map(n =>
      `<a class="nav-link ${n.rota === ativo ? 'on' : ''}" href="#/${n.rota}"${n.rota === ativo ? ' aria-current="page"' : ''}>${I(n.icone)}<span>${n.rotulo}</span></a>`).join('');
    UI.$('#rail').innerHTML = `<a class="brand" href="#/alunos" aria-label="FreakyFit, painel">
        <span class="brand-mark"></span>
        <span><span class="brand-word">FREAKY<b>FIT</b></span><span class="rail-sub">Painel</span></span>
      </a>
      <div class="rail-academia"><span>Academia</span><strong>${U.esc(FP.academia.nome)}</strong></div>
      <nav class="rail-nav" id="rail-nav">${links}</nav>
      <div class="rail-foot">
        ${FP.academias.length > 1 ? '<button type="button" class="btn btn-ghost" data-act="painel-trocar">Trocar academia</button>' : ''}
        <p class="rail-user">${U.esc((FP.sessao && (FP.sessao.nome || FP.sessao.email)) || '')}</p>
        <button type="button" class="btn" data-act="painel-signout">Sair</button>
      </div>`;
    document.title = `${pg.titulo} · FreakyFit Painel`;
    UI.$('#view').innerHTML = pg.render(params);
    if (pg.depois) pg.depois(params);
  }

  /* ---------- Eventos ---------- */
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = FP.actions[el.dataset.act] || (el.dataset.act === 'modal-close' ? FF.actions['modal-close'] : null);
    if (fn) fn(el, e);
  });
  document.addEventListener('submit', e => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const fn = FP.forms[form.dataset.form];
    if (fn) fn(Object.fromEntries(new FormData(form)), form);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && UI.hasModal()) UI.closeModal(); });
  window.addEventListener('hashchange', desenhar);

  /* equipe.js carrega depois deste arquivo: inicia quando o documento terminar de carregar os scripts. */
  document.addEventListener('DOMContentLoaded', iniciar);
})();
