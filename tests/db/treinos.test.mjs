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

async function cenario(nome = 'Força Total') {
  const admin = await novo('a');
  await tornarAdmin(admin);
  const gestor = await novo('g', 'Gestor'), recep = await novo('r', 'Recepção'), prof = await novo('p', 'Prof Paulo');
  const ac = (await como(admin, c => c.query('select criar_academia($1,$2) id', [nome, emailDe(gestor)]))).rows[0].id;
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(recep), 'recepcao']));
  await como(gestor, c => c.query('select adicionar_membro($1,$2,$3)', [ac, emailDe(prof), 'professor']));
  return { admin, gestor, recep, prof, ac };
}

// Aluno matriculado e vinculado.
async function alunoEm(cen, nome = 'Ana', professor = null) {
  const m = (await como(cen.recep, c => c.query('select * from criar_matricula($1,$2,$3,$4)',
    [cen.ac, nome, null, professor]))).rows[0];
  const aluno = await novo('al');
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m.convite_codigo]));
  // inicio no passado (hora do banco): os testes não dependem do relógio do JS.
  await comoAdmin(c => c.query("update matriculas set inicio = now() - interval '10 days' where id = $1", [m.matricula_id]));
  return { aluno, matricula: m.matricula_id };
}

const SQL = `insert into treinos (aluno_id, id, iniciado_em, terminado_em, dados)
  values ($1, $2, $3, $3, '{}') on conflict (aluno_id, id) do nothing`;
const enviar = (aluno, id, iniciado, aluno_id = aluno) =>
  como(aluno, c => c.query(SQL, [aluno_id, id, iniciado]));
const agora = () => new Date().toISOString();
const treinoDe = (aluno, id) =>
  como(aluno, c => c.query('select * from treinos where id = $1', [id])).then(r => r.rows[0]);

// Move o aluno para outra academia: encerra a matrícula atual (ontem) e aceita novo convite (inicio 12h atrás).
async function trocarPara(aluno, matriculaAntiga, cen2) {
  await comoAdmin(c => c.query(
    "update matriculas set ativa = false, fim = now() - interval '1 day', inicio = now() - interval '60 days' where id = $1",
    [matriculaAntiga]));
  const m2 = (await como(cen2.recep, c => c.query('select * from criar_matricula($1,$2,$3,$4)', [cen2.ac, 'Ana', null, null]))).rows[0];
  await como(aluno, c => c.query('select * from aceitar_convite($1)', [m2.convite_codigo]));
  await comoAdmin(c => c.query("update matriculas set inicio = now() - interval '12 hours' where id = $1", [m2.matricula_id]));
  return m2.matricula_id;
}

test('treino recebe academia_id da matrícula vigente no início', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await enviar(aluno, 't1', agora());
  assert.equal((await treinoDe(aluno, 't1')).academia_id, cen.ac);
});

test('treino iniciado antes da desativação e enviado depois é aceito com a academia antiga', async () => {
  const cen = await cenario();
  const { aluno, matricula } = await alunoEm(cen);
  const iniciado = (await comoAdmin(c => c.query("select (now() - interval '1 hour') t"))).rows[0].t.toISOString();
  await como(cen.recep, c => c.query('select desativar_matricula($1)', [matricula]));
  await enviar(aluno, 't1', iniciado);
  assert.equal((await treinoDe(aluno, 't1')).academia_id, cen.ac);
  const p = await como(aluno, c => c.query('select academia_id from presencas'));
  assert.deepEqual(p.rows, [{ academia_id: cen.ac }]);
});

test('relógio do celular atrasado: treino até 24h antes do início da matrícula recebe a academia e a presença', async () => {
  const cen = await cenario();
  const { aluno, matricula } = await alunoEm(cen);
  await comoAdmin(c => c.query("update matriculas set inicio = now() where id = $1", [matricula]));
  const antes = (await comoAdmin(c => c.query("select (now() - interval '5 minutes') t"))).rows[0].t.toISOString();
  await enviar(aluno, 't1', antes);
  assert.equal((await treinoDe(aluno, 't1')).academia_id, cen.ac);
  assert.equal((await como(aluno, c => c.query('select 1 from presencas'))).rowCount, 1);
});

test('treino 2 dias antes do início da matrícula fica sem academia', async () => {
  const cen = await cenario();
  const { aluno, matricula } = await alunoEm(cen);
  await comoAdmin(c => c.query("update matriculas set inicio = now() where id = $1", [matricula]));
  const antes = (await comoAdmin(c => c.query("select (now() - interval '2 days') t"))).rows[0].t.toISOString();
  await enviar(aluno, 't1', antes);
  assert.equal((await treinoDe(aluno, 't1')).academia_id, null);
  assert.equal((await como(aluno, c => c.query('select 1 from presencas'))).rowCount, 0);
});

test('data do treino mais de 1 dia no futuro é rejeitada', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  const futuro = new Date(Date.now() + 2 * 86400000).toISOString();
  await assert.rejects(enviar(aluno, 't1', futuro), /Data do treino inválida\./);
});

test('treino sem matrícula vigente é guardado com academia_id null e não gera presença', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await enviar(aluno, 't1', '2000-01-01T12:00:00Z');
  const sem = await novo('sem');
  await enviar(sem, 't2', agora());
  assert.equal((await treinoDe(aluno, 't1')).academia_id, null);
  assert.equal((await treinoDe(sem, 't2')).academia_id, null);
  const p = await comoAdmin(c => c.query('select 1 from presencas where aluno_id = any($1)', [[aluno, sem]]));
  assert.equal(p.rowCount, 0);
});

test('treino iniciado depois do fim da matrícula não recebe a academia', async () => {
  const cen = await cenario();
  const { aluno, matricula } = await alunoEm(cen);
  await comoAdmin(c => c.query("update matriculas set fim = now() - interval '1 day', ativa = false where id = $1", [matricula]));
  await enviar(aluno, 't1', agora());
  assert.equal((await treinoDe(aluno, 't1')).academia_id, null);
});

test('com várias matrículas vale a de início mais recente que cobre o treino', async () => {
  const cen1 = await cenario('A1'), cen2 = await cenario('A2');
  const { aluno, matricula } = await alunoEm(cen1);
  await trocarPara(aluno, matricula, cen2);
  await enviar(aluno, 'novo', agora());
  await enviar(aluno, 'velho', new Date(Date.now() - 30 * 86400000).toISOString());
  assert.equal((await treinoDe(aluno, 'novo')).academia_id, cen2.ac);
  assert.equal((await treinoDe(aluno, 'velho')).academia_id, cen1.ac);
});

test('o mesmo treino enviado duas vezes não duplica e não dá erro', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await enviar(aluno, 't1', agora());
  await enviar(aluno, 't1', agora());
  const r = await como(aluno, c => c.query('select count(*)::int n from treinos where id = $1', ['t1']));
  assert.equal(r.rows[0].n, 1);
});

test('aluno_id é sempre o do usuário logado', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  const outro = await novo('o');
  await enviar(aluno, 't1', agora(), outro);
  const r = await comoAdmin(c => c.query('select aluno_id from treinos where id = $1 and aluno_id = any($2)', ['t1', [aluno, outro]]));
  assert.deepEqual(r.rows, [{ aluno_id: aluno }]);
});

test('aluno não consegue informar academia_id', async () => {
  const cen = await cenario();
  const outra = await cenario('Outra');
  const { aluno } = await alunoEm(cen);
  await como(aluno, c => c.query(
    "insert into treinos (id, academia_id, iniciado_em, dados) values ('t1', $1, now(), '{}')", [outra.ac]));
  assert.equal((await treinoDe(aluno, 't1')).academia_id, cen.ac);
});

test('presença do dia criada pelo treino; segundo treino no mesmo dia não duplica', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await enviar(aluno, 't1', agora());
  await enviar(aluno, 't2', agora());
  const r = await como(aluno, c => c.query('select * from presencas'));
  assert.equal(r.rowCount, 1);
  assert.equal(r.rows[0].origem, 'treino');
  assert.equal(r.rows[0].academia_id, cen.ac);
});

test('dia da presença usa America/Sao_Paulo', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await comoAdmin(c => c.query("update matriculas set inicio = '2020-01-01' where aluno_id = $1", [aluno]));
  await enviar(aluno, 't1', '2026-01-01T01:30:00Z');
  const r = await como(aluno, c => c.query("select to_char(dia, 'YYYY-MM-DD') dia from presencas"));
  assert.deepEqual(r.rows, [{ dia: '2025-12-31' }]);
});

test('aluno não insere presença diretamente', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await assert.rejects(como(aluno, c => c.query(
    "insert into presencas (aluno_id, academia_id, dia, origem) values ($1, $2, current_date, 'qr')", [aluno, cen.ac])),
    /row-level security/);
});

test('equipe da academia vê treinos e presenças; outra academia não vê', async () => {
  const cen = await cenario();
  const outra = await cenario('Outra');
  const { aluno } = await alunoEm(cen);
  await enviar(aluno, 't1', agora());
  for (const u of [cen.gestor, cen.recep]) {
    const t = await como(u, c => c.query('select id from treinos'));
    assert.deepEqual(t.rows, [{ id: 't1' }]);
    assert.equal((await como(u, c => c.query('select 1 from presencas'))).rowCount, 1);
  }
  for (const u of [outra.gestor, outra.recep, outra.prof]) {
    assert.equal((await como(u, c => c.query('select 1 from treinos'))).rowCount, 0);
    assert.equal((await como(u, c => c.query('select 1 from presencas'))).rowCount, 0);
  }
});

test('professor vê só treinos de seus alunos, e deixa de ver ao ser removido da equipe', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen, 'Ana', cen.prof);
  const { aluno: outroAluno } = await alunoEm(cen, 'Beto');
  await enviar(aluno, 't1', agora());
  await enviar(outroAluno, 't2', agora());
  const t = await como(cen.prof, c => c.query('select id from treinos'));
  assert.deepEqual(t.rows, [{ id: 't1' }]);
  assert.equal((await como(cen.prof, c => c.query('select 1 from presencas'))).rowCount, 1);

  await como(cen.gestor, c => c.query('select remover_membro($1,$2,$3)', [cen.ac, cen.prof, 'professor']));
  assert.equal((await como(cen.prof, c => c.query('select 1 from treinos'))).rowCount, 0);
  assert.equal((await como(cen.prof, c => c.query('select 1 from presencas'))).rowCount, 0);
});

test('aluno vê todos os próprios treinos, de todas as academias, e não os de outros', async () => {
  const cen1 = await cenario('A1'), cen2 = await cenario('A2');
  const { aluno, matricula } = await alunoEm(cen1);
  const { aluno: outro } = await alunoEm(cen1, 'Beto');
  await enviar(aluno, 'a', new Date(Date.now() - 5 * 86400000).toISOString());
  await trocarPara(aluno, matricula, cen2);
  await enviar(aluno, 'b', agora());
  await enviar(aluno, 'c', '2000-01-01T00:00:00Z'); // academia_id null
  await enviar(outro, 'd', agora());
  const r = await como(aluno, c => c.query('select id from treinos order by id'));
  assert.deepEqual(r.rows.map(x => x.id), ['a', 'b', 'c']);
});

test('aluno não atualiza nem apaga treinos', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen);
  await enviar(aluno, 't1', agora());
  const u = await como(aluno, c => c.query("update treinos set dados = '{\"x\":1}'"));
  assert.equal(u.rowCount, 0);
  const d = await como(aluno, c => c.query('delete from treinos'));
  assert.equal(d.rowCount, 0);
});

test('listar_alunos traz ultima_presenca', async () => {
  const cen = await cenario();
  const { aluno } = await alunoEm(cen, 'Ana');
  await alunoEm(cen, 'Zeca');
  await comoAdmin(c => c.query("update matriculas set inicio = '2020-01-01' where aluno_id = $1", [aluno]));
  await enviar(aluno, 't1', '2025-11-20T15:00:00Z');
  await enviar(aluno, 't2', '2025-11-25T15:00:00Z');
  const r = await como(cen.recep, c => c.query(
    "select nome, to_char(ultima_presenca, 'YYYY-MM-DD') up from listar_alunos($1)", [cen.ac]));
  assert.deepEqual(r.rows, [{ nome: 'Ana', up: '2025-11-25' }, { nome: 'Zeca', up: null }]);
});

test('aluno em duas academias: cada gestor vê só o treino carimbado com a sua', async () => {
  const cenA = await cenario('A'), cenB = await cenario('B');
  const { aluno, matricula } = await alunoEm(cenA);
  await enviar(aluno, 'tA', new Date(Date.now() - 5 * 86400000).toISOString());
  await trocarPara(aluno, matricula, cenB);
  await enviar(aluno, 'tB', agora());
  const ids = async (u) => (await como(u, c => c.query('select id from treinos order by id'))).rows.map(r => r.id);
  assert.deepEqual(await ids(cenA.gestor), ['tA']);
  assert.deepEqual(await ids(cenB.gestor), ['tB']);
  assert.equal((await treinoDe(aluno, 'tA')).academia_id, cenA.ac);
  assert.equal((await treinoDe(aluno, 'tB')).academia_id, cenB.ac);
});
