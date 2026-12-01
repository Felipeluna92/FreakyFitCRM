/* FreakyFit — conta na nuvem (Supabase): entrar, criar conta, convite da academia e troca segura de usuário.
   A sessão vive no FF.Cloud; aqui ficam as telas e a regra de quem é o dono dos dados deste aparelho. */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, S, UI } = FF;
  const CONVITE = 'ff.convite';

  let onEnter = null, atual = null, aberto = false;

  /* ---------- Convite guardado (sobrevive à confirmação de e-mail) ---------- */
  const lerConvite = () => { try { return localStorage.getItem(CONVITE); } catch (_) { return null; } };
  const gravarConvite = c => { try { localStorage.setItem(CONVITE, c); } catch (_) { /* indisponível */ } };
  const apagarConvite = () => { try { localStorage.removeItem(CONVITE); } catch (_) { /* indisponível */ } };
  function guardarConviteDaUrl() {
    const params = new URLSearchParams(location.search);
    const c = (params.get('convite') || '').trim().toUpperCase();
    if (!params.has('convite')) return;
    if (c) gravarConvite(c);
    params.delete('convite');
    const resto = params.toString();
    try { history.replaceState(null, '', location.pathname + (resto ? `?${resto}` : '') + location.hash); } catch (_) { /* sem history */ }
  }

  /* ---------- O que só existe neste aparelho (apagar os dados locais perderia) ---------- */
  function listaPerda() {
    const d = S.d, ids = new Set((d.sessions || []).map(x => x.id));
    const pendentes = FF.Sync.pendentes(d.sessions, d.enviados, d.recusados).length;
    const recusados = (d.recusados || []).filter(id => ids.has(id)).length;
    const partes = [];
    if (pendentes) partes.push(pendentes === 1 ? '1 treino ainda não foi enviado' : `${pendentes} treinos ainda não foram enviados`);
    if (recusados) partes.push(recusados === 1 ? '1 treino recusado pelo servidor está só neste aparelho' : `${recusados} treinos recusados pelo servidor estão só neste aparelho`);
    if (d.active) partes.push('há um treino em andamento');
    if (!partes.length) return null;
    const texto = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0];
    return { texto: texto[0].toUpperCase() + texto.slice(1), total: pendentes + recusados + (d.active ? 1 : 0) };
  }
  /* Aviso para ações que apagam os dados locais; '' quando não há nada a perder. */
  function avisoPerda(quando) {
    const p = listaPerda();
    return p ? `${p.texto}. ${quando}, ${p.total === 1 ? 'ele será perdido' : 'eles serão perdidos'}.` : '';
  }

  /* ---------- Tela de acesso ---------- */
  const brand = '<div class="gate-brand"><span class="brand-mark"></span><span class="brand-word">FREAKY<b>FIT</b></span></div>';
  const passField = (name, label, auto) => `<label class="field"><span>${label}</span><span class="pass-wrap"><input class="input" type="password" name="${name}" autocomplete="${auto}" autocapitalize="off" spellcheck="false"><button type="button" class="pass-eye" data-act="auth-eye" aria-label="Mostrar senha">${I('eye')}</button></span></label>`;
  const emailField = (value = '') => `<label class="field"><span>E-mail</span><input class="input" type="email" name="email" autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email" value="${U.esc(value)}"></label>`;
  const strength = '<span class="pass-meter" id="pass-meter"><i></i><i></i><i></i><i></i></span><span class="hint" id="pass-hint">Use ao menos 8 caracteres.</span>';
  const convidado = () => (lerConvite() ? '<p class="muted">Você recebeu um convite da sua academia. Entre ou crie sua conta para aceitá-lo.</p>' : '');

  function block(on) {
    [...document.body.children].forEach(el => {
      if (el.id === 'gate-root' || el.tagName === 'SCRIPT' || el.id === 'intro') return;
      el.inert = on;
    });
    document.body.classList.toggle('gate-open', on);
  }
  function show(html, opts = {}) {
    const root = UI.$('#gate-root');
    const had = !!root.firstElementChild;
    root.innerHTML = `<div class="gate ${had ? 'no-enter' : ''}" role="dialog" aria-modal="true" aria-label="Acesso ao FreakyFit"><div class="gate-card">${brand}<div class="gate-step">${html}</div></div></div>`;
    block(true);
    FF.FX.mount(root);
    const pass = root.querySelector('[name=password]');
    if (pass && root.querySelector('#pass-meter')) pass.addEventListener('input', () => paintStrength(pass.value));
    if (opts.focus !== false && window.innerWidth > 620) root.querySelector('input:not(.sr-only)')?.focus();
  }
  function paintStrength(p) {
    let score = 0;
    if (p.length >= 8) score++;
    if (p.length >= 12) score++;
    if (/[a-zà-ú]/.test(p) && /[A-ZÀ-Ú]/.test(p)) score++;
    if (/\d/.test(p) && /[^\p{L}\d]/u.test(p)) score++;
    if (p.length < 8) score = Math.min(score, 1);
    const box = UI.$('#pass-meter'), hint = UI.$('#pass-hint');
    box.dataset.s = p ? Math.max(1, score) : 0;
    hint.textContent = !p ? 'Use ao menos 8 caracteres.' : p.length < 8 ? `Faltam ${8 - p.length} caracteres.` : ['Senha fraca', 'Senha fraca', 'Senha razoável', 'Senha boa', 'Senha forte'][score];
  }
  const formError = (form, msg) => {
    const box = form.querySelector('.gate-err');
    if (box) { box.textContent = msg; box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
    return false;
  };
  /* Roda a chamada com o botão em "carregando"; erros do FF.Cloud já vêm em português. */
  async function busy(form, fn) {
    const btn = form.querySelector('button:not([type=button])');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try { return await fn(); }
    catch (err) { formError(form, (err && err.message) || 'Algo deu errado. Tente novamente.'); return false; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('loading'); } }
  }

  const screens = {
    naoConfigurado() {
      show(`<span class="eyebrow">Atenção</span>
        <h1 class="gate-title">Sistema não configurado</h1>
        <p class="muted">Este app ainda não foi ligado ao servidor. Avise o responsável pela sua academia.</p>`, { focus: false });
    },
    login(email = '') {
      show(`<canvas class="bar3d gate-bar" data-kg="100" data-bar="20" aria-hidden="true"></canvas>
        <span class="eyebrow">Bem-vindo de volta</span>
        <h1 class="gate-title">Entrar</h1>
        ${convidado()}
        <form data-form="auth-login" class="stack gate-form" novalidate>
          ${emailField(email)}
          ${passField('password', 'Senha', 'current-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Entrar</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-forgot">Esqueci minha senha</button>
        <button type="button" class="btn btn-block" data-act="auth-signup-open">Criar conta</button>`);
    },
    signup() {
      show(`<span class="eyebrow">Criar conta</span>
        <h1 class="gate-title">Comece agora</h1>
        ${convidado() || '<p class="muted">Sua conta guarda seus treinos e liga você à sua academia.</p>'}
        <form data-form="auth-signup" class="stack gate-form" novalidate>
          <label class="field"><span>Seu nome</span><input class="input" name="name" maxlength="40" autocomplete="name" placeholder="Como quer ser chamado"></label>
          ${emailField()}
          ${passField('password', 'Senha', 'new-password')}
          ${strength}
          ${passField('confirm', 'Confirmar senha', 'new-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Criar conta ${I('right')}</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-back">Já tenho conta</button>`);
    },
    confirmar(email) {
      show(`<span class="eyebrow">Quase lá</span>
        <h1 class="gate-title">Confirme seu e-mail</h1>
        <p class="muted">Enviamos um link para <strong>${U.esc(email)}</strong>. Abra o e-mail e toque no link para ativar sua conta.${lerConvite() ? ' Seu convite fica guardado.' : ''}</p>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-back">Voltar para o login</button>`, { focus: false });
    },
    esqueci() {
      show(`<span class="eyebrow">Recuperar acesso</span>
        <h1 class="gate-title">Nova senha</h1>
        <p class="muted">Digite seu e-mail. Enviaremos um link para você criar uma nova senha.</p>
        <form data-form="auth-forgot" class="stack gate-form" novalidate>
          ${emailField()}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Enviar link</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-back">Voltar</button>`);
    },
    novaSenha() {
      show(`<span class="eyebrow">Recuperar acesso</span>
        <h1 class="gate-title">Nova senha</h1>
        <p class="muted">Escolha a senha que você vai usar daqui para frente.</p>
        <form data-form="auth-newpass" class="stack gate-form" novalidate>
          ${passField('password', 'Nova senha', 'new-password')}
          ${strength}
          ${passField('confirm', 'Confirmar senha', 'new-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Salvar senha</button>
        </form>`);
    },
    /* Os dados deste aparelho são de outra conta e ainda têm treinos que só existem aqui. */
    outraConta() {
      const quem = S.d.ownerEmail ? `<strong>${U.esc(S.d.ownerEmail)}</strong>` : 'outra conta';
      const p = listaPerda();
      show(`<span class="eyebrow">Outra conta</span>
        <h1 class="gate-title">Treinos não enviados</h1>
        <p class="muted">Há treinos de ${quem} que ainda não foram enviados.</p>
        <p class="muted">${U.esc(p ? `${p.texto}.` : '')} Para enviá-los, entre com a conta anterior quando tiver internet. Se continuar como <strong>${U.esc((atual && atual.email) || '')}</strong>, eles serão apagados deste aparelho.</p>
        <button type="button" class="btn btn-primary btn-lg btn-block" data-act="auth-conta-anterior">Entrar com a conta anterior</button>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-descartar">Descartar e continuar</button>`, { focus: false });
    },
    descartar() {
      const p = listaPerda();
      show(`<span class="eyebrow">Outra conta</span>
        <h1 class="gate-title">Descartar treinos?</h1>
        <p class="muted">${U.esc(p ? `${p.texto}.` : '')} Eles serão apagados deste aparelho. Não dá para desfazer.</p>
        <button type="button" class="btn btn-danger btn-lg btn-block" data-act="auth-descartar-ok">Descartar treinos</button>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-descartar-voltar">Voltar</button>`, { focus: false });
    },
    linkEnviado(email) {
      show(`<span class="eyebrow">Recuperar acesso</span>
        <h1 class="gate-title">Verifique seu e-mail</h1>
        <p class="muted">Se existir uma conta para <strong>${U.esc(email)}</strong>, o link para criar uma nova senha já está a caminho.</p>
        <button type="button" class="btn btn-primary btn-lg btn-block" data-act="auth-back">Voltar para o login</button>`, { focus: false });
    },
  };

  /* ---------- Fluxo de entrada ---------- */
  function liberar() {
    aberto = true;
    const root = UI.$('#gate-root'), el = root.querySelector('.gate');
    const cb = onEnter;
    onEnter = null;
    block(false);
    if (el) { el.classList.add('out'); setTimeout(() => { if (aberto) root.innerHTML = ''; }, 460); }
    cb && cb();
  }

  /* Com sessão: garante que os dados locais são desta conta, aceita o convite guardado e libera o app.
     Dados de outra conta só são apagados sem perguntar quando não há nada que exista só aqui. */
  async function entrar(sessao, { descartar = false } = {}) {
    atual = sessao;
    if (S.d.ownerId && S.d.ownerId !== sessao.userId) {
      if (!descartar && listaPerda()) { screens.outraConta(); return; }
      await S.reset();
    }
    if (S.d.ownerId !== sessao.userId || S.d.ownerEmail !== sessao.email) {
      S.d.ownerId = sessao.userId; S.d.ownerEmail = sessao.email || null; S.save();
    }
    const codigo = lerConvite();
    if (codigo) {
      try {
        const r = await FF.Cloud.aceitarConvite(codigo);
        UI.toast(`Bem-vindo à ${r.academiaNome}!`);
        apagarConvite();
      } catch (err) {
        UI.toast(err.message, 'bad');
        /* Falha transitória (sem rede): o convite fica guardado para a próxima entrada. */
        if (err && err.permanente) apagarConvite();
      }
    }
    liberar();
  }

  async function executar() {
    if (!FF.Cloud.ready) { screens.naoConfigurado(); return; }
    guardarConviteDaUrl();
    let sessao = null;
    try { sessao = await FF.Cloud.session(); } catch (err) {
      console.warn('FreakyFit: não foi possível ler a sessão; abrindo com os dados deste aparelho.', err);
      /* Os dados locais têm dono: abre com eles, sem rede, em vez de mandar para o login (que exige internet). */
      if (S.d.ownerId) { atual = { userId: S.d.ownerId, email: S.d.ownerEmail || '', nome: '' }; liberar(); return; }
    }
    if (!sessao) { screens.login(); return; }
    if (FF.Cloud.emRecuperacao()) { atual = sessao; screens.novaSenha(); return; }
    await entrar(sessao);
  }

  const validar = (form, v) => {
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) { UI.fail(form.elements.email); return formError(form, 'Digite um e-mail válido.'); }
    return true;
  };

  Object.assign(FF.forms, {
    'auth-login': (v, form) => {
      if (!validar(form, v)) return false;
      if (!v.password) { UI.fail(form.elements.password); return formError(form, 'Digite sua senha.'); }
      return busy(form, async () => {
        await FF.Cloud.signIn(v.email.trim(), v.password);
        U.haptic(16);
        await entrar(await FF.Cloud.session());
      });
    },
    'auth-signup': (v, form) => {
      const nome = v.name.trim(), email = v.email.trim();
      if (!nome) { UI.fail(form.elements.name); return formError(form, 'Digite seu nome.'); }
      if (!validar(form, v)) return false;
      if (v.password.length < 8) { UI.fail(form.elements.password); return formError(form, 'A senha precisa ter ao menos 8 caracteres.'); }
      if (v.password !== v.confirm) { UI.fail(form.elements.confirm); return formError(form, 'As senhas não são iguais.'); }
      return busy(form, async () => {
        const r = await FF.Cloud.signUp(email, v.password, nome);
        if (r.confirmar) { screens.confirmar(email); return; }
        await entrar(await FF.Cloud.session());
      });
    },
    'auth-newpass': (v, form) => {
      if (v.password.length < 8) { UI.fail(form.elements.password); return formError(form, 'A senha precisa ter ao menos 8 caracteres.'); }
      if (v.password !== v.confirm) { UI.fail(form.elements.confirm); return formError(form, 'As senhas não são iguais.'); }
      return busy(form, async () => {
        await FF.Cloud.atualizarSenha(v.password);
        await entrar(await FF.Cloud.session());
      });
    },
    'auth-forgot': (v, form) => {
      if (!validar(form, v)) return false;
      return busy(form, async () => {
        await FF.Cloud.resetPassword(v.email.trim());
        screens.linkEnviado(v.email.trim());
      });
    },
  });

  Object.assign(FF.actions, {
    'auth-eye': el => {
      const input = el.parentElement.querySelector('input'), mostrar = input.type === 'password';
      input.type = mostrar ? 'text' : 'password';
      el.innerHTML = I(mostrar ? 'eyeOff' : 'eye');
      el.setAttribute('aria-label', mostrar ? 'Ocultar senha' : 'Mostrar senha');
    },
    'auth-signup-open': () => screens.signup(),
    'auth-forgot': () => screens.esqueci(),
    'auth-back': () => screens.login(),
    /* Troca de conta com treinos que só existem aqui: volta ao login sem apagar nada. */
    'auth-conta-anterior': async () => {
      try { await FF.Cloud.signOut(); }
      catch (err) { UI.toast(err.message, 'bad'); return; }
      atual = null;
      screens.login(S.d.ownerEmail || '');
    },
    'auth-descartar': () => screens.descartar(),
    'auth-descartar-voltar': () => screens.outraConta(),
    'auth-descartar-ok': () => { if (atual) entrar(atual, { descartar: true }); },
    'auth-signout': async () => {
      const texto = avisoPerda('Se sair agora');
      if (texto && !await UI.confirm({ title: 'Sair da conta?', text: texto, ok: 'Sair', danger: true })) return;
      try { await FF.Cloud.signOut(); }
      catch (err) { UI.toast(err.message, 'bad'); return; }
      await S.reset();
      location.hash = '#/';
      location.reload();
    },
  });

  const Auth = (FF.Auth = {
    async init() { /* a sessão é lida do FF.Cloud no gate */ },
    gate(cb) {
      onEnter = cb;
      aberto = false;
      return executar();
    },
    /* Sem Face ID nem bloqueio automático: a sessão do Supabase é a única trava. */
    lock() {},
    isLocked: () => false,
    name: () => (atual && atual.nome) || '',
    avisoPerda,
    /* "Apagar tudo": os dados locais já foram apagados pelo chamador; aqui só encerra a sessão. */
    async remove() {
      await FF.Cloud.signOut(); // encerra só a sessão local: funciona sem internet
      atual = null;
    },
    settingsCard() {
      if (!atual) return '';
      return `<article class="card reveal"><h2 class="section-title" style="margin-bottom:6px">Conta</h2>
        <div class="goal-facts" style="margin-bottom:14px">
          <div class="fact"><span>E-mail</span><strong>${U.esc(atual.email)}</strong></div>
        </div>
        <div class="row wrap"><button class="btn" data-act="auth-signout">Sair</button></div>
      </article>`;
    },
  });
})();
