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
