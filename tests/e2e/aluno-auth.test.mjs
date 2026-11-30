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
    await page.getByText('Convite inválido ou já usado.').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.convite')), null);
  } finally { await context.close(); }
});

test('outro usuário no mesmo aparelho não vê dados do anterior', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12), treino('s2', 1e12 + 1e7), treino('s3', 1e12 + 2e7)] };
  const estado = { users: [usuario(B, 'bia@exemplo.com')], sessao: B };
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local } });
  try {
    await page.waitForFunction(id => window.FF.S.d.ownerId === id, B);
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 0);
    assert.equal(await page.evaluate(() => window.FF.S.d.ownerId), B);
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
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A };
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

test('sair sem treino pendente não pede confirmação', async () => {
  const local = { onboarded: true, ownerId: A, sessions: [treino('s1', 1e12)], enviados: ['s1'] };
  const estado = { users: [usuario(A, 'ana@exemplo.com')], sessao: A };
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/#/ajustes' });
  try {
    await page.locator('article', { hasText: 'Conta' }).filter({ hasText: 'ana@exemplo.com' }).getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
  } finally { await context.close(); }
});
