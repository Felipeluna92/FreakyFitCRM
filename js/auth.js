/* FreakyFit — conta local: senha, código de recuperação, Face ID (WebAuthn) e bloqueio automático.
   A conta fica fora de S.d de propósito: backups e restaurações nunca levam nem trocam a senha. */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, S, UI } = FF;
  const KEY = 'freakyfit.auth.v1';
  const ITERATIONS = 600000;
  const supported = !!(window.crypto && crypto.subtle);
  const isApple = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const FACE = isApple ? 'Face ID' : 'biometria';

  let auth = null, unlocked = false, onEnter = null, faceReady = false, resetCode = null;

  /* ---------- Bytes e criptografia ---------- */
  const enc = s => new TextEncoder().encode(s);
  const toB64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toUrl = b => toB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));

  async function derive(secret, saltB64, iterations) {
    const key = await crypto.subtle.importKey('raw', enc(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    return toB64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations }, key, 256));
  }
  const sameText = (a, b) => {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  };
  async function makeSecret(secret) {
    const salt = toB64(randomBytes(16));
    return { salt, hash: await derive(secret, salt, ITERATIONS), iter: ITERATIONS };
  }
  const checkSecret = async (secret, rec) => sameText(await derive(secret, rec.salt, rec.iter), rec.hash);

  const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
  function newCode() {
    const out = [];
    const bytes = randomBytes(64);
    for (const b of bytes) {
      if (b < 240) out.push(CODE_CHARS[b % 30]);
      if (out.length === 16) break;
    }
    return out.join('').replace(/(.{4})(?=.)/g, '$1-');
  }
  const cleanCode = s => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

  /* ---------- Persistência ---------- */
  const parse = t => { try { const a = JSON.parse(t); return a && a.password && a.recovery ? a : null; } catch (_) { return null; } };
  function persist() {
    const json = JSON.stringify(auth);
    try { localStorage.setItem(KEY, json); } catch (_) { /* segue pelo IndexedDB */ }
    S.kvPut('auth', json).catch(() => {});
  }
  async function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (_) { /* indisponível */ }
    auth = parse(raw);
    if (auth) { S.kvPut('auth', raw).catch(() => {}); return; }
    const mirror = await S.kvGet('auth').catch(() => null);
    auth = parse(mirror);
    if (auth) { try { localStorage.setItem(KEY, mirror); } catch (_) { /* indisponível */ } }
  }

  /* ---------- Sessão e bloqueio ---------- */
  const limit = () => {
    const minutes = auth && auth.lockAfter !== undefined ? auth.lockAfter : 5;
    if (minutes === 0) return 3000;
    return S.d.active ? Math.max(minutes * 60000, 3600000) : minutes * 60000;
  };
  const mark = () => { try { sessionStorage.setItem('ff.auth', '1'); sessionStorage.setItem('ff.auth.at', String(Date.now())); } catch (_) { /* indisponível */ } };
  const clearMark = () => { try { sessionStorage.removeItem('ff.auth'); sessionStorage.removeItem('ff.auth.at'); } catch (_) { /* indisponível */ } };
  const stillOpen = () => {
    try {
      if (sessionStorage.getItem('ff.auth') !== '1') return false;
      return Date.now() - (Number(sessionStorage.getItem('ff.auth.at')) || 0) < limit();
    } catch (_) { return false; }
  };
  document.addEventListener('visibilitychange', () => {
    if (!auth || !unlocked) return;
    if (document.hidden) { mark(); return; }
    if (!stillOpen()) Auth.lock();
    else mark();
  });
  window.addEventListener('pagehide', () => { if (auth && unlocked) mark(); });

  const throttled = () => Math.max(0, (auth.lockUntil || 0) - Date.now());
  function registerFail() {
    auth.fails = (auth.fails || 0) + 1;
    if (auth.fails >= 5) auth.lockUntil = Date.now() + Math.min(900000, 30000 * 2 ** (auth.fails - 5));
    persist();
  }
  function clearFails() {
    if (auth.fails || auth.lockUntil) { auth.fails = 0; auth.lockUntil = 0; persist(); }
  }
  const waitText = ms => { const s = Math.ceil(ms / 1000); return s < 60 ? `${s} segundos` : `${Math.ceil(s / 60)} minutos`; };

  /* ---------- Face ID (WebAuthn) ---------- */
  function derToRaw(der) {
    const d = new Uint8Array(der);
    let p = 2;
    if (d[1] & 0x80) p += d[1] & 0x7f;
    const part = () => {
      p++;
      const len = d[p++];
      let v = d.slice(p, p + len);
      p += len;
      while (v.length > 32 && v[0] === 0) v = v.slice(1);
      const out = new Uint8Array(32);
      out.set(v, 32 - v.length);
      return out;
    };
    const r = part(), s = part(), raw = new Uint8Array(64);
    raw.set(r); raw.set(s, 32);
    return raw;
  }
  async function verifyAssertion(cred, challenge) {
    const res = cred.response, client = JSON.parse(new TextDecoder().decode(res.clientDataJSON));
    if (client.type !== 'webauthn.get' || client.challenge !== toUrl(challenge) || client.origin !== location.origin) return false;
    const data = new Uint8Array(res.authenticatorData);
    const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', enc(location.hostname)));
    if (rpHash.some((b, i) => b !== data[i])) return false;
    if ((data[32] & 0x05) !== 0x05) return false;
    const count = new DataView(data.buffer, data.byteOffset).getUint32(33);
    if (auth.passkey.count && count <= auth.passkey.count) return false;
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', res.clientDataJSON));
    const signed = new Uint8Array(data.length + hash.length);
    signed.set(data); signed.set(hash, data.length);
    const key = await crypto.subtle.importKey('spki', fromB64(auth.passkey.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(res.signature), signed);
    if (ok && count) { auth.passkey.count = count; persist(); }
    return ok;
  }
  const faceError = err => {
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'AbortError') return `${FACE} cancelado. Tente de novo ou use sua senha.`;
    if (n === 'SecurityError') return `${FACE} só funciona no endereço oficial do app.`;
    if (n === 'InvalidStateError') return `${FACE} já está cadastrado neste aparelho.`;
    return `Não foi possível usar ${FACE} agora.`;
  };
  /* A chamada precisa sair direto do toque: o iPhone recusa se houver await antes. */
  async function enrollFace() {
    if (!auth.userId) auth.userId = toB64(randomBytes(16));
    const cred = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'FreakyFit', id: location.hostname },
        user: { id: fromB64(auth.userId), name: auth.name || 'FreakyFit', displayName: auth.name || 'FreakyFit' },
        challenge: randomBytes(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        attestation: 'none',
        timeout: 60000,
      },
    });
    const pub = cred.response.getPublicKey && cred.response.getPublicKey();
    if (!pub || cred.response.getPublicKeyAlgorithm() !== -7) throw new Error('chave incompatível');
    auth.passkey = { id: toUrl(cred.rawId), raw: toB64(cred.rawId), pub: toB64(pub), count: 0, at: Date.now() };
    persist();
  }
  async function loginFace() {
    const challenge = randomBytes(32);
    const cred = await navigator.credentials.get({
      publicKey: {
        challenge,
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: fromB64(auth.passkey.raw), transports: ['internal', 'hybrid'] }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return verifyAssertion(cred, challenge);
  }

  /* ---------- Tela de acesso ---------- */
  const brand = '<div class="gate-brand"><span class="brand-mark"></span><span class="brand-word">FREAKY<b>FIT</b></span></div>';
  const passField = (name, label, auto, extra = '') => `<label class="field"><span>${label}</span><span class="pass-wrap"><input class="input" type="password" name="${name}" autocomplete="${auto}" autocapitalize="off" spellcheck="false" ${extra}><button type="button" class="pass-eye" data-act="auth-eye" aria-label="Mostrar senha">${I('eye')}</button></span></label>`;
  const userField = () => `<input class="sr-only" type="text" name="username" autocomplete="username" value="${U.esc((auth && auth.name) || 'FreakyFit')}" tabindex="-1" aria-hidden="true">`;
  const strength = '<span class="pass-meter" id="pass-meter"><i></i><i></i><i></i><i></i></span><span class="hint" id="pass-hint">Use ao menos 8 caracteres.</span>';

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
    const meter = root.querySelector('[name=password]');
    if (meter && root.querySelector('#pass-meter')) meter.addEventListener('input', () => paintStrength(meter.value));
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
    const box = form.querySelector('.gate-err') || form.closest('.gate-step, .modal-body')?.querySelector('.gate-err');
    if (box) { box.textContent = msg; box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); }
    return false;
  };
  async function busy(form, fn) {
    const btn = form.querySelector('button:not([type=button])');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try { return await fn(); }
    catch (_) { formError(form, 'Algo deu errado. Tente novamente.'); return false; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('loading'); } }
  }

  const screens = {
    signup() {
      const name = (S.d.profile && S.d.profile.name) || '', hasData = S.d.onboarded && !S.d.demo && (S.d.sessions.length || S.d.bodyLogs.length);
      show(`<span class="eyebrow">${hasData ? 'Proteja seu histórico' : 'Criar conta'}</span>
        <h1 class="gate-title">${hasData ? 'Crie sua senha' : 'Comece agora'}</h1>
        <p class="muted">${hasData ? 'Seus treinos continuam aqui. A senha só protege o acesso ao app.' : 'Sua conta e seus treinos ficam guardados neste aparelho.'}</p>
        <form data-form="auth-signup" class="stack gate-form" novalidate>
          <label class="field"><span>Seu nome</span><input class="input" name="name" maxlength="40" autocomplete="name" value="${U.esc(name)}" placeholder="Como quer ser chamado"></label>
          ${passField('password', 'Senha', 'new-password')}
          ${strength}
          ${passField('confirm', 'Confirmar senha', 'new-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Criar conta ${I('right')}</button>
        </form>`);
    },
    code(code, next) {
      show(`<span class="eyebrow">Importante</span>
        <h1 class="gate-title">Código de recuperação</h1>
        <p class="muted">Sem ele, não há como redefinir a senha. Guarde em um lugar seguro fora do app.</p>
        <div class="code-box" id="code-box">${U.esc(code)}</div>
        <button type="button" class="btn btn-block" data-act="auth-copy">${I('list')} Copiar código</button>
        <label class="check-row"><input type="checkbox" id="code-ok"><span>Guardei meu código de recuperação</span></label>
        <button type="button" class="btn btn-primary btn-lg btn-block" id="code-next" disabled>Continuar ${I('right')}</button>`, { focus: false });
      UI.$('#gate-root').dataset.code = code;
      UI.$('#code-ok').addEventListener('change', e => { UI.$('#code-next').disabled = !e.target.checked; });
      UI.$('#code-next').addEventListener('click', () => { delete UI.$('#gate-root').dataset.code; next(); });
    },
    face(next) {
      if (!faceReady) { next(); return; }
      show(`<div class="face-hero">${I('face')}</div><span class="eyebrow">Acesso rápido</span>
        <h1 class="gate-title">Entrar com ${FACE}</h1>
        <p class="muted">Abra o app olhando para o celular, sem digitar a senha.</p>
        <p class="gate-err" role="alert"></p>
        <button type="button" class="btn btn-primary btn-lg btn-block" id="face-on">${I('face')} Ativar ${FACE}</button>
        <button type="button" class="btn btn-ghost btn-block" id="face-skip">Agora não</button>`, { focus: false });
      UI.$('#face-skip').addEventListener('click', next);
      UI.$('#face-on').addEventListener('click', async () => {
        try { await enrollFace(); U.haptic(20); next(); }
        catch (err) { UI.$('.gate-err').textContent = faceError(err); }
      });
    },
    login() {
      const first = (auth.name || '').trim().split(/\s+/)[0];
      show(`<canvas class="bar3d gate-bar" data-kg="100" data-bar="20" aria-hidden="true"></canvas>
        <span class="eyebrow">Bem-vindo de volta</span>
        <h1 class="gate-title">${first ? U.esc(first) : 'Entrar'}</h1>
        ${auth.passkey ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-act="auth-face">${I('face')} Entrar com ${FACE}</button><div class="gate-or"><span>ou use sua senha</span></div>` : ''}
        <form data-form="auth-login" class="stack gate-form" novalidate>
          ${userField()}
          ${passField('password', 'Senha', 'current-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn ${auth.passkey ? '' : 'btn-primary btn-lg'} btn-block">Entrar</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-forgot">Esqueci minha senha</button>`, { focus: !auth.passkey });
    },
    forgot() {
      show(`<span class="eyebrow">Recuperar acesso</span>
        <h1 class="gate-title">Use seu código</h1>
        <p class="muted">Digite o código de recuperação que você guardou ao criar a conta.</p>
        <form data-form="auth-forgot" class="stack gate-form" novalidate>
          <label class="field"><span>Código de recuperação</span><input class="input code-input" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"></label>
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Continuar ${I('right')}</button>
        </form>
        <button type="button" class="btn btn-ghost btn-block" data-act="auth-back">Voltar</button>`);
    },
    reset() {
      show(`<span class="eyebrow">Recuperar acesso</span>
        <h1 class="gate-title">Nova senha</h1>
        <form data-form="auth-reset" class="stack gate-form" novalidate>
          ${userField()}
          ${passField('password', 'Nova senha', 'new-password')}
          ${strength}
          ${passField('confirm', 'Confirmar nova senha', 'new-password')}
          <p class="gate-err" role="alert"></p>
          <button class="btn btn-primary btn-lg btn-block">Salvar senha</button>
        </form>`);
    },
  };

  function finish() {
    unlocked = true;
    resetCode = null;
    clearFails();
    mark();
    const root = UI.$('#gate-root'), el = root.querySelector('.gate');
    const cb = onEnter;
    onEnter = null;
    block(false);
    if (el) { el.classList.add('out'); setTimeout(() => { if (unlocked) root.innerHTML = ''; }, 460); }
    cb && cb();
  }
  const validPass = (form, p, c) => {
    if (p.length < 8) { UI.fail(form.elements.password); return formError(form, 'A senha precisa ter ao menos 8 caracteres.'); }
    if (p !== c) { UI.fail(form.elements.confirm); return formError(form, 'As senhas não são iguais.'); }
    return true;
  };

  Object.assign(FF.forms, {
    'auth-signup': (v, form) => {
      const name = v.name.trim();
      if (!name) { UI.fail(form.elements.name); return formError(form, 'Digite seu nome.'); }
      if (!validPass(form, v.password, v.confirm)) return false;
      return busy(form, async () => {
        const code = newCode();
        const [password, recovery] = await Promise.all([makeSecret(v.password), makeSecret(cleanCode(code))]);
        auth = { v: 1, name, password, recovery, lockAfter: 5, fails: 0, lockUntil: 0, createdAt: Date.now() };
        persist();
        if (S.d.onboarded && !S.d.profile.name) { S.d.profile.name = name; S.save(); }
        screens.code(code, () => screens.face(finish));
      });
    },
    'auth-login': (v, form) => {
      const wait = throttled();
      if (wait) return formError(form, `Muitas tentativas. Aguarde ${waitText(wait)}.`);
      if (!v.password) { UI.fail(form.elements.password); return formError(form, 'Digite sua senha.'); }
      return busy(form, async () => {
        if (await checkSecret(v.password, auth.password)) { U.haptic(16); finish(); return; }
        registerFail();
        form.elements.password.value = '';
        UI.fail(form.elements.password);
        const w = throttled();
        formError(form, w ? `Muitas tentativas. Aguarde ${waitText(w)}.` : 'Senha incorreta.');
      });
    },
    'auth-forgot': (v, form) => {
      const wait = throttled();
      if (wait) return formError(form, `Muitas tentativas. Aguarde ${waitText(wait)}.`);
      const code = cleanCode(v.code);
      if (code.length !== 16) { UI.fail(form.elements.code); return formError(form, 'O código tem 16 caracteres.'); }
      return busy(form, async () => {
        if (await checkSecret(code, auth.recovery)) { clearFails(); resetCode = code; screens.reset(); return; }
        registerFail();
        UI.fail(form.elements.code);
        const w = throttled();
        formError(form, w ? `Muitas tentativas. Aguarde ${waitText(w)}.` : 'Código incorreto.');
      });
    },
    'auth-reset': (v, form) => {
      if (!resetCode) { screens.login(); return false; }
      if (!validPass(form, v.password, v.confirm)) return false;
      return busy(form, async () => {
        if (!(await checkSecret(resetCode, auth.recovery))) { screens.login(); return; }
        const code = newCode();
        const [password, recovery] = await Promise.all([makeSecret(v.password), makeSecret(cleanCode(code))]);
        auth.password = password; auth.recovery = recovery;
        persist();
        screens.code(code, finish);
      });
    },
    'auth-change': (v, form) => {
      if (!validPass(form, v.password, v.confirm)) return false;
      return busy(form, async () => {
        if (!(await checkSecret(v.current, auth.password))) { UI.fail(form.elements.current); formError(form, 'Senha atual incorreta.'); return; }
        auth.password = await makeSecret(v.password);
        persist();
        UI.closeModal();
        UI.toast('Senha alterada.');
      });
    },
    'auth-newcode': (v, form) => busy(form, async () => {
      if (!(await checkSecret(v.current, auth.password))) { UI.fail(form.elements.current); formError(form, 'Senha incorreta.'); return; }
      const code = newCode();
      auth.recovery = await makeSecret(cleanCode(code));
      persist();
      UI.closeModal();
      setTimeout(() => UI.modal({
        title: 'Novo código', width: 440,
        body: `<p class="muted">O código anterior deixou de valer. Guarde este em um lugar seguro.</p><div class="code-box">${U.esc(code)}</div><button class="btn btn-block" data-act="auth-copy" data-code="${U.esc(code)}">${I('list')} Copiar código</button>`,
      }), 180);
    }),
  });

  Object.assign(FF.actions, {
    'auth-eye': el => {
      const input = el.parentElement.querySelector('input'), show2 = input.type === 'password';
      input.type = show2 ? 'text' : 'password';
      el.innerHTML = I(show2 ? 'eyeOff' : 'eye');
      el.setAttribute('aria-label', show2 ? 'Ocultar senha' : 'Mostrar senha');
    },
    'auth-face': async el => {
      const err = UI.$('.gate-err');
      if (err) err.textContent = '';
      const wait = throttled();
      if (wait) { if (err) err.textContent = `Muitas tentativas. Aguarde ${waitText(wait)}.`; return; }
      el.disabled = true;
      try {
        if (await loginFace()) { U.haptic(16); finish(); return; }
        registerFail();
        if (err) err.textContent = `Não foi possível confirmar ${FACE}. Use sua senha.`;
      } catch (e) { if (err) err.textContent = faceError(e); }
      if (el.isConnected) el.disabled = false;
    },
    'auth-forgot': () => screens.forgot(),
    'auth-back': () => screens.login(),
    'auth-copy': async el => {
      const code = el.dataset.code || UI.$('#gate-root').dataset.code;
      try { await navigator.clipboard.writeText(code); el.textContent = 'Código copiado'; }
      catch (_) {
        const box = el.parentElement.querySelector('.code-box');
        if (box) { const r = document.createRange(); r.selectNodeContents(box); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
        el.textContent = 'Selecione e copie o código';
      }
    },
    'auth-lock-now': () => Auth.lock(),
    'auth-pass-open': () => UI.modal({
      title: 'Trocar senha', width: 440,
      body: `<form data-form="auth-change" class="stack" novalidate>${userField()}${passField('current', 'Senha atual', 'current-password')}${passField('password', 'Nova senha', 'new-password')}${passField('confirm', 'Confirmar nova senha', 'new-password')}<p class="gate-err" role="alert"></p><button class="btn btn-primary">Salvar nova senha</button></form>`,
    }),
    'auth-code-open': () => UI.modal({
      title: 'Novo código', width: 440,
      body: `<form data-form="auth-newcode" class="stack" novalidate><p class="muted">Gerar um código novo invalida o anterior.</p>${userField()}${passField('current', 'Confirme sua senha', 'current-password')}<p class="gate-err" role="alert"></p><button class="btn btn-primary">Gerar código</button></form>`,
    }),
    'auth-face-on': async el => {
      el.disabled = true;
      try { await enrollFace(); UI.toast(`${isApple ? 'Face ID ativado' : 'Biometria ativada'}.`); FF.refresh(); }
      catch (e) { UI.toast(faceError(e), 'bad'); el.disabled = false; }
    },
    'auth-face-off': async () => {
      const ok = await UI.confirm({ title: `Desativar ${FACE}?`, text: 'Você passará a entrar somente com a senha.', ok: 'Desativar', danger: true });
      if (!ok) return;
      delete auth.passkey;
      persist();
      UI.toast(`${isApple ? 'Face ID desativado' : 'Biometria desativada'}.`);
      FF.refresh();
    },
  });
  FF.changes['auth-lock'] = el => {
    auth.lockAfter = Number(el.value);
    persist();
    mark();
    UI.toast('Bloqueio atualizado.');
  };

  const Auth = (FF.Auth = {
    async init() {
      if (!supported) return;
      await load();
      try {
        faceReady = !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      } catch (_) { faceReady = false; }
    },
    gate(cb) {
      onEnter = cb;
      if (!supported) { unlocked = true; onEnter = null; cb(); return; }
      if (!auth) { unlocked = false; screens.signup(); return; }
      if (stillOpen()) { unlocked = true; onEnter = null; mark(); cb(); return; }
      unlocked = false;
      screens.login();
    },
    lock() {
      if (!auth) return;
      unlocked = false;
      clearMark();
      screens.login();
    },
    isLocked: () => supported && !unlocked,
    name: () => (auth && auth.name) || '',
    async remove() {
      auth = null; unlocked = false; resetCode = null;
      clearMark();
      try { localStorage.removeItem(KEY); } catch (_) { /* indisponível */ }
      await S.kvDelete('auth').catch(() => {});
    },
    settingsCard() {
      if (!auth) return '';
      const opts = [[0, 'Ao sair do app'], [5, 'Após 5 minutos'], [30, 'Após 30 minutos'], [60, 'Após 1 hora']];
      const face = auth.passkey
        ? `<button class="btn" data-act="auth-face-off">${I('face')} Desativar ${FACE}</button>`
        : faceReady ? `<button class="btn btn-primary" data-act="auth-face-on">${I('face')} Ativar ${FACE}</button>` : '';
      return `<article class="card reveal"><h2 class="section-title" style="margin-bottom:6px">Conta e segurança</h2>
        <p class="small muted" style="margin-bottom:14px">Sua senha fica protegida neste aparelho e nunca é enviada para a internet.</p>
        <div class="goal-facts" style="margin-bottom:14px">
          <div class="fact"><span>Conta</span><strong>${U.esc(auth.name)}</strong></div>
          <div class="fact"><span>${isApple ? 'Face ID' : 'Biometria'}</span><strong>${auth.passkey ? 'Ativo' : faceReady ? 'Desativado' : 'Indisponível aqui'}</strong></div>
        </div>
        <label class="field" style="margin-bottom:14px"><span>Bloquear o app</span><select class="input" data-change="auth-lock">${opts.map(([v, l]) => `<option value="${v}" ${(auth.lockAfter === undefined ? 5 : auth.lockAfter) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="row wrap">${face}<button class="btn" data-act="auth-pass-open">${I('key')} Trocar senha</button><button class="btn" data-act="auth-code-open">${I('list')} Novo código</button><button class="btn" data-act="auth-lock-now">${I('lock')} Bloquear agora</button></div>
      </article>`;
    },
  });
})();
