import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './harness.mjs';

let h;
before(async () => { h = await iniciar(); });
after(async () => { await h.fechar(); });

const ADM = '11111111-1111-4111-8111-111111111111';
const G = '33333333-3333-4333-8333-333333333333';
const A1 = '44444444-4444-4444-8444-444444444444';
const usuario = (id, email, nome) => ({ id, email, senha: 'senha-forte-1', nome, confirmado: true });
const base = () => ({
  users: [usuario(ADM, 'dono@exemplo.com', 'Dono'), usuario(G, 'gestor@exemplo.com', 'Gabi Gestora')],
  academias: [{ id: A1, nome: 'Força Total', criadaEm: '2026-01-05T12:00:00Z' }],
  membros: [],
  admins: [ADM],
});
async function entrar(page, email) {
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'senha-forte-1');
  await page.locator('form[data-form=admin-login] button:not([type=button])').click();
}

test('não-admin vê "Acesso restrito"', async () => {
  const { page, context, erros } = await h.abrir({ estado: base(), url: '/admin/' });
  try {
    await entrar(page, 'gestor@exemplo.com');
    await page.getByText('Acesso restrito').waitFor();
    assert.equal(await page.locator('form[data-form=admin-criar]').count(), 0);
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('admin cria academia com e-mail do gestor e ela aparece na lista', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/admin/' });
  try {
    await entrar(page, 'dono@exemplo.com');
    await page.getByText('Força Total').waitFor();
    assert.match(await page.locator('#admin-lista').innerText(), /05\/01\/26/);
    await page.fill('input[name=nome]', 'Academia <b>Norte</b>');
    await page.fill('input[name=emailGestor]', 'gestor@exemplo.com');
    await page.getByRole('button', { name: 'Criar academia' }).click();
    await page.getByText('Academia criada.').waitFor();
    await page.getByText('Academia <b>Norte</b>').waitFor();
    assert.equal(await page.locator('#admin-lista b').count(), 0, 'texto escapado');
    const e = await fake.estado();
    assert.equal(e.academias.length, 2);
    assert.equal(await page.inputValue('input[name=nome]'), '');
  } finally { await context.close(); }
});

test('e-mail sem conta mostra a orientação "Peça para o gestor criar a conta em /painel/ primeiro."', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/admin/' });
  try {
    await entrar(page, 'dono@exemplo.com');
    await page.fill('input[name=nome]', 'Academia Sul');
    await page.fill('input[name=emailGestor]', 'ninguem@exemplo.com');
    await page.getByRole('button', { name: 'Criar academia' }).click();
    await page.getByText('Nenhuma conta encontrada para este e-mail').waitFor();
    await page.getByText('Peça para o gestor criar a conta em /painel/ primeiro.').waitFor();
    assert.equal((await fake.estado()).academias.length, 1);
  } finally { await context.close(); }
});

/* Abre outra aba do mesmo navegador (mesmo localStorage) a partir da página dada. */
async function outraAba(page, context, caminho) {
  const [nova] = await Promise.all([context.waitForEvent('page'), page.evaluate(c => { window.open(c); }, caminho)]);
  await nova.waitForLoadState();
  nova.setDefaultTimeout(6000);
  return nova;
}

test('sessão do admin some: toast "Sua sessão terminou. Entre de novo." e volta ao login', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/admin/' });
  try {
    await entrar(page, 'dono@exemplo.com');
    await page.getByText('Força Total').waitFor();
    await fake.ajustar({ sessaoAdmin: null });
    await page.fill('input[name=nome]', 'Academia Leste');
    await page.fill('input[name=emailGestor]', 'gestor@exemplo.com');
    await page.getByRole('button', { name: 'Criar academia' }).click();
    await page.locator('.toast', { hasText: 'Sua sessão terminou. Entre de novo.' }).waitFor();
    await page.waitForSelector('form[data-form=admin-login]');
    assert.equal(await page.locator('form[data-form=admin-criar]').count(), 0, 'página limpa');
    assert.equal(await page.locator('#admin-lista').count(), 0);
    assert.equal(await page.getByText('Você não tem permissão para esta ação.').count(), 0);
    assert.equal((await fake.estado()).academias.length, 1);
  } finally { await context.close(); }
});

test('admin percebe que outra aba saiu da conta', async () => {
  const { page, context } = await h.abrir({ estado: base(), url: '/admin/' });
  try {
    await entrar(page, 'dono@exemplo.com');
    await page.getByText('Força Total').waitFor();
    const outra = await outraAba(page, context, '/admin/');
    await outra.getByRole('button', { name: 'Sair' }).click();
    await outra.waitForSelector('form[data-form=admin-login]');
    await page.locator('.toast', { hasText: 'Sua sessão terminou. Entre de novo.' }).waitFor();
    await page.waitForSelector('form[data-form=admin-login]');
  } finally { await context.close(); }
});

test('login do gestor no /painel/ do mesmo navegador não afeta a sessão do admin', async () => {
  const { page, context, fake, erros } = await h.abrir({ estado: base(), url: '/admin/' });
  try {
    await entrar(page, 'dono@exemplo.com');
    await page.getByText('Força Total').waitFor();
    const painel = await outraAba(page, context, '/painel/');
    await painel.fill('input[name=email]', 'gestor@exemplo.com');
    await painel.fill('input[name=password]', 'senha-forte-1');
    await painel.locator('form[data-form=painel-login] button:not([type=button])').click();
    await painel.getByText('Sua conta não está ligada a nenhuma academia').waitFor();
    const e = await fake.estado();
    assert.equal(e.sessaoAdmin, ADM);
    assert.equal(e.sessaoPainel, G);
    await page.fill('input[name=nome]', 'Academia Oeste');
    await page.fill('input[name=emailGestor]', 'gestor@exemplo.com');
    await page.getByRole('button', { name: 'Criar academia' }).click();
    await page.getByText('Academia criada.').waitFor();
    assert.equal(await page.locator('form[data-form=admin-login]').count(), 0);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});
