import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './harness.mjs';

let h;
before(async () => { h = await iniciar(); });
after(async () => { await h.fechar(); });

const G = '33333333-3333-4333-8333-333333333333';
const R = '55555555-5555-4555-8555-555555555555';
const P = '66666666-6666-4666-8666-666666666666';
const A1 = '44444444-4444-4444-8444-444444444444';
const A2 = '77777777-7777-4777-8777-777777777777';
const usuario = (id, email, nome, extra = {}) => ({ id, email, senha: 'senha-forte-1', nome, confirmado: true, ...extra });
const academia = (id, nome) => ({ id, nome, criadaEm: '2026-01-01T00:00:00Z' });
const base = (extra = {}) => ({
  users: [usuario(G, 'gestor@exemplo.com', 'Gabi Gestora'), usuario(R, 'rec@exemplo.com', 'Rita Recepção'), usuario(P, 'prof@exemplo.com', 'Paulo Professor')],
  academias: [academia(A1, 'Força Total')],
  membros: [{ academiaId: A1, userId: G, papeis: ['gestor'] }, { academiaId: A1, userId: R, papeis: ['recepcao'] }],
  ...extra,
});
async function entrar(page, email = 'gestor@exemplo.com') {
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'senha-forte-1');
  await page.locator('form[data-form=painel-login] button:not([type=button])').click();
}

test('login da equipe e escolha de academia quando há mais de uma', async () => {
  const estado = base({
    academias: [academia(A1, 'Força Total'), academia(A2, 'Academia Norte')],
    membros: [{ academiaId: A1, userId: G, papeis: ['gestor'] }, { academiaId: A2, userId: G, papeis: ['professor'] }],
  });
  const { page, context, erros } = await h.abrir({ estado, url: '/painel/' });
  try {
    await entrar(page);
    await page.getByText('Escolha a academia').waitFor();
    await page.getByRole('button', { name: /Academia Norte/ }).click();
    await page.waitForSelector('.rail .rail-academia');
    assert.match(await page.locator('.rail').innerText(), /Academia Norte/);
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.painel.academia')), A2);
    assert.equal(await page.getByRole('link', { name: 'Equipe' }).count(), 0, 'professor não vê Equipe');
    await page.getByRole('button', { name: 'Trocar academia' }).click();
    await page.getByRole('button', { name: /Força Total/ }).click();
    await page.getByRole('link', { name: 'Equipe' }).waitFor();
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('academia única é escolhida sozinha e lembrada', async () => {
  const { page, context } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await entrar(page);
    await page.waitForSelector('.rail .rail-academia');
    assert.match(await page.locator('.rail').innerText(), /Força Total/);
    assert.equal(await page.getByRole('button', { name: 'Trocar academia' }).count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.painel.academia')), A1);
    await page.waitForSelector('text=Alunos');
  } finally { await context.close(); }
});

test('academia guardada que não existe mais é descartada', async () => {
  const { page, context } = await h.abrir({ estado: base({ sessao: G }), armazenamento: { 'ff.painel.academia': A2 }, url: '/painel/' });
  try {
    await page.waitForSelector('.rail .rail-academia');
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.painel.academia')), A1);
  } finally { await context.close(); }
});

test('conta sem academia vê "Sua conta não está ligada a nenhuma academia"', async () => {
  const { page, context } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await entrar(page, 'prof@exemplo.com');
    await page.getByText('Sua conta não está ligada a nenhuma academia').waitFor();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
  } finally { await context.close(); }
});

test('equipe cria conta pelo painel e esqueci minha senha', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await page.fill('input[name=name]', 'Nova Pessoa');
    await page.fill('input[name=email]', 'nova@exemplo.com');
    await page.fill('input[name=password]', 'senha-forte-1');
    await page.fill('input[name=confirm]', 'senha-forte-1');
    await page.locator('form[data-form=painel-signup] button:not([type=button])').click();
    await page.getByText('Sua conta não está ligada a nenhuma academia').waitFor();
    assert.ok((await fake.estado()).users.some(u => u.email === 'nova@exemplo.com'));
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
    await page.fill('input[name=email]', 'nova@exemplo.com');
    await page.locator('form[data-form=painel-forgot] button:not([type=button])').click();
    await page.getByText('Verifique seu e-mail').waitFor();
  } finally { await context.close(); }
});

test('recuperação de senha abre a tela "Nova senha"', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await fake.iniciarRecuperacao('gestor@exemplo.com');
    await page.reload();
    await page.fill('input[name=password]', 'outra-senha-22');
    await page.fill('input[name=confirm]', 'outra-senha-22');
    await page.locator('form[data-form=painel-newpass] button:not([type=button])').click();
    await page.waitForSelector('.rail .rail-academia');
    assert.equal((await fake.estado()).users.find(u => u.id === G).senha, 'outra-senha-22');
  } finally { await context.close(); }
});

test('gestor adiciona professor por e-mail e vê na lista; recepção não vê o menu Equipe', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await entrar(page);
    await page.getByRole('link', { name: 'Equipe' }).click();
    await page.getByText('rec@exemplo.com').waitFor();
    await page.fill('input[name=email]', 'prof@exemplo.com');
    await page.selectOption('select[name=papel]', 'professor');
    await page.locator('form[data-form=equipe-add] button:not([type=button])').click();
    await page.locator('.membro', { hasText: 'prof@exemplo.com' }).waitFor();
    assert.match(await page.locator('.membro', { hasText: 'prof@exemplo.com' }).innerText(), /Professor/);
    assert.deepEqual((await fake.estado()).membros.find(m => m.userId === P).papeis, ['professor']);
    // remover com confirmação
    await page.locator('.membro', { hasText: 'prof@exemplo.com' }).getByRole('button', { name: /Remover/ }).click();
    await page.getByRole('button', { name: 'Remover', exact: true }).click();
    await page.locator('.membro', { hasText: 'prof@exemplo.com' }).waitFor({ state: 'detached' });
    assert.equal((await fake.estado()).membros.some(m => m.userId === P), false);
  } finally { await context.close(); }
  const r = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await entrar(r.page, 'rec@exemplo.com');
    await r.page.waitForSelector('.rail .rail-academia');
    assert.equal(await r.page.getByRole('link', { name: 'Equipe' }).count(), 0);
    await r.page.evaluate(() => { location.hash = '#/equipe'; });
    await r.page.waitForFunction(() => location.hash === '#/alunos');
  } finally { await r.context.close(); }
});

test('erro do servidor aparece em toast em português', async () => {
  const { page, context } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await entrar(page);
    await page.getByRole('link', { name: 'Equipe' }).click();
    await page.fill('input[name=email]', 'ninguem@exemplo.com');
    await page.locator('form[data-form=equipe-add] button:not([type=button])').click();
    await page.locator('.toast.bad', { hasText: 'Nenhuma conta encontrada para este e-mail' }).waitFor();
  } finally { await context.close(); }
});

test('login errado mostra mensagem e o painel não registra service worker', async () => {
  const { page, context } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await page.fill('input[name=email]', 'gestor@exemplo.com');
    await page.fill('input[name=password]', 'errada-12345');
    await page.locator('form[data-form=painel-login] button:not([type=button])').click();
    await page.waitForSelector('.gate-err:not(:empty)');
    assert.equal(await page.locator('.gate-err').innerText(), 'E-mail ou senha incorretos.');
    assert.equal(await page.locator('script[src*="sw.js"]').count(), 0);
  } finally { await context.close(); }
});
