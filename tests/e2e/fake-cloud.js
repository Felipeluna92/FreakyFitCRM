/* FreakyFit — FF.Cloud falso para os testes de ponta a ponta. Substitui js/cloud.js no navegador.
   Implementa o contrato inteiro (conta, aluno, equipe, plataforma) em memória, com o estado guardado em
   localStorage['fake-cloud'] (lido no início de cada chamada, gravado a cada mudança). As regras de
   visibilidade e as mensagens de erro em português seguem o banco real, de forma simplificada.
   Como o js/cloud.js real, painel e admin têm sessão própria (sessaoPainel) e o app do aluno usa sessao. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});
  const CHAVE = 'fake-cloud';
  const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const SEM_REDE = 'Sem conexão com a internet.';
  const SEM_PERMISSAO = 'Você não tem permissão para esta ação.';
  /* Erro que o banco levanta com raise exception (P0001): o app trata como recusa definitiva. */
  const recusa = msg => Object.assign(new Error(msg), { permanente: true });
  /* Chave de sessão desta página (no real: storageKey 'freakyfit.painel.sb' ou 'freakyfit.sb'). */
  const SESSAO = /^\/painel(\/|$)/.test(location.pathname) ? 'sessaoPainel' : /^\/admin(\/|$)/.test(location.pathname) ? 'sessaoAdmin' : 'sessao';
  const SESSAO_PERDIDA = 'Sua sessão terminou. Entre de novo.';
  /* Vigia de sessão (espelha o js/cloud.js real): userId com quem a página carregou + callback. */
  let vigia = null;
  function perder() { const v = vigia; if (!v) return; vigia = null; v.cb(); }
  window.addEventListener('storage', ev => {
    if (!vigia || (ev.key !== null && ev.key !== CHAVE)) return;
    if (ler()[SESSAO] !== vigia.userId) perder();
  });

  /* ---------- Estado ---------- */
  const vazio = () => ({
    users: [],          // { id, email, senha, nome, confirmado }
    sessao: null,       // userId logado no app do aluno
    sessaoPainel: null, // userId logado no painel
    sessaoAdmin: null,  // userId logado no admin (chave de sessão própria)
    sessaoQuebrada: false, // teste: session() lança erro (armazenamento ilegível)
    academias: [],      // { id, nome, criadaEm }
    membros: [],        // { academiaId, userId, papeis: [] }
    matriculas: [],     // { id, academiaId, nome, telefone, professorId, alunoId, ativa, conviteCodigo, criadaEm, inicio, fim }
    fichas: [],         // { id, matriculaId, nome, foco, itens, ordem }
    treinos: [],        // { id, alunoId, academiaId, matriculaId, sessao }
    presencas: [],      // { alunoId, academiaId, dia }
    admins: [],         // userIds
    exigirConfirmacao: false,
    offline: false,
    recuperacao: false, // true depois de abrir o link de "esqueci minha senha"
  });
  function ler() {
    let cru = null;
    try { cru = JSON.parse(localStorage.getItem(CHAVE)); } catch (_) { /* estado ilegível: recomeça */ }
    return { ...vazio(), ...(cru || {}) };
  }
  const gravar = e => localStorage.setItem(CHAVE, JSON.stringify(e));
  /* Roda fn(estado) e grava. Todo método que fala com o "servidor" passa por aqui. */
  function servidor(fn) {
    const e = ler();
    if (e.offline) throw new Error(SEM_REDE);
    const r = fn(e);
    gravar(e);
    return r;
  }

  const uuid = () => crypto.randomUUID();
  const dia = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(ms));
  function codigoNovo(e) {
    for (;;) {
      let c = '';
      for (let i = 0; i < 8; i++) c += ALFABETO[Math.floor(Math.random() * ALFABETO.length)];
      if (!e.matriculas.some(m => m.conviteCodigo === c)) return c;
    }
  }

  /* ---------- Regras de acesso ---------- */
  function logado(e) {
    const u = e.users.find(x => x.id === e[SESSAO]);
    if (!u) {
      /* Com a página vigiando, sessão sumida = 401 do servidor. */
      if (vigia) { const err = Object.assign(new Error(SESSAO_PERDIDA), { sessaoPerdida: true }); perder(); throw err; }
      throw new Error('Faça login para continuar.');
    }
    return u;
  }
  const papeisEm = (e, userId, academiaId) => {
    const m = e.membros.find(x => x.userId === userId && x.academiaId === academiaId);
    return m ? m.papeis : [];
  };
  /* gestor e recepção veem a academia toda; professor só os alunos dele. */
  function podeVer(e, userId, mat) {
    const p = papeisEm(e, userId, mat.academiaId);
    return p.includes('gestor') || p.includes('recepcao') || (p.includes('professor') && mat.professorId === userId);
  }
  function podeEditar(e, userId, mat) {
    const p = papeisEm(e, userId, mat.academiaId);
    return p.includes('gestor') || (p.includes('professor') && mat.professorId === userId);
  }
  function exigirGestorOuAdmin(e, academiaId) {
    const u = logado(e);
    if (!e.admins.includes(u.id) && !papeisEm(e, u.id, academiaId).includes('gestor')) throw recusa('Apenas o gestor da academia pode alterar a equipe');
  }
  function matriculaVisivel(e, id, regra = podeVer) {
    const u = logado(e);
    const mat = e.matriculas.find(m => m.id === id);
    if (!mat || !regra(e, u.id, mat)) throw recusa(SEM_PERMISSAO);
    return mat;
  }
  /* Papel exigido pelas RPCs do banco; msg é o texto exato do raise exception. */
  function exigirPapel(e, academiaId, aceitos, msg) {
    const u = logado(e);
    if (!papeisEm(e, u.id, academiaId).some(p => aceitos.includes(p))) throw recusa(msg);
    return u;
  }

  /* ---------- Conversões ---------- */
  const academiaDe = (e, id) => e.academias.find(a => a.id === id);
  const paraMatricula = (e, m) => ({ id: m.id, academiaId: m.academiaId, academiaNome: academiaDe(e, m.academiaId).nome, ativa: m.ativa });
  const paraFicha = f => ({ id: f.id, nome: f.nome, foco: f.foco, itens: f.itens, ordem: f.ordem });
  const ordenar = fichas => fichas.slice().sort((a, b) => a.ordem - b.ordem).map(paraFicha);
  const inicioDe = m => m.inicio ?? m.criadaEm;
  /* Espelha ficha_itens_validos (migração fichas_validacao). */
  const inteiroEntre = (v, min, max) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
  const itensValidos = itens => Array.isArray(itens) && itens.every(i => i && typeof i === 'object' && !Array.isArray(i)
    && typeof i.exerciseId === 'string' && i.exerciseId.trim().length >= 1 && i.exerciseId.trim().length <= 100
    && inteiroEntre(i.sets, 1, 20) && inteiroEntre(i.repMin, 1, 100) && inteiroEntre(i.repMax, i.repMin, 100)
    && inteiroEntre(i.rest, 0, 900));
  const ativaDe = (e, userId) => e.matriculas.find(m => m.alunoId === userId && m.ativa) || null;

  /* Matrícula em vigor quando o treino começou (espelha treinos_carimbar): inicio <= t e (sem fim ou fim >= t),
     a mais recente; senão, relógio atrasado: matrícula iniciada até 24h depois de t. */
  function matriculaDoTreino(e, userId, t) {
    const dele = e.matriculas.filter(m => m.alunoId === userId).sort((a, b) => inicioDe(b) - inicioDe(a));
    return dele.find(m => inicioDe(m) <= t && (m.fim == null || m.fim >= t))
      || dele.find(m => inicioDe(m) > t && inicioDe(m) <= t + 86400000) || null;
  }

  FF.Cloud = {
    ready: true,
    vigiarSessao(userId, cb) { vigia = userId && typeof cb === 'function' ? { userId, cb } : null; },

    /* ----- Conta ----- */
    async session() { // funciona offline: lê só o estado local
      const e = ler();
      if (e.sessaoQuebrada) throw new Error('Não foi possível ler a sessão.');
      const u = e.users.find(x => x.id === e[SESSAO]);
      return u ? { userId: u.id, email: u.email, nome: u.nome } : null;
    },
    async signUp(email, senha, nome) {
      return servidor(e => {
        email = String(email).trim().toLowerCase();
        if (e.users.some(u => u.email === email)) throw new Error('Já existe uma conta com este e-mail.');
        if (String(senha).length < 8) throw new Error('Senha fraca. Use ao menos 8 caracteres.');
        const u = { id: uuid(), email, senha, nome: nome || '', confirmado: !e.exigirConfirmacao };
        e.users.push(u);
        if (u.confirmado) e[SESSAO] = u.id;
        return { confirmar: !u.confirmado };
      });
    },
    async signIn(email, senha) {
      servidor(e => {
        const u = e.users.find(x => x.email === String(email).trim().toLowerCase());
        if (!u || u.senha !== senha) throw new Error('E-mail ou senha incorretos.');
        if (!u.confirmado) throw new Error('Confirme seu e-mail antes de entrar.');
        e[SESSAO] = u.id;
      });
    },
    /* Só limpa a sessão local: funciona sem internet (como signOut({ scope: 'local' })). */
    async signOut() { vigia = null; const e = ler(); e[SESSAO] = null; e.recuperacao = false; gravar(e); },
    emRecuperacao() { return !!ler().recuperacao && !!ler()[SESSAO]; },
    async atualizarSenha(senha) {
      servidor(e => {
        const u = logado(e);
        if (String(senha).length < 8) throw new Error('Senha fraca. Use ao menos 8 caracteres.');
        u.senha = senha;
        e.recuperacao = false;
      });
    },
    async resetPassword() { servidor(() => {}); }, // o Supabase não revela se o e-mail existe

    /* ----- Aluno ----- */
    async minhaMatricula() {
      return servidor(e => {
        const u = logado(e);
        const minhas = e.matriculas.filter(m => m.alunoId === u.id)
          .sort((a, b) => (b.ativa - a.ativa) || (inicioDe(b) - inicioDe(a)) || (b.criadaEm - a.criadaEm));
        const m = minhas[0];
        return m ? paraMatricula(e, m) : null;
      });
    },
    async aceitarConvite(codigo) {
      return servidor(e => {
        const u = e.users.find(x => x.id === e[SESSAO]);
        if (!u) throw recusa('Faça login para aceitar o convite');
        const cod = String(codigo || '').trim().toUpperCase();
        const m = e.matriculas.find(x => x.conviteCodigo === cod && !x.alunoId && x.ativa);
        if (!m) throw recusa('Convite inválido ou já usado');
        if (ativaDe(e, u.id)) throw recusa('Você já está matriculado em outra academia');
        m.alunoId = u.id;
        m.inicio = Date.now();
        return { academiaNome: academiaDe(e, m.academiaId).nome };
      });
    },
    async minhasFichas() {
      return servidor(e => {
        const m = ativaDe(e, logado(e).id);
        return m ? ordenar(e.fichas.filter(f => f.matriculaId === m.id)) : [];
      });
    },
    async enviarTreino(sessao) {
      servidor(e => {
        const u = logado(e);
        if (e.treinos.some(t => t.id === sessao.id && t.alunoId === u.id)) return; // idempotente
        if (!sessao.id || !(sessao.startedAt > 0)) throw recusa('Data do treino inválida.');
        if (sessao.startedAt > Date.now() + 86400000) throw recusa('Data do treino inválida.');
        const m = matriculaDoTreino(e, u.id, sessao.startedAt);
        e.treinos.push({ id: sessao.id, alunoId: u.id, academiaId: m ? m.academiaId : null, matriculaId: m ? m.id : null, sessao });
        if (m) {
          const d = dia(sessao.startedAt);
          if (!e.presencas.some(p => p.alunoId === u.id && p.academiaId === m.academiaId && p.dia === d)) {
            e.presencas.push({ alunoId: u.id, academiaId: m.academiaId, dia: d });
          }
        }
      });
    },
    async meusTreinos() {
      return servidor(e => {
        const u = logado(e);
        return e.treinos.filter(t => t.alunoId === u.id).map(t => t.sessao);
      });
    },

    /* ----- Equipe ----- */
    async minhasAcademias() {
      return servidor(e => {
        const u = logado(e);
        return e.membros.filter(m => m.userId === u.id).map(m => ({ id: m.academiaId, nome: academiaDe(e, m.academiaId).nome, papeis: m.papeis.slice() }));
      });
    },
    async listarAlunos(academiaId) {
      return servidor(e => {
        const u = logado(e); // security invoker: a RLS só devolve o que o papel enxerga (sem papel, lista vazia)
        return e.matriculas.filter(m => m.academiaId === academiaId && podeVer(e, u.id, m)).map(m => {
          const prof = e.users.find(x => x.id === m.professorId);
          const dias = e.presencas.filter(p => p.alunoId === m.alunoId && p.academiaId === academiaId).map(p => p.dia).sort();
          return {
            matriculaId: m.id, nome: m.nome, telefone: m.telefone || null, professorId: m.professorId || null,
            professorNome: prof ? prof.nome : null, ativa: m.ativa, conviteCodigo: m.conviteCodigo,
            alunoVinculado: !!m.alunoId, ultimaPresenca: m.alunoId && dias.length ? dias[dias.length - 1] : null,
          };
        });
      });
    },
    async criarAluno(academiaId, { nome, telefone, professorId }) {
      return servidor(e => {
        exigirPapel(e, academiaId, ['gestor', 'recepcao'], 'Apenas gestor ou recepção da academia pode matricular alunos');
        if (!String(nome || '').trim()) throw recusa('Informe o nome do aluno');
        if (professorId && !papeisEm(e, professorId, academiaId).includes('professor')) throw recusa('Professor inválido');
        const m = {
          id: uuid(), academiaId, nome: nome.trim(), telefone: telefone || null, professorId: professorId || null,
          alunoId: null, ativa: true, conviteCodigo: codigoNovo(e), criadaEm: Date.now(),
        };
        e.matriculas.push(m);
        return { matriculaId: m.id, conviteCodigo: m.conviteCodigo };
      });
    },
    async desativarMatricula(matriculaId) {
      servidor(e => {
        const m = e.matriculas.find(x => x.id === matriculaId);
        if (!m) throw recusa('Matrícula não encontrada');
        exigirPapel(e, m.academiaId, ['gestor', 'recepcao'], 'Apenas gestor ou recepção da academia pode desativar matrículas');
        if (m.ativa) { m.ativa = false; m.fim = Date.now(); }
      });
    },
    async treinosDoAluno(matriculaId) {
      return servidor(e => {
        const m = matriculaVisivel(e, matriculaId);
        if (!m.alunoId) return [];
        return e.treinos.filter(t => t.alunoId === m.alunoId && t.academiaId === m.academiaId)
          .map(t => t.sessao).sort((a, b) => a.startedAt - b.startedAt);
      });
    },
    async presencasDoAluno(matriculaId) {
      return servidor(e => {
        const m = matriculaVisivel(e, matriculaId);
        if (!m.alunoId) return [];
        return e.presencas.filter(p => p.alunoId === m.alunoId && p.academiaId === m.academiaId).map(p => p.dia).sort().reverse();
      });
    },
    async fichasDoAluno(matriculaId) {
      return servidor(e => ordenar(e.fichas.filter(f => f.matriculaId === matriculaVisivel(e, matriculaId).id)));
    },
    async salvarFicha(matriculaId, ficha) {
      return servidor(e => {
        matriculaVisivel(e, matriculaId, podeEditar);
        if (!String(ficha.nome || '').trim()) throw new Error('Informe o nome da ficha.');
        if (!itensValidos(ficha.itens || [])) throw recusa('Ficha inválida.');
        const campos = { nome: ficha.nome, foco: ficha.foco || '', itens: ficha.itens || [], ordem: ficha.ordem || 0 };
        let f = ficha.id && e.fichas.find(x => x.id === ficha.id && x.matriculaId === matriculaId);
        if (ficha.id && !f) throw recusa(SEM_PERMISSAO);
        if (f) Object.assign(f, campos);
        else e.fichas.push((f = { id: uuid(), matriculaId, ...campos }));
        return paraFicha(f);
      });
    },
    async excluirFicha(fichaId) {
      servidor(e => {
        const f = e.fichas.find(x => x.id === fichaId);
        if (!f) return;
        matriculaVisivel(e, f.matriculaId, podeEditar);
        e.fichas = e.fichas.filter(x => x.id !== fichaId);
      });
    },
    async listarEquipe(academiaId) {
      return servidor(e => {
        if (!e.admins.includes(logado(e).id) && !papeisEm(e, e[SESSAO], academiaId).length) throw recusa('Você não pertence a esta academia');
        return e.membros.filter(m => m.academiaId === academiaId).map(m => {
          const u = e.users.find(x => x.id === m.userId);
          return { userId: u.id, nome: u.nome, email: u.email, papeis: m.papeis.slice() };
        });
      });
    },
    async adicionarMembro(academiaId, email, papel) {
      servidor(e => {
        exigirGestorOuAdmin(e, academiaId);
        if (!['gestor', 'recepcao', 'professor'].includes(papel)) throw recusa('Papel inválido');
        if (!academiaDe(e, academiaId)) throw recusa('Academia não encontrada');
        const u = e.users.find(x => x.email === String(email).trim().toLowerCase());
        if (!u) throw recusa('Nenhuma conta encontrada para este e-mail');
        let m = e.membros.find(x => x.userId === u.id && x.academiaId === academiaId);
        if (!m) e.membros.push((m = { academiaId, userId: u.id, papeis: [] }));
        if (!m.papeis.includes(papel)) m.papeis.push(papel);
      });
    },
    async removerMembro(academiaId, userId, papel) {
      servidor(e => {
        exigirGestorOuAdmin(e, academiaId);
        if (!['gestor', 'recepcao', 'professor'].includes(papel)) throw recusa('Papel inválido');
        const m = e.membros.find(x => x.userId === userId && x.academiaId === academiaId);
        if (!m) return;
        m.papeis = m.papeis.filter(p => p !== papel);
        if (!m.papeis.length) e.membros = e.membros.filter(x => x !== m);
      });
    },

    /* ----- Plataforma ----- */
    async souAdmin() { return servidor(e => e.admins.includes(logado(e).id)); },
    async listarAcademias() {
      return servidor(e => {
        const u = logado(e);
        const admin = e.admins.includes(u.id);
        return e.academias.filter(a => admin || papeisEm(e, u.id, a.id).length)
          .map(a => ({ id: a.id, nome: a.nome, criadaEm: a.criadaEm })).sort((a, b) => a.nome.localeCompare(b.nome));
      });
    },
    async criarAcademia(nome, emailGestor) {
      return servidor(e => {
        if (!e.admins.includes(logado(e).id)) throw recusa('Apenas o administrador da plataforma pode criar academias');
        if (!String(nome || '').trim()) throw recusa('Informe o nome da academia');
        const g = e.users.find(x => x.email === String(emailGestor).trim().toLowerCase());
        if (!g) throw recusa('Nenhuma conta encontrada para este e-mail');
        nome = nome.trim();
        const a = { id: uuid(), nome, criadaEm: new Date().toISOString() };
        e.academias.push(a);
        e.membros.push({ academiaId: a.id, userId: g.id, papeis: ['gestor'] });
        return { id: a.id };
      });
    },
  };

  /* ---------- Atalhos para os testes (não fazem parte do contrato) ---------- */
  window.__fake = {
    estado: ler,
    gravar,
    /* Muda campos do estado sem passar pelas regras (ex.: { offline: true }). */
    ajustar(patch) { gravar({ ...ler(), ...patch }); },
    /* Confirma o e-mail e, por padrão, deixa a pessoa logada (como o link do e-mail faz). */
    confirmar(email, entrar = true) {
      const e = ler();
      const u = e.users.find(x => x.email === String(email).trim().toLowerCase());
      if (!u) throw new Error('Nenhuma conta encontrada para este e-mail');
      u.confirmado = true;
      if (entrar) e[SESSAO] = u.id;
      gravar(e);
    },
    /* Simula abrir o link de recuperação de senha: a pessoa fica logada em modo de recuperação. */
    iniciarRecuperacao(email) {
      const e = ler();
      const u = e.users.find(x => x.email === String(email).trim().toLowerCase());
      if (!u) throw new Error('Nenhuma conta encontrada para este e-mail');
      u.confirmado = true;
      e[SESSAO] = u.id;
      e.recuperacao = true;
      gravar(e);
    },
  };
})();
