/* Harness dos testes de ponta a ponta: servidor estático + Chromium + FF.Cloud falso. */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { subir } from './server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const aqui = path.dirname(fileURLToPath(import.meta.url));
const FAKE = fs.readFileSync(path.join(aqui, 'fake-cloud.js'), 'utf8');

export async function iniciar() {
  const [srv, browser] = await Promise.all([subir(), chromium.launch()]);
  return {
    url: srv.url,
    /* Abre uma página nova num contexto novo (testes independentes).
       estado: semeia localStorage['fake-cloud']; armazenamento: { chave: valor } do app (ex.: 'freakyfit.v1').
       Semeia só na primeira navegação da aba (sessionStorage), para a recarga não desfazer o que o app apagou. */
    async abrir({ estado, armazenamento, url = '/' } = {}) {
      const context = await browser.newContext({ baseURL: srv.url, serviceWorkers: 'block', deviceScaleFactor: 1, viewport: { width: 420, height: 860 } });
      await context.route('**/js/cloud.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
      await context.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
      await context.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
      const semente = { 'fake-cloud': estado === undefined ? undefined : JSON.stringify(estado) };
      for (const [k, v] of Object.entries(armazenamento || {})) semente[k] = typeof v === 'string' ? v : JSON.stringify(v);
      await context.addInitScript(s => {
        if (sessionStorage.getItem('__semeado')) return;
        sessionStorage.setItem('__semeado', '1');
        for (const [k, v] of Object.entries(s)) if (v !== undefined) localStorage.setItem(k, v);
      }, semente);
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      const erros = [];
      page.on('pageerror', e => erros.push(e.message));
      await page.goto(url);
      const fake = {
        estado: () => page.evaluate(() => window.__fake.estado()),
        confirmar: (email, entrar = true) => page.evaluate(([e, i]) => window.__fake.confirmar(e, i), [email, entrar]),
        iniciarRecuperacao: email => page.evaluate(e => window.__fake.iniciarRecuperacao(e), email),
        ajustar: patch => page.evaluate(p => window.__fake.ajustar(p), patch),
      };
      return { page, context, fake, erros };
    },
    async fechar() { await browser.close(); await srv.fechar(); },
  };
}
