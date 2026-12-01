/* FreakyFit — matrícula do aluno: fichas da academia, histórico do servidor e permissão para treinar. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});
  const MIN = 60000;

  let fila = Promise.resolve();
  let ultima = 0;

  /* Cada metade busca antes de gravar e falha sozinha: matrícula+fichas e histórico são independentes.
     Devolve true se gravou. O usuário pode ter saído enquanto a rede respondia: não grava dados de outra conta. */
  async function mesmoUsuario(u) {
    const agora = await FF.Cloud.session().catch(() => null);
    return !!agora && agora.userId === u.userId;
  }
  async function buscarMatricula(u) {
    try {
      const matricula = await FF.Cloud.minhaMatricula();
      const fichas = matricula && matricula.ativa ? await FF.Cloud.minhasFichas() : null;
      if (!await mesmoUsuario(u)) return false;
      FF.S.d.matricula = matricula || null;
      if (fichas) FF.S.d.routines = FF.Sync.fichasParaRotinas(fichas);
      FF.S.save();
      return true;
    } catch (_) { return false; }
  }
  async function buscarHistorico(u) {
    try {
      const remotos = (await FF.Cloud.meusTreinos()).filter(s => !FF.Sync.ehDemo(s));
      if (!await mesmoUsuario(u)) return false;
      const d = FF.S.d;
      d.sessions = FF.Sync.mesclarTreinos(d.sessions, remotos);
      d.enviados = d.enviados || [];
      const ja = new Set(d.enviados);
      remotos.forEach(s => { if (!ja.has(s.id)) { ja.add(s.id); d.enviados.push(s.id); } });
      FF.S.save();
      return true;
    } catch (_) { return false; }
  }
  async function buscar() {
    let u = null;
    try { u = await FF.Cloud.session(); } catch (_) { /* sem sessão legível */ }
    if (!u || u.userId !== FF.S.d.ownerId) return; // sessão de outra conta: não grava nos dados locais
    const [a, b] = await Promise.all([buscarMatricula(u), buscarHistorico(u)]);
    if (a && b) ultima = Date.now(); // só um refresh completo adia o próximo
    if (a || b) FF.refresh && FF.refresh();
  }

  FF.Matricula = {
    /* Nunca lança. Chamadas em sequência são enfileiradas, para que uma depois do convite veja o convite. */
    atualizar() {
      fila = fila.then(buscar, buscar);
      return fila;
    },
    /* Para eventos online/visibilidade: no máximo uma vez a cada 60 s. */
    atualizarSePreciso() {
      if (Date.now() - ultima < MIN) return Promise.resolve();
      return FF.Matricula.atualizar();
    },
    podeTreinar: () => !!(FF.S.d.matricula && FF.S.d.matricula.ativa === true),
    academiaNome: () => (FF.S.d.matricula && FF.S.d.matricula.academiaNome) || '',
  };
})();
