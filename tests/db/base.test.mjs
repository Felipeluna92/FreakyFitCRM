import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarUsuario, como, comoAdmin, tornarAdmin, pool } from './helpers.mjs';

let n = 0;
const mail = (p = 'u') => `${p}${Date.now()}${n++}@teste.com`;
const emails = new Map();
async function novo(p, nome) {
  const e = mail(p);
  const id = await criarUsuario(e, nome);
  emails.set(id, e);
  return id;
}
const emailDe = (id) => emails.get(id);

async function novoAdmin() {
  const a = await novo('a');
  await tornarAdmin(a);
  return a;
}
async function novaAcademia(admin, nome, gestor) {
  const r = await como(admin, c => c.query('select criar_academia($1,$2) id', [nome, emailDe(gestor)]));
  return r.rows[0].id;
}

after(() => pool.end());

test('admin cria academia e o gestor passa a vê-la', async () => {
  const admin = await novoAdmin();
  const gestor = await novo('g');
  const id = await novaAcademia(admin, 'Força Total', gestor);
  const rows = await como(gestor, c => c.query('select * from minhas_academias()')).then(r => r.rows);
  assert.deepEqual(rows.map(r => [r.id, r.nome, r.papeis]), [[id, 'Força Total', ['gestor']]]);
});

test('não-admin não cria academia', async () => {
  const u = await novo('u');
  await assert.rejects(
    como(u, c => c.query('select criar_academia($1,$2)', ['X', emailDe(u)])),
    /Apenas o administrador da plataforma/);
});

test('e-mail sem conta dá erro claro', async () => {
  const admin = await novoAdmin();
  await assert.rejects(
    como(admin, c => c.query('select criar_academia($1,$2)', ['X', 'ninguem@nao-existe.com'])),
    /Nenhuma conta encontrada para este e-mail/);
});

test('gestor de A não vê academia B', async () => {
  const admin = await novoAdmin();
  const ga = await novo('ga'), gb = await novo('gb');
  const a = await novaAcademia(admin, 'A', ga);
  await novaAcademia(admin, 'B', gb);
  const rows = await como(ga, c => c.query('select * from academias')).then(r => r.rows);
  assert.deepEqual(rows.map(r => r.id), [a]);
});

test('gestor adiciona professor por e-mail; professor não adiciona ninguém', async () => {
  const admin = await novoAdmin();
  const g = await novo('g'), prof = await novo('p'), outro = await novo('o');
  const a = await novaAcademia(admin, 'A', g);
  await como(g, c => c.query('select adicionar_membro($1,$2,$3)', [a, emailDe(prof), 'professor']));
  const eq = await como(g, c => c.query('select * from listar_equipe($1)', [a])).then(r => r.rows);
  assert.ok(eq.some(r => r.user_id === prof && r.papeis.includes('professor')));
  await assert.rejects(
    como(prof, c => c.query('select adicionar_membro($1,$2,$3)', [a, emailDe(outro), 'professor'])),
    /Apenas o gestor/);
});

test('remover o último gestor é bloqueado', async () => {
  const admin = await novoAdmin();
  const g = await novo('g');
  const a = await novaAcademia(admin, 'A', g);
  await assert.rejects(
    como(g, c => c.query('select remover_membro($1,$2,$3)', [a, g, 'gestor'])),
    /A academia precisa de ao menos um gestor/);
});

test('listar_equipe agrupa papéis e traz e-mail', async () => {
  const admin = await novoAdmin();
  const g = await novo('g', 'Gestora Ana');
  const a = await novaAcademia(admin, 'A', g);
  await como(g, c => c.query('select adicionar_membro($1,$2,$3)', [a, emailDe(g), 'professor']));
  const rows = await como(g, c => c.query('select * from listar_equipe($1)', [a])).then(r => r.rows);
  assert.deepEqual(rows.map(r => ({ nome: r.nome, email: r.email, papeis: [...r.papeis].sort() })),
    [{ nome: 'Gestora Ana', email: emailDe(g), papeis: ['gestor', 'professor'] }]);
});

test('perfil criado com o nome do cadastro', async () => {
  const u = await novo('n', 'Maria Souza');
  const r = await comoAdmin(c => c.query('select nome from perfis where user_id=$1', [u]));
  assert.equal(r.rows[0].nome, 'Maria Souza');
});
