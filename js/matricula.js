/* FreakyFit — matrícula do aluno: fichas da academia, histórico do servidor e permissão para treinar. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});
  const MIN = 60000;

  let fila = Promise.resolve();
  let ultima = 0;

  /* Busca tudo antes de gravar: se a rede cair no meio, o cache local fica como estava. */
  async function buscar() {
    let u = null;
    try { u = await FF.Cloud.session(); } catch (_) { /* sem sessão legível */ }
    if (!u) return;
    const S = FF.S;
    try {
      const matricula = await FF.Cloud.minhaMatricula();
      const fichas = matricula && matricula.ativa ? await FF.Cloud.minhasFichas() : null;
      const remotos = await FF.Cloud.meusTreinos();
      /* O usuário pode ter saído enquanto a rede respondia: não grava dados de outra conta. */
      const agora = await FF.Cloud.session().catch(() => null);
      if (!agora || agora.userId !== u.userId) return;
      const d = S.d;
      d.matricula = matricula || null;
      if (fichas) d.routines = FF.Sync.fichasParaRotinas(fichas);
      d.sessions = FF.Sync.mesclarTreinos(d.sessions, remotos);
      d.enviados = d.enviados || [];
      const ja = new Set(d.enviados);
      remotos.forEach(s => { if (!ja.has(s.id)) { ja.add(s.id); d.enviados.push(s.id); } });
      S.save();
      FF.refresh && FF.refresh();
    } catch (_) { /* sem rede ou recusado: mantém o cache */ }
  }

  FF.Matricula = {
    /* Nunca lança. Chamadas em sequência são enfileiradas, para que uma depois do convite veja o convite. */
    atualizar() {
      ultima = Date.now();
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
