/* Carrega arquivos IIFE do app num window falso (vm), sem navegador. */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function carregar(arquivos, extras = {}) {
  const memoria = new Map();
  const localStorage = {
    getItem: k => (memoria.has(k) ? memoria.get(k) : null),
    setItem: (k, v) => { memoria.set(k, String(v)); },
    removeItem: k => { memoria.delete(k); },
    clear: () => memoria.clear(),
  };
  const noop = () => {};
  const el = () => ({ style: {}, classList: { add: noop, remove: noop, toggle: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop });
  const document = {
    addEventListener: noop, createElement: el, getElementById: () => null, querySelector: () => null,
    querySelectorAll: () => [], documentElement: el(), body: el(),
  };
  const win = {
    localStorage, document,
    matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }),
    addEventListener: noop, removeEventListener: noop,
    location: { origin: 'https://app.test', pathname: '/', search: '', href: 'https://app.test/' },
    navigator: {}, console, setTimeout, clearTimeout, Date, Math, JSON, Promise,
    ...extras,
  };
  win.window = win;
  const ctx = vm.createContext(win);
  for (const f of arquivos) vm.runInContext(fs.readFileSync(path.join(raiz, f), 'utf8'), ctx, { filename: f });
  return win;
}
