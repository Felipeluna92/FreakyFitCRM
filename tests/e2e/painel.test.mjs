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
  const { page, context } = await h.abrir({ estado: base({ sessaoPainel: G }), armazenamento: { 'ff.painel.academia': A2 }, url: '/painel/' });
  try {
    await page.waitForSelector('.rail .rail-academia');
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.painel.academia')), A1);
  } finally { await context.close(); }
});

test('entrar no painel com outra conta não mexe na sessão nem nos treinos do app do aluno', async () => {
  const AL = '88888888-8888-4888-8888-888888888888';
  const estado = base({ users: [...base().users, usuario(AL, 'aluno@exemplo.com', 'Ana Aluna')], sessao: AL });
  const t = Date.now() - 86400000;
  const local = { onboarded: true, ownerId: AL, ownerEmail: 'aluno@exemplo.com', enviados: [],
    sessions: [{ id: 'nao-enviado', routineId: null, name: 'Treino livre', focus: '', startedAt: t, endedAt: t + 1000, notes: '', exercises: [] }] };
  const { page, context, fake } = await h.abrir({ estado, armazenamento: { 'freakyfit.v1': local }, url: '/painel/' });
  try {
    await entrar(page);
    await page.waitForSelector('.rail .rail-academia');
    const e = await fake.estado();
    assert.equal(e.sessaoPainel, G);
    assert.equal(e.sessao, AL, 'a conta do app do aluno continua a mesma');
    await fake.ajustar({ offline: true }); // sem rede o treino do aluno continua pendente
    await page.goto('/');
    await page.waitForSelector('#app:not([hidden])');
    assert.equal(await page.evaluate(() => window.FF.S.d.ownerId), AL);
    assert.deepEqual(await page.evaluate(() => window.FF.S.d.sessions.map(s => s.id)), ['nao-enviado']);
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

/* ---------- Alunos, convites e fichas ---------- */
const AL = '88888888-8888-4888-8888-888888888888'; // conta de um aluno
const M1 = 'mat-1';
const mat = (extra = {}) => ({ id: M1, academiaId: A1, nome: 'Ana Aluna', telefone: '(11) 91234-5678', professorId: P, alunoId: AL, ativa: true, conviteCodigo: 'ABCD2345', criadaEm: 1, inicio: 1, fim: null, ...extra });
const comProf = (extra = {}) => base({
  users: [usuario(G, 'gestor@exemplo.com', 'Gabi Gestora'), usuario(R, 'rec@exemplo.com', 'Rita Recepção'), usuario(P, 'prof@exemplo.com', 'Paulo Professor'), usuario(AL, 'ana@exemplo.com', 'Ana Aluna')],
  membros: [{ academiaId: A1, userId: G, papeis: ['gestor'] }, { academiaId: A1, userId: R, papeis: ['recepcao'] }, { academiaId: A1, userId: P, papeis: ['professor'] }],
  ...extra,
});
const diaLocal = (n = 0) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const linhaAluno = (page, nome) => page.locator('.aluno-row', { hasText: nome });

test('recepção cadastra aluno e vê o link de convite com botões Copiar e WhatsApp', async () => {
  const { page, context, fake, erros } = await h.abrir({ estado: comProf(), url: '/painel/' });
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await entrar(page, 'rec@exemplo.com');
    await page.getByRole('button', { name: 'Novo aluno' }).click();
    await page.fill('.modal input[name=nome]', 'Bia "Bê" <Silva>');
    await page.fill('.modal input[name=telefone]', '(11) 91234-5678');
    await page.selectOption('.modal select[name=professor]', P);
    await page.locator('form[data-form=aluno-novo] button:not([type=button])').click();
    const input = page.locator('[data-convite-link]');
    await input.waitFor();
    const m = (await fake.estado()).matriculas[0];
    assert.equal(m.professorId, P);
    const origem = new URL(page.url()).origin;
    const link = `${origem}/?convite=${m.conviteCodigo}`;
    assert.equal(await input.inputValue(), link);
    assert.match(m.conviteCodigo, /^[A-HJKMNP-Z2-9]{8}$/);
    const wa = `https://wa.me/5511912345678?text=${encodeURIComponent(`Olá, Bia "Bê" <Silva>! Seu acesso ao FreakyFit da Força Total: ${link}`)}`;
    assert.equal(await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'), wa);
    await page.getByRole('button', { name: 'Copiar' }).click();
    await page.locator('.toast', { hasText: 'Link copiado.' }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
    await page.getByRole('button', { name: 'Concluir' }).click();
    await page.locator('.aluno-row', { hasText: 'Bia "Bê" <Silva>' }).waitFor(); // texto escapado, sem HTML injetado
    // sem dígitos no telefone: sem botão WhatsApp
    await page.getByRole('button', { name: 'Novo aluno' }).click();
    await page.fill('.modal input[name=nome]', 'Caio');
    await page.fill('.modal input[name=telefone]', 'sem telefone');
    await page.locator('form[data-form=aluno-novo] button:not([type=button])').click();
    await page.locator('[data-convite-link]').waitFor();
    assert.equal(await page.getByRole('link', { name: 'WhatsApp' }).count(), 0);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('lista mostra nome, professor, situação e último treino; busca e filtro de situação', async () => {
  const matriculas = [
    mat({ id: 'a', nome: 'Nunca Treinou', telefone: '11 90000-0001', alunoId: 'x-a' }),
    mat({ id: 'b', nome: 'Treinou Hoje', telefone: '11 90000-0002', alunoId: 'x-b' }),
    mat({ id: 'c', nome: 'Treinou Ontem', telefone: '11 90000-0003', alunoId: 'x-c' }),
    mat({ id: 'd', nome: 'Treinou Tres', telefone: '11 90000-0004', alunoId: 'x-d', professorId: null }),
    mat({ id: 'e', nome: 'Inativo Silva', telefone: '11 90000-0005', alunoId: 'x-e', ativa: false, fim: 5 }),
  ];
  const presencas = [['x-b', 0], ['x-c', 1], ['x-d', 5], ['x-d', 3]].map(([alunoId, n]) => ({ alunoId, academiaId: A1, dia: diaLocal(n) }));
  const { page, context } = await h.abrir({ estado: comProf({ matriculas, presencas }), url: '/painel/' });
  try {
    await entrar(page);
    await linhaAluno(page, 'Nunca Treinou').waitFor();
    assert.match(await linhaAluno(page, 'Nunca Treinou').innerText(), /Paulo Professor[\s\S]*Ativo[\s\S]*Nunca treinou/);
    assert.match(await linhaAluno(page, 'Treinou Hoje').innerText(), /Hoje/);
    assert.match(await linhaAluno(page, 'Treinou Ontem').innerText(), /Ontem/);
    assert.match(await linhaAluno(page, 'Treinou Tres').innerText(), /Sem professor[\s\S]*há 3 dias/);
    assert.equal(await linhaAluno(page, 'Inativo Silva').count(), 0, 'inativos ficam fora do padrão');
    await page.getByRole('button', { name: 'Inativos' }).click();
    assert.equal(await page.locator('.aluno-row').count(), 1);
    assert.match(await linhaAluno(page, 'Inativo Silva').innerText(), /Inativo/);
    await page.getByRole('button', { name: 'Todos' }).click();
    assert.equal(await page.locator('.aluno-row').count(), 5);
    await page.fill('#alunos-busca', 'silva');
    assert.equal(await page.locator('.aluno-row').count(), 1);
    await page.fill('#alunos-busca', '90000-0003');
    assert.equal(await page.locator('.aluno-row').count(), 1);
    await linhaAluno(page, 'Treinou Ontem').waitFor();
    await page.fill('#alunos-busca', 'zzz');
    await page.getByText('Nenhum aluno encontrado').waitFor();
  } finally { await context.close(); }
});

test('professor monta ficha A com 2 exercícios e o aluno recebe no app', async () => {
  const { page, context, fake, erros } = await h.abrir({ estado: comProf({ matriculas: [mat()] }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page, 'prof@exemplo.com');
    await page.getByRole('button', { name: 'Nova ficha' }).click();
    await page.fill('#fi-nome', 'Treino A');
    await page.fill('#fi-foco', 'Peito e tríceps');
    assert.ok(await page.locator('#fi-pick optgroup[label=Peito] option').count() > 0, 'exercícios agrupados por músculo');
    await page.selectOption('#fi-pick', 'supino-reto');
    await page.getByRole('button', { name: 'Adicionar exercício' }).click();
    await page.selectOption('#fi-pick', 'triceps-corda');
    await page.getByRole('button', { name: 'Adicionar exercício' }).click();
    assert.equal(await page.locator('.editor-item').count(), 2);
    const padrao = await page.locator('.editor-item').first().locator('input').evaluateAll(l => l.map(i => i.value));
    assert.deepEqual(padrao, ['3', '8', '12', '90']);
    await page.locator('.editor-item').first().locator('input[data-k=sets]').fill('4');
    await page.locator('.editor-item').nth(1).getByRole('button', { name: /Subir/ }).click(); // corda sobe
    assert.match(await page.locator('.editor-item').first().innerText(), /Tríceps na corda/);
    assert.equal(await page.locator('.editor-item').nth(1).locator('input[data-k=sets]').inputValue(), '4', 'valores acompanham o exercício');
    await page.locator('#fi-salvar').click();
    await page.locator('.ficha-row', { hasText: 'Treino A' }).waitFor();
    const fichas = (await fake.estado()).fichas;
    assert.equal(fichas.length, 1);
    assert.deepEqual(fichas[0], { id: fichas[0].id, matriculaId: M1, nome: 'Treino A', foco: 'Peito e tríceps', ordem: 0, itens: [
      { exerciseId: 'triceps-corda', sets: 3, repMin: 8, repMax: 12, rest: 90 },
      { exerciseId: 'supino-reto', sets: 4, repMin: 8, repMax: 12, rest: 90 },
    ] });
    // editar mantém a ordem; excluir pede confirmação
    await page.getByRole('button', { name: 'Editar ficha Treino A' }).click();
    await page.fill('#fi-nome', 'Treino A2');
    await page.locator('#fi-salvar').click();
    await page.locator('.ficha-row', { hasText: 'Treino A2' }).waitFor();
    assert.equal((await fake.estado()).fichas[0].ordem, 0);
    // o aluno abre o app no mesmo estado e recebe a ficha
    const aluno = await h.abrir({ estado: { ...(await fake.estado()), sessao: AL }, armazenamento: { 'freakyfit.v1': { onboarded: true, ownerId: AL } }, url: '/#/treinar' });
    try {
      await aluno.page.getByRole('heading', { name: 'Treino A2' }).waitFor();
      assert.deepEqual(aluno.erros, []);
    } finally { await aluno.context.close(); }
    await page.getByRole('button', { name: 'Excluir ficha Treino A2' }).click();
    await page.getByRole('button', { name: 'Excluir', exact: true }).click();
    await page.getByText('Nenhuma ficha ainda.').waitFor();
    assert.equal((await fake.estado()).fichas.length, 0);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('editor de ficha valida nome, exercícios, séries, repetições e descanso', async () => {
  const { page, context, fake } = await h.abrir({ estado: comProf({ matriculas: [mat()] }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page, 'gestor@exemplo.com');
    await page.getByRole('button', { name: 'Nova ficha' }).click();
    await page.locator('#fi-salvar').click();
    await page.getByText('Dê um nome à ficha.').waitFor();
    await page.getByText('Adicione ao menos um exercício.').waitFor();
    await page.fill('#fi-nome', 'B');
    await page.getByRole('button', { name: 'Adicionar exercício' }).click();
    const it = page.locator('.editor-item').first();
    await it.locator('input[data-k=sets]').fill('0');
    await it.locator('input[data-k=repMin]').fill('12');
    await it.locator('input[data-k=repMax]').fill('8');
    await it.locator('input[data-k=rest]').fill('-5');
    await page.locator('#fi-salvar').click();
    await page.getByText('Mínimo 1 série.').waitFor();
    await page.getByText('O máximo deve ser maior ou igual ao mínimo.').waitFor();
    await page.getByText('O descanso não pode ser negativo.').waitFor();
    assert.equal((await fake.estado()).fichas.length, 0);
    // limites de cima (os mesmos da validação do banco)
    await it.locator('input[data-k=sets]').fill('21');
    await it.locator('input[data-k=repMin]').fill('101');
    await it.locator('input[data-k=repMax]').fill('101');
    await it.locator('input[data-k=rest]').fill('901');
    await page.locator('#fi-salvar').click();
    await page.getByText('Máximo 20 séries.').waitFor();
    assert.equal(await page.getByText('Máximo 100 repetições.').count(), 2);
    await page.getByText('Máximo 900 segundos.').waitFor();
    assert.equal((await fake.estado()).fichas.length, 0);
    await it.locator('input[data-k=sets]').fill('3');
    await it.locator('input[data-k=repMin]').fill('12');
    await it.locator('input[data-k=repMax]').fill('12');
    await it.locator('input[data-k=rest]').fill('0');
    await page.locator('#fi-salvar').click();
    await page.locator('.ficha-row', { hasText: 'B' }).waitFor();
    assert.equal((await fake.estado()).fichas[0].itens[0].rest, 0);
  } finally { await context.close(); }
});

test('página do aluno lista treinos com data, nome da ficha, séries e volume', async () => {
  const t = new Date(2026, 10, 20, 18, 30).getTime();
  const sessao = (id, ts, nome, sets) => ({ id, routineId: 'f1', name: nome, focus: '', startedAt: ts, endedAt: ts + 3600000, notes: '', exercises: [{ exerciseId: 'supino-reto', sets }] });
  const treinos = [
    { id: 's1', alunoId: AL, academiaId: A1, matriculaId: M1, sessao: sessao('s1', t, 'Treino A', [{ w: 60, r: 10, done: true }, { w: 60, r: 10, done: true }, { w: 0, r: 0, done: false }]) },
    { id: 's2', alunoId: AL, academiaId: A1, matriculaId: M1, sessao: sessao('s2', t - 86400000 * 3, 'Treino B', [{ w: 20, r: 8, done: true }]) },
  ];
  const presencas = [{ alunoId: AL, academiaId: A1, dia: diaLocal(2) }, { alunoId: AL, academiaId: A1, dia: diaLocal(10) }, { alunoId: AL, academiaId: A1, dia: diaLocal(45) }];
  const { page, context } = await h.abrir({ estado: comProf({ matriculas: [mat()], treinos, presencas }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page);
    await page.getByRole('heading', { name: 'Ana Aluna' }).waitFor();
    const a = page.locator('.treino-row', { hasText: 'Treino A' });
    await a.waitFor();
    assert.match(await a.innerText(), /20 de novembro de 2026, 18:30/);
    assert.match(await a.innerText(), /2 séries · 1\.200 kg/);
    assert.match(await page.locator('.treino-row', { hasText: 'Treino B' }).innerText(), /1 série · 160 kg/);
    assert.equal(await page.locator('#aluno-presencas-n').innerText(), '2 presenças');
    assert.match(await page.locator('main').innerText(), /Paulo Professor/);
    assert.equal(await page.locator('#aluno-convite').count(), 0, 'aluno vinculado não tem convite pendente');
  } finally { await context.close(); }
});

test('aluno sem vínculo mostra o convite pendente na página do aluno', async () => {
  const { page, context } = await h.abrir({ estado: comProf({ matriculas: [mat({ alunoId: null })] }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page);
    await page.locator('#aluno-convite [data-convite-link]').waitFor();
    assert.match(await page.locator('[data-convite-link]').inputValue(), /\/\?convite=ABCD2345$/);
    assert.equal(await page.getByRole('link', { name: 'WhatsApp' }).count(), 1);
  } finally { await context.close(); }
});

test('desativar pede confirmação e muda a situação para Inativo', async () => {
  const { page, context, fake } = await h.abrir({ estado: comProf({ matriculas: [mat()] }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page, 'rec@exemplo.com');
    await page.getByRole('button', { name: 'Desativar matrícula' }).click();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal((await fake.estado()).matriculas[0].ativa, true);
    await page.getByRole('button', { name: 'Desativar matrícula' }).click();
    await page.getByRole('button', { name: 'Desativar', exact: true }).click();
    await page.locator('.dados .badge-sit', { hasText: 'Inativo' }).waitFor();
    assert.equal((await fake.estado()).matriculas[0].ativa, false);
    assert.equal(await page.getByRole('button', { name: 'Desativar matrícula' }).count(), 0);
  } finally { await context.close(); }
});

test('recepção não vê botões de editar ficha; gestor vê', async () => {
  const fichas = [{ id: 'f1', matriculaId: M1, nome: 'Treino A', foco: 'Peito', ordem: 0, itens: [{ exerciseId: 'supino-reto', sets: 3, repMin: 8, repMax: 12, rest: 90 }] }];
  const estado = comProf({ matriculas: [mat()], fichas });
  const r = await h.abrir({ estado, url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(r.page, 'rec@exemplo.com');
    await r.page.locator('.ficha-row', { hasText: 'Treino A' }).waitFor();
    assert.match(await r.page.locator('.ficha-row').innerText(), /Supino reto com barra/);
    assert.equal(await r.page.locator('[data-act=ficha-nova], [data-act=ficha-editar], [data-act=ficha-excluir]').count(), 0);
  } finally { await r.context.close(); }
  const g = await h.abrir({ estado, url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(g.page, 'gestor@exemplo.com');
    await g.page.getByRole('button', { name: 'Editar ficha Treino A' }).waitFor();
  } finally { await g.context.close(); }
});

test('sair e entrar com outro usuário no mesmo navegador mostra só a academia do novo usuário', async () => {
  const B = '99999999-9999-4999-8999-999999999999';
  const estado = comProf({
    users: [...comProf().users, usuario(B, 'bruno@exemplo.com', 'Bruno Gestor')],
    academias: [academia(A1, 'Força Total'), academia(A2, 'Academia Norte')],
    membros: [...comProf().membros, { academiaId: A2, userId: B, papeis: ['gestor'] }],
    matriculas: [mat({ nome: 'Aluno da Força' }), mat({ id: 'mat-2', academiaId: A2, nome: 'Aluno do Norte', professorId: null })],
  });
  const { page, context, erros } = await h.abrir({ estado, url: '/painel/' });
  try {
    await entrar(page); // usuário A
    await linhaAluno(page, 'Aluno da Força').waitFor();
    await page.getByRole('button', { name: 'Sair' }).click();
    await page.waitForSelector('input[name=email]');
    assert.equal(await page.locator('#view').innerHTML(), '');
    assert.equal(await page.locator('#rail').innerHTML(), '');
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.painel.academia')), null);
    assert.equal(await page.evaluate(() => location.hash), '');
    await entrar(page, 'bruno@exemplo.com'); // usuário B
    await linhaAluno(page, 'Aluno do Norte').waitFor();
    assert.match(await page.locator('.rail').innerText(), /Academia Norte/);
    assert.doesNotMatch(await page.locator('body').innerText(), /Força Total|Aluno da Força/);
    assert.equal(await page.evaluate(() => localStorage.getItem('ff.painel.academia')), A2);
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

/* ---------- Rodada de correções ---------- */
test('link do WhatsApp não duplica o 55 nem mantém o zero de tronco', async () => {
  const matriculas = [
    mat({ id: 'w1', nome: 'Com Mais 55', telefone: '+55 11 91234-5678', alunoId: null, conviteCodigo: 'AAAA2222' }),
    mat({ id: 'w2', nome: 'Com Zero', telefone: '011912345678', alunoId: null, conviteCodigo: 'BBBB2222' }),
    mat({ id: 'w3', nome: 'Com Cinquenta e Cinco', telefone: '5511912345678', alunoId: null, conviteCodigo: 'CCCC2222' }),
  ];
  const { page, context } = await h.abrir({ estado: comProf({ matriculas }), url: '/painel/#/aluno/w1' });
  try {
    await entrar(page);
    for (const id of ['w1', 'w2', 'w3']) {
      await page.evaluate(i => { location.hash = `#/aluno/${i}`; }, id);
      const a = page.locator('#aluno-convite').getByRole('link', { name: 'WhatsApp' });
      await page.waitForFunction(i => document.querySelector('#aluno-root')?.dataset.mid === i && document.querySelector('#aluno-convite a[href*="wa.me"]'), id);
      assert.match(await a.getAttribute('href'), /^https:\/\/wa\.me\/5511912345678\?text=/, id);
    }
  } finally { await context.close(); }
});

test('fechar o editor com alterações pede confirmação; sem alterações fecha direto', async () => {
  const { page, context, fake } = await h.abrir({ estado: comProf({ matriculas: [mat()] }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page);
    await page.getByRole('button', { name: 'Nova ficha' }).click();
    await page.keyboard.press('Escape'); // sem alteração
    await page.locator('.ficha-editor').waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Nova ficha' }).click();
    await page.fill('#fi-nome', 'Rascunho');
    await page.getByRole('button', { name: 'Adicionar exercício' }).click();
    for (const fechar of [() => page.keyboard.press('Escape'), () => page.locator('.ficha-editor [data-act=modal-close][aria-label=Fechar]').click(), () => page.locator('.ficha-editor').getByRole('button', { name: 'Cancelar' }).click(), () => page.mouse.click(5, 5)]) {
      await fechar();
      await page.getByText('Descartar alterações?').waitFor();
      await page.locator('.modal-layer').last().getByRole('button', { name: 'Cancelar' }).click();
      await page.getByText('Descartar alterações?').waitFor({ state: 'detached' });
      assert.equal(await page.locator('.ficha-editor .editor-item').count(), 1, 'editor continua com os itens');
      assert.equal(await page.inputValue('#fi-nome'), 'Rascunho');
    }
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await page.locator('.ficha-editor').waitFor({ state: 'detached' });
    assert.equal((await fake.estado()).fichas.length, 0);
    // depois de fechar, o fechamento volta ao normal (confirmação genérica não é interceptada)
    await page.getByRole('button', { name: 'Nova ficha' }).click();
    await page.fill('#fi-nome', 'X');
    await page.getByRole('button', { name: 'Adicionar exercício' }).click();
    await page.locator('#fi-salvar').click();
    await page.locator('.ficha-row', { hasText: 'X' }).waitFor();
    assert.equal(await page.locator('.modal-layer:not(.closing)').count(), 0);
  } finally { await context.close(); }
});

test('ficha gravada com itens maliciosos aparece escapada no painel; o fake recusa salvar assim', async () => {
  const xss = '<img src=x onerror="window.__xss=1">';
  const fichas = [{ id: 'f1', matriculaId: M1, nome: xss, foco: xss, ordem: 0, itens: [{ exerciseId: 'supino-reto', sets: xss, repMin: xss, repMax: xss, rest: xss }, null] }];
  const { page, context, erros } = await h.abrir({ estado: comProf({ matriculas: [mat()], fichas }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page, 'gestor@exemplo.com');
    await page.locator('.ficha-row').waitFor();
    assert.match(await page.locator('.ficha-row').innerText(), /<img src=x onerror="window.__xss=1">×/);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'nenhum script rodou');
    const r = await page.evaluate(async m => {
      try { await window.FF.Cloud.salvarFicha(m, { nome: 'X', itens: [{ exerciseId: 'supino-reto', sets: 21, repMin: 8, repMax: 12, rest: 90 }] }); return 'salvou'; }
      catch (e) { return e.message; }
    }, M1);
    assert.equal(r, 'Ficha inválida.');
    assert.deepEqual(erros, []);
  } finally { await context.close(); }
});

test('ordem da nova ficha é o maior ordem existente + 1', async () => {
  const item = [{ exerciseId: 'supino-reto', sets: 3, repMin: 8, repMax: 12, rest: 90 }];
  const fichas = [{ id: 'f1', matriculaId: M1, nome: 'A', foco: '', ordem: 0, itens: item }, { id: 'f2', matriculaId: M1, nome: 'C', foco: '', ordem: 2, itens: item }];
  const { page, context, fake } = await h.abrir({ estado: comProf({ matriculas: [mat()], fichas }), url: `/painel/#/aluno/${M1}` });
  try {
    await entrar(page);
    await page.getByRole('button', { name: 'Nova ficha' }).click();
    await page.fill('#fi-nome', 'D');
    await page.getByRole('button', { name: 'Adicionar exercício' }).click();
    await page.locator('#fi-salvar').click();
    await page.locator('.ficha-row', { hasText: 'D' }).waitFor();
    assert.equal((await fake.estado()).fichas.find(f => f.nome === 'D').ordem, 3);
  } finally { await context.close(); }
});

test('sessão do painel some: toast "Sua sessão terminou. Entre de novo." e volta ao login', async () => {
  const { page, context, fake } = await h.abrir({ estado: base(), url: '/painel/' });
  try {
    await entrar(page);
    await page.waitForSelector('.rail .rail-academia');
    await fake.ajustar({ sessaoPainel: null });
    await page.getByRole('button', { name: 'Sair' }).waitFor();
    await page.getByRole('link', { name: 'Equipe' }).click();
    await page.locator('.toast', { hasText: 'Sua sessão terminou. Entre de novo.' }).waitFor();
    await page.waitForSelector('form[data-form=painel-login]');
    assert.equal(await page.locator('.rail .rail-academia').count(), 0, 'estado limpo');
    assert.equal(await page.getByText('Você não tem permissão para esta ação.').count(), 0);
  } finally { await context.close(); }
});
