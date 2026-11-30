import test from 'node:test';
import strict from 'node:assert/strict';
import loose from 'node:assert';
/* Objetos criados no vm têm outros protótipos: deepEqual usa a comparação estrutural (não estrita). */
const assert = Object.assign((...a) => strict(...a), strict, { deepEqual: loose.deepEqual });
import { carregar } from './load.mjs';

const s = (id, startedAt = 0) => ({ id, startedAt });
const ids = a => a.map(x => x.id);

function montar(sessions, enviarTreino, extra = {}) {
  const w = carregar(['js/sync.js']);
  w.FF.S = { d: { sessions, enviados: [], ...extra }, saves: 0, save() { this.saves++; } };
  w.FF.Cloud = { enviarTreino };
  return w;
}
const permanente = msg => Object.assign(new Error(msg), { permanente: true });

test('pendentes ignora enviados e recusados', () => {
  const { Sync } = carregar(['js/sync.js']).FF;
  assert.deepEqual(ids(Sync.pendentes([s('a'), s('b'), s('c')], ['a'])), ['b', 'c']);
  assert.deepEqual(ids(Sync.pendentes([s('a'), s('b'), s('c')], ['a'], ['c'])), ['b']);
});

test('mesclar: remoto novo entra, local vence em conflito, ordem por startedAt', () => {
  const { Sync } = carregar(['js/sync.js']).FF;
  const r = Sync.mesclarTreinos(
    [{ id: 'a', startedAt: 20, notes: 'local' }, { id: 'b', startedAt: 5 }],
    [{ id: 'a', startedAt: 20, notes: 'remoto' }, { id: 'c', startedAt: 10 }]);
  assert.deepEqual(ids(r), ['b', 'c', 'a']);
  assert.equal(r[2].notes, 'local');
});

test('fichasParaRotinas converte nomes e ordena', () => {
  const { Sync } = carregar(['js/sync.js']).FF;
  assert.deepEqual(Sync.fichasParaRotinas([
    { id: 'f2', nome: 'B', foco: 'Costas', itens: [], ordem: 1 },
    { id: 'f1', nome: 'A', foco: 'Peito', itens: [], ordem: 0 }]),
  [{ id: 'f1', name: 'A', focus: 'Peito', items: [] }, { id: 'f2', name: 'B', focus: 'Costas', items: [] }]);
});

test('enviar marca cada treino logo após o sucesso e para no erro transitório', async () => {
  const chamados = [];
  const w = montar([s('a'), s('b'), s('c')], async x => {
    chamados.push(x.id);
    if (x.id === 'b') throw new Error('Sem conexão com a internet.');
  });
  assert.equal(await w.FF.Sync.enviar(), 1);
  assert.deepEqual(w.FF.S.d.enviados, ['a']);
  assert.deepEqual(chamados, ['a', 'b']);
  assert.equal(w.FF.S.d.sessions.length, 3);
});

test('enviar: recusa permanente vai para recusados e segue; treino permanece', async () => {
  const chamados = [];
  const w = montar([s('a'), s('b'), s('c')], async x => {
    chamados.push(x.id);
    if (x.id === 'b') throw permanente('Data do treino inválida.');
  });
  assert.equal(await w.FF.Sync.enviar(), 2);
  assert.deepEqual(w.FF.S.d.enviados, ['a', 'c']);
  assert.deepEqual(w.FF.S.d.recusados, ['b']);
  assert.deepEqual(ids(w.FF.S.d.sessions), ['a', 'b', 'c']);
  // segunda rodada não reenvia o recusado
  chamados.length = 0;
  assert.equal(await w.FF.Sync.enviar(), 0);
  assert.deepEqual(chamados, []);
});
