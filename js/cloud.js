/* FreakyFit — ponte com o Supabase (contas, aluno, equipe, plataforma). Todas as funções são async. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});
  const cfg = window.FF_CONFIG || {};
  const ready = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && window.supabase.createClient);
  const client = ready
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, storageKey: 'freakyfit.sb' } })
    : null;

  const SEM_REDE = 'Sem conexão com a internet.';
  const SEM_PERMISSAO = 'Você não tem permissão para esta ação.';
  /* SQLSTATE que o servidor devolve ao recusar de vez um registro: raise exception, dados e permissão. */
  const PERMANENTE = /^(P0001|22...|23...|42501)$/;

  function traduzir(err) {
    const msg = String((err && err.message) || '');
    const code = String((err && err.code) || '');
    const status = err && err.status;
    let texto, permanente = false;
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
      texto = 'Dados inválidos.'; permanente = true;
    } else {
      texto = msg || 'Não foi possível concluir. Tente novamente.';
      permanente = PERMANENTE.test(code);
    }
    const e = new Error(texto);
    e.code = code || undefined;
    e.permanente = permanente;
    return e;
  }

  function usar() {
    if (!client) throw new Error('Serviço indisponível: configuração do servidor ausente.');
    return client;
  }
  /* Executa a chamada do supabase-js: lança Error em português e devolve data. */
  async function chamar(fn) {
    let r;
    try { r = await fn(usar()); } catch (err) { throw traduzir(err); }
    if (r && r.error) throw traduzir(r.error);
    return r ? r.data : null;
  }
  const rpc = (nome, params) => chamar(c => c.rpc(nome, params));
  const primeira = d => (Array.isArray(d) ? d[0] : d) || null;

  const toFicha = r => ({ id: r.id, nome: r.nome, foco: r.foco || '', itens: r.itens || [], ordem: r.ordem || 0 });
  const toSessao = r => r.dados;

  async function matriculaDe(id) {
    const m = primeira(await chamar(c => c.from('matriculas').select('id, aluno_id, academia_id').eq('id', id)));
    if (!m) throw new Error('Matrícula não encontrada.');
    return m;
  }

  async function sessaoAtual() {
    const d = await chamar(c => c.auth.getSession());
    const s = d && d.session;
    if (!s || !s.user) return null;
    return { userId: s.user.id, email: s.user.email, nome: (s.user.user_metadata && s.user.user_metadata.nome) || '' };
  }

  async function minhaMatricula() {
    const m = primeira(await rpc('minha_matricula', {}));
    return m ? { id: m.id, academiaId: m.academia_id, academiaNome: m.academia_nome, ativa: m.ativa } : null;
  }

  FF.Cloud = {
    ready,

    session: sessaoAtual,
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
    async signOut() { await chamar(c => c.auth.signOut()); },
    async resetPassword(email) {
      await chamar(c => c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
    },

    minhaMatricula,
    async aceitarConvite(codigo) {
      const r = primeira(await rpc('aceitar_convite', { p_codigo: codigo }));
      return { academiaNome: r && r.academia_nome };
    },
    async minhasFichas() {
      const m = await minhaMatricula();
      if (!m || !m.ativa) return [];
      const d = await chamar(c => c.from('fichas').select('*').eq('matricula_id', m.id).order('ordem'));
      return (d || []).map(toFicha);
    },
    async enviarTreino(s) {
      const row = {
        id: s.id,
        iniciado_em: new Date(s.startedAt).toISOString(),
        terminado_em: s.endedAt ? new Date(s.endedAt).toISOString() : null,
        dados: s,
      };
      await chamar(c => c.from('treinos').upsert(row, { onConflict: 'aluno_id,id', ignoreDuplicates: true }));
    },
    async meusTreinos() {
      const d = await chamar(c => c.from('treinos').select('dados').order('iniciado_em'));
      return (d || []).map(toSessao);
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
      return { matriculaId: r.matricula_id, conviteCodigo: r.convite_codigo };
    },
    async desativarMatricula(matriculaId) { await rpc('desativar_matricula', { p_matricula: matriculaId }); },
    async treinosDoAluno(matriculaId) {
      const m = await matriculaDe(matriculaId);
      if (!m.aluno_id) return [];
      const d = await chamar(c => c.from('treinos').select('dados')
        .eq('aluno_id', m.aluno_id).eq('academia_id', m.academia_id).order('iniciado_em'));
      return (d || []).map(toSessao);
    },
    async presencasDoAluno(matriculaId) {
      const m = await matriculaDe(matriculaId);
      if (!m.aluno_id) return [];
      const d = await chamar(c => c.from('presencas').select('dia')
        .eq('aluno_id', m.aluno_id).eq('academia_id', m.academia_id).order('dia', { ascending: false }));
      return (d || []).map(r => r.dia);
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
