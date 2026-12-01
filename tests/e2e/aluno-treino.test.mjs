import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciar } from './harness.mjs';

let h;
before(async () => { h = await iniciar(); });
after(async () => { await h.fechar(); });

const A = '11111111-1111-4111-8111-111111111111';
const ACADEMIA = '44444444-4444-4444-8444-444444444444';
const usuario = { id: A, email: 'ana@exemplo.com', senha: 'senha-forte-1', nome: 'Ana', confirmado: true };
const academia = { id: ACADEMIA, nome: 'Força Total', criadaEm: '2026-01-01T00:00:00Z' };
const mat = (extra = {}) => ({ id: 'm1', academiaId: ACADEMIA, nome: 'Ana', telefone: null, professorId: null, alunoId: A, ativa: true, conviteCodigo: 'ABCD2345', criadaEm: 1, inicio: 1, fim: null, ...extra });
const ficha = { id: 'f1', matriculaId: 'm1', nome: 'Treino A', foco: 'Peito', ordem: 1, itens: [{ exerciseId: 'supino-reto', sets: 3, repMin: 8, repMax: 12, rest: 90 }] };
const base = (extra = {}) => ({ users: [usuario], sessao: A, academias: [academia], matriculas: [mat()], fichas: [ficha], ...extra });
const local = (extra = {}) => ({ onboarded: true, ownerId: A, ...extra });
const treino = (id, t) => ({ id, routineId: 'f1', name: 'Treino A', focus: 'Peito', startedAt: t, endedAt: t + 3600000, notes: '', exercises: [{ exerciseId: 'supino-reto', sets: [{ w: 60, r: 10, done: true }] }] });

/* Faz um treino completo direto pelo app: inicia, marca todas as séries e conclui. */
async function treinar(page) {
  await page.evaluate(async () => {
    window.FF.Session.start('f1');
    const a = window.FF.S.d.active;
    a.exercises.forEach(e => e.sets.forEach(s => { s.w = 60; s.r = 10; s.done = true; }));
    await window.FF.Session.finish();
  });
}

test('matriculado vê as fichas da academia, sem botões de criar/editar/excluir', async () => {
  const { page, context, erros } = await h.abrir({ estado: base(), armazenamento: { 'freakyfit.v1': local() }, url: '/#/treinar' });
  try {
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    assert.match(await page.locator('.page-head').innerText(), /força total/i);
    assert.equal(await page.locator('[data-act=rt-new], [data-act=rt-edit], [data-act=rt-del]').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Treino livre' }).count(), 1);
    assert.equal(await page.locator('[data-hold]').count(), 1);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('concluir o onboarding mantém as fichas da academia (não troca por fichas padrão)', async () => {
  // aluno que entrou e ainda não fez o onboarding: as fichas chegam enquanto ele preenche
  const { page, context, erros } = await h.abrir({ estado: base(), armazenamento: { 'freakyfit.v1': { onboarded: false, ownerId: A } }, url: '/#/treinar' });
  try {
    await page.waitForSelector('.onboard');
    await page.waitForFunction(() => window.FF.S.d.routines.some(r => r.id === 'f1'));
    for (let i = 0; i < 3 && await page.locator('.onboard').count(); i++) {
      const f = page.locator('.onboard form[data-form=onb]');
      if (await f.locator('input[name=name]').count()) await f.locator('input[name=name]').fill('Ana');
      if (await f.locator('input[name=weight]').count()) await f.locator('input[name=weight]').fill('80');
      if (await f.locator('input[name=target]').count()) await f.locator('input[name=target]').fill('75');
      await f.locator('button:not([type=button])').click();
    }
    await page.waitForSelector('.onboard', { state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.FF.S.d.routines.map(r => r.id)), ['f1']);
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    assert.equal(await page.locator('.routine-card').count(), 1);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('sem ficha: "Sua ficha está sendo preparada" e treino livre disponível', async () => {
  const { page, context } = await h.abrir({ estado: base({ fichas: [] }), armazenamento: { 'freakyfit.v1': local() }, url: '/#/treinar' });
  try {
    await page.getByText('Sua ficha está sendo preparada').first().waitFor();
    await page.getByRole('button', { name: 'Treino livre' }).click();
    await page.waitForSelector('.session');
    assert.equal(await page.evaluate(() => window.FF.S.d.active.name), 'Treino livre');
  } finally { await context.close(); }
});

test('treino concluído é enviado e vira presença no fake', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), armazenamento: { 'freakyfit.v1': local() }, url: '/#/treinar' });
  try {
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    await treinar(page);
    await page.waitForFunction(() => window.FF.S.d.enviados.length === 1);
    const e = await fake.estado();
    assert.equal(e.treinos.length, 1);
    assert.equal(e.treinos[0].academiaId, ACADEMIA);
    assert.equal(e.presencas.length, 1);
  } finally { await context.close(); }
});

test('treino terminado offline é enviado ao reabrir online', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), armazenamento: { 'freakyfit.v1': local() }, url: '/#/treinar' });
  try {
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    await fake.ajustar({ offline: true });
    await treinar(page);
    const id = await page.evaluate(() => window.FF.S.d.sessions[0].id);
    assert.deepEqual(await page.evaluate(() => window.FF.S.d.enviados), []);
    assert.equal((await fake.estado()).treinos.length, 0);
    await fake.ajustar({ offline: false });
    await page.reload();
    await page.waitForFunction(i => window.FF.S.d.enviados.includes(i), id);
    assert.equal((await fake.estado()).treinos.length, 1);
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 1);
  } finally { await context.close(); }
});

test('matrícula desativada: histórico visível, não consegue iniciar treino, botão "Tenho um convite"', async () => {
  const estado = base({ matriculas: [mat({ ativa: false, fim: 2 })] });
  const arm = local({ sessions: [treino('s1', 1e12)], enviados: ['s1'], matricula: { id: 'm1', academiaId: ACADEMIA, academiaNome: 'Força Total', ativa: true }, routines: [{ id: 'f1', name: 'Treino A', focus: 'Peito', items: ficha.itens }] });
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': arm }, url: '/#/treinar' });
  try {
    await page.getByText('Você não está matriculado em nenhuma academia').first().waitFor();
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    assert.equal(await page.locator('[data-hold]').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Treino livre' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Tenho um convite' }).count(), 1);
    await page.evaluate(() => window.FF.Session.start('f1'));
    await page.getByText('Você precisa estar matriculado numa academia para treinar.').waitFor();
    assert.equal(await page.evaluate(() => window.FF.S.d.active), null);
    await page.goto('/#/historico');
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 1);
  } finally { await context.close(); }
});

test('"Tenho um convite" aceita código e libera o treino', async () => {
  const estado = base({ matriculas: [mat({ alunoId: null })] });
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local() }, url: '/#/treinar' });
  try {
    await page.getByRole('button', { name: 'Tenho um convite' }).first().click();
    await page.fill('input[name=codigo]', 'zzzz2222');
    await page.locator('form[data-form=mat-convite] button').click();
    await page.getByText('Convite inválido ou já usado').waitFor();
    await page.fill('input[name=codigo]', 'abcd2345');
    await page.locator('form[data-form=mat-convite] button').click();
    await page.getByText('Bem-vindo à Força Total!').waitFor();
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    assert.equal(await page.locator('[data-hold]').count(), 1);
    assert.equal((await fake.estado()).matriculas[0].alunoId, A);
    assert.equal(await page.evaluate(() => window.FF.Matricula.podeTreinar()), true);
  } finally { await context.close(); }
});

test('celular novo: histórico do servidor aparece no Histórico', async () => {
  // Histórico mostra só o mês corrente: início de hoje + 1 s cai sempre no mês atual e no passado.
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0); const t = hoje.getTime() + 1000;
  const estado = base({ treinos: [{ id: 'r1', alunoId: A, academiaId: ACADEMIA, matriculaId: 'm1', sessao: treino('r1', t) }] });
  const { page, context } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local() }, url: '/#/historico' });
  try {
    await page.waitForFunction(() => window.FF.S.d.sessions.length === 1);
    assert.deepEqual(await page.evaluate(() => window.FF.S.d.enviados), ['r1']);
    await page.getByText('Treino A').first().waitFor();
  } finally { await context.close(); }
});

test('sem rede ao abrir: mantém matrícula e fichas do cache e não lança erro', async () => {
  const arm = local({ matricula: { id: 'm1', academiaId: ACADEMIA, academiaNome: 'Força Total', ativa: true }, routines: [{ id: 'f1', name: 'Treino A', focus: 'Peito', items: ficha.itens }] });
  const { page, context, erros } = await h.abrir({ estado: base({ offline: true }), armazenamento: { 'freakyfit.v1': arm }, url: '/#/treinar' });
  try {
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    assert.equal(await page.locator('[data-hold]').count(), 1);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('sessão ilegível ao abrir: entra offline com os dados do dono, sem cair no login', async () => {
  const arm = local({ ownerEmail: 'ana@exemplo.com', matricula: { id: 'm1', academiaId: ACADEMIA, academiaNome: 'Força Total', ativa: true }, routines: [{ id: 'f1', name: 'Treino A', focus: 'Peito', items: ficha.itens }], sessions: [treino('loc', Date.now() - 86400000)] });
  const { page, context, erros } = await h.abrir({ estado: base({ offline: true, sessaoQuebrada: true }), armazenamento: { 'freakyfit.v1': arm }, url: '/#/treinar' });
  try {
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    assert.equal(await page.locator('input[name=email]').count(), 0, 'não mostra o login');
    assert.equal(await page.locator('[data-hold]').count(), 1, 'pode treinar');
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 1);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('treino local não enviado sobrevive ao atualizar e continua pendente até o envio', async () => {
  const d = 86400000, t = Date.now() - 3 * d;
  const estado = base({ offline: true, treinos: [{ id: 'r1', alunoId: A, academiaId: ACADEMIA, matriculaId: 'm1', sessao: treino('r1', t) }] });
  const arm = local({ sessions: [treino('loc', t + d)], enviados: [] });
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': arm }, url: '/#/treinar' });
  try {
    await page.getByText('Sua ficha está sendo preparada').or(page.getByText('Você não está matriculado')).first().waitFor();
    await fake.ajustar({ offline: false });
    // atualizar sem enviar: usa só a mescla
    await page.evaluate(() => window.FF.Matricula.atualizar());
    const r = await page.evaluate(() => ({ ids: window.FF.S.d.sessions.map(s => s.id), env: window.FF.S.d.enviados, pend: window.FF.Sync.pendentes(window.FF.S.d.sessions, window.FF.S.d.enviados, window.FF.S.d.recusados).map(s => s.id) }));
    assert.ok(r.ids.includes('loc') && r.ids.includes('r1'));
    assert.ok(r.env.includes('r1'));
    assert.ok(r.pend.includes('loc'), 'ainda pendente antes do envio');
    await page.evaluate(() => window.FF.Sync.enviar());
    await page.waitForFunction(() => window.FF.S.d.enviados.includes('loc'));
    assert.equal((await fake.estado()).treinos.some(x => x.id === 'loc'), true);
  } finally { await context.close(); }
});

test('matrícula que desativa com treino em andamento: retomar e concluir continua funcionando', async () => {
  const arm = local({ matricula: { id: 'm1', academiaId: ACADEMIA, academiaNome: 'Força Total', ativa: true }, routines: [{ id: 'f1', name: 'Treino A', focus: 'Peito', items: ficha.itens }] });
  const { page, context, fake } = await h.abrir({ estado: base(), armazenamento: { 'freakyfit.v1': arm }, url: '/#/treinar' });
  try {
    await page.getByRole('heading', { name: 'Treino A' }).waitFor();
    await page.evaluate(() => window.FF.Session.start('f1'));
    await fake.ajustar({ offline: true });
    await page.evaluate(() => { window.FF.S.d.matricula.ativa = false; window.FF.Session.minimize(); });
    await page.waitForSelector('.resume-pill');
    await page.evaluate(async () => {
      window.FF.Session.start('f1'); // reabre o treino em andamento, não bloqueia
      window.FF.S.d.active.exercises.forEach(e => e.sets.forEach(s => { s.w = 60; s.r = 10; s.done = true; }));
      await window.FF.Session.finish();
    });
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.length), 1);
    assert.equal(await page.evaluate(() => window.FF.S.d.active), null);
  } finally { await context.close(); }
});

test('início para matrícula inativa explica em vez de só "Ver fichas"', async () => {
  const arm = local({ matricula: { id: 'm1', academiaId: ACADEMIA, academiaNome: 'Força Total', ativa: false }, routines: [{ id: 'f1', name: 'Treino A', focus: 'Peito', items: ficha.itens }] });
  const { page, context } = await h.abrir({ estado: base({ matriculas: [mat({ ativa: false })], offline: true }), armazenamento: { 'freakyfit.v1': arm }, url: '/' });
  try {
    await page.getByText('Você não está matriculado em nenhuma academia').first().waitFor();
  } finally { await context.close(); }
});

test('modo de exemplo: sem entrada no onboarding, nada é enviado e "Começar do zero" não traz demo do servidor', async () => {
  const d = 86400000, t = Date.now() - 2 * d;
  // aparelho que entrou no modo de exemplo numa versão antiga (e chegou a enviar demo-9-9)
  const estado = base({ treinos: [
    { id: 'demo-9-9', alunoId: A, academiaId: ACADEMIA, matriculaId: 'm1', sessao: treino('demo-9-9', t - d) },
    { id: 'r1', alunoId: A, academiaId: ACADEMIA, matriculaId: 'm1', sessao: treino('r1', t - 2 * d) },
  ] });
  const arm = local({ demo: true, sessions: [treino('demo-0-1', t), treino('demo-0-2', t + 3600000)], enviados: [] });
  const { page, context, fake, erros } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': arm }, url: '/' });
  try {
    await page.getByRole('button', { name: 'Começar com os meus dados' }).first().waitFor();
    await page.evaluate(async () => { await window.FF.Matricula.atualizar(); await window.FF.Sync.enviar(); });
    assert.deepEqual((await fake.estado()).treinos.map(x => x.id).sort(), ['demo-9-9', 'r1'], 'nenhum demo enviado');
    assert.equal(await page.evaluate(() => window.FF.S.d.sessions.some(s => s.id === 'demo-9-9')), false, 'demo do servidor não volta');
    await page.getByRole('button', { name: 'Começar com os meus dados' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Começar do zero' }).click();
    await page.waitForSelector('.onboard');
    assert.equal(await page.getByRole('button', { name: /dados de exemplo/ }).count(), 0, 'onboarding sem modo de exemplo');
    await page.evaluate(() => window.FF.Matricula.atualizar());
    assert.deepEqual(await page.evaluate(() => window.FF.S.d.sessions.map(s => s.id)), ['r1']);
    assert.equal(await page.evaluate(() => window.FF.S.d.demo), false);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('ficha maliciosa vinda do servidor não roda script e é higienizada no app do aluno', async () => {
  const xss = '<img src=x onerror="window.__xss=1">';
  const ruim = { ...ficha, nome: xss, foco: xss, itens: [
    { exerciseId: 'supino-reto', sets: xss, repMin: xss, repMax: 1e9, rest: 1e9 },
    { exerciseId: xss, sets: 3, repMin: 8, repMax: 12, rest: 90 },
    { exerciseId: 42, sets: 3 }, null,
  ] };
  const { page, context, erros } = await h.abrir({ estado: base({ fichas: [ruim] }), armazenamento: { 'freakyfit.v1': local() }, url: '/#/treinar' });
  try {
    await page.locator('.routine-card').first().waitFor();
    const r = await page.evaluate(() => window.FF.S.d.routines[0]);
    assert.equal(r.name, xss);
    assert.deepEqual(r.items, [
      { exerciseId: 'supino-reto', sets: 3, repMin: 8, repMax: 100, rest: 900 },
      { exerciseId: xss, sets: 3, repMin: 8, repMax: 12, rest: 90 },
    ]);
    assert.match(await page.locator('.routine-card').first().innerText(), /<img src=x/);
    await page.goto('/#/');
    await page.evaluate(() => { window.FF.Session.start(window.FF.S.d.routines[0].id); });
    await page.waitForSelector('.session');
    assert.equal(await page.locator('.set-row').count(), 6);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'nenhum script rodou');
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});
