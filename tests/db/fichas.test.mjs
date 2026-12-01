import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarUsuario, como, comoAdmin, tornarAdmin, pool, email } from './helpers.mjs';

const emails = new Map();
async function novo(p, nome) {
  const e = email(p);
  const id = await criarUsuario(e, nome);
  emails.set(id, e);
  return id;
}
const emailDe = (id) => emails.get(id);

after(() => pool.end());

// Academia com gestor, recepção, professor responsável, outro professor e um aluno matriculado.
async function cenario(nome = 'Força Total') {
  const admin = await novo('a');
  await tornarAdmin(admin);
  const gestor = await novo('g', 'Gestor'), recep = await novo('r', 'Recepção');
  const prof = await novo('p', 'Prof Paulo'), outroProf = await novo('p2', 'Prof Outro');
  const ac = (await como(admin, c => c.query('select criar_academia($1,$2) id', [nome, emailDe(gestor)]))).rows[0].id;
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(recep), 'recepcao']));
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(prof), 'professor']));
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(outroProf), 'professor']));
  const m = (await como(recep, c => c.query('select * from criar_matricula($1,$2,$3,$4)',
    [ac, 'Ana', '11999999999', prof]))).rows[0];
  const aluno = await novo('al');
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  return { admin, gestor, recep, prof, outroProf, aluno, ac, mat: m.matricula_id };
}
const inserir = (u, mat, nome = 'Treino A', itens = []) =>
  como(u, c => c.query('insert into fichas (matricula_id, nome, itens) values ($1,$2,$3) returning *',
    [mat, nome, JSON.stringify(itens)])).then(r => r.rows[0]);
const fichaComoAdmin = (mat, nome = 'Treino A') =>
  comoAdmin(c => c.query('insert into fichas (matricula_id, nome) values ($1,$2) returning id', [mat, nome]))
    .then(r => r.rows[0].id);
const listar = (u, mat) =>
  como(u, c => c.query('select * from fichas where matricula_id=$1', [mat])).then(r => r.rows);

test('professor responsável cria, edita e exclui ficha', async () => {
  const { prof, mat } = await cenario();
  const f = await inserir(prof, mat, 'Treino A', [{ exerciseId: 'supino', sets: 3, repMin: 8, repMax: 12, rest: 60 }]);
  assert.equal(f.nome, 'Treino A');
  assert.equal(f.atualizada_por, prof);
  assert.ok(f.atualizada_em);
  const up = await como(prof, c => c.query("update fichas set nome='Treino B' where id=$1 returning nome", [f.id]));
  assert.equal(up.rows[0].nome, 'Treino B');
  const del = await como(prof, c => c.query('delete from fichas where id=$1', [f.id]));
  assert.equal(del.rowCount, 1);
});

test('gestor também escreve; recepção só lê', async () => {
  const { gestor, recep, mat } = await cenario();
  const f = await inserir(gestor, mat, 'Do gestor');
  assert.equal(f.nome, 'Do gestor');
  assert.equal((await listar(recep, mat)).length, 1);
  await assert.rejects(inserir(recep, mat), /row-level security/);
  const up = await como(recep, c => c.query("update fichas set nome='X' where id=$1", [f.id]));
  assert.equal(up.rowCount, 0);
  const del = await como(recep, c => c.query('delete from fichas where id=$1', [f.id]));
  assert.equal(del.rowCount, 0);
});

test('professor que não é o responsável não escreve', async () => {
  const { outroProf, mat } = await cenario();
  const id = await fichaComoAdmin(mat);
  await assert.rejects(inserir(outroProf, mat), /row-level security/);
  assert.equal((await listar(outroProf, mat)).length, 0);
  const up = await como(outroProf, c => c.query("update fichas set nome='X' where id=$1", [id]));
  assert.equal(up.rowCount, 0);
  const del = await como(outroProf, c => c.query('delete from fichas where id=$1', [id]));
  assert.equal(del.rowCount, 0);
});

test('professor removido da equipe perde leitura e escrita', async () => {
  const { gestor, prof, ac, mat } = await cenario();
  const id = await fichaComoAdmin(mat);
  assert.equal((await listar(prof, mat)).length, 1);
  await como(gestor, c => c.query('select remover_membro($1,$2,$3)', [ac, prof, 'professor']));
  assert.equal((await listar(prof, mat)).length, 0);
  await assert.rejects(inserir(prof, mat), /row-level security/);
  const up = await como(prof, c => c.query("update fichas set nome='X' where id=$1", [id]));
  assert.equal(up.rowCount, 0);
  const del = await como(prof, c => c.query('delete from fichas where id=$1', [id]));
  assert.equal(del.rowCount, 0);
});

test('aluno lê as fichas da matrícula ativa e não escreve', async () => {
  const { aluno, mat } = await cenario();
  const id = await fichaComoAdmin(mat);
  const rows = await listar(aluno, mat);
  assert.equal(rows.length, 1);
  await assert.rejects(inserir(aluno, mat), /row-level security/);
  const up = await como(aluno, c => c.query("update fichas set nome='X' where id=$1", [id]));
  assert.equal(up.rowCount, 0);
  const del = await como(aluno, c => c.query('delete from fichas where id=$1', [id]));
  assert.equal(del.rowCount, 0);
});

test('aluno de outra matrícula não lê as fichas', async () => {
  const { mat } = await cenario();
  await fichaComoAdmin(mat);
  const estranho = await novo('x');
  assert.equal((await listar(estranho, mat)).length, 0);
});

test('aluno com matrícula desativada não lê mais as fichas', async () => {
  const { gestor, aluno, mat } = await cenario();
  await fichaComoAdmin(mat);
  assert.equal((await listar(aluno, mat)).length, 1);
  await como(gestor, c => c.query('select desativar_matricula($1)', [mat]));
  assert.equal((await listar(aluno, mat)).length, 0);
  assert.equal((await listar(gestor, mat)).length, 1);
});

test('academia_id vem da matrícula, mesmo se o cliente mandar outro', async () => {
  const { prof, ac, mat } = await cenario();
  const outra = await cenario('Outra');
  const r = await como(prof, c => c.query(
    'insert into fichas (matricula_id, academia_id, nome) values ($1,$2,$3) returning academia_id',
    [mat, outra.ac, 'Treino A']));
  assert.equal(r.rows[0].academia_id, ac);
});

test('professor não move ficha para matrícula de outra academia', async () => {
  const { prof, mat } = await cenario();
  const outra = await cenario('Outra');
  const f = await inserir(prof, mat);
  await assert.rejects(
    como(prof, c => c.query('update fichas set matricula_id=$2 where id=$1', [f.id, outra.mat])),
    /row-level security/);
});

test('itens que não são array são recusados', async () => {
  const { prof, mat } = await cenario();
  await assert.rejects(inserir(prof, mat, 'Treino A', { a: 1 }), /check constraint/);
  await assert.rejects(inserir(prof, mat, 'Treino A', 'texto'), /check constraint/);
});

test('itens da ficha: objetos com exerciseId texto e números inteiros dentro dos limites', async () => {
  const { prof, gestor, mat } = await cenario();
  const ok = { exerciseId: 'supino', sets: 3, repMin: 8, repMax: 12, rest: 60 };
  // limites aceitos
  const limites = [{ ...ok, sets: 1, repMin: 1, repMax: 1, rest: 0 }, { ...ok, sets: 20, repMin: 100, repMax: 100, rest: 900 }];
  assert.equal((await inserir(prof, mat, 'Limites', limites)).itens.length, 2);
  assert.ok(await inserir(prof, mat, 'Vazia', []));
  const ruins = [
    ['não é objeto', ['supino']],
    ['nulo', [null]],
    ['sem exerciseId', [{ ...ok, exerciseId: undefined }]],
    ['exerciseId número', [{ ...ok, exerciseId: 42 }]],
    ['exerciseId vazio', [{ ...ok, exerciseId: '  ' }]],
    ['exerciseId enorme', [{ ...ok, exerciseId: 'x'.repeat(101) }]],
    ['sets texto', [{ ...ok, sets: '<img src=x onerror=alert(1)>' }]],
    ['sets numérico em texto', [{ ...ok, sets: '3' }]],
    ['sets 0', [{ ...ok, sets: 0 }]],
    ['sets 21', [{ ...ok, sets: 21 }]],
    ['sets fracionário', [{ ...ok, sets: 2.5 }]],
    ['sets enorme', [{ ...ok, sets: 1e9 }]],
    ['sem repMin', [{ ...ok, repMin: undefined }]],
    ['repMin 0', [{ ...ok, repMin: 0 }]],
    ['repMax 101', [{ ...ok, repMax: 101 }]],
    ['repMin > repMax', [{ ...ok, repMin: 12, repMax: 8 }]],
    ['rest negativo', [{ ...ok, rest: -1 }]],
    ['rest 901', [{ ...ok, rest: 901 }]],
    ['rest nulo', [{ ...ok, rest: null }]],
    ['um bom e um ruim', [ok, { ...ok, sets: 50 }]],
  ];
  for (const [caso, itens] of ruins) {
    await assert.rejects(inserir(prof, mat, 'Ruim', itens), /Ficha inválida\./, caso);
  }
  // o update passa pela mesma validação
  const f = await inserir(gestor, mat, 'Boa', [ok]);
  await assert.rejects(
    como(gestor, c => c.query('update fichas set itens=$2 where id=$1', [f.id, JSON.stringify([{ ...ok, rest: 5000 }])])),
    /Ficha inválida\./);
  const up = await como(gestor, c => c.query('update fichas set itens=$2 where id=$1 returning itens', [f.id, JSON.stringify([{ ...ok, sets: 5 }])]));
  assert.equal(up.rows[0].itens[0].sets, 5);
});
