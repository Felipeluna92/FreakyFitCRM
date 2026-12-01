/* FreakyFit — sincronização de treinos com a nuvem. Um treino nunca sai de S.d.sessions. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});

  /* Treinos fictícios do antigo modo de exemplo: nunca vão ao servidor nem voltam dele. */
  const ehDemo = s => /^demo-/.test(String(s && s.id));

  const Sync = (FF.Sync = {
    ehDemo,
    pendentes(sessions, enviados, recusados = []) {
      const fora = new Set([...(enviados || []), ...(recusados || [])]);
      return (sessions || []).filter(s => !fora.has(s.id) && !ehDemo(s));
    },
    mesclarTreinos(locais, remotos) {
      const mapa = new Map();
      (remotos || []).forEach(s => mapa.set(s.id, s));
      (locais || []).forEach(s => mapa.set(s.id, s));
      return [...mapa.values()].sort((a, b) => a.startedAt - b.startedAt);
    },
    fichasParaRotinas(fichas) {
      return [...(fichas || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map(f => ({ id: f.id, name: f.nome, focus: f.foco, items: f.itens }));
    },

    /* Envia em ordem. Erro transitório (rede, 5xx): para. Recusa permanente de um treino: registra
       em S.d.recusados e segue. Devolve quantos foram enviados. */
    enviar() {
      if (!emVoo) emVoo = enviarTudo().finally(() => { emVoo = null; });
      return emVoo;
    },
  });

  let emVoo = null;
  async function enviarTudo() {
    {
      /* Sem sessão válida o pedido iria como anon: nada é enviado nem marcado. */
      let u = null;
      try { u = await FF.Cloud.session(); } catch (_) { /* sem sessão */ }
      if (!u) return 0;
      const S = FF.S, d = S.d;
      if (d.demo) return 0; // aparelho no modo de exemplo: nada é enviado
      d.enviados = d.enviados || [];
      d.recusados = d.recusados || [];
      let n = 0;
      for (const s of Sync.pendentes(d.sessions, d.enviados, d.recusados)) {
        try {
          await FF.Cloud.enviarTreino(s);
        } catch (err) {
          if (err && err.permanente) { d.recusados.push(s.id); S.save(); continue; }
          break;
        }
        d.enviados.push(s.id);
        S.save();
        n++;
      }
      return n;
    }
  }
})();
