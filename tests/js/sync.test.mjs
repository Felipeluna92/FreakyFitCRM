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
  const { __semSessao, ...resto } = extra;
  w.FF.S = { d: { sessions, enviados: [], ownerId: 'u', ...resto }, saves: 0, save() { this.saves++; } };
  w.FF.Cloud = { enviarTreino, session: async () => (__semSessao ? null : { userId: 'u' }) };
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

test('enviar sem sessão: não chama o servidor nem marca nada', async () => {
  const chamados = [];
  const w = montar([s('a')], async x => { chamados.push(x.id); }, { __semSessao: true });
  assert.equal(await w.FF.Sync.enviar(), 0);
  assert.deepEqual(chamados, []);
  assert.deepEqual(w.FF.S.d.enviados, []);
  assert.deepEqual(w.FF.S.d.recusados || [], []);
});

test('enviar: erros não permanentes (42501, 23502, rede) não marcam nada', async () => {
  for (const msg of ['Você não tem permissão para esta ação.', 'null value', 'Sem conexão com a internet.']) {
    const w = montar([s('a'), s('b')], async () => { throw new Error(msg); });
    assert.equal(await w.FF.Sync.enviar(), 0);
    assert.deepEqual(w.FF.S.d.recusados || [], []);
  }
});

test('enviar: chamadas concorrentes compartilham a mesma execução', async () => {
  const chamados = [];
  const w = montar([s('a'), s('b')], async x => { chamados.push(x.id); await new Promise(r => setTimeout(r, 5)); });
  const [n1, n2] = await Promise.all([w.FF.Sync.enviar(), w.FF.Sync.enviar()]);
  assert.equal(n1, 2); assert.equal(n2, 2);
  assert.deepEqual(chamados, ['a', 'b']);
  assert.equal(await w.FF.Sync.enviar(), 0);
});

test('modo demonstração: treinos demo-* nunca são pendentes nem enviados', async () => {
  const { Sync } = carregar(['js/sync.js']).FF;
  assert.deepEqual(ids(Sync.pendentes([s('demo-1-2'), s('a'), s('demo-0-0')], [])), ['a']);
  const chamados = [];
  // aparelho que ainda está no modo de exemplo: nada sai, nem um treino de verdade feito nele
  let w = montar([s('demo-1-2'), s('a')], async x => { chamados.push(x.id); }, { demo: true });
  assert.equal(await w.FF.Sync.enviar(), 0);
  assert.deepEqual(chamados, []);
  assert.deepEqual(w.FF.S.d.enviados, []);
  // fora do modo de exemplo, ids demo-* que sobraram continuam fora do envio
  w = montar([s('demo-1-2'), s('a')], async x => { chamados.push(x.id); });
  assert.equal(await w.FF.Sync.enviar(), 1);
  assert.deepEqual(chamados, ['a']);
});

test('fichasParaRotinas higieniza itens vindos do servidor', () => {
  const { Sync } = carregar(['js/sync.js']).FF;
  const [r] = Sync.fichasParaRotinas([{ id: 7, nome: 3, foco: null, ordem: 0, itens: [
    { exerciseId: 'supino-reto', sets: 4, repMin: 8, repMax: 12, rest: 90 },
    { exerciseId: 'remada', sets: '<img src=x onerror=alert(1)>', repMin: '10', repMax: 6.6, rest: 1e9 },
    { exerciseId: 'agachamento', sets: 1e9, repMin: -3, repMax: 500, rest: -10 },
    { exerciseId: 'rosca', sets: 0, repMin: 15, repMax: 10, rest: '60' },
    { exerciseId: '', sets: 3 }, { exerciseId: 42, sets: 3 }, { sets: 3 }, null, 'texto', ['x'],
  ] }]);
  assert.equal(r.id, '7'); assert.equal(r.name, '3'); assert.equal(r.focus, '');
  assert.deepEqual(r.items, [
    { exerciseId: 'supino-reto', sets: 4, repMin: 8, repMax: 12, rest: 90 },
    { exerciseId: 'remada', sets: 3, repMin: 10, repMax: 10, rest: 900 },
    { exerciseId: 'agachamento', sets: 20, repMin: 1, repMax: 100, rest: 0 },
    { exerciseId: 'rosca', sets: 1, repMin: 15, repMax: 15, rest: 60 },
  ]);
  // itens que não são lista viram ficha vazia
  assert.deepEqual(Sync.fichasParaRotinas([{ id: 'f', nome: 'A', foco: 'P', itens: { a: 1 } }])[0].items, []);
});

test('enviar: sessão de outro usuário que não o dono dos dados locais não envia nem marca nada', async () => {
  const chamados = [];
  const w = montar([s('a')], async x => { chamados.push(x.id); }, { ownerId: 'outro' });
  assert.equal(await w.FF.Sync.enviar(), 0);
  assert.deepEqual(chamados, []);
  assert.deepEqual(w.FF.S.d.enviados, []);
  assert.equal(w.FF.S.saves, 0);
});

test('Matricula.atualizar: sessão de outro usuário não grava matrícula, fichas nem histórico', async () => {
  const w = carregar(['js/sync.js', 'js/matricula.js']);
  const chamadas = [];
  w.FF.S = { d: { ownerId: 'dono', sessions: [], enviados: [], matricula: null }, saves: 0, save() { this.saves++; } };
  w.FF.Cloud = {
    session: async () => ({ userId: 'outro' }),
    minhaMatricula: async () => { chamadas.push('m'); return { ativa: true }; },
    minhasFichas: async () => { chamadas.push('f'); return []; },
    meusTreinos: async () => { chamadas.push('t'); return [s('x')]; },
  };
  let refresh = 0; w.FF.refresh = () => { refresh++; };
  await w.FF.Matricula.atualizar();
  assert.deepEqual(chamadas, []);
  assert.equal(w.FF.S.saves, 0);
  assert.equal(w.FF.S.d.matricula, null);
  assert.equal(refresh, 0);
});
