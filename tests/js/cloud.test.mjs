import test from 'node:test';
import strict from 'node:assert/strict';
import loose from 'node:assert';
/* Objetos criados no vm têm outros protótipos: deepEqual usa a comparação estrutural (não estrita). */
const assert = Object.assign((...a) => strict(...a), strict, { deepEqual: loose.deepEqual });
import { carregar } from './load.mjs';

/* Cliente supabase falso: registra chamadas e devolve respostas roteirizadas por resp(chamada). */
function montar(resp = () => ({ data: null, error: null }), extras = {}) {
  const calls = [];
  const from = tabela => {
    const op = { tabela, ops: [] };
    calls.push(op);
    const b = new Proxy({}, {
      get: (_, nome) => {
        if (nome === 'then') return (res, rej) => Promise.resolve().then(() => resp(op)).then(res, rej);
        return (...args) => { op.ops.push([nome, ...args]); return b; };
      },
    });
    return b;
  };
  const reg = (o) => { calls.push(o); return Promise.resolve().then(() => resp(o)); };
  const client = {
    rpc: (nome, params) => reg({ rpc: nome, params }),
    from,
    auth: {
      ...Object.fromEntries(['getSession', 'signUp', 'signInWithPassword', 'signOut', 'resetPasswordForEmail', 'updateUser']
        .map(n => [n, (...args) => reg({ auth: n, args })])),
      onAuthStateChange: cb => { eventos.push(cb); return { data: { subscription: {} } }; },
    },
  };
  let criado;
  const eventos = [];
  const w = carregar(['js/cloud.js'], {
    FF_CONFIG: { supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon' },
    supabase: { createClient: (...a) => { criado = a; return client; } },
    ...extras,
  });
  return { C: w.FF.Cloud, calls, eventos, criado: () => criado, w };
}
const ok = data => ({ data, error: null });
const falha = (message, extra = {}) => ({ data: null, error: { message, ...extra } });
const rejeita = async (p, msg) => assert.rejects(p, e => { assert.equal(e.message, msg); return true; });

test('ready: falso com config vazia ou sem supabase', () => {
  assert.equal(carregar(['js/config.js', 'js/cloud.js']).FF.Cloud.ready, false);
  assert.equal(carregar(['js/cloud.js'], { FF_CONFIG: { supabaseUrl: 'u', supabaseAnonKey: 'k' } }).FF.Cloud.ready, false);
  const { C, criado } = montar();
  assert.equal(C.ready, true);
  assert.deepEqual(criado(), ['https://x.supabase.co', 'anon', { auth: { persistSession: true, storageKey: 'freakyfit.sb' } }]);
});

test('aluno, painel e admin guardam a sessão cada um na sua chave', () => {
  const chave = pathname => montar(undefined, { location: { origin: 'https://app.test', pathname, search: '', hash: '', href: `https://app.test${pathname}` } }).criado()[2].auth.storageKey;
  for (const p of ['/painel/', '/painel/index.html', '/painel']) assert.equal(chave(p), 'freakyfit.painel.sb', p);
  for (const p of ['/admin/', '/admin', '/admin/index.html']) assert.equal(chave(p), 'freakyfit.admin.sb', p);
  for (const p of ['/', '/index.html', '/administracao']) assert.equal(chave(p), 'freakyfit.sb', p);
});

test('sessão perdida: 401, PGRST301 e JWT inválido viram "Sua sessão terminou" e avisam a vigia', async () => {
  const MSG = 'Sua sessão terminou. Entre de novo.';
  const casos = [
    { data: null, status: 401, error: { message: 'permission denied for function criar_academia', code: '42501' } },
    { data: null, error: { message: 'JWT expired', code: 'PGRST301' } },
    { data: null, error: { message: 'invalid JWT: unable to parse or verify signature' } },
    { data: null, error: { message: 'Auth session missing!', status: 400 } },
  ];
  for (const caso of casos) {
    const { C } = montar(() => caso);
    let avisos = 0;
    C.vigiarSessao('u1', () => { avisos++; });
    await assert.rejects(C.criarAcademia('X', 'g@x.com'), e => { assert.equal(e.message, MSG); assert.equal(e.sessaoPerdida, true); return true; });
    assert.equal(avisos, 1, 'avisa uma vez');
  }
});

test('permissão negada com usuário logado continua sendo permissão negada', async () => {
  const { C, w } = montar(() => ({ data: null, status: 403, error: { message: 'permission denied for function criar_academia', code: '42501' } }));
  w.localStorage.setItem('freakyfit.sb', JSON.stringify({ user: { id: 'u1' } })); /* sessão guardada do mesmo usuário */
  C.vigiarSessao('u1', () => assert.fail('não deveria avisar'));
  await assert.rejects(C.criarAcademia('X', 'g@x.com'), e => { assert.equal(e.message, 'Você não tem permissão para esta ação.'); assert.ok(!e.sessaoPerdida); return true; });
});

test('permissão negada sem a sessão guardada (ou de outro usuário) conta como sessão perdida', async () => {
  const resp = () => ({ data: null, status: 403, error: { message: 'permission denied for function x', code: '42501' } });
  for (const guardada of [null, { user: { id: 'outro' } }]) {
    const { C, w } = montar(resp);
    if (guardada) w.localStorage.setItem('freakyfit.sb', JSON.stringify(guardada));
    let avisos = 0;
    C.vigiarSessao('u1', () => { avisos++; });
    await assert.rejects(C.criarAcademia('X', 'g@x.com'), e => e.sessaoPerdida === true);
    assert.equal(avisos, 1);
  }
});

test('sem vigia, 401 só traduz (login e app do aluno não são afetados)', async () => {
  const { C } = montar(() => ({ data: null, status: 401, error: { message: 'x', code: '42501' } }));
  await assert.rejects(C.souAdmin(), e => e.sessaoPerdida === true);
});

test('vigia: SIGNED_OUT em outra aba avisa; signOut próprio não', async () => {
  const { C, eventos } = montar();
  let avisos = 0;
  C.vigiarSessao('u1', () => { avisos++; });
  eventos.forEach(cb => cb('SIGNED_IN', { user: { id: 'u1' } }));
  assert.equal(avisos, 0);
  eventos.forEach(cb => cb('SIGNED_OUT', null));
  assert.equal(avisos, 1);
  C.vigiarSessao('u1', () => { avisos++; });
  await C.signOut();
  eventos.forEach(cb => cb('SIGNED_OUT', null));
  assert.equal(avisos, 1);
  C.vigiarSessao('u1', () => { avisos++; });
  eventos.forEach(cb => cb('SIGNED_IN', { user: { id: 'u2' } }));
  assert.equal(avisos, 2, 'outro usuário entrou');
});

/* Sessão como o auth-js 2.65 grava no armazenamento (token já vencido). */
const guardada = (id = 'u1') => JSON.stringify({
  access_token: 'velho', refresh_token: 'r', expires_at: 1, token_type: 'bearer',
  user: { id, email: 'a@b.c', user_metadata: { nome: 'Ana' } },
});
const ANA = { userId: 'u1', email: 'a@b.c', nome: 'Ana' };

test('session: sem rede ou com token vencido devolve a sessão guardada, sem esperar o servidor', async () => {
  // getSession travado (renovação do token tentando de novo sem rede): responde em ~2 s com a guardada
  let m = montar(o => (o.auth === 'getSession' ? new Promise(() => {}) : ok(null)));
  m.w.localStorage.setItem('freakyfit.sb', guardada());
  const t0 = Date.now();
  assert.deepEqual(await m.C.session(), ANA);
  assert.ok(Date.now() - t0 < 3000, 'não espera a renovação do token');

  // renovação falhou por rede: auth-js devolve session null com AuthRetryableFetchError
  m = montar(o => (o.auth === 'getSession' ? { data: { session: null }, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 } } : ok(null)));
  m.w.localStorage.setItem('freakyfit.sb', guardada());
  assert.deepEqual(await m.C.session(), ANA);

  // getSession devolve null mas a sessão continua guardada
  m = montar(o => (o.auth === 'getSession' ? ok({ session: null }) : ok(null)));
  m.w.localStorage.setItem('freakyfit.sb', guardada());
  assert.deepEqual(await m.C.session(), ANA);

  // navigator.onLine === false: nem chama o getSession
  m = montar(o => (o.auth === 'getSession' ? new Promise(() => {}) : ok(null)), { navigator: { onLine: false } });
  m.w.localStorage.setItem('freakyfit.sb', guardada());
  assert.deepEqual(await m.C.session(), ANA);
  assert.equal(m.calls.filter(c => c.auth === 'getSession').length, 0);

  // nada guardado (saiu, ou o auth-js descartou o refresh token inválido): null
  m = montar(o => (o.auth === 'getSession' ? { data: { session: null }, error: { name: 'AuthApiError', message: 'Invalid Refresh Token', status: 400 } } : ok(null)));
  assert.equal(await m.C.session(), null);
  m = montar(o => (o.auth === 'getSession' ? ok({ session: null }) : ok(null)), { navigator: { onLine: false } });
  assert.equal(await m.C.session(), null);
  m = montar(o => (o.auth === 'getSession' ? ok({ session: null }) : ok(null)));
  m.w.localStorage.setItem('freakyfit.sb', '{lixo');
  assert.equal(await m.C.session(), null);

  // o painel lê a própria chave, nunca a do app do aluno
  m = montar(o => (o.auth === 'getSession' ? ok({ session: null }) : ok(null)),
    { location: { origin: 'https://app.test', pathname: '/painel/', search: '', hash: '', href: 'https://app.test/painel/' } });
  m.w.localStorage.setItem('freakyfit.sb', guardada('aluno'));
  assert.equal(await m.C.session(), null);
  m.w.localStorage.setItem('freakyfit.painel.sb', guardada());
  assert.deepEqual(await m.C.session(), ANA);
});

test('conta: session, signUp, signIn, signOut, resetPassword', async () => {
  let m = montar(() => ok({ session: { user: { id: 'u1', email: 'a@b.c', user_metadata: { nome: 'Ana' } } } }));
  assert.deepEqual(await m.C.session(), { userId: 'u1', email: 'a@b.c', nome: 'Ana' });
  m = montar(() => ok({ session: null }));
  assert.equal(await m.C.session(), null);

  m = montar(() => ok({ user: { identities: [{}] }, session: null }));
  assert.deepEqual(await m.C.signUp('a@b.c', 'senha123', 'Ana'), { confirmar: true });
  assert.deepEqual(m.calls[0], { auth: 'signUp', args: [{ email: 'a@b.c', password: 'senha123',
    options: { data: { nome: 'Ana' }, emailRedirectTo: 'https://app.test/' } }] });
  m = montar(() => ok({ user: { identities: [{}] }, session: { user: {} } }));
  assert.deepEqual(await m.C.signUp('a@b.c', 's', 'Ana'), { confirmar: false });
  m = montar(() => ok({ user: { identities: [] }, session: null }));
  await rejeita(m.C.signUp('a@b.c', 's', 'Ana'), 'Já existe uma conta com este e-mail.');

  m = montar(); await m.C.signIn('a@b.c', 'x');
  assert.deepEqual(m.calls[0], { auth: 'signInWithPassword', args: [{ email: 'a@b.c', password: 'x' }] });
  m = montar(); await m.C.signOut();
  assert.deepEqual(m.calls.at(-1), { auth: 'signOut', args: [{ scope: 'local' }] }, 'sempre encerra a sessão local');
  // sem rede a revogação global falha, mas o logout local acontece
  let n = 0;
  m = montar(() => { if (n++ === 0) throw new TypeError('Failed to fetch'); return ok(null); });
  await m.C.signOut();
  assert.deepEqual(m.calls.at(-1).args, [{ scope: 'local' }]);
  // recuperação de senha
  m = montar();
  assert.equal(m.C.emRecuperacao(), false);
  m.eventos[0]('PASSWORD_RECOVERY');
  assert.equal(m.C.emRecuperacao(), true);
  await m.C.atualizarSenha('nova-senha-1');
  assert.deepEqual(m.calls.at(-1), { auth: 'updateUser', args: [{ password: 'nova-senha-1' }] });
  assert.equal(m.C.emRecuperacao(), false);
  m = montar(); await m.C.resetPassword('a@b.c');
  assert.deepEqual(m.calls[0], { auth: 'resetPasswordForEmail', args: ['a@b.c', { redirectTo: 'https://app.test/' }] });
});

test('aluno: minhaMatricula, aceitarConvite', async () => {
  let m = montar(() => ok([{ id: 'm1', academia_id: 'a1', academia_nome: 'Gym', ativa: true }]));
  assert.deepEqual(await m.C.minhaMatricula(), { id: 'm1', academiaId: 'a1', academiaNome: 'Gym', ativa: true });
  assert.deepEqual(m.calls[0], { rpc: 'minha_matricula', params: {} });
  m = montar(() => ok([])); assert.equal(await m.C.minhaMatricula(), null);
  m = montar(() => ok([{ academia_nome: 'Gym' }]));
  assert.deepEqual(await m.C.aceitarConvite('ABCD2345'), { academiaNome: 'Gym' });
  assert.deepEqual(m.calls[0], { rpc: 'aceitar_convite', params: { p_codigo: 'ABCD2345' } });
});

test('aluno: minhasFichas só da matrícula ativa, por ordem', async () => {
  const fr = { id: 'f1', nome: 'A', foco: 'Peito', itens: [{ exerciseId: 'x' }], ordem: 0, matricula_id: 'm1' };
  let m = montar(o => (o.rpc ? ok([{ id: 'm1', academia_id: 'a1', academia_nome: 'G', ativa: true }]) : ok([fr])));
  assert.deepEqual(await m.C.minhasFichas(), [{ id: 'f1', nome: 'A', foco: 'Peito', itens: [{ exerciseId: 'x' }], ordem: 0 }]);
  assert.deepEqual(m.calls[1], { tabela: 'fichas', ops: [['select', '*'], ['eq', 'matricula_id', 'm1'], ['order', 'ordem']] });
  m = montar(o => (o.rpc ? ok([{ id: 'm1', ativa: false }]) : ok([fr])));
  assert.deepEqual(await m.C.minhasFichas(), []);
  m = montar(() => ok([])); assert.deepEqual(await m.C.minhasFichas(), []);
});

test('aluno: enviarTreino faz upsert idempotente sem aluno_id/academia_id', async () => {
  const m = montar();
  const sessao = { id: 't1', startedAt: Date.UTC(2026, 0, 2, 3), endedAt: Date.UTC(2026, 0, 2, 4), exercises: [] };
  await m.C.enviarTreino(sessao);
  assert.deepEqual(m.calls[0], { tabela: 'treinos', ops: [['upsert',
    { id: 't1', iniciado_em: '2026-01-02T03:00:00.000Z', terminado_em: '2026-01-02T04:00:00.000Z', dados: sessao },
    { onConflict: 'aluno_id,id', ignoreDuplicates: true }]] });
  await m.C.enviarTreino({ id: 't2', startedAt: 0 });
  assert.equal(m.calls[1].ops[0][1].terminado_em, null);
});

const logada = (dados, id = 'u1') => o => (o.auth === 'getSession' ? ok({ session: { user: { id, email: 'a@b.c' } } }) : ok(dados(o)));

test('aluno: meusTreinos devolve só os treinos da própria conta', async () => {
  const m = montar(logada(() => [{ dados: { id: 'a' } }, { dados: { id: 'b' } }]));
  assert.deepEqual(await m.C.meusTreinos(), [{ id: 'a' }, { id: 'b' }]);
  // a equipe que também treina enxerga (pela RLS) os treinos dos alunos: o filtro por aluno_id é obrigatório
  assert.deepEqual(m.calls.find(c => c.tabela), { tabela: 'treinos', ops: [['select', 'dados'], ['eq', 'aluno_id', 'u1'], ['order', 'iniciado_em'], ['range', 0, 999]] });
  const sem = montar(o => (o.auth === 'getSession' ? ok({ session: null }) : ok([{ dados: { id: 'x' } }])));
  await rejeita(sem.C.meusTreinos(), 'Faça login para continuar.');
  assert.equal(sem.calls.filter(c => c.tabela).length, 0);
});

test('equipe: rpcs com nomes e parâmetros das migrations', async () => {
  let m = montar(() => ok([{ id: 'a1', nome: 'Gym', papeis: ['gestor'] }]));
  assert.deepEqual(await m.C.minhasAcademias(), [{ id: 'a1', nome: 'Gym', papeis: ['gestor'] }]);
  assert.deepEqual(m.calls[0], { rpc: 'minhas_academias', params: {} });

  m = montar(() => ok([{ matricula_id: 'm1', nome: 'Ana', telefone: '1', professor_id: 'p', professor_nome: 'Pro',
    ativa: true, convite_codigo: 'ABCD2345', aluno_vinculado: false, ultima_presenca: '2026-01-02' }]));
  assert.deepEqual(await m.C.listarAlunos('a1'), [{ matriculaId: 'm1', nome: 'Ana', telefone: '1', professorId: 'p',
    professorNome: 'Pro', ativa: true, conviteCodigo: 'ABCD2345', alunoVinculado: false, ultimaPresenca: '2026-01-02' }]);
  assert.deepEqual(m.calls[0], { rpc: 'listar_alunos', params: { p_academia: 'a1' } });

  m = montar(() => ok([{ matricula_id: 'm9', convite_codigo: 'ZZZZ2222' }]));
  assert.deepEqual(await m.C.criarAluno('a1', { nome: 'Ana', telefone: '11', professorId: 'p' }), { matriculaId: 'm9', conviteCodigo: 'ZZZZ2222' });
  assert.deepEqual(m.calls[0], { rpc: 'criar_matricula', params: { p_academia: 'a1', p_nome: 'Ana', p_telefone: '11', p_professor: 'p' } });

  m = montar(); await m.C.desativarMatricula('m1');
  assert.deepEqual(m.calls[0], { rpc: 'desativar_matricula', params: { p_matricula: 'm1' } });

  m = montar(() => ok([{ user_id: 'u', nome: 'N', email: 'e@x', papeis: ['professor'] }]));
  assert.deepEqual(await m.C.listarEquipe('a1'), [{ userId: 'u', nome: 'N', email: 'e@x', papeis: ['professor'] }]);
  assert.deepEqual(m.calls[0], { rpc: 'listar_equipe', params: { p_academia: 'a1' } });

  m = montar(); await m.C.adicionarMembro('a1', 'e@x', 'professor');
  assert.deepEqual(m.calls[0], { rpc: 'adicionar_membro', params: { p_academia: 'a1', p_email: 'e@x', p_papel: 'professor' } });
  m = montar(); await m.C.removerMembro('a1', 'u', 'professor');
  assert.deepEqual(m.calls[0], { rpc: 'remover_membro', params: { p_academia: 'a1', p_user: 'u', p_papel: 'professor' } });
});

test('equipe: treinos, presenças e fichas do aluno', async () => {
  const mat = { id: 'm1', aluno_id: 'al', academia_id: 'a1' };
  const rota = dados => o => (o.tabela === 'matriculas' ? ok([mat]) : ok(dados));
  let m = montar(rota([{ dados: { id: 't' } }]));
  assert.deepEqual(await m.C.treinosDoAluno('m1'), [{ id: 't' }]);
  assert.deepEqual(m.calls[0], { tabela: 'matriculas', ops: [['select', 'id, aluno_id, academia_id'], ['eq', 'id', 'm1']] });
  assert.deepEqual(m.calls[1], { tabela: 'treinos', ops: [['select', 'dados'], ['eq', 'aluno_id', 'al'], ['eq', 'academia_id', 'a1'], ['order', 'iniciado_em'], ['range', 0, 999]] });

  m = montar(rota([{ dia: '2026-01-03' }, { dia: '2026-01-02' }]));
  assert.deepEqual(await m.C.presencasDoAluno('m1'), ['2026-01-03', '2026-01-02']);
  assert.deepEqual(m.calls[1], { tabela: 'presencas', ops: [['select', 'dia'], ['eq', 'aluno_id', 'al'], ['eq', 'academia_id', 'a1'], ['order', 'dia', { ascending: false }], ['range', 0, 999]] });

  m = montar(o => (o.tabela === 'matriculas' ? ok([{ id: 'm1', aluno_id: null, academia_id: 'a1' }]) : ok([])));
  assert.deepEqual(await m.C.presencasDoAluno('m1'), []);
  assert.deepEqual(await m.C.treinosDoAluno('m1'), []);

  m = montar(() => ok([{ id: 'f', nome: 'A', foco: null, itens: [], ordem: 2 }]));
  assert.deepEqual(await m.C.fichasDoAluno('m1'), [{ id: 'f', nome: 'A', foco: '', itens: [], ordem: 2 }]);
  assert.deepEqual(m.calls[0], { tabela: 'fichas', ops: [['select', '*'], ['eq', 'matricula_id', 'm1'], ['order', 'ordem']] });
});

test('equipe: salvarFicha (insert/update) e excluirFicha', async () => {
  const linha = { id: 'f1', nome: 'A', foco: 'Peito', itens: [], ordem: 1 };
  let m = montar(() => ok([linha]));
  assert.deepEqual(await m.C.salvarFicha('m1', { nome: 'A', foco: 'Peito', itens: [], ordem: 1 }), linha);
  assert.deepEqual(m.calls[0], { tabela: 'fichas', ops: [['insert', { matricula_id: 'm1', nome: 'A', foco: 'Peito', itens: [], ordem: 1 }], ['select']] });
  m = montar(() => ok([linha]));
  await m.C.salvarFicha('m1', { id: 'f1', nome: 'A', foco: 'Peito', itens: [], ordem: 1 });
  assert.deepEqual(m.calls[0], { tabela: 'fichas', ops: [['update', { nome: 'A', foco: 'Peito', itens: [], ordem: 1 }], ['eq', 'id', 'f1'], ['select']] });
  m = montar(() => ok([]));
  await rejeita(m.C.salvarFicha('m1', { id: 'f1', nome: 'A' }), 'Você não tem permissão para esta ação.');
  m = montar(); await m.C.excluirFicha('f1');
  assert.deepEqual(m.calls[0], { tabela: 'fichas', ops: [['delete'], ['eq', 'id', 'f1']] });
});

test('plataforma: souAdmin, listarAcademias, criarAcademia', async () => {
  let m = montar(() => ok(true));
  assert.equal(await m.C.souAdmin(), true);
  assert.deepEqual(m.calls[0], { rpc: 'eh_admin', params: {} });
  m = montar(() => ok(null)); assert.equal(await m.C.souAdmin(), false);
  m = montar(() => ok([{ id: 'a', nome: 'G', criada_em: '2026-01-01T00:00:00Z' }]));
  assert.deepEqual(await m.C.listarAcademias(), [{ id: 'a', nome: 'G', criadaEm: '2026-01-01T00:00:00Z' }]);
  assert.deepEqual(m.calls[0], { tabela: 'academias', ops: [['select', 'id, nome, criada_em'], ['order', 'nome']] });
  m = montar(() => ok('uuid-1'));
  assert.deepEqual(await m.C.criarAcademia('G', 'g@x'), { id: 'uuid-1' });
  assert.deepEqual(m.calls[0], { rpc: 'criar_academia', params: { p_nome: 'G', p_email_gestor: 'g@x' } });
});

test('tradução de erros', async () => {
  const caso = async (erro, msg, permanente = false) => {
    const m = montar(() => ({ data: null, error: erro }));
    await assert.rejects(m.C.minhaMatricula(), e => { assert.equal(e.message, msg); assert.equal(e.permanente, permanente); return true; });
  };
  await caso({ message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 }, 'E-mail ou senha incorretos.');
  await caso({ message: 'Email not confirmed', code: 'email_not_confirmed' }, 'Confirme seu e-mail antes de entrar.');
  await caso({ message: 'User already registered', code: 'user_already_exists' }, 'Já existe uma conta com este e-mail.');
  await caso({ message: 'TypeError: Failed to fetch' }, 'Sem conexão com a internet.');
  await caso({ message: 'x', name: 'AuthRetryableFetchError', status: 0 }, 'Sem conexão com a internet.');
  await caso({ message: 'new row violates row-level security policy', code: '42501' }, 'Você não tem permissão para esta ação.');
  await caso({ message: 'permission denied for table x' }, 'Você não tem permissão para esta ação.');
  await caso({ message: 'violates check constraint', code: '23514' }, 'Dados inválidos.');
  await caso({ message: 'invalid input syntax', code: '22P02' }, 'Dados inválidos.', true);
  await caso({ message: 'null value in column', code: '23502' }, 'Não foi possível concluir. Tente de novo.');
  await caso({ message: 'x', status: 429, code: 'over_request_rate_limit' }, 'Muitas tentativas. Aguarde um pouco e tente de novo.');
  await caso({ message: 'Password should be at least 6 characters', code: 'weak_password' }, 'Senha fraca. Use ao menos 8 caracteres.');
  await caso({ message: 'Convite inválido ou já usado.', code: 'P0001' }, 'Convite inválido ou já usado.', true);
  await caso({ message: 'bad gateway', status: 502 }, 'Não foi possível concluir. Tente de novo.');
  // exceção lançada (fetch rejeitado) também vira mensagem de rede
  const m = montar(() => { throw new TypeError('Failed to fetch'); });
  await rejeita(m.C.signOut(), 'Sem conexão com a internet.');
});

test('enviarTreino: startedAt inválido é recusa permanente sem chamar o servidor', async () => {
  const m = montar();
  await assert.rejects(m.C.enviarTreino({ id: 'x', startedAt: 'lixo' }), e => {
    assert.equal(e.message, 'Data do treino inválida.'); assert.equal(e.permanente, true); return true;
  });
  assert.equal(m.calls.length, 0);
});

test('histórico pagina com range até página curta', async () => {
  const pag = n => Array.from({ length: n }, (_, i) => ({ dados: { id: 'x' + i } }));
  const pedidos = [];
  const m = montar(logada(o => {
    const r = o.ops.find(x => x[0] === 'range'); pedidos.push([r[1], r[2]]);
    return r[1] === 0 ? pag(1000) : pag(3);
  }));
  assert.equal((await m.C.meusTreinos()).length, 1003);
  assert.deepEqual(pedidos, [[0, 999], [1000, 1999]]);

  const mat = { id: 'm1', aluno_id: 'al', academia_id: 'a1' };
  const m2 = montar(o => (o.tabela === 'matriculas' ? ok([mat]) : ok([{ dia: '2026-01-01' }])));
  assert.deepEqual(await m2.C.presencasDoAluno('m1'), ['2026-01-01']);
  assert.deepEqual(m2.calls[1].ops.at(-1), ['range', 0, 999]);
});

test('rpc vazio vira erro em português', async () => {
  const m = montar(() => ok([]));
  await rejeita(m.C.criarAluno('a1', { nome: 'A' }), 'Não foi possível concluir. Tente de novo.');
  await rejeita(m.C.aceitarConvite('ABCD2345'), 'Convite inválido ou já usado.');
});
