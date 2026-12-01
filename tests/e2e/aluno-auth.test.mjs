import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './harness.mjs';

let h;
before(async () => { h = await iniciar(); });
after(async () => { await h.fechar(); });

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const GESTOR = '33333333-3333-4333-8333-333333333333';
const ACADEMIA = '44444444-4444-4444-8444-444444444444';
const treino = (id, t) => ({ id, routineId: 'r1', name: 'Treino A', focus: 'Peito', startedAt: t, endedAt: t + 3600000, notes: '', exercises: [] });
const usuario = (id, email, extra = {}) => ({ id, email, senha: 'senha-forte-1', nome: email.split('@')[0], confirmado: true, ...extra });

async function cadastrar(page, { nome = 'Maria Souza', email = 'maria@exemplo.com', senha = 'senha-forte-1' } = {}) {
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.fill('input[name=name]', nome);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', senha);
  await page.fill('input[name=confirm]', senha);
  await page.locator('form[data-form=auth-signup] button:not([type=button])').click();
}

test('cadastro e entrada', async () => {
  const { page, context, erros } = await h.abrir();
  try {
    await page.waitForSelector('input[name=email]');
    await cadastrar(page);
    await page.waitForSelector('.onboard');
    await page.waitForSelector('.gate', { state: 'detached' });
    assert.equal(await page.evaluate(() => window.FF.Auth.name()), 'Maria Souza');
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('login errado mostra "E-mail ou senha incorretos."', async () => {
  const { page, context } = await h.abrir({ estado: { users: [usuario(A, 'ana@exemplo.com')] } });
  try {
    await page.fill('input[name=email]', 'ana@exemplo.com');
    await page.fill('input[name=password]', 'senha-errada-9');
    await page.locator('form[data-form=auth-login] button:not([type=button])').click();
    await page.waitForSelector('.gate-err:not(:empty)');
    assert.equal(await page.locator('.gate-err').innerText(), 'E-mail ou senha incorretos.');
    assert.equal(await page.locator('.onboard').count(), 0);
  } finally { await context.close(); }
});

test('cadastro valida senha curta e senhas diferentes', async () => {
  const { page, context, fake } = await h.abrir();
  try {
    await cadastrar(page, { senha: 'curta' });
    assert.match(await page.locator('.gate-err').innerText(), /ao menos 8 caracteres/);
    await page.fill('input[name=password]', 'senha-forte-1');
    await page.fill('input[name=confirm]', 'senha-forte-2');
    await page.locator('form[data-form=auth-signup] button:not([type=button])').click();
    assert.match(await page.locator('.gate-err').innerText(), /não são iguais/);
    assert.equal((await fake.estado()).users.length, 0);
  } finally { await context.close(); }
});

test('convite sobrevive à confirmação de e-mail', async () => {
  const estado = {
    exigirConfirmacao: true,
    users: [usuario(GESTOR, 'gestor@exemplo.com')],
    academias: [{ id: ACADEMIA, nome: 'Força Total', criadaEm: '2026-01-01T00:00:00Z' }],
    membros: [{ academiaId: ACADEMIA, userId: GESTOR, papeis: ['gestor'] }],
    matriculas: [{ id: 'm1', academiaId: ACADEMIA, nome: 'Maria', telefone: null, professorId: null, alunoId: null, ativa: true, conviteCodigo: 'ABCD2345', criadaEm: 1 }],
  };
  const { page, context, fake } = await h.abrir({ estado, url: '/?convite=ABCD2345' });
  try {
    await cadastrar(page);
    await page.getByText('Confirme seu e-mail').first().waitFor();
    assert.match(await page.locator('.gate').innerText(), /maria@exemplo\.com/);
    assert.equal(new URL(page.url()).search, '', 'o convite sai da URL');
    await fake.confirmar('maria@exemplo.com');
    await page.goto('/');
    await page.getByText('Bem-vindo à Força Total!').waitFor();
    const e = await fake.estado();
    const maria = e.users.find(u => u.email === 'maria@exemplo.com');
    assert.equal(e.matriculas[0].alunoId, maria.id);
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.convite')), null);
  } finally { await context.close(); }
});

test('convite inválido mostra o erro e é descartado', async () => {
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A };
  const { page, context } = await h.abrir({ estado, url: '/?convite=ZZZZ2222' });
  try {
    await page.getByText('Convite inválido ou já usado').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.convite')), null);
  } finally { await context.close(); }
});

test('outro usuário no mesmo aparelho não vê dados do anterior', async () => {
  // tudo já enviado: troca sem perguntar
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12), treino('s2', 1e12 + 1e7), treino('s3', 1e12 + 2e7)], enviados: ['s1', 's2', 's3'] };
  const estado = { users: [usuario(B, 'bia@exemplo.com')], sessao: B };
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local } });
  try {
    await page.waitForFunction(id => window.FF.S.d.ownerId === id, B);
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 0);
    assert.equal(await page.evaluate(() => window.FF.S.d.ownerId), B);
  } finally { await context.close(); }
});

const emAndamento = t => ({ id: 'ativo', routineId: null, name: 'Treino livre', focus: '', startedAt: t, rest: null, exercises: [] });

test('troca de usuário com treino não enviado: aviso, e "Entrar com a conta anterior" não apaga nada', async () => {
  const local = { onboarded: true, ownerId: A, ownerEmail: 'ana@exemplo.com', sessions: [treino('s1', 1e12), treino('s2', 1e12 + 1e7)], enviados: ['s1'] };
  const estado = { users: [usuario(A, 'ana@exemplo.com'), usuario(B, 'bia@exemplo.com')], sessao: B };
  const { page, context, fake, erros } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local } });
  try {
    await page.getByText('Há treinos de ana@exemplo.com que ainda não foram enviados.').waitFor();
    assert.equal(await page.evaluate(() => window.FF.S.d.ownerId), A, 'nada foi apagado');
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 2);
    await page.getByRole('button', { name: 'Entrar com a conta anterior' }).click();
    await page.waitForSelector('form[data-form=auth-login]');
    assert.equal(await page.inputValue('input[name=email]'), 'ana@exemplo.com');
    assert.equal((await fake.estado()).sessao, null, 'a conta nova saiu');
    await page.fill('input[name=password]', 'senha-forte-1');
    await page.locator('form[data-form=auth-login] button:not([type=button])').click();
    await page.waitForSelector('.gate', { state: 'detached' });
    assert.equal(await page.evaluate(() => window.FF.S.d.ownerId), A);
    await page.waitForFunction(() => window.FF.S.d.enviados.includes('s2'));
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 2);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('troca de usuário com treino em andamento: "Descartar e continuar" confirma e então apaga', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [], enviados: [], active: emAndamento(Date.now() - 60000) };
  const estado = { users: [usuario(A, 'ana@exemplo.com'), usuario(B, 'bia@exemplo.com')], sessao: B };
  const { page, context, erros } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local } });
  try {
    // sem e-mail anterior guardado (dados de versão antiga)
    await page.getByText('Há treinos de outra conta que ainda não foram enviados.').waitFor();
    assert.match(await page.locator('.gate').innerText(), /treino em andamento/);
    await page.getByRole('button', { name: 'Descartar e continuar' }).click();
    await page.getByRole('button', { name: 'Voltar' }).click(); // desiste: nada muda
    await page.getByRole('button', { name: 'Descartar e continuar' }).click();
    assert.ok(await page.evaluate(() => !!window.FF.S.d.active));
    await page.getByRole('button', { name: 'Descartar treinos' }).click();
    await page.waitForSelector('.gate', { state: 'detached' });
    assert.equal(await page.evaluate(() => window.FF.S.d.ownerId), B);
    assert.equal(await page.evaluate(() => window.FF.S.d.active), null);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('o mesmo usuário mantém os próprios dados', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12)] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A };
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local } });
  try {
    await page.waitForSelector('#app:not([hidden])');
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 1);
  } finally { await context.close(); }
});

test('sair com treino não enviado pede confirmação', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12)], enviados: [] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A, offline: true };
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    const card = page.locator('article', { hasText: 'Conta' }).filter({ hasText: 'ana@exemplo.com' });
    await card.getByRole('button', { name: 'Sair' }).click();
    const dialogo = page.getByRole('dialog');
    await dialogo.waitFor();
    assert.match(await dialogo.innerText(), /1 treino ainda não foi enviado/);
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal((await fake.estado()).sessao, A, 'cancelar mantém a sessão');
    await card.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
    assert.equal((await fake.estado()).sessao, null);
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 0);
  } finally { await context.close(); }
});

test('sair avisa sobre treino em andamento e treino recusado', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12), treino('s2', 1e12 + 1e7)], enviados: ['s1'], recusados: ['s2'], active: emAndamento(Date.now() - 60000) };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A, offline: true };
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    await page.locator('article', { hasText: 'Conta' }).filter({ hasText: 'ana@exemplo.com' }).getByRole('button', { name: 'Sair' }).click();
    const dialogo = page.getByRole('dialog');
    await dialogo.waitFor();
    const texto = await dialogo.innerText();
    assert.match(texto, /1 treino recusado pelo servidor está só neste aparelho/);
    assert.match(texto, /há um treino em andamento/);
    assert.doesNotMatch(texto, /ainda não foi enviado/);
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal((await fake.estado()).sessao, A);
    assert.ok(await page.evaluate(() => !!window.FF.S.d.active));
  } finally { await context.close(); }
});

test('apagar todos os dados avisa sobre treinos não enviados', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12), treino('s2', 1e12 + 1e7)], enviados: [] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A, offline: true };
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    await page.getByRole('button', { name: 'Apagar todos os dados' }).click();
    const dialogo = page.getByRole('dialog');
    await dialogo.waitFor();
    assert.match(await dialogo.innerText(), /2 treinos ainda não foram enviados/);
    await dialogo.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 2);
  } finally { await context.close(); }
});

test('sair sem treino pendente não pede confirmação', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12)], enviados: ['s1'] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A };
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    await page.locator('article', { hasText: 'Conta' }).filter({ hasText: 'ana@exemplo.com' }).getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
  } finally { await context.close(); }
});

const academia = { id: ACADEMIA, nome: 'Força Total', criadaEm: '2026-01-01T00:00:00Z' };
const matriculaConvite = { id: 'm1', academiaId: ACADEMIA, nome: 'Maria', telefone: null, professorId: null, alunoId: null, ativa: true, conviteCodigo: 'ABCD2345', criadaEm: 1 };

test('sair sem internet encerra a sessão local', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [], enviados: [] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A, offline: true };
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    await page.locator('article', { hasText: 'Conta' }).filter({ hasText: 'ana@exemplo.com' }).getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
    assert.equal((await fake.estado()).sessao, null);
    await page.reload();
    await page.waitForSelector('input[name=email]');
    assert.equal(await page.locator('.onboard').count(), 0);
  } finally { await context.close(); }
});

test('apagar tudo sem internet também encerra a sessão', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12)], enviados: ['s1'] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A, offline: true };
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    await page.getByRole('button', { name: 'Apagar todos os dados' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar tudo' }).click();
    await page.waitForSelector('input[name=email]');
    assert.equal((await fake.estado()).sessao, null);
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 0);
  } finally { await context.close(); }
});

test('convite fica guardado se a rede falha e é consumido depois', async () => {
  const estado = {
    users: [usuario(A, 'ana@exemplo.com')], academias: [academia], matriculas: [matriculaConvite], offline: true,
  };
  const { page, context, fake } = await h.abrir({ estado, url: '/?convite=abcd2345' });
  try {
    await page.fill('input[name=email]', 'ana@exemplo.com');
    await page.fill('input[name=password]', 'senha-forte-1');
    // sem internet o login falha; liga a rede e entra
    await fake.ajustar({ offline: false });
    await page.locator('form[data-form=auth-login] button:not([type=button])').click();
    await page.waitForSelector('.gate', { state: 'detached' });
    assert.equal((await fake.estado()).matriculas[0].alunoId, A);
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.convite')), null);
  } finally { await context.close(); }
});

test('convite não consumido por falta de rede permanece até haver conexão', async () => {
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A, academias: [academia], matriculas: [matriculaConvite], offline: true };
  const { page, context, fake } = await h.abrir({ estado, url: '/?convite=ABCD2345' });
  try {
    await page.getByText('Sem conexão com a internet.').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.convite')), 'ABCD2345');
    assert.equal((await fake.estado()).matriculas[0].alunoId, null);
    await fake.ajustar({ offline: false });
    await page.goto('/');
    await page.getByText('Bem-vindo à Força Total!').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.convite')), null);
    assert.equal((await fake.estado()).matriculas[0].alunoId, A);
  } finally { await context.close(); }
});

test('recuperação de senha: nova senha e entrada', async () => {
  const estado = { users: [usuario(A, 'ana@exemplo.com')] };
  const { page, context, fake } = await h.abrir({ estado });
  try {
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
    await page.fill('input[name=email]', 'ana@exemplo.com');
    await page.locator('form[data-form=auth-forgot] button:not([type=button])').click();
    await page.getByText('Verifique seu e-mail').waitFor();
    await fake.iniciarRecuperacao('ana@exemplo.com'); // abre o link do e-mail
    await page.goto('/');
    await page.getByRole('heading', { name: 'Nova senha' }).waitFor();
    await page.fill('input[name=password]', 'curta');
    await page.fill('input[name=confirm]', 'curta');
    await page.locator('form[data-form=auth-newpass] button:not([type=button])').click();
    assert.match(await page.locator('.gate-err').innerText(), /ao menos 8 caracteres/);
    await page.fill('input[name=password]', 'outra-senha-9');
    await page.fill('input[name=confirm]', 'outra-senha-9');
    await page.locator('form[data-form=auth-newpass] button:not([type=button])').click();
    await page.waitForSelector('.gate', { state: 'detached' });
    const e = await fake.estado();
    assert.equal(e.users[0].senha, 'outra-senha-9');
    assert.equal(e.recuperacao, false);
  } finally { await context.close(); }
});

test('fake: treino é carimbado pela matrícula vigente na hora em que começou', async () => {
  const d = 86400000, agora = Date.now();
  const mat = (id, inicio, fim, ativa) => ({ id, academiaId: id, nome: 'Ana', alunoId: A, ativa, conviteCodigo: id, criadaEm: 1, inicio, fim });
  const estado = {
    users: [usuario(A, 'ana@exemplo.com')], sessao: A,
    academias: [{ id: 'g1', nome: 'G1', criadaEm: '' }, { id: 'g2', nome: 'G2', criadaEm: '' }],
    matriculas: [mat('g1', agora - 30 * d, agora - 10 * d, false), mat('g2', agora - 10 * d, null, true)],
  };
  const { page, context } = await h.abrir({ estado });
  try {
    const r = await page.evaluate(async ([agora, d]) => {
      const s = (id, t) => ({ id, startedAt: t, endedAt: t + 1000 });
      await FF.Cloud.enviarTreino(s('antigo', agora - 20 * d));
      await FF.Cloud.enviarTreino(s('atual', agora - d));
      await FF.Cloud.enviarTreino(s('antigo', agora - 20 * d)); // idempotente
      await FF.Cloud.enviarTreino(s('orfao', agora - 50 * d));
      await FF.Cloud.enviarTreino(s('relogio', agora - 10 * d - 3600000)); // 1h antes da matrícula atual
      return window.__fake.estado();
    }, [agora, d]);
    const acad = id => r.treinos.find(t => t.id === id).academiaId;
    assert.equal(r.treinos.length, 4);
    assert.equal(acad('antigo'), 'g1');
    assert.equal(acad('atual'), 'g2');
    assert.equal(acad('orfao'), null);
    assert.equal(acad('relogio'), 'g1', 'vigente na hora do início vence a tolerância de 24h');
    assert.equal(r.presencas.length, 3);
  } finally { await context.close(); }
});
