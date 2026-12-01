/* FreakyFit — sincronização de treinos com a nuvem. Um treino nunca sai de S.d.sessions. */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});

  const texto = v => (v === null || v === undefined ? '' : String(v));
  const numero = v => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN);
  const inteiro = (v, min, max, padrao) => {
    const n = numero(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : padrao;
  };
  function itemFicha(i) {
    if (!i || typeof i !== 'object' || Array.isArray(i)) return null;
    if (typeof i.exerciseId !== 'string' || !i.exerciseId.trim() || i.exerciseId.length > 100) return null;
    const repMin = inteiro(i.repMin, 1, 100, 8);
    return {
      exerciseId: i.exerciseId,
      sets: inteiro(i.sets, 1, 20, 3),
      repMin,
      repMax: Math.max(repMin, inteiro(i.repMax, 1, 100, 12)),
      rest: inteiro(i.rest, 0, 900, 90),
    };
  }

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
    /* A ficha vem de outra pessoa (o professor): só passam exerciseId texto e números inteiros
       dentro dos limites da migração fichas_validacao. Item sem exerciseId válido é descartado. */
    fichasParaRotinas(fichas) {
      return [...(fichas || [])].sort((a, b) => (a.ordem || 0) - (b.ordem || 0))
        .map(f => ({
          id: String(f.id), name: texto(f.nome), focus: texto(f.foco),
          items: (Array.isArray(f.itens) ? f.itens : []).map(itemFicha).filter(Boolean),
        }));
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
      const S = FF.S, d = S.d;
      /* A sessão guardada tem de ser do dono dos dados locais (outra aba pode ter trocado de conta). */
      if (!u || u.userId !== d.ownerId) return 0;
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
