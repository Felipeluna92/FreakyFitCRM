import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';

/* Carrega sw.js num contexto com self/caches falsos. */
function carregar() {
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
        async add(r) { m.set(r.url, { de: 'rede', url: r.url, modo: r.mode }); },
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
    fetch: async r => { buscas.push(r.url); return { de: 'rede-viva', url: r.url }; },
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
  assert.equal(sw.VERSION, 'freakyfit-v5');
  for (const f of ['/js/config.js', '/js/cloud.js', '/js/sync.js', '/js/matricula.js']) assert.ok(sw.SHELL.includes(f), f);
});

test('SHELL lista só arquivos que existem', () => {
  const { sw } = carregar();
  for (const f of sw.SHELL) assert.ok(fs.existsSync(path.join(raiz, f)), f);
});

test('o supabase-js do CDN é guardado na instalação e servido do cache', async () => {
  const w = carregar();
  await instalar(w);
  const guardado = w.lojas.get('freakyfit-v5').get(CDN);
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
