/* FreakyFit — painel: página Equipe (só gestor). Lista, adiciona por e-mail e remove papéis. */
(function () {
  'use strict';
  const FF = window.FF, FP = window.FP;
  const { U, I, UI } = FF;
  const ROTULO = { gestor: 'Gestor', recepcao: 'Recepção', professor: 'Professor' };

  const linha = (m, academiaId) => `<div class="membro" data-user="${U.esc(m.userId)}">
    <div class="membro-info"><strong>${U.esc(m.nome || m.email)}</strong><span>${U.esc(m.email)}</span></div>
    <div class="papeis">${m.papeis.map(p => `<span class="papel">${U.esc(ROTULO[p] || p)}<button type="button" class="icon-btn danger" data-act="equipe-remover" data-user="${U.esc(m.userId)}" data-papel="${U.esc(p)}" aria-label="Remover papel ${U.esc(ROTULO[p] || p)} de ${U.esc(m.nome || m.email)}">${I('x')}</button></span>`).join('')}</div>
  </div>`;

  /* Recarrega a lista; ignora a resposta se a academia ou a página mudou enquanto esperava. */
  async function carregar() {
    const box = UI.$('#equipe-lista');
    const ac = FP.academia;
    if (!box || !ac) return;
    try {
      const lista = await FF.Cloud.listarEquipe(ac.id);
      if (!box.isConnected || FP.academia !== ac) return;
      box.innerHTML = lista.length ? lista.map(m => linha(m, ac.id)).join('') : '<p class="muted">Nenhum membro ainda.</p>';
    } catch (err) {
      if (box.isConnected) box.innerHTML = '<p class="muted">Não foi possível carregar a equipe.</p>';
      UI.toast(err.message, 'bad');
    }
  }

  FP.paginas.equipe = {
    titulo: 'Equipe',
    papel: 'gestor',
    render: () => `<div class="page-head"><div><span class="eyebrow">${U.esc(FP.academia.nome)}</span><h1 class="page-title">Equipe</h1></div></div>
      <div class="stack">
        <article class="card">
          <h2 class="section-title" style="margin-bottom:6px">Adicionar à equipe</h2>
          <p class="muted" style="margin-bottom:14px">A pessoa precisa ter criado uma conta no painel com este e-mail.</p>
          <form data-form="equipe-add" class="equipe-add" novalidate>
            <label class="field"><span>E-mail</span><input class="input" type="email" name="email" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email"></label>
            <label class="field"><span>Papel</span><select class="input" name="papel">
              <option value="gestor">Gestor</option><option value="recepcao">Recepção</option><option value="professor" selected>Professor</option>
            </select></label>
            <button class="btn btn-primary">Adicionar</button>
          </form>
        </article>
        <article class="card"><h2 class="section-title" style="margin-bottom:6px">Membros</h2><div id="equipe-lista"><p class="muted">Carregando…</p></div></article>
      </div>`,
    depois: carregar,
  };

  FP.forms['equipe-add'] = async (v, form) => {
    const email = (v.email || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { UI.fail(form.elements.email); UI.toast('Digite um e-mail válido.', 'bad'); return; }
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      await FF.Cloud.adicionarMembro(FP.academia.id, email, v.papel);
      UI.toast(`${ROTULO[v.papel]} adicionado.`);
      form.elements.email.value = '';
      await carregar();
    } catch (err) { UI.toast(err.message, 'bad'); }
    finally { btn.disabled = false; }
  };

  FP.actions['equipe-remover'] = async el => {
    const { user, papel } = el.dataset;
    const nome = el.closest('.membro').querySelector('strong').textContent;
    if (!await UI.confirm({ title: 'Remover papel?', text: `${nome} deixará de ser ${ROTULO[papel] || papel} nesta academia.`, ok: 'Remover', danger: true })) return;
    try {
      await FF.Cloud.removerMembro(FP.academia.id, user, papel);
      UI.toast('Papel removido.');
      await carregar();
    } catch (err) { UI.toast(err.message, 'bad'); }
  };
})();
