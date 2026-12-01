import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';

/* Carrega sw.js num contexto com self/caches falsos. */
function carregar({ cdnFalha = false } = {}) {
  const handlers = {};
  const lojas = new Map(); // nome -> Map(url -> resposta)
  const buscas = [];
  const loja = nome => { if (!lojas.has(nome)) lojas.set(nome, new Map()); return lojas.get(nome); };
  class Request { constructor(url, init = {}) { this.url = String(url); this.method = 'GET'; Object.assign(this, init); } }
  const caches = {
    async open(nome) {
      const m = loja(nome);
      return {
        async addAll(reqs) { reqs.forEach(r => m.set(r.url, { de: 'rede', url: r.url })); },
        async add(r) { if (cdnFalha && r.url === CDN) throw new Error('CDN fora'); m.set(r.url, { de: 'rede', url: r.url, modo: r.mode }); },
        async put(u, r) { m.set(u, r); },
        async match(u) { return m.get(u); },
      };
    },
    async match(u, opts = {}) {
      const url = String(u.url || u);
      if (opts.cacheName) return loja(opts.cacheName).get(url);
      for (const m of lojas.values()) if (m.has(url)) return m.get(url);
      return undefined;
    },
    async keys() { return [...lojas.keys()]; },
    async delete(n) { return lojas.delete(n); },
  };
  const self = {
    location: { origin: 'https://app.test' },
    addEventListener: (tipo, fn) => { handlers[tipo] = fn; },
    skipWaiting: async () => {}, clients: { claim: async () => {} },
  };
  const ctx = vm.createContext({
    self, caches, Request, URL, Promise, Response: { error: () => ({ erro: true }) },
    fetch: async r => { const url = r.url || String(r); buscas.push(url); return { ok: true, de: 'rede-viva', url, clone() { return this; } }; },
  });
  const codigo = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  vm.runInContext(codigo + '\n;globalThis.__sw = { VERSION, SHELL };', ctx);
  return { handlers, lojas, buscas, sw: vm.runInContext('__sw', ctx) };
}

async function instalar(w) {
  let p;
  await w.handlers.install({ waitUntil: x => { p = x; } });
  await p;
}
function buscar(w, url, extra = {}) {
  let resposta;
  const event = { request: { url, method: 'GET', mode: 'no-cors', ...extra }, respondWith: p => { resposta = Promise.resolve(p); } };
  w.handlers.fetch(event);
  return resposta;
}

test('VERSION e SHELL incluem os arquivos da nuvem', () => {
  const { sw } = carregar();
  assert.equal(sw.VERSION, 'freakyfit-v8');
  for (const f of ['/js/config.js', '/js/cloud.js', '/js/sync.js', '/js/matricula.js']) assert.ok(sw.SHELL.includes(f), f);
});

test('SHELL lista só arquivos que existem', () => {
  const { sw } = carregar();
  for (const f of sw.SHELL) assert.ok(fs.existsSync(path.join(raiz, f)), f);
});

test('o supabase-js do CDN é guardado na instalação e servido do cache', async () => {
  const w = carregar();
  await instalar(w);
  const guardado = w.lojas.get('freakyfit-v8').get(CDN);
  assert.ok(guardado, 'CDN no cache da versão');
  assert.equal(guardado.modo, 'cors');
  const r = await buscar(w, CDN);
  assert.equal(r, guardado);
  assert.deepEqual(w.buscas, [], 'sem ir à rede');
});

test('pedidos ao Supabase não são interceptados', async () => {
  const w = carregar();
  await instalar(w);
  assert.equal(buscar(w, 'https://abc.supabase.co/rest/v1/matriculas'), undefined);
  assert.equal(buscar(w, 'https://abc.supabase.co/auth/v1/token', { method: 'GET' }), undefined);
});

test('instalação do SHELL não falha se o CDN estiver fora', async () => {
  const w = carregar({ cdnFalha: true });
  await instalar(w);
  const loja = w.lojas.get('freakyfit-v8');
  assert.ok(loja.has('/index.html'));
  assert.equal(loja.has(CDN), false);
});

test('falta no cache: o supabase-js é buscado, guardado e devolvido', async () => {
  const w = carregar({ cdnFalha: true });
  await instalar(w);
  const r = await buscar(w, CDN);
  assert.equal(r.de, 'rede-viva');
  assert.deepEqual(w.buscas, [CDN]);
  assert.equal(w.lojas.get('freakyfit-v8').get(CDN), r);
  await buscar(w, CDN);
  assert.deepEqual(w.buscas, [CDN], 'segunda vez vem do cache');
});

test('navegação: só o app do aluno usa o index.html do cache; painel e admin vão à rede', async () => {
  const w = carregar();
  await instalar(w);
  const nav = { mode: 'navigate' };
  for (const u of ['https://app.test/', 'https://app.test/index.html', 'https://app.test/?convite=ABCD2345']) {
    const r = await buscar(w, u, nav);
    assert.equal(r && r.url, '/index.html', u);
  }
  for (const u of ['https://app.test/painel/', 'https://app.test/painel/index.html', 'https://app.test/admin/', 'https://app.test/painel', 'https://app.test/outra']) {
    assert.equal(buscar(w, u, nav), undefined, `${u} não é interceptada`);
  }
  assert.deepEqual(w.buscas, []);
});
