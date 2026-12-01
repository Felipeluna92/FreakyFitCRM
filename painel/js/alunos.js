/* FreakyFit — painel: lista de alunos, novo aluno + convite e página do aluno. */
(function () {
  'use strict';
  const FF = window.FF, FP = window.FP;
  const { U, I, UI } = FF;

  const estado = { academiaId: null, filtro: 'ativos', busca: '', lista: null };
  const podeMatricular = () => FP.tem('gestor') || FP.tem('recepcao');
  const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const soDigitos = s => String(s || '').replace(/\D/g, '');

  /* "Hoje", "Ontem", "há N dias" em dias locais. */
  function ultimoTreino(dia) {
    if (!dia) return 'Nunca treinou';
    const n = U.daysBetween(U.parseDay(dia), new Date());
    if (n <= 0) return 'Hoje';
    if (n === 1) return 'Ontem';
    return `há ${n} dias`;
  }

  /* Volume e séries calculados aqui: o painel não carrega o store do app. */
  const seriesValidas = e => (e.sets || []).filter(s => s.done && s.w >= 0 && s.r > 0);
  const volume = s => (s.exercises || []).reduce((t, e) => t + seriesValidas(e).reduce((a, x) => a + x.w * x.r, 0), 0);
  const nSeries = s => (s.exercises || []).reduce((t, e) => t + seriesValidas(e).length, 0);

  const situacao = ativa => `<span class="badge-sit ${ativa ? 'ok' : 'off'}">${ativa ? 'Ativo' : 'Inativo'}</span>`;

  /* ---------- Convite ---------- */
  function linkConvite(codigo) { return `${location.origin}/?convite=${codigo}`; }
  function linkWhatsApp(a, link) {
    let digitos = soDigitos(a.telefone).replace(/^0+/, ''); // zero de tronco
    if (/^55\d{10,11}$/.test(digitos)) digitos = digitos.slice(2); // já traz o código do país
    if (!digitos) return null;
    const texto = `Olá, ${a.nome}! Seu acesso ao FreakyFit da ${FP.academia.nome}: ${link}`;
    return `https://wa.me/55${digitos}?text=${encodeURIComponent(texto)}`;
  }
  function conviteHtml(a) {
    const link = linkConvite(a.conviteCodigo), wa = linkWhatsApp(a, link);
    return `<div class="convite">
      <label class="field"><span>Link de convite</span><input class="input" readonly data-convite-link value="${U.esc(link)}"></label>
      <div class="row convite-acoes">
        <button type="button" class="btn" data-act="convite-copiar">${I('check')} Copiar</button>
        ${wa ? `<a class="btn btn-primary" href="${U.esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      </div>
      <p class="muted convite-dica">O aluno abre o link, cria a conta e fica ligado a esta academia.</p>
    </div>`;
  }

  /* ---------- Lista ---------- */
  function filtrar() {
    const q = semAcento(estado.busca).trim(), qd = soDigitos(estado.busca);
    return (estado.lista || []).filter(a => {
      if (estado.filtro === 'ativos' && !a.ativa) return false;
      if (estado.filtro === 'inativos' && a.ativa) return false;
      if (!q) return true;
      return semAcento(a.nome).includes(q) || (!!qd && soDigitos(a.telefone).includes(qd));
    });
  }
  const linha = a => `<a class="aluno-row" href="#/aluno/${U.esc(a.matriculaId)}">
      <span class="aluno-nome"><strong>${U.esc(a.nome)}</strong>${a.telefone ? `<small>${U.esc(a.telefone)}</small>` : ''}${a.ativa && !a.alunoVinculado ? '<small class="pend">Convite pendente</small>' : ''}</span>
      <span class="aluno-col" data-rot="Professor">${a.professorNome ? U.esc(a.professorNome) : '<span class="muted">Sem professor</span>'}</span>
      <span class="aluno-col" data-rot="Situação">${situacao(a.ativa)}</span>
      <span class="aluno-col" data-rot="Último treino">${U.esc(ultimoTreino(a.ultimaPresenca))}</span>
    </a>`;
  function desenharLista() {
    const box = UI.$('#alunos-lista');
    if (!box) return;
    if (estado.lista === null) return;
    const itens = filtrar();
    box.innerHTML = itens.length
      ? `<div class="aluno-head" aria-hidden="true"><span>Aluno</span><span>Professor</span><span>Situação</span><span>Último treino</span></div>${itens.map(linha).join('')}`
      : `<div class="empty"><strong>${estado.lista.length ? 'Nenhum aluno encontrado' : 'Nenhum aluno ainda'}</strong><span>${estado.lista.length ? 'Ajuste a busca ou o filtro.' : 'Cadastre o primeiro aluno para gerar o link de convite.'}</span></div>`;
  }
  async function carregarLista() {
    const box = UI.$('#alunos-lista');
    const ac = FP.academia;
    if (!box || !ac) return;
    try {
      const lista = await FF.Cloud.listarAlunos(ac.id);
      if (!box.isConnected || FP.academia !== ac) return;
      estado.lista = lista;
      desenharLista();
    } catch (err) {
      if (box.isConnected) box.innerHTML = '<p class="muted">Não foi possível carregar os alunos.</p>';
      UI.toast(err.message, 'bad');
    }
  }

  FP.paginas.alunos = {
    titulo: 'Alunos',
    render() {
      if (estado.academiaId !== FP.academia.id) Object.assign(estado, { academiaId: FP.academia.id, filtro: 'ativos', busca: '', lista: null });
      const seg = [['ativos', 'Ativos'], ['inativos', 'Inativos'], ['todos', 'Todos']]
        .map(([v, r]) => `<button type="button" data-act="alunos-filtro" data-v="${v}" class="${estado.filtro === v ? 'on' : ''}" aria-pressed="${estado.filtro === v}">${r}</button>`).join('');
      return `<div class="page-head"><div><span class="eyebrow">${U.esc(FP.academia.nome)}</span><h1 class="page-title">Alunos</h1></div>
          ${podeMatricular() ? `<button type="button" class="btn btn-primary" data-act="aluno-novo">${I('plus')} Novo aluno</button>` : ''}</div>
        <article class="card">
          <div class="alunos-filtros">
            <label class="field"><span>Buscar</span><input class="input" id="alunos-busca" type="search" placeholder="Nome ou telefone" autocomplete="off" value="${U.esc(estado.busca)}"></label>
            <div class="seg" role="group" aria-label="Situação">${seg}</div>
          </div>
          <div id="alunos-lista" class="alunos-lista"><p class="muted">Carregando…</p></div>
        </article>`;
    },
    depois() {
      UI.$('#alunos-busca').addEventListener('input', e => { estado.busca = e.target.value; desenharLista(); });
      if (estado.lista !== null) desenharLista();
      carregarLista();
    },
  };

  FP.actions['alunos-filtro'] = el => {
    estado.filtro = el.dataset.v;
    document.querySelectorAll('[data-act=alunos-filtro]').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    desenharLista();
  };

  /* ---------- Novo aluno ---------- */
  FP.actions['aluno-novo'] = async el => {
    if (el.disabled) return;
    el.disabled = true;
    let equipe;
    try { equipe = await FF.Cloud.listarEquipe(FP.academia.id); }
    catch (err) { UI.toast(err.message, 'bad'); return; }
    finally { el.disabled = false; }
    const professores = equipe.filter(m => m.papeis.includes('professor'));
    UI.modal({
      title: 'Novo aluno', width: 480,
      body: `<form data-form="aluno-novo" class="stack" novalidate>
        <label class="field"><span>Nome</span><input class="input" name="nome" maxlength="80" autocomplete="off"></label>
        <label class="field"><span>Telefone</span><input class="input" name="telefone" type="tel" inputmode="tel" maxlength="30" autocomplete="off" placeholder="(11) 91234-5678"></label>
        <label class="field"><span>Professor</span><select class="input" name="professor"><option value="">Sem professor</option>${professores.map(p => `<option value="${U.esc(p.userId)}">${U.esc(p.nome || p.email)}</option>`).join('')}</select></label>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn btn-ghost" data-act="modal-close">Cancelar</button><button class="btn btn-primary">Cadastrar aluno</button></div>
      </form>`,
    });
  };

  FP.forms['aluno-novo'] = async (v, form) => {
    const nome = (v.nome || '').trim();
    if (!nome) { UI.fail(form.elements.nome, 'Informe o nome do aluno.'); return; }
    const btn = form.querySelector('button:not([type=button])');
    btn.disabled = true; btn.classList.add('loading');
    try {
      const telefone = (v.telefone || '').trim();
      const r = await FF.Cloud.criarAluno(FP.academia.id, { nome, telefone, professorId: v.professor || null });
      UI.toast('Aluno cadastrado.');
      const corpo = form.closest('.modal-body');
      if (corpo && corpo.isConnected) {
        corpo.innerHTML = `<p class="convite-titulo"><strong>${U.esc(nome)}</strong> foi cadastrado. Envie o convite:</p>${conviteHtml({ nome, telefone, conviteCodigo: r.conviteCodigo })}
          <div class="row" style="justify-content:flex-end;margin-top:14px"><button type="button" class="btn" data-act="modal-close">Concluir</button></div>`;
      }
      if (UI.$('#alunos-lista')) carregarLista();
    } catch (err) {
      UI.toast(err.message, 'bad');
    } finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('loading'); } }
  };

  FP.actions['convite-copiar'] = async el => {
    const input = el.closest('.convite').querySelector('[data-convite-link]');
    try {
      await navigator.clipboard.writeText(input.value);
      UI.toast('Link copiado.');
    } catch (_) {
      input.focus(); input.select();
      UI.toast('Selecione o link e copie.', 'bad');
    }
  };

  /* ---------- Página do aluno ---------- */
  let atual = null; // { mid, aluno, fichas }

  const quando = ms => `${U.dateFull(ms)}, ${new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  function resumoFicha(f) {
    const nomes = FF.Data.LIBRARY;
    return (Array.isArray(f.itens) ? f.itens : []).filter(i => i && typeof i === 'object').map(i => `${U.esc((nomes.find(e => e.id === i.exerciseId) || { name: 'Exercício removido' }).name)} <span class="muted">${U.esc(i.sets)}×${U.esc(i.repMin === i.repMax ? i.repMin : `${i.repMin}-${i.repMax}`)} · ${U.esc(i.rest)}s</span>`).join('<br>');
  }

  function desenharAluno(root, { aluno: a, treinos, presencas, fichas }) {
    const pode = FP.tem('gestor') || (FP.tem('professor') && !!a.professorId && a.professorId === FP.sessao.userId);
    const recentes = presencas.filter(d => U.daysBetween(U.parseDay(d), new Date()) < 30);
    const lista = treinos.slice().sort((x, y) => y.startedAt - x.startedAt);
    root.innerHTML = `
      <a class="card-link voltar" href="#/alunos">Voltar para Alunos</a>
      <div class="page-head"><div><span class="eyebrow">${U.esc(FP.academia.nome)}</span><h1 class="page-title">${U.esc(a.nome)}</h1></div>
        ${podeMatricular() && a.ativa ? '<button type="button" class="btn btn-danger" data-act="aluno-desativar">Desativar matrícula</button>' : ''}</div>
      <div class="stack">
        <article class="card"><h2 class="section-title">Dados</h2>
          <dl class="dados">
            <div><dt>Situação</dt><dd>${situacao(a.ativa)}</dd></div>
            <div><dt>Telefone</dt><dd>${a.telefone ? U.esc(a.telefone) : '<span class="muted">Não informado</span>'}</dd></div>
            <div><dt>Professor</dt><dd>${a.professorNome ? U.esc(a.professorNome) : '<span class="muted">Sem professor</span>'}</dd></div>
            <div><dt>Último treino</dt><dd>${U.esc(ultimoTreino(a.ultimaPresenca))}</dd></div>
          </dl></article>
        ${a.ativa && !a.alunoVinculado ? `<article class="card" id="aluno-convite"><h2 class="section-title">Convite pendente</h2><p class="muted" style="margin:6px 0 14px">${U.esc(a.nome)} ainda não abriu o convite.</p>${conviteHtml(a)}</article>` : ''}
        <article class="card"><h2 class="section-title">Presenças nos últimos 30 dias</h2>
          <p class="muted" style="margin:6px 0 12px" id="aluno-presencas-n">${U.plural(recentes.length, 'presença', 'presenças')}</p>
          ${recentes.length ? `<div class="dias">${recentes.map(d => `<span class="dia">${U.esc(U.dateShort(d))}</span>`).join('')}</div>` : ''}</article>
        <article class="card"><h2 class="section-title">Treinos</h2>
          <div id="aluno-treinos">${lista.length ? lista.map(s => `<div class="treino-row"><div><strong>${U.esc(s.name || 'Treino livre')}</strong><small>${U.esc(quando(s.startedAt))}</small></div>
              <span class="treino-num">${U.esc(U.plural(nSeries(s), 'série', 'séries'))} · ${U.esc(U.num(volume(s), 0))} kg</span></div>`).join('') : '<p class="muted" style="margin-top:8px">Nenhum treino registrado.</p>'}</div></article>
        <article class="card"><div class="card-head"><h2 class="section-title">Fichas</h2>
          ${pode ? `<button type="button" class="btn" data-act="ficha-nova">${I('plus')} Nova ficha</button>` : ''}</div>
          <div id="aluno-fichas">${fichas.length ? fichas.map(f => `<div class="ficha-row" data-ficha="${U.esc(f.id)}">
            <div class="row between"><div style="min-width:0"><strong>${U.esc(f.nome)}</strong>${f.foco ? `<small>${U.esc(f.foco)}</small>` : ''}</div>
              ${pode ? `<span class="row" style="gap:0;flex:none"><button type="button" class="icon-btn" data-act="ficha-editar" data-id="${U.esc(f.id)}" aria-label="Editar ficha ${U.esc(f.nome)}">${I('edit')}</button><button type="button" class="icon-btn danger" data-act="ficha-excluir" data-id="${U.esc(f.id)}" aria-label="Excluir ficha ${U.esc(f.nome)}">${I('trash')}</button></span>` : ''}</div>
            <p class="ficha-itens">${resumoFicha(f) || '<span class="muted">Sem exercícios</span>'}</p></div>`).join('') : '<p class="muted" style="margin-top:8px">Nenhuma ficha ainda.</p>'}</div></article>
      </div>`;
  }

  async function carregarAluno(mid) {
    const root = UI.$('#aluno-root');
    const ac = FP.academia;
    if (!root || !ac) return;
    const vivo = () => root.isConnected && root.dataset.mid === mid && FP.academia === ac;
    try {
      const [lista, treinos, presencas, fichas] = await Promise.all([
        FF.Cloud.listarAlunos(ac.id), FF.Cloud.treinosDoAluno(mid), FF.Cloud.presencasDoAluno(mid), FF.Cloud.fichasDoAluno(mid),
      ]);
      if (!vivo()) return;
      const aluno = lista.find(x => x.matriculaId === mid);
      if (!aluno) { root.innerHTML = '<a class="card-link voltar" href="#/alunos">Voltar para Alunos</a><article class="card"><p class="muted">Aluno não encontrado.</p></article>'; return; }
      atual = { mid, aluno, fichas };
      desenharAluno(root, { aluno, treinos, presencas, fichas });
    } catch (err) {
      if (!vivo()) return;
      root.innerHTML = '<a class="card-link voltar" href="#/alunos">Voltar para Alunos</a><article class="card"><p class="muted">Não foi possível carregar o aluno.</p></article>';
      UI.toast(err.message, 'bad');
    }
  }

  FP.paginas.aluno = {
    titulo: 'Aluno',
    render: ([mid = '']) => `<div id="aluno-root" data-mid="${U.esc(mid)}"><p class="muted">Carregando…</p></div>`,
    depois: ([mid = '']) => { atual = null; carregarAluno(mid); },
  };

  const mesmo = () => atual && UI.$('#aluno-root') && UI.$('#aluno-root').dataset.mid === atual.mid;
  FP.actions['aluno-desativar'] = async () => {
    if (!mesmo()) return;
    const { mid, aluno } = atual;
    if (!await UI.confirm({ title: 'Desativar matrícula?', text: `${aluno.nome} deixará de ter acesso à academia. O histórico é mantido.`, ok: 'Desativar', danger: true })) return;
    try {
      await FF.Cloud.desativarMatricula(mid);
      UI.toast('Matrícula desativada.');
      FP.render();
    } catch (err) { UI.toast(err.message, 'bad'); }
  };
  FP.actions['ficha-nova'] = () => { if (mesmo()) FP.Fichas.abrir(atual.mid, null, { ordem: atual.fichas.reduce((m, f) => Math.max(m, f.ordem), -1) + 1 }); };
  FP.actions['ficha-editar'] = el => {
    if (!mesmo()) return;
    const f = atual.fichas.find(x => x.id === el.dataset.id);
    if (f) FP.Fichas.abrir(atual.mid, f);
  };
  FP.actions['ficha-excluir'] = async el => {
    if (!mesmo()) return;
    const f = atual.fichas.find(x => x.id === el.dataset.id);
    if (!f) return;
    if (!await UI.confirm({ title: 'Excluir ficha?', text: `A ficha "${f.nome}" será removida do aluno.`, ok: 'Excluir', danger: true })) return;
    try {
      await FF.Cloud.excluirFicha(f.id);
      UI.toast('Ficha excluída.');
      FP.render();
    } catch (err) { UI.toast(err.message, 'bad'); }
  };
})();
