import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarUsuario, como, comoAdmin, tornarAdmin, pool } from './helpers.mjs';

let n = 0;
const emails = new Map();
async function novo(p, nome) {
  const e = `${p}${Date.now()}${n++}${Math.random().toString(36).slice(2, 8)}@teste.com`;
  const id = await criarUsuario(e, nome);
  emails.set(id, e);
  return id;
}
const emailDe = (id) => emails.get(id);

after(() => pool.end());

// Cria academia com gestor, recepção e professor.
async function cenario(nome = 'Força Total') {
  const admin = await novo('a');
  await tornarAdmin(admin);
  const gestor = await novo('g', 'Gestor'), recep = await novo('r', 'Recepção'), prof = await novo('p', 'Prof Paulo');
  const ac = (await como(admin, c => c.query('select criar_academia($1,$2) id', [nome, emailDe(gestor)]))).rows[0].id;
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(recep), 'recepcao']));
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(prof), 'professor']));
  return { admin, gestor, recep, prof, ac };
}
const criar = (u, ac, nome, prof = null, tel = '11999999999') =>
  como(u, c => c.query('select * from criar_matricula($1,$2,$3,$4)', [ac, nome, tel, prof])).then(r => r.rows[0]);

test('recepção cria matrícula e recebe código de 8 caracteres', async () => {
  const { recep, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana');
  assert.match(m.convite_codigo, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.ok(m.matricula_id);
});

test('professor não cria matrícula', async () => {
  const { prof, ac } = await cenario();
  await assert.rejects(criar(prof, ac, 'Ana'), /Apenas gestor ou recepção/);
});

test('professor informado precisa ser professor da academia', async () => {
  const { recep, gestor, ac } = await cenario();
  await assert.rejects(criar(recep, ac, 'Ana', recep), /Professor inválido/);
  await assert.rejects(criar(recep, ac, 'Ana', await novo('x')), /Professor inválido/);
  const outra = await cenario('Outra');
  await assert.rejects(criar(recep, ac, 'Ana', outra.prof), /Professor inválido/);
  assert.ok(gestor);
});

test('nome vazio dá erro em português', async () => {
  const { recep, ac } = await cenario();
  await assert.rejects(criar(recep, ac, '  '), /Informe o nome do aluno/);
});

test('aluno aceita convite: matrícula ligada e inicio = agora', async () => {
  const { recep, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana');
  const aluno = await novo('al');
  const r = await como(aluno, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  assert.deepEqual(r.rows, [{ academia_nome: 'Força Total' }]);
  const mm = await como(aluno, c => c.query('select * from minha_matricula()')).then(r => r.rows);
  assert.equal(mm.length, 1);
  assert.equal(mm[0].academia_nome, 'Força Total');
  assert.equal(mm[0].ativa, true);
  const row = await comoAdmin(c => c.query(
    "select aluno_id, abs(extract(epoch from now() - inicio)) < 60 as recente from matriculas where id=$1", [m.matricula_id]));
  assert.equal(row.rows[0].aluno_id, aluno);
  assert.equal(row.rows[0].recente, true);
});

test('convite já usado ou de matrícula inativa é recusado', async () => {
  const { recep, gestor, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana');
  const a1 = await novo('al'), a2 = await novo('al');
  await como(a1, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  await assert.rejects(como(a2, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo])),
    /Convite inválido ou já usado/);
  const m2 = await criar(recep, ac, 'Bia');
  await como(gestor, c => c.query('select desativar_matricula($1)', [m2.matricula_id]));
  await assert.rejects(como(a2, c => c.query('select * from aceitar_convite($1)', [m2.convite_codigo])),
    /Convite inválido ou já usado/);
  await assert.rejects(como(a2, c => c.query('select * from aceitar_convite($1)', ['ZZZZZZZZ'])),
    /Convite inválido ou já usado/);
  await assert.rejects(como(a2, c => c.query('select * from aceitar_convite($1)', [null])),
    /Convite inválido ou já usado/);
});

test('código aceita minúsculas e espaços em volta', async () => {
  const { recep, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana');
  const aluno = await novo('al');
  const r = await como(aluno, c => c.query('select * from aceitar_convite($1)', [` ${m.convite_codigo.toLowerCase()} `]));
  assert.equal(r.rows[0].academia_nome, 'Força Total');
});

test('aluno com matrícula ativa não aceita outro convite', async () => {
  const { recep, ac } = await cenario();
  const m1 = await criar(recep, ac, 'Ana'), m2 = await criar(recep, ac, 'Ana de novo');
  const aluno = await novo('al');
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m1.convite_codigo]));
  await assert.rejects(como(aluno, c => c.query('select * from aceitar_convite($1)', [m2.convite_codigo])),
    /Você já está matriculado em outra academia/);
});

test('professor vê só alunos dele; recepção vê todos', async () => {
  const { recep, prof, ac } = await cenario();
  await criar(recep, ac, 'A1', prof);
  await criar(recep, ac, 'A2', prof);
  await criar(recep, ac, 'A3', null);
  const lp = await como(prof, c => c.query('select * from listar_alunos($1)', [ac])).then(r => r.rows);
  const lr = await como(recep, c => c.query('select * from listar_alunos($1)', [ac])).then(r => r.rows);
  assert.equal(lp.length, 2);
  assert.equal(lr.length, 3);
  assert.equal(lp[0].professor_nome, 'Prof Paulo');
  assert.equal(lp[0].aluno_vinculado, false);
  assert.equal(lp[0].ultima_presenca, null);
  assert.match(lp[0].convite_codigo, /^[A-HJ-KM-NP-Z2-9]{8}$/);
});

test('academia B não vê matrículas de A', async () => {
  const a = await cenario('A'), b = await cenario('B');
  await criar(a.recep, a.ac, 'Ana');
  const r = await como(b.gestor, c => c.query('select * from listar_alunos($1)', [a.ac])).then(r => r.rows);
  assert.equal(r.length, 0);
  const d = await como(b.gestor, c => c.query('select * from matriculas')).then(r => r.rows);
  assert.equal(d.length, 0);
});

test('desativar: ativa=false, fim preenchido; aluno ainda vê a matrícula inativa', async () => {
  const { recep, gestor, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana');
  const aluno = await novo('al');
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  await como(recep, c => c.query('select desativar_matricula($1)', [m.matricula_id]));
  const row = await comoAdmin(c => c.query('select ativa, fim from matriculas where id=$1', [m.matricula_id]));
  assert.equal(row.rows[0].ativa, false);
  assert.ok(row.rows[0].fim);
  const mm = await como(aluno, c => c.query('select * from minha_matricula()')).then(r => r.rows);
  assert.deepEqual(mm.map(r => [r.id, r.ativa]), [[m.matricula_id, false]]);
  // pode aceitar novo convite depois
  const m2 = await criar(gestor, ac, 'Ana 2');
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m2.convite_codigo]));
  const mm2 = await como(aluno, c => c.query('select * from minha_matricula()')).then(r => r.rows);
  assert.deepEqual(mm2.map(r => [r.id, r.ativa]), [[m2.matricula_id, true]]);
});

test('desativar: professor e outra academia são recusados', async () => {
  const a = await cenario('A'), b = await cenario('B');
  const m = await criar(a.recep, a.ac, 'Ana', a.prof);
  await assert.rejects(como(a.prof, c => c.query('select desativar_matricula($1)', [m.matricula_id])), /Apenas gestor ou recepção/);
  await assert.rejects(como(b.gestor, c => c.query('select desativar_matricula($1)', [m.matricula_id])), /Apenas gestor ou recepção/);
  await assert.rejects(como(a.gestor, c => c.query('select desativar_matricula($1)', ['00000000-0000-0000-0000-000000000000'])), /Matrícula não encontrada/);
});

test('minha_matricula sem matrícula devolve nenhuma linha', async () => {
  const u = await novo('u');
  const r = await como(u, c => c.query('select * from minha_matricula()')).then(r => r.rows);
  assert.equal(r.length, 0);
});

test('aluno vê o nome da academia em que está matriculado', async () => {
  const { recep, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana');
  const aluno = await novo('al');
  assert.equal((await como(aluno, c => c.query('select nome from academias'))).rows.length, 0);
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  const r = await como(aluno, c => c.query('select nome from academias')).then(r => r.rows);
  assert.deepEqual(r.map(x => x.nome), ['Força Total']);
});

test('equipe vê perfis de colegas e alunos; aluno não vê perfis de ninguém', async () => {
  const a = await cenario('A'), b = await cenario('B');
  const m = await criar(a.recep, a.ac, 'Ana');
  const aluno = await novo('al', 'Aluna Ana');
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  const ids = async (u) => (await como(u, c => c.query('select user_id from perfis'))).rows.map(r => r.user_id).sort();
  assert.deepEqual(await ids(a.prof), [a.gestor, a.recep, a.prof, aluno].sort());
  assert.deepEqual(await ids(b.gestor), [b.gestor, b.recep, b.prof].sort());
  assert.deepEqual(await ids(aluno), [aluno]);
});

test('escrita direta em matriculas é negada e anon não executa RPCs', async () => {
  const { recep, ac } = await cenario();
  await assert.rejects(como(recep, c => c.query("insert into matriculas (academia_id, nome) values ($1,'x')", [ac])),
    /permission denied|row-level security/);
  // sem política de update, a RLS filtra tudo: nenhuma linha é alterada
  const up = await como(recep, c => c.query('update matriculas set ativa=false'));
  assert.equal(up.rowCount, 0);
  const del = await como(recep, c => c.query('delete from matriculas'));
  assert.equal(del.rowCount, 0);
  const cl = await pool.connect();
  try {
    await cl.query('begin');
    await cl.query('set local role anon');
    await assert.rejects(cl.query("select aceitar_convite('AAAAAAAA')"), /permission denied for function/);
  } finally { await cl.query('rollback'); cl.release(); }
});

test('gerar_codigo usa só o alfabeto do contrato', async () => {
  const r = await pool.query('select gerar_codigo() c from generate_series(1,200)');
  for (const { c } of r.rows) assert.match(c, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.ok(new Set(r.rows.map(x => x.c)).size > 190);
});

test('professor removido da equipe perde acesso às matrículas', async () => {
  const { recep, gestor, prof, ac } = await cenario();
  const m = await criar(recep, ac, 'Ana', prof);
  const sel = () => como(prof, c => c.query('select id from matriculas')).then(r => r.rows);
  const lst = () => como(prof, c => c.query('select * from listar_alunos($1)', [ac])).then(r => r.rows);
  assert.equal((await sel()).length, 1);
  assert.equal((await lst()).length, 1);
  await como(gestor, c => c.query('select remover_membro($1,$2,$3)', [ac, prof, 'professor']));
  assert.equal((await sel()).length, 0);
  assert.equal((await lst()).length, 0);
  const v = await como(prof, c => c.query('select ve_matricula($1) v', [m.matricula_id]));
  assert.equal(v.rows[0].v, false);
});
