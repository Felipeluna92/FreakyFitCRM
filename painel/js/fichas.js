/* FreakyFit — painel: editor de ficha (modal). FP.Fichas.abrir(matriculaId, ficha?, { ordem }) */
(function () {
  'use strict';
  const FF = window.FF, FP = window.FP;
  const { U, I, UI } = FF;

  const PADRAO = { sets: 3, repMin: 8, repMax: 12, rest: 90 };
  /* Os mesmos limites da migração fichas_validacao e de FF.Sync.fichasParaRotinas. */
  const LIMITE = { sets: 20, reps: 100, rest: 900 };
  const exercicio = id => FF.Data.LIBRARY.find(e => e.id === id) || { id, name: 'Exercício removido' };

  /* <option> agrupados por músculo, na ordem de FF.Data.MUSCLES. */
  function opcoes() {
    const porMusculo = new Map();
    FF.Data.LIBRARY.forEach(e => { if (!porMusculo.has(e.muscle)) porMusculo.set(e.muscle, []); porMusculo.get(e.muscle).push(e); });
    return [...porMusculo.entries()].map(([m, lista]) =>
      `<optgroup label="${U.esc(m)}">${lista.map(e => `<option value="${U.esc(e.id)}">${U.esc(e.name)}</option>`).join('')}</optgroup>`).join('');
  }

  const inteiro = v => (/^\s*-?\d+\s*$/.test(String(v)) ? parseInt(v, 10) : NaN);

  function abrir(matriculaId, ficha = null, { ordem = 0 } = {}) {
    const rascunho = {
      nome: ficha ? ficha.nome : '', foco: ficha ? ficha.foco : '',
      itens: ficha ? (Array.isArray(ficha.itens) ? ficha.itens : []).filter(i => i && typeof i === 'object').map(i => ({ ...i })) : [],
    };
    let layer = null, host = null;
    const original = UI.closeModal;
    /* Estado do formulário como texto, para saber se há alteração não salva. */
    const foto = () => JSON.stringify([rascunho.nome, rascunho.foco, rascunho.itens.map(i => [i.exerciseId, String(i.sets), String(i.repMin), String(i.repMax), String(i.rest)])]);
    let inicial = foto(), salvo = false;
    const sujo = () => { if (layer && host && !salvo) ler(); return !salvo && foto() !== inicial; };
    /* Enquanto o editor é o modal do topo, Esc, fundo, X e Cancelar passam por aqui. */
    const topo = () => [...UI.$('#modal-root').children].filter(l => !l.classList.contains('closing')).pop();
    UI.closeModal = function (...args) {
      if (!layer || topo() !== layer || !sujo()) return original.apply(UI, args);
      UI.confirm({ title: 'Descartar alterações?', text: 'A ficha ainda não foi salva. Se fechar agora, o que você preencheu será perdido.', ok: 'Descartar', danger: true })
        .then(ok => { if (ok) original.apply(UI, args); });
    };

    const campo = (k, rotulo, i, v) => `<label class="field"><span>${rotulo}</span><input class="input" data-k="${k}" data-i="${i}" inputmode="numeric" value="${U.esc(v)}"></label>`;
    const desenhar = () => {
      host.innerHTML = rascunho.itens.length ? rascunho.itens.map((it, i) => `<div class="editor-item" data-item="${i}">
        <div class="row between"><strong style="min-width:0">${U.esc(exercicio(it.exerciseId).name)}</strong>
          <span class="row" style="gap:0;flex:none">
            <button type="button" class="icon-btn" data-m="up" data-i="${i}" aria-label="Subir ${U.esc(exercicio(it.exerciseId).name)}">${I('up')}</button>
            <button type="button" class="icon-btn" data-m="down" data-i="${i}" aria-label="Descer ${U.esc(exercicio(it.exerciseId).name)}">${I('down')}</button>
            <button type="button" class="icon-btn danger" data-m="del" data-i="${i}" aria-label="Remover ${U.esc(exercicio(it.exerciseId).name)}">${I('trash')}</button>
          </span></div>
        <div class="editor-nums">
          ${campo('sets', 'Séries', i, it.sets)}${campo('repMin', 'Reps mín.', i, it.repMin)}${campo('repMax', 'Reps máx.', i, it.repMax)}${campo('rest', 'Descanso (s)', i, it.rest)}
        </div></div>`).join('') : '<div class="empty"><strong>Nenhum exercício ainda</strong><span>Adicione os exercícios desta ficha.</span></div>';
    };
    /* Guarda o que está digitado (como texto) antes de redesenhar ou validar. */
    const ler = () => {
      host.querySelectorAll('input[data-k]').forEach(inp => { rascunho.itens[+inp.dataset.i][inp.dataset.k] = inp.value; });
      rascunho.nome = layer.querySelector('#fi-nome').value;
      rascunho.foco = layer.querySelector('#fi-foco').value;
    };

    /* Devolve { itens } válidos ou null depois de marcar os erros nos campos. */
    function validar() {
      const erros = [];
      const itens = rascunho.itens.map((it, i) => {
        const caixa = k => host.querySelector(`input[data-i="${i}"][data-k="${k}"]`);
        const sets = inteiro(it.sets), repMin = inteiro(it.repMin), repMax = inteiro(it.repMax), rest = inteiro(it.rest);
        if (!(sets >= 1)) erros.push([caixa('sets'), 'Mínimo 1 série.']);
        else if (sets > LIMITE.sets) erros.push([caixa('sets'), `Máximo ${LIMITE.sets} séries.`]);
        if (!(repMin >= 1)) erros.push([caixa('repMin'), 'Mínimo 1 repetição.']);
        else if (repMin > LIMITE.reps) erros.push([caixa('repMin'), `Máximo ${LIMITE.reps} repetições.`]);
        if (repMax > LIMITE.reps) erros.push([caixa('repMax'), `Máximo ${LIMITE.reps} repetições.`]);
        else if (repMin >= 1 && !(repMax >= repMin)) erros.push([caixa('repMax'), 'O máximo deve ser maior ou igual ao mínimo.']);
        else if (!(repMax >= 1)) erros.push([caixa('repMax'), 'Mínimo 1 repetição.']);
        if (!(rest >= 0)) erros.push([caixa('rest'), 'O descanso não pode ser negativo.']);
        else if (rest > LIMITE.rest) erros.push([caixa('rest'), `Máximo ${LIMITE.rest} segundos.`]);
        return { exerciseId: it.exerciseId, sets, repMin, repMax, rest };
      });
      return { itens, erros };
    }
    const aviso = msg => { const p = layer.querySelector('#fi-erro'); p.textContent = msg; p.hidden = !msg; };

    async function salvar(btn) {
      ler();
      aviso('');
      const nomeInp = layer.querySelector('#fi-nome');
      const nome = rascunho.nome.trim();
      const { itens, erros } = validar();
      let falhou = false;
      if (!rascunho.itens.length) { aviso('Adicione ao menos um exercício.'); falhou = true; }
      [...erros].reverse().forEach(([inp, msg]) => UI.fail(inp, msg)); // o primeiro erro fica com o foco
      if (erros.length) falhou = true;
      if (!nome) { UI.fail(nomeInp, 'Dê um nome à ficha.'); falhou = true; }
      if (falhou) return;
      btn.disabled = true; btn.classList.add('loading');
      try {
        await FF.Cloud.salvarFicha(matriculaId, { ...(ficha ? { id: ficha.id } : {}), nome, foco: rascunho.foco.trim(), itens, ordem: ficha ? ficha.ordem : ordem });
        salvo = true;
        UI.closeModal();
        UI.toast('Ficha salva.');
        FP.render();
      } catch (err) {
        aviso((err && err.message) || 'Não foi possível salvar a ficha.');
        UI.toast((err && err.message) || 'Não foi possível salvar a ficha.', 'bad');
      } finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('loading'); } }
    }

    UI.modal({
      title: ficha ? 'Editar ficha' : 'Nova ficha', width: 680, cls: 'ficha-editor',
      body: `<div class="form-grid">
          <label class="field"><span>Nome</span><input class="input" id="fi-nome" maxlength="30" value="${U.esc(rascunho.nome)}"></label>
          <label class="field"><span>Foco</span><input class="input" id="fi-foco" maxlength="50" placeholder="Ex: Peito e tríceps" value="${U.esc(rascunho.foco)}"></label>
        </div>
        <div id="fi-itens" class="mt"></div>
        <div class="fi-add">
          <label class="field"><span>Exercício</span><select class="input" id="fi-pick">${opcoes()}</select></label>
          <button type="button" class="btn" id="fi-add">${I('plus')} Adicionar exercício</button>
        </div>
        <p class="fi-erro" id="fi-erro" role="alert" hidden></p>`,
      foot: '<button class="btn btn-ghost" data-act="modal-close">Cancelar</button><button class="btn btn-primary" id="fi-salvar">Salvar ficha</button>',
      onClose() { UI.closeModal = original; },
      onOpen(l) {
        layer = l;
        host = l.querySelector('#fi-itens');
        desenhar();
        host.addEventListener('click', e => {
          const b = e.target.closest('[data-m]');
          if (!b) return;
          ler();
          const i = +b.dataset.i, lista = rascunho.itens;
          if (b.dataset.m === 'del') lista.splice(i, 1);
          if (b.dataset.m === 'up' && i > 0) [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]];
          if (b.dataset.m === 'down' && i < lista.length - 1) [lista[i + 1], lista[i]] = [lista[i], lista[i + 1]];
          aviso('');
          desenhar();
        });
        l.querySelector('#fi-add').addEventListener('click', () => {
          ler();
          rascunho.itens.push({ exerciseId: l.querySelector('#fi-pick').value, ...PADRAO });
          aviso('');
          desenhar();
        });
        const btn = l.querySelector('#fi-salvar');
        btn.addEventListener('click', () => salvar(btn));
      },
    });
  }

  FP.Fichas = { abrir };
})();
