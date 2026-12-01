/* Caminho completo contra o Supabase REAL (js/config.js). Não faz parte do `npm test`.
   Uso: FF_REAL_ADMIN=... FF_REAL_GESTOR=... FF_REAL_PROFESSOR=... FF_REAL_ALUNO=... FF_REAL_SENHA=... \
        node tests/real/fluxo.mjs [urlBase]
   Sem urlBase, sobe o servidor estático de tests/e2e/server.mjs. As quatro contas já devem existir e estar confirmadas;
   o e-mail do admin precisa estar em plataforma_admins. Cada pessoa usa um contexto de navegador próprio. */
import { createRequire } from 'node:module';
import { subir } from '../e2e/server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const env = n => { const v = process.env[n]; if (!v) { console.error(`Falta a variável ${n}.`); process.exit(2); } return v; };
const ADMIN = env('FF_REAL_ADMIN'), GESTOR = env('FF_REAL_GESTOR'), PROF = env('FF_REAL_PROFESSOR'), ALUNO = env('FF_REAL_ALUNO'), SENHA = env('FF_REAL_SENHA');
const academia = `Academia Teste ${Date.now()}`;

let passo = 'início';
const etapa = nome => { passo = nome; console.log(`- ${nome}`); };

const srv = process.argv[2] ? null : await subir();
const base = (process.argv[2] || srv.url).replace(/\/$/, '');
const browser = await chromium.launch();

async function pessoa() {
  const context = await browser.newContext({ baseURL: base, serviceWorkers: 'block', viewport: { width: 1100, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => console.error('  erro na página:', e.message));
  return { context, page };
}
async function login(page, formulario, email) {
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', SENHA);
  await page.locator(`form[data-form=${formulario}] button:not([type=button])`).click();
}

try {
  etapa('admin cria a academia');
  const adm = await pessoa();
  await adm.page.goto('/admin/');
  await login(adm.page, 'admin-login', ADMIN);
  await adm.page.fill('input[name=nome]', academia);
  await adm.page.fill('input[name=emailGestor]', GESTOR);
  await adm.page.getByRole('button', { name: 'Criar academia' }).click();
  await adm.page.getByText('Academia criada.').waitFor();
  await adm.page.locator('#admin-lista').getByText(academia).waitFor();
  await adm.context.close();

  etapa('gestor adiciona o professor');
  const ges = await pessoa();
  await ges.page.goto('/painel/');
  await login(ges.page, 'painel-login', GESTOR);
  const escolha = ges.page.getByRole('button', { name: new RegExp(academia) });
  if (await escolha.count() || await escolha.waitFor({ timeout: 3000 }).then(() => true, () => false)) await escolha.click();
  await ges.page.waitForSelector('.rail .rail-academia');
  await ges.page.getByRole('link', { name: 'Equipe' }).click();
  await ges.page.fill('form[data-form=equipe-add] input[name=email]', PROF);
  await ges.page.selectOption('select[name=papel]', 'professor');
  await ges.page.locator('form[data-form=equipe-add] button:not([type=button])').click();
  await ges.page.locator('.membro', { hasText: PROF }).waitFor();

  etapa('gestor cria o aluno com o professor e lê o convite');
  await ges.page.getByRole('link', { name: 'Alunos' }).click();
  await ges.page.getByRole('button', { name: 'Novo aluno' }).click();
  await ges.page.fill('.modal input[name=nome]', 'Aluno Teste');
  // o professor é a única opção além de "Sem professor"
  await ges.page.selectOption('.modal select[name=professor]', { index: 1 });
  await ges.page.locator('form[data-form=aluno-novo] button:not([type=button])').click();
  const link = ges.page.locator('[data-convite-link]');
  await link.waitFor();
  const codigo = new URL(await link.inputValue()).searchParams.get('convite');
  if (!/^[A-Z0-9]{8}$/.test(codigo || '')) throw new Error(`código de convite inesperado: ${codigo}`);
  await ges.page.getByRole('button', { name: 'Concluir' }).click();

  etapa('aluno aceita o convite');
  const alu = await pessoa();
  await alu.page.goto(`/?convite=${codigo}`);
  await login(alu.page, 'auth-login', ALUNO);
  await alu.page.getByText(`Bem-vindo à ${academia}!`).waitFor();

  etapa('professor monta a ficha Treino A com 2 exercícios');
  const pro = await pessoa();
  await pro.page.goto('/painel/');
  await login(pro.page, 'painel-login', PROF);
  const escolhaP = pro.page.getByRole('button', { name: new RegExp(academia) });
  if (await escolhaP.waitFor({ timeout: 3000 }).then(() => true, () => false)) await escolhaP.click();
  await pro.page.locator('.aluno-row', { hasText: 'Aluno Teste' }).click();
  await pro.page.getByRole('button', { name: 'Nova ficha' }).click();
  await pro.page.fill('#fi-nome', 'Treino A');
  await pro.page.selectOption('#fi-pick', 'supino-reto');
  await pro.page.getByRole('button', { name: 'Adicionar exercício' }).click();
  await pro.page.selectOption('#fi-pick', 'triceps-corda');
  await pro.page.getByRole('button', { name: 'Adicionar exercício' }).click();
  await pro.page.locator('#fi-salvar').click();
  await pro.page.locator('.ficha-row', { hasText: 'Treino A' }).waitFor();
  await pro.context.close();

  etapa('aluno recarrega, treina e conclui');
  await alu.page.goto('/#/treinar');
  await alu.page.reload();
  await alu.page.getByRole('heading', { name: 'Treino A' }).waitFor();
  await alu.page.evaluate(async () => {
    const rt = window.FF.S.d.routines.find(r => r.name === 'Treino A');
    window.FF.Session.start(rt.id);
    const s = window.FF.S.d.active.exercises[0].sets[0];
    s.w = 40; s.r = 10; s.done = true;
    await window.FF.Session.finish();
  });
  await alu.page.waitForFunction(() => window.FF.S.d.sessions.length > 0 && window.FF.S.d.enviados.length === window.FF.S.d.sessions.length);
  await alu.context.close();

  etapa('painel do gestor mostra "Hoje" para o aluno');
  await ges.page.getByRole('link', { name: 'Alunos' }).click();
  await ges.page.reload();
  const linha = ges.page.locator('.aluno-row', { hasText: 'Aluno Teste' });
  await linha.waitFor();
  await ges.page.waitForFunction(() => /Hoje/.test([...document.querySelectorAll('.aluno-row')].find(r => /Aluno Teste/.test(r.textContent))?.textContent || ''));
  await ges.context.close();

  console.log('OK caminho completo');
} catch (err) {
  console.error(`FALHOU no passo "${passo}": ${err.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (srv) await srv.fechar();
}
