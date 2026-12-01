/* FreakyFit — ponte com o Supabase (contas, aluno, equipe, plataforma). Todas as funções são async. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});
  const cfg = window.FF_CONFIG || {};
  const ready = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && window.supabase.createClient);
  /* Aluno, painel e admin guardam a sessão cada um na sua chave: entrar num nunca troca a conta dos outros. */
  const CAMINHO = location.pathname || '';
  const STORAGE_KEY = /^\/painel(\/|$)/.test(CAMINHO) ? 'freakyfit.painel.sb'
    : /^\/admin(\/|$)/.test(CAMINHO) ? 'freakyfit.admin.sb' : 'freakyfit.sb';
  const client = ready
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, storageKey: STORAGE_KEY } })
    : null;

  /* Recuperação de senha: o supabase-js consome o hash do link ao iniciar, então o estado é capturado aqui. */
  let recuperando = /(^|[#&])type=recovery(&|$)/.test(location.hash || '');
  if (client && client.auth && client.auth.onAuthStateChange) {
    client.auth.onAuthStateChange((evento, sessao) => {
      if (evento === 'PASSWORD_RECOVERY') recuperando = true;
      /* Outra aba saiu ou trocou de conta: esta página não está mais logada como antes. */
      if (evento === 'SIGNED_OUT') perder();
      else if (evento === 'SIGNED_IN' && vigia && sessao && sessao.user && sessao.user.id !== vigia.userId) perder();
    });
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('storage', e => {
      if (!vigia || (e.key !== null && e.key !== STORAGE_KEY)) return;
      const u = sessaoGuardada();
      if (!u || u.userId !== vigia.userId) perder();
    });
  }

  /* Vigia da sessão: a página (painel/admin) informa com quem carregou; se a sessão some, expira ou
     troca de usuário (nesta ou em outra aba), o callback roda uma vez e a vigília termina. */
  let vigia = null;
  function perder() {
    const v = vigia;
    if (!v) return;
    vigia = null;
    try { v.cb(); } catch (_) { /* o callback da página não pode quebrar a chamada */ }
  }

  const SEM_REDE = 'Sem conexão com a internet.';
  const SEM_PERMISSAO = 'Você não tem permissão para esta ação.';
  /* Recusa definitiva de um treino: só raise exception nossa (P0001) e dado inválido (22xxx).
     Permissão, constraints, rede e 5xx podem passar com nova sessão ou nova matrícula: são transitórios. */
  const PERMANENTE = /^(P0001|22...)$/;
  const GENERICO = 'Não foi possível concluir. Tente de novo.';
  const SESSAO_PERDIDA = 'Sua sessão terminou. Entre de novo.';
  const SEM_SESSAO = /jwt (expired|invalid|malformed)|invalid jwt|bad_jwt|session_not_found|refresh_token_not_found|invalid refresh token|auth session missing/i;

  /* Sessão sumiu ou venceu (≠ usuário logado sem direito): 401, PGRST301, JWT inválido, ou recusa de
     permissão quando a sessão guardada já não é a do usuário com quem a página carregou. */
  function semSessao(msg, code, status) {
    if (status === 401 || code === 'PGRST301' || SEM_SESSAO.test(msg) || SEM_SESSAO.test(code)) return true;
    if (vigia && (code === '42501' || /permission denied/i.test(msg))) {
      const u = sessaoGuardada();
      return !u || u.userId !== vigia.userId;
    }
    return false;
  }

  function traduzir(err, statusResp) {
    const msg = String((err && err.message) || '');
    const code = String((err && err.code) || '');
    const status = (err && err.status) || statusResp;
    let texto, permanente = false;
    if (semSessao(msg, code, status)) {
      const e = new Error(SESSAO_PERDIDA);
      e.code = code || undefined;
      e.sessaoPerdida = true;
      return e;
    }
    if (err instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed/i.test(msg)
        || (err && err.name === 'AuthRetryableFetchError') || status === 0) {
      texto = SEM_REDE;
    } else if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
      texto = 'E-mail ou senha incorretos.';
    } else if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) {
      texto = 'Confirme seu e-mail antes de entrar.';
    } else if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) {
      texto = 'Já existe uma conta com este e-mail.';
    } else if (code === '42501' || /row-level security|permission denied/i.test(msg)) {
      texto = SEM_PERMISSAO; permanente = true;
    } else if (code === '23514') {
      texto = 'Dados inválidos.';
    } else if (code === 'P0001') {
      texto = msg || GENERICO; permanente = true;
    } else if (/^22...$/.test(code)) {
      texto = 'Dados inválidos.'; permanente = true;
    } else if (status === 429 || /rate_limit/.test(code)) {
      texto = 'Muitas tentativas. Aguarde um pouco e tente de novo.';
    } else if (code === 'weak_password' || /password.*(weak|short|least)|at least \d+ char/i.test(msg)) {
      texto = 'Senha fraca. Use ao menos 8 caracteres.';
    } else {
      texto = GENERICO;
    }
    const e = new Error(texto);
    e.code = code || undefined;
    e.permanente = permanente && PERMANENTE.test(code);
    return e;
  }

  function usar() {
    if (!client) throw new Error('Serviço indisponível: configuração do servidor ausente.');
    return client;
  }
  function avisar(e) { if (e.sessaoPerdida) perder(); return e; }
  /* Executa a chamada do supabase-js: lança Error em português e devolve data. */
  async function chamar(fn) {
    let r;
    try { r = await fn(usar()); } catch (err) { throw avisar(traduzir(err)); }
    if (r && r.error) throw avisar(traduzir(r.error, r.status));
    return r ? r.data : null;
  }
  const rpc = (nome, params) => chamar(c => c.rpc(nome, params));
  /* Lê todas as páginas (.range) até uma página curta: o histórico não é truncado em 1000 linhas. */
  const PAGINA = 1000;
  async function todas(montar) {
    const saida = [];
    for (let de = 0; ; de += PAGINA) {
      const d = (await chamar(c => montar(c).range(de, de + PAGINA - 1))) || [];
      saida.push(...d);
      if (d.length < PAGINA) return saida;
    }
  }
  const primeira = d => (Array.isArray(d) ? d[0] : d) || null;

  const toFicha = r => ({ id: r.id, nome: r.nome, foco: r.foco || '', itens: r.itens || [], ordem: r.ordem || 0 });
  const toSessao = r => r.dados;

  async function matriculaDe(id) {
    const m = primeira(await chamar(c => c.from('matriculas').select('id, aluno_id, academia_id').eq('id', id)));
    if (!m) throw new Error('Matrícula não encontrada.');
    return m;
  }

  const deUsuario = u => ({ userId: u.id, email: u.email, nome: (u.user_metadata && u.user_metadata.nome) || '' });
  /* Sessão persistida pelo supabase-js, lida direto do armazenamento (não usa a rede). */
  function sessaoGuardada() {
    try {
      const s = JSON.parse(localStorage.getItem(STORAGE_KEY));
      const u = s && (s.user || (s.currentSession && s.currentSession.user));
      return u && u.id ? deUsuario(u) : null;
    } catch (_) { return null; }
  }
  /* Nunca depende da rede. Com o token vencido e sem internet, o getSession do auth-js tenta renovar
     por ~25 s e devolve null: aqui vale a sessão guardada, e a renovação acontece depois, já online.
     O armazenamento é lido depois do getSession, que apaga a sessão quando o refresh token é inválido. */
  const PRAZO_SESSAO = 2000;
  async function sessaoAtual() {
    usar();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return sessaoGuardada();
    let timer;
    const prazo = new Promise(r => { timer = setTimeout(() => r(null), PRAZO_SESSAO); });
    let d = null;
    try { d = await Promise.race([chamar(c => c.auth.getSession()), prazo]); }
    catch (_) { d = null; }
    finally { clearTimeout(timer); }
    const s = d && d.session;
    return s && s.user ? deUsuario(s.user) : sessaoGuardada();
  }

  async function minhaMatricula() {
    const m = primeira(await rpc('minha_matricula', {}));
    return m ? { id: m.id, academiaId: m.academia_id, academiaNome: m.academia_nome, ativa: m.ativa } : null;
  }

  FF.Cloud = {
    ready,

    session: sessaoAtual,
    vigiarSessao(userId, cb) { vigia = userId && typeof cb === 'function' ? { userId, cb } : null; },
    async signUp(email, senha, nome) {
      const d = await chamar(c => c.auth.signUp({
        email, password: senha,
        options: { data: { nome }, emailRedirectTo: location.origin + location.pathname },
      }));
      /* Com confirmação por e-mail ligada, e-mail repetido volta sem erro e sem identidades. */
      if (d && d.user && Array.isArray(d.user.identities) && d.user.identities.length === 0) {
        throw new Error('Já existe uma conta com este e-mail.');
      }
      return { confirmar: !(d && d.session) };
    },
    async signIn(email, senha) { await chamar(c => c.auth.signInWithPassword({ email, password: senha })); },
    /* Sempre encerra a sessão local (funciona sem internet). A revogação global é só um extra: falha ignorada. */
    async signOut() {
      vigia = null;
      try { await usar().auth.signOut({ scope: 'global' }); } catch (_) { /* sem rede: segue para o local */ }
      await chamar(c => c.auth.signOut({ scope: 'local' }));
    },
    emRecuperacao() { return recuperando; },
    async atualizarSenha(senha) {
      await chamar(c => c.auth.updateUser({ password: senha }));
      recuperando = false;
    },
    async resetPassword(email) {
      await chamar(c => c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
    },

    minhaMatricula,
    async aceitarConvite(codigo) {
      const r = primeira(await rpc('aceitar_convite', { p_codigo: codigo }));
      if (!r) throw Object.assign(new Error('Convite inválido ou já usado.'), { permanente: true });
      return { academiaNome: r.academia_nome };
    },
    async minhasFichas() {
      const m = await minhaMatricula();
      if (!m || !m.ativa) return [];
      const d = await chamar(c => c.from('fichas').select('*').eq('matricula_id', m.id).order('ordem'));
      return (d || []).map(toFicha);
    },
    async enviarTreino(s) {
      if (!s || !Number.isFinite(new Date(s.startedAt).getTime())) {
        const e = new Error('Data do treino inválida.'); e.permanente = true; throw e;
      }
      const row = {
        id: s.id,
        iniciado_em: new Date(s.startedAt).toISOString(),
        terminado_em: Number.isFinite(new Date(s.endedAt).getTime()) && s.endedAt ? new Date(s.endedAt).toISOString() : null,
        dados: s,
      };
      await chamar(c => c.from('treinos').upsert(row, { onConflict: 'aluno_id,id', ignoreDuplicates: true }));
    },
    /* Só os do próprio aluno: pela RLS a equipe também enxerga os treinos dos alunos da academia. */
    async meusTreinos() {
      const u = await sessaoAtual();
      if (!u) throw new Error('Faça login para continuar.');
      return (await todas(c => c.from('treinos').select('dados').eq('aluno_id', u.userId).order('iniciado_em'))).map(toSessao);
    },

    async minhasAcademias() {
      return ((await rpc('minhas_academias', {})) || []).map(a => ({ id: a.id, nome: a.nome, papeis: a.papeis || [] }));
    },
    async listarAlunos(academiaId) {
      return ((await rpc('listar_alunos', { p_academia: academiaId })) || []).map(a => ({
        matriculaId: a.matricula_id, nome: a.nome, telefone: a.telefone,
        professorId: a.professor_id, professorNome: a.professor_nome, ativa: a.ativa,
        conviteCodigo: a.convite_codigo, alunoVinculado: a.aluno_vinculado, ultimaPresenca: a.ultima_presenca || null,
      }));
    },
    async criarAluno(academiaId, { nome, telefone, professorId }) {
      const r = primeira(await rpc('criar_matricula', {
        p_academia: academiaId, p_nome: nome, p_telefone: telefone || null, p_professor: professorId || null,
      }));
      if (!r) throw new Error(GENERICO);
      return { matriculaId: r.matricula_id, conviteCodigo: r.convite_codigo };
    },
    async desativarMatricula(matriculaId) { await rpc('desativar_matricula', { p_matricula: matriculaId }); },
    async treinosDoAluno(matriculaId) {
      const m = await matriculaDe(matriculaId);
      if (!m.aluno_id) return [];
      return (await todas(c => c.from('treinos').select('dados')
        .eq('aluno_id', m.aluno_id).eq('academia_id', m.academia_id).order('iniciado_em'))).map(toSessao);
    },
    async presencasDoAluno(matriculaId) {
      const m = await matriculaDe(matriculaId);
      if (!m.aluno_id) return [];
      return (await todas(c => c.from('presencas').select('dia')
        .eq('aluno_id', m.aluno_id).eq('academia_id', m.academia_id).order('dia', { ascending: false }))).map(r => r.dia);
    },
    async fichasDoAluno(matriculaId) {
      const d = await chamar(c => c.from('fichas').select('*').eq('matricula_id', matriculaId).order('ordem'));
      return (d || []).map(toFicha);
    },
    async salvarFicha(matriculaId, ficha) {
      const campos = { nome: ficha.nome, foco: ficha.foco || '', itens: ficha.itens || [], ordem: ficha.ordem || 0 };
      const d = ficha.id
        ? await chamar(c => c.from('fichas').update(campos).eq('id', ficha.id).select())
        : await chamar(c => c.from('fichas').insert({ matricula_id: matriculaId, ...campos }).select());
      const r = primeira(d);
      if (!r) throw new Error(SEM_PERMISSAO);
      return toFicha(r);
    },
    async excluirFicha(fichaId) { await chamar(c => c.from('fichas').delete().eq('id', fichaId)); },
    async listarEquipe(academiaId) {
      return ((await rpc('listar_equipe', { p_academia: academiaId })) || []).map(m => ({
        userId: m.user_id, nome: m.nome, email: m.email, papeis: m.papeis || [],
      }));
    },
    async adicionarMembro(academiaId, email, papel) {
      await rpc('adicionar_membro', { p_academia: academiaId, p_email: email, p_papel: papel });
    },
    async removerMembro(academiaId, userId, papel) {
      await rpc('remover_membro', { p_academia: academiaId, p_user: userId, p_papel: papel });
    },

    async souAdmin() { return (await rpc('eh_admin', {})) === true; },
    async listarAcademias() {
      const d = await chamar(c => c.from('academias').select('id, nome, criada_em').order('nome'));
      return (d || []).map(a => ({ id: a.id, nome: a.nome, criadaEm: a.criada_em }));
    },
    async criarAcademia(nome, emailGestor) {
      const id = await rpc('criar_academia', { p_nome: nome, p_email_gestor: emailGestor });
      return { id };
    },
  };
})();
