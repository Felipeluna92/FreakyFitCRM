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

/* Limpeza: o aluno de teste só pode ter uma matrícula ativa. O gestor de teste (gestor de toda academia
   que este script cria) desativa as matrículas ativas e vinculadas do "Aluno Teste" nas academias de teste. */
async function limpar() {
  const { context, page } = await pessoa();
  try {
    await page.goto('/painel/');
    const n = await page.evaluate(async ({ email, senha }) => {
      const { supabaseUrl: url, supabaseAnonKey: anon } = window.FF_CONFIG;
      const pedir = async (caminho, corpo, token) => {
        const r = await fetch(url + caminho, {
          method: 'POST',
          headers: { apikey: anon, Authorization: `Bearer ${token || anon}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(corpo),
        });
        const t = await r.text();
        if (!r.ok) throw new Error(`${caminho}: HTTP ${r.status} ${t.slice(0, 200)}`);
        return t ? JSON.parse(t) : null;
      };
      const { access_token: tk } = await pedir('/auth/v1/token?grant_type=password', { email, password: senha });
      let n = 0;
      for (const a of await pedir('/rest/v1/rpc/minhas_academias', {}, tk)) {
        if (!/^Academia Teste \d+$/.test(a.nome) || !(a.papeis || []).includes('gestor')) continue;
        for (const m of await pedir('/rest/v1/rpc/listar_alunos', { p_academia: a.id }, tk)) {
          if (m.nome !== 'Aluno Teste' || !m.ativa || !m.aluno_vinculado) continue;
          await pedir('/rest/v1/rpc/desativar_matricula', { p_matricula: m.matricula_id }, tk);
          n++;
        }
      }
      return n;
    }, { email: GESTOR, senha: SENHA });
    console.log(`- limpeza: ${n} matrícula(s) ativa(s) do aluno de teste desativada(s)`);
  } finally {
    await context.close();
  }
}

try {
  etapa('limpeza');
  await limpar();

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
  // conta nova: o onboarding cobre a tela. As fichas da academia já chegaram e têm de sobreviver a ele.
  for (let i = 0; i < 3 && await alu.page.locator('.onboard').count(); i++) {
    const f = alu.page.locator('.onboard form[data-form=onb]');
    if (await f.locator('input[name=name]').count()) await f.locator('input[name=name]').fill('Aluno Teste');
    if (await f.locator('input[name=weight]').count()) await f.locator('input[name=weight]').fill('80');
    if (await f.locator('input[name=target]').count()) await f.locator('input[name=target]').fill('75');
    await f.locator('button:not([type=button])').click();
    await alu.page.waitForTimeout(300);
  }
  await alu.page.locator('.onboard').waitFor({ state: 'detached' });
  const fichas = await alu.page.evaluate(() => window.FF.S.d.routines.map(r => `${r.name}:${r.items.length}`));
  if (fichas.join() !== 'Treino A:2') throw new Error(`fichas do aluno depois do onboarding: ${fichas.join(', ')}`);
  // pela interface: segurar "Segure para iniciar" (press-and-hold de ~560 ms) no cartão da ficha
  const iniciar = alu.page.locator('.routine-card', { has: alu.page.getByRole('heading', { name: 'Treino A' }) }).locator('[data-hold]');
  await iniciar.hover();
  await alu.page.mouse.down();
  await alu.page.waitForTimeout(900);
  await alu.page.mouse.up();
  await alu.page.locator('.session').waitFor();
  // uma série feita (40 kg × 10); as outras ficam sem marcar
  const serie = alu.page.locator('.set-row[data-ex="0"][data-set="0"]');
  await serie.locator('[data-field=w]').fill('40');
  await serie.locator('[data-field=r]').fill('10');
  await serie.locator('.set-check').click();
  await alu.page.locator('.set-row.done').first().waitFor();
  await alu.page.locator('[data-act=s-finish]').click();
  // séries não marcadas: Session.finish espera o "Concluir treino?" — sem responder, nada é salvo
  await alu.page.locator('.modal [data-confirm]', { hasText: 'Concluir' }).click();
  await alu.page.locator('.summary').waitFor();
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
