/* FreakyFit — telas */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, S, UI } = FF;
  const V = (FF.Views = {});
  const vs = (FF.vs = { exId: null, metric: 'e1rm', range: '90', month: null, day: null, weightRange: '90' });
  const esc = U.esc;

  const counted = (value, dec, text) => `<span data-count="${value}" data-dec="${dec}">${text}</span>`;
  const empty = (icon, title, sub, cta = '') => `<div class="empty"><span class="empty-ico">${I(icon)}</span><strong>${esc(title)}</strong><span>${esc(sub)}</span>${cta}</div>`;
  const stat = ({ label, icon, val, unit, foot, bar }) => `<article class="card stat reveal">
    <div class="stat-top"><span>${esc(label)}</span><span class="stat-ico">${I(icon)}</span></div>
    <div><div class="stat-val num">${val}${unit ? `<small>${esc(unit)}</small>` : ''}</div></div>
    ${bar != null ? `<div class="mini-track"><i style="--p:${U.clamp(bar, 0, 100)}%"></i></div>` : ''}
    <div class="stat-foot">${foot || ''}</div>
  </article>`;
  const head = (eyebrow, title, sub, right = '') => `<header class="page-head reveal"><div><span class="eyebrow">${esc(eyebrow)}</span><h1 class="page-title">${esc(title)}</h1>${sub ? `<p class="page-sub">${esc(sub)}</p>` : ''}</div>${right}</header>`;
  const seg = (act, value, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button data-act="${act}" data-v="${v}" class="${v === value ? 'on' : ''}" aria-pressed="${v === value}">${l}</button>`).join('')}</div>`;
  const startBtn = (id, cls = 'btn-lg') => (S.d.active
    ? `<button class="btn btn-primary ${cls}" data-act="s-open">${I('play')} Voltar ao treino</button>`
    : !FF.Matricula.podeTreinar() ? ''
    : `<button class="btn btn-primary hold-btn ${cls}" data-hold data-id="${esc(id || '')}" aria-label="Segure para iniciar o treino"><span class="hold-fill"></span><span class="hold-label">${I('play')} Segure para iniciar</span></button>`);
  const demoBanner = () => (S.d.demo ? `<div class="banner reveal"><span>Você está vendo <b>dados de exemplo</b>. Explore à vontade.</span><button class="btn btn-primary" data-act="demo-exit">Começar com os meus dados</button></div>` : '');

  const hintOff = () => { try { return localStorage.getItem('ff.hint.install') === '1'; } catch (_) { return false; } };
  const protectBanner = () => {
    if (S.d.demo) return '';
    if (!S.installed() && window.matchMedia('(pointer: coarse)').matches && !hintOff()) {
      return `<div class="banner reveal"><span><b>Instale o FreakyFit</b> na tela inicial para proteger seus dados e treinar sem internet.</span><span class="row"><button class="btn btn-ghost" data-act="install-later">Agora não</button><button class="btn btn-primary" data-act="install-open">Instalar</button></span></div>`;
    }
    const stale = !S.d.lastBackupAt || Date.now() - S.d.lastBackupAt > 14 * 864e5;
    if (S.d.sessions.length >= 3 && stale) {
      return `<div class="banner reveal"><span>Guarde uma <b>cópia fora do celular</b>. Ela salva seu histórico se você trocar ou perder o aparelho.</span><button class="btn btn-primary" data-act="backup-export">${I('download')} Salvar backup</button></div>`;
    }
    return '';
  };

  /* ---------- Início ---------- */
  V.home = () => {
    const p = S.d.profile, next = S.nextRoutine(), wk = S.week(0), prev = S.week(-1), streak = S.streak();
    const cur = S.currentWeight(), goal = S.goal(), prs = S.allPRs().slice(0, 4);
    const delta = prev.volume ? ((wk.volume - prev.volume) / prev.volume) * 100 : null;
    const firstName = (p.name || '').trim().split(/\s+/)[0];

    let heroLift = null;
    if (next) {
      const it = next.items.find(i => S.ex(i.exerciseId).bar);
      if (it) { const sug = S.suggest(it.exerciseId, it); heroLift = { name: S.ex(it.exerciseId).name, w: sug ? sug.w : S.d.settings.bar, sug }; }
    }
    const nameParts = next ? next.name.split(' ') : [];
    const heroName = next ? (nameParts.length > 1 ? `${esc(nameParts.slice(0, -1).join(' '))} <em>${esc(nameParts[nameParts.length - 1])}</em>` : `<em>${esc(next.name)}</em>`) : 'Monte sua <em>ficha</em>';
    const estimate = next ? next.items.reduce((t, i) => t + i.sets * (0.75 + i.rest / 60), 0) : 0;

    const volParts = wk.volume >= 1000 ? [wk.volume / 1000, 1, 't'] : [wk.volume, 0, 'kg'];
    const deltaHtml = delta === null ? 'Sem base na semana passada' : `<span class="delta ${delta < 0 ? 'neg' : ''}">${I(delta < 0 ? 'down' : 'up')}${U.num(Math.abs(delta), 0)}%</span> vs. semana passada`;

    return `<div class="page">
      ${demoBanner()}
      ${protectBanner()}
      <header class="page-head reveal">
        <div><span class="eyebrow">${esc(U.WEEKDAYS[new Date().getDay()])}, ${esc(U.dateShort(new Date()))}</span>
        <h1 class="page-title">${esc(U.greeting())}${firstName ? `, ${esc(firstName)}` : ''}</h1></div>
        <a class="icon-btn mobile-only" href="#/ajustes" aria-label="Ajustes">${I('settings')}</a>
      </header>

      <section class="card hero reveal">
        <div>
          <span class="eyebrow">${next ? 'Próximo treino' : 'Comece aqui'}</span>
          <h2 class="hero-title">${heroName}</h2>
          ${next ? `<p class="muted">${esc(next.focus)}</p>
          <div class="hero-meta"><span>${I('dumbbell')}${U.plural(next.items.length, 'exercício', 'exercícios')}</span><span>${I('list')}${U.plural(next.items.reduce((t, i) => t + i.sets, 0), 'série', 'séries')}</span><span>${I('clock')}cerca de ${U.duration(estimate * 60000)}</span></div>
          <div class="row wrap">${startBtn(next.id)}<a class="btn btn-lg btn-ghost" href="#/treinar">Ver fichas</a></div>${FF.Matricula.podeTreinar() || S.d.active ? '' : '<p class="muted" style="margin-top:12px">Você não está matriculado em nenhuma academia. <a href="#/treinar">Tenho um convite</a></p>'}`
          : FF.Matricula.podeTreinar()
            ? `<p class="muted" style="margin:10px 0 18px">Sua ficha está sendo preparada. Enquanto isso, faça um treino livre.</p><button class="btn btn-primary btn-lg" data-act="s-start">${I('bolt')} Treino livre</button>`
            : `<p class="muted" style="margin:10px 0 18px">Você não está matriculado em nenhuma academia.</p><button class="btn btn-primary btn-lg" data-act="mat-convite">Tenho um convite</button>`}
        </div>
        <div class="hero-lift">
          <canvas class="bar3d" data-kg="${heroLift ? heroLift.w : S.d.settings.bar}" role="img" aria-label="Barra 3D com ${U.num(heroLift ? heroLift.w : S.d.settings.bar, 2)} quilos. Arraste para girar."></canvas>
          ${heroLift ? `<div class="hero-lift-load num">${U.num(heroLift.w, 2)} <small>kg</small></div><div class="hero-lift-caption">${esc(heroLift.name)} · ${heroLift.sug ? (heroLift.sug.kind === 'up' ? 'hora de subir a carga' : heroLift.sug.kind === 'down' ? 'carga de recuperação' : 'carga sugerida') : 'comece com a barra'}</div>` : ''}
          <span class="bar-hint">Arraste a barra para girar</span>
        </div>
      </section>

      ${FF.Widgets.weekStrip()}
      ${FF.Widgets.levelCard()}

      <section class="grid g-4 mt">
        ${stat({ label: 'Treinos na semana', icon: 'target', val: `${counted(wk.count, 0, wk.count)}<small>/ ${p.weeklyGoal}</small>`, bar: (wk.count / (p.weeklyGoal || 1)) * 100, foot: wk.count >= p.weeklyGoal ? 'Meta semanal batida' : `Faltam ${U.plural(p.weeklyGoal - wk.count, 'treino', 'treinos')}` })}
        ${stat({ label: 'Volume da semana', icon: 'bolt', val: counted(volParts[0], volParts[1], U.num(volParts[0], volParts[1])), unit: volParts[2], foot: deltaHtml })}
        ${stat({ label: 'Sequência', icon: 'flame', val: counted(streak, 0, streak), unit: streak === 1 ? 'semana' : 'semanas', foot: 'Semanas seguidas na meta' })}
        ${stat({ label: 'Peso atual', icon: 'body', val: cur != null ? counted(cur, 1, U.num(cur)) : '—', unit: cur != null ? 'kg' : '', foot: goal ? (goal.reached ? 'Meta alcançada' : `Faltam ${U.num(goal.left)} kg para ${U.num(goal.target)} kg`) : '<a class="card-link" href="#/corpo">Definir meta</a>' })}
      </section>

      <section class="grid g-main mt">
        <div class="stack">
          <article class="card reveal"><div class="card-head"><h2 class="section-title">Volume por semana</h2><a class="card-link" href="#/progresso">Progresso ${I('right')}</a></div><div class="chart" id="c-weekly"></div></article>
          <article class="card reveal"><div class="card-head"><h2 class="section-title">Consistência</h2><span class="small dim">últimas 18 semanas</span></div>${FF.Charts.heatmap(18)}</article>
        </div>
        <div class="stack">
          <article class="card reveal"><div class="card-head"><h2 class="section-title">Meta de peso</h2><a class="card-link" href="#/corpo">Detalhes ${I('right')}</a></div>
            ${goal ? `<div class="goal-layout">${UI.ring(goal.pct, { size: 148, center: `<strong>${U.num(goal.pct, 0)}%</strong><span>concluído</span>` })}
              <div class="goal-facts"><div class="fact"><span>Início</span><strong>${U.num(goal.start)} kg</strong></div><div class="fact"><span>Atual</span><strong>${U.num(goal.cur)} kg</strong></div><div class="fact"><span>Meta</span><strong>${U.num(goal.target)} kg</strong></div><div class="fact"><span>Previsão</span><strong>${goal.reached ? 'Alcançada' : goal.eta ? U.dateShort(goal.eta) : 'Sem dados'}</strong></div></div></div>`
            : empty('target', 'Sem meta definida', 'Defina seu peso alvo para ver a previsão.', '<a class="btn" href="#/corpo">Definir meta</a>')}
          </article>
          <article class="card reveal"><div class="card-head"><h2 class="section-title">Recordes recentes</h2></div>
            ${prs.length ? `<div class="list">${prs.map(x => `<div class="list-item"><span class="li-ico">${I('trophy')}</span><span class="li-main"><span class="li-title">${esc(S.ex(x.exerciseId).name)}</span><span class="li-sub">${esc(U.relDay(x.at))} · +${U.num(x.gain, 2)} kg</span></span><span class="li-end"><strong>${U.num(x.w, 2)} kg</strong><span class="small dim">× ${x.r}</span></span></div>`).join('')}</div>`
            : empty('trophy', 'Nenhum recorde ainda', 'Supere uma carga anterior e ele aparece aqui.')}
          </article>
        </div>
      </section>
    </div>`;
  };
  V.home.after = () => {
    const weeks = S.weeks(10);
    FF.Charts.bars(UI.$('#c-weekly'), {
      label: 'Volume levantado nas últimas 10 semanas',
      data: weeks.map((w, i) => ({ label: U.dateShort(w.start), value: w.volume, count: w.count, current: i === weeks.length - 1 })),
      fmt: v => (v >= 1000 ? `${U.num(v / 1000, 1)}t` : U.num(v, 0)),
      tip: d => `<b>Semana de ${esc(d.label)}</b><div><span>Volume</span><strong>${U.tons(d.value)}</strong></div><div><span>Treinos</span><strong>${d.count}</strong></div>`,
    });
  };

  /* ---------- Treinar ---------- */
  V.train = () => {
    const rs = S.d.routines, next = S.nextRoutine();
    const letter = r => { const parts = r.name.trim().split(/\s+/); const l = parts[parts.length - 1]; return esc(l.length <= 2 ? l.toUpperCase() : r.name.trim()[0].toUpperCase()); };
    const pode = FF.Matricula.podeTreinar();
    const semMatricula = `<div class="card reveal">${empty('dumbbell', 'Você não está matriculado em nenhuma academia', 'Peça o convite à sua academia para receber sua ficha e treinar.', `<button class="btn btn-primary" data-act="mat-convite">Tenho um convite</button>`)}</div>`;
    const vazio = `<div class="card reveal">${empty('dumbbell', 'Sua ficha está sendo preparada', 'Quando sua academia montar a ficha, ela aparece aqui.', `<button class="btn btn-primary" data-act="s-start">${I('bolt')} Treino livre</button>`)}</div>`;
    return `<div class="page">
      ${head(pode ? FF.Matricula.academiaNome() || 'Treinar' : 'Treinar', 'Suas fichas', pode ? 'Escolha a ficha da sua academia ou comece um treino livre.' : 'Você precisa estar matriculado para treinar.', pode && rs.length ? `<div class="row wrap"><button class="btn" data-act="s-start">${I('bolt')} Treino livre</button></div>` : '')}
      ${pode ? '' : semMatricula}
      ${S.d.active ? `<div class="banner reveal"><span>Treino em andamento: <b>${esc(S.d.active.name)}</b></span><button class="btn btn-primary" data-act="s-open">Voltar ao treino</button></div>` : ''}
      ${rs.length ? `<section class="grid g-3">${rs.map(r => `<article class="card routine-card reveal">
        <div class="row between" style="align-items:flex-start"><span class="routine-letter">${letter(r)}</span>
          <span class="row" style="gap:0">${next && next.id === r.id ? '<span class="badge" style="margin-right:6px">Próximo</span>' : ''}
          </span></div>
        <div><h2 class="section-title">${esc(r.name)}</h2><span class="small dim">${esc(r.focus || 'Sem foco definido')}</span></div>
        <ul class="routine-ex">${r.items.slice(0, 4).map(i => `<li>${i.sets}× ${esc(S.ex(i.exerciseId).name)}</li>`).join('')}${r.items.length > 4 ? `<li class="dim">+ ${r.items.length - 4} exercícios</li>` : ''}</ul>
        ${startBtn(r.id, 'btn-block')}
      </article>`).join('')}</section>` : pode ? vazio : ''}
      <h2 class="section-title reveal" style="margin:28px 0 12px">Ferramentas</h2>
      <section class="grid g-2">
        <button class="card reveal" data-act="tool-plates" style="text-align:left"><div class="row"><span class="li-ico">${I('plate')}</span><span><strong>Calculadora de anilhas</strong><br><span class="small dim">Veja exatamente o que colocar em cada lado da barra</span></span></div></button>
        <button class="card reveal" data-act="tool-1rm" style="text-align:left"><div class="row"><span class="li-ico">${I('trend')}</span><span><strong>Calculadora de 1RM</strong><br><span class="small dim">Estime sua força máxima e as cargas por intensidade</span></span></div></button>
      </section>
    </div>`;
  };

  /* ---------- Progresso ---------- */
  const trained = () => {
    const seen = new Map();
    S.desc().forEach(s => s.exercises.forEach(e => { if (!seen.has(e.exerciseId)) seen.set(e.exerciseId, s.startedAt); }));
    return [...seen.keys()];
  };
  V.progress = () => {
    const list = trained();
    if (!list.length) {
      return `<div class="page">${head('Progresso', 'Sua evolução', 'Cada série registrada vira dado aqui.')}<div class="card reveal">${empty('chart', 'Ainda não há treinos', 'Conclua o primeiro treino para ver os gráficos.', `<a class="btn btn-primary" href="#/treinar">${I('play')} Ir treinar</a>`)}</div>${goalsCard()}</div>`;
    }
    if (!vs.exId || !list.includes(vs.exId)) vs.exId = list[0];
    const entries = S.entries(vs.exId), best = S.bests(vs.exId), first = entries[0], last = entries[entries.length - 1];
    const gain = first.e1rm ? ((last.e1rm - first.e1rm) / first.e1rm) * 100 : 0;
    const muscles = S.muscleVolume(30), maxM = Math.max(...muscles.map(m => m.sets), 1);
    const groups = {};
    list.forEach(id => { const x = S.ex(id); (groups[x.muscle] = groups[x.muscle] || []).push(x); });
    const recs = S.repRecords(vs.exId);

    return `<div class="page">
      ${head('Progresso', 'Sua evolução', 'Carga, força estimada e volume por exercício.', `<label class="field" style="min-width:min(100%,290px)"><span>Exercício</span><select class="input" data-change="prog-ex">${Object.entries(groups).map(([m, xs]) => `<optgroup label="${esc(m)}">${xs.map(x => `<option value="${esc(x.id)}" ${x.id === vs.exId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>`)}
      <section class="grid g-4">
        ${stat({ label: 'Maior carga', icon: 'trophy', val: counted(best.w, 2, U.num(best.w, 2)), unit: 'kg', foot: 'Recorde pessoal' })}
        ${stat({ label: '1RM estimado', icon: 'bolt', val: counted(best.e1rm, 1, U.num(best.e1rm, 1)), unit: 'kg', foot: 'Melhor marca (Epley)' })}
        ${stat({ label: 'Evolução', icon: 'trend', val: `${gain >= 0 ? '+' : '−'}${counted(Math.abs(gain), 1, U.num(Math.abs(gain), 1))}`, unit: '%', foot: `Desde ${U.dateShort(first.at)}` })}
        ${stat({ label: 'Sessões', icon: 'calendar', val: counted(entries.length, 0, entries.length), foot: `Última ${U.relDay(last.at)}` })}
      </section>
      <article class="card mt reveal">
        <div class="card-head"><h2 class="section-title">${esc(S.ex(vs.exId).name)}</h2>
          <div class="row wrap">${seg('prog-metric', vs.metric, [['e1rm', '1RM'], ['load', 'Carga'], ['volume', 'Volume']])}${seg('prog-range', vs.range, [['30', '1M'], ['90', '3M'], ['180', '6M'], ['all', 'Tudo']])}</div></div>
        <div class="scrub" aria-live="off"><div class="scrub-val" id="scrub-val"></div><div class="scrub-sub" id="scrub-sub"></div></div>
        <div class="chart" id="c-progress"></div>
      </article>
      <section class="grid g-2 mt">
        <article class="card reveal"><div class="card-head"><h2 class="section-title">Recordes por repetição</h2></div>
          <div class="table-wrap"><table><thead><tr><th>Reps</th><th>Melhor carga</th><th>Data</th></tr></thead><tbody>${recs.map(r => `<tr><td>${r.reps} ${r.reps === 1 ? 'rep' : 'reps'}</td><td><strong>${r.best ? `${U.num(r.best.w, 2)} kg` : '—'}</strong></td><td class="dim">${r.best ? U.dateMed(r.best.at) : '—'}</td></tr>`).join('')}</tbody></table></div></article>
        ${FF.Widgets.muscleCard()}
      </section>
      <article class="card mt reveal"><div class="card-head"><h2 class="section-title">Séries por músculo</h2><span class="small dim">últimos 30 dias</span></div>
        ${muscles.length ? `<div class="hbars">${muscles.map((m, i) => `<div class="hbar-row"><span>${esc(m.muscle)}</span><span class="hbar-track"><i style="--p:${(m.sets / maxM) * 100}%;--n:${i}"></i></span><span>${m.sets}</span></div>`).join('')}</div>` : empty('chart', 'Sem treinos no período', 'Treine para ver a distribuição.')}</article>
      ${goalsCard()}
      <article class="card mt reveal"><div class="card-head"><h2 class="section-title">Histórico do exercício</h2></div>
        <div class="table-wrap"><table><thead><tr><th>Data</th><th>Top set</th><th>1RM est.</th><th>Séries</th><th>Volume</th></tr></thead><tbody>
        ${[...entries].reverse().slice(0, 12).map(e => `<tr><td>${U.dateMed(e.at)}</td><td>${U.num(e.top.w, 2)} kg × ${e.top.r}</td><td>${U.num(e.e1rm, 1)} kg</td><td>${e.sets.length}</td><td>${U.tons(e.volume)}</td></tr>`).join('')}
        </tbody></table></div></article>
    </div>`;
  };
  V.progress.after = () => {
    const el = UI.$('#c-progress');
    if (!el) return;
    const since = vs.range === 'all' ? 0 : U.addDays(U.startOfDay(), -Number(vs.range)).getTime();
    const data = S.entries(vs.exId).filter(e => e.at >= since);
    if (!data.length) { el.innerHTML = empty('chart', 'Sem registros neste período', 'Escolha um intervalo maior.'); return; }
    const meta = { e1rm: ['1RM estimado', e => e.e1rm], load: ['Carga máxima', e => e.top.w], volume: ['Volume', e => e.volume] }[vs.metric];
    const goal = vs.metric !== 'volume' ? S.d.liftGoals.find(g => g.exerciseId === vs.exId) : null;
    const valBox = UI.$('#scrub-val'), subBox = UI.$('#scrub-sub');
    const firstV = meta[1](data[0]), lastV = meta[1](data[data.length - 1]);
    const showValue = p => {
      const v = p ? p.v : lastV, diff = firstV ? ((v - firstV) / firstV) * 100 : 0;
      valBox.innerHTML = vs.metric === 'volume' ? esc(U.tons(v)) : `${U.num(v, 1)}<small>kg</small>`;
      subBox.innerHTML = `${esc(p ? U.dateFull(p.t) : meta[0])} · <b>${diff >= 0 ? '+' : '−'}${U.num(Math.abs(diff), 1)}%</b> no período${p && p.note ? ` · ${esc(p.note)}` : ''}`;
    };
    showValue(null);
    FF.Charts.line(el, {
      label: `${meta[0]} de ${S.ex(vs.exId).name}`,
      height: 270,
      unit: ' kg',
      onScrub: showValue,
      fmt: v => U.num(v, 1),
      ref: goal ? { value: goal.target, label: `Meta ${U.num(goal.target, 2)} kg` } : null,
      series: [{ name: meta[0], color: '#5ca3ff', area: true, primary: true, points: data.map(e => ({ t: e.at, v: meta[1](e), note: `Top set ${U.num(e.top.w, 2)} kg × ${e.top.r}` })) }],
    });
  };
  function goalsCard() {
    const goals = S.d.liftGoals;
    return `<article class="card mt reveal"><div class="card-head"><h2 class="section-title">Metas de carga</h2><button class="btn" data-act="goal-new">${I('plus')} Nova meta</button></div>
      ${goals.length ? `<div class="grid g-3">${goals.map(g => {
        const b = S.bests(g.exerciseId), w = b ? b.w : 0, pct = U.clamp((w / g.target) * 100, 0, 100);
        return `<div><div class="row between"><strong style="min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(S.ex(g.exerciseId).name)}</strong><button class="icon-btn danger" data-act="goal-del" data-id="${esc(g.id)}" aria-label="Excluir meta">${I('x')}</button></div>
          <div class="row between small" style="margin-bottom:6px"><span class="muted">${U.num(w, 2)} de ${U.num(g.target, 2)} kg</span>${pct >= 100 ? `<span class="badge">${I('check')} Batida</span>` : `<span class="dim">${U.num(pct, 0)}%</span>`}</div>
          <div class="mini-track"><i style="--p:${pct}%"></i></div></div>`;
      }).join('')}</div>` : empty('target', 'Sem metas de carga', 'Exemplo: supino reto com 100 kg.')}
    </article>`;
  }

  /* ---------- Corpo ---------- */
  const MEAS = [['waist', 'Cintura'], ['chest', 'Peito'], ['arm', 'Braço'], ['thigh', 'Coxa'], ['hip', 'Quadril']];
  V.body = () => {
    const goal = S.goal(), cur = S.currentWeight(), logs = S.logs(), bmi = S.bmi(), p = S.d.profile;
    const trend = S.trend();
    const ms = [...S.d.measures].sort((a, b) => a.date.localeCompare(b.date));
    const firstM = ms[0], lastM = ms[ms.length - 1];
    const trendTxt = trend ? `${trend.perWeek > 0 ? '+' : '−'}${U.num(Math.abs(trend.perWeek), 2)}` : '—';
    let pace = 'Registre mais pesagens';
    if (goal && goal.reached) pace = 'Meta alcançada';
    else if (goal && goal.eta) pace = `Chega em ${U.dateFull(goal.eta)}`;
    else if (goal && trend) pace = 'O ritmo atual não leva à meta';

    return `<div class="page">
      ${head('Corpo', 'Meta de peso', 'Pesagens, medidas e previsão baseada na sua tendência real.', `<button class="btn" data-act="goal-edit">${I('target')} Ajustar meta</button>`)}
      <section class="grid g-main">
        <article class="card reveal"><div class="card-head"><h2 class="section-title">Peso corporal</h2>${seg('w-range', vs.weightRange, [['30', '1M'], ['90', '3M'], ['all', 'Tudo']])}</div>
          <div class="chart" id="c-weight"></div>
          ${logs.length ? '<div class="legend mt"><span><i style="--c:#2a7bff"></i>Pesagem</span><span><i style="--c:#a9d2ff"></i>Média de 7 dias</span>' + (p.targetWeight ? '<span><i class="dashed" style="--c:#a9d2ff"></i>Meta</span>' : '') + '</div>' : ''}
        </article>
        <div class="stack">
          <article class="card reveal"><h2 class="section-title" style="margin-bottom:12px">Registrar peso</h2>
            <form data-form="weight" class="stack" style="gap:10px">
              <label class="ss-big" style="margin:0"><input name="weight" id="w-input" inputmode="decimal" autocomplete="off" value="${String(cur != null ? cur : 80).replace('.', ',')}" aria-label="Peso em quilos"><span>kg</span></label>
              <div class="ruler" id="w-ruler" aria-label="Régua de peso"></div>
              <label class="field"><span>Data</span><input class="input" type="date" name="date" value="${U.dayKey()}" max="${U.dayKey()}"></label>
              <button class="btn btn-primary">${I('plus')} Salvar pesagem</button>
            </form></article>
          <article class="card reveal"><div class="card-head"><h2 class="section-title">Progresso da meta</h2></div>
            ${goal ? `<div class="goal-layout">${UI.ring(goal.pct, { size: 132, center: `<strong style="font-size:31px">${U.num(goal.pct, 0)}%</strong>` })}<div class="goal-facts"><div class="fact"><span>Faltam</span><strong>${goal.reached ? '0' : U.num(goal.left)} kg</strong></div><div class="fact"><span>Por semana</span><strong>${trendTxt} kg</strong></div><div class="fact"><span>IMC</span><strong>${bmi ? U.num(bmi) : '—'}</strong></div></div></div><p class="small muted mt">${esc(pace)}${p.targetDate ? `. Data desejada: ${esc(U.dateFull(p.targetDate))}.` : '.'}</p>`
            : empty('target', 'Defina sua meta', 'Informe o peso que deseja alcançar.', '<button class="btn btn-primary" data-act="goal-edit">Definir meta</button>')}
          </article>
        </div>
      </section>
      <section class="grid g-2 mt">
        <article class="card reveal"><div class="card-head"><h2 class="section-title">Medidas</h2><button class="btn" data-act="measure-new">${I('ruler')} Registrar</button></div>
          ${lastM ? `<div class="table-wrap"><table><thead><tr><th>Medida</th><th>Início</th><th>Atual</th><th>Diferença</th></tr></thead><tbody>${MEAS.map(([k, l]) => {
            const a = firstM[k], b = lastM[k], ok = a != null && b != null, d = ok ? b - a : 0;
            return `<tr><td>${l}</td><td class="dim">${a != null ? `${U.num(a)} cm` : '—'}</td><td><strong>${b != null ? `${U.num(b)} cm` : '—'}</strong></td><td>${ok ? `${d > 0 ? '+' : d < 0 ? '−' : ''}${U.num(Math.abs(d))} cm` : '—'}</td></tr>`;
          }).join('')}</tbody></table></div><p class="small dim mt">Última medição: ${esc(U.dateFull(lastM.date))}</p>` : empty('ruler', 'Nenhuma medida', 'Registre cintura, braço e outras medidas.')}
        </article>
        <article class="card reveal"><div class="card-head"><h2 class="section-title">Últimas pesagens</h2></div>
          ${logs.length ? `<div class="list">${[...logs].reverse().slice(0, 6).map((l, i) => {
            const older = logs[logs.length - 2 - i], d = older ? l.weight - older.weight : null;
            return `<div class="list-item"><span class="li-main"><span class="li-title">${U.num(l.weight)} kg</span><span class="li-sub">${esc(U.dateFull(l.date))}</span></span>${d !== null ? `<span class="small muted num">${d > 0 ? '+' : d < 0 ? '−' : ''}${U.num(Math.abs(d))} kg</span>` : ''}<button class="icon-btn danger" data-act="weight-del" data-id="${esc(l.date)}" aria-label="Excluir pesagem de ${esc(U.dateFull(l.date))}">${I('trash')}</button></div>`;
          }).join('')}</div>` : empty('body', 'Sem pesagens', 'Registre seu peso para começar.')}
        </article>
      </section>
    </div>`;
  };
  V.body.after = () => {
    const wInput = UI.$('#w-input'), wRuler = UI.$('#w-ruler');
    if (wInput && wRuler) {
      const start = U.parseNum(wInput.value);
      const r = FF.Widgets.ruler(wRuler, { value: isFinite(start) ? start : 80, min: 25, max: 350, step: 0.1, major: 10, label: v => U.num(v, 0), onChange: v => { wInput.value = String(v).replace('.', ','); } });
      wInput.addEventListener('input', () => { const n = U.parseNum(wInput.value); if (n >= 25 && n <= 350) r.set(n); });
      wInput.addEventListener('focus', () => wInput.select());
    }
    const el = UI.$('#c-weight');
    if (!el) return;
    const since = vs.weightRange === 'all' ? '' : U.dayKey(U.addDays(new Date(), -Number(vs.weightRange)));
    const logs = S.logs().filter(l => l.date >= since), avg = S.avgSeries().filter(l => l.date >= since);
    if (!logs.length) { el.innerHTML = empty('body', 'Sem pesagens neste período', 'Registre seu peso ao lado.'); return; }
    const target = S.d.profile.targetWeight;
    FF.Charts.line(el, {
      label: 'Evolução do peso corporal', height: 290, unit: ' kg', fmt: v => U.num(v, 1),
      ref: target ? { value: target, label: `Meta ${U.num(target)} kg` } : null,
      series: [
        { name: 'Pesagem', color: '#2a7bff', primary: true, area: true, width: 1.75, points: logs.map(l => ({ t: U.parseDay(l.date).getTime(), v: l.weight })) },
        { name: 'Média 7 dias', color: '#a9d2ff', width: 2.5, points: avg.map(l => ({ t: U.parseDay(l.date).getTime(), v: l.weight })) },
      ],
    });
  };

  /* ---------- Histórico ---------- */
  V.history = () => {
    const now = new Date();
    if (!vs.month) vs.month = new Date(now.getFullYear(), now.getMonth(), 1);
    const m = vs.month, first = (m.getDay() + 6) % 7, days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const byDay = {};
    S.desc().forEach(s => { const k = U.dayKey(s.startedAt); (byDay[k] = byDay[k] || []).push(s); });
    const today = U.dayKey();
    let cells = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map(d => `<span class="cal-dow">${d}</span>`).join('') + '<span></span>'.repeat(first);
    for (let d = 1; d <= days; d++) {
      const k = U.dayKey(new Date(m.getFullYear(), m.getMonth(), d)), has = !!byDay[k];
      cells += has
        ? `<button class="cal-day has ${k === today ? 'today' : ''} ${vs.day === k ? 'sel' : ''}" data-act="cal-day" data-k="${k}" aria-label="${esc(U.dateFull(k))}, ${byDay[k].length} treino">${d}</button>`
        : `<span class="cal-day ${k === today ? 'today' : ''}">${d}</span>`;
    }
    const monthKey = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    const inMonth = S.desc().filter(s => U.dayKey(s.startedAt).startsWith(monthKey));
    const shown = vs.day ? (byDay[vs.day] || []) : inMonth;
    const mVol = inMonth.reduce((t, s) => t + S.volume(s), 0);
    const canNext = new Date(m.getFullYear(), m.getMonth() + 1, 1) <= now;

    return `<div class="page">
      ${head('Histórico', 'Cada treino conta', '')}
      <section class="grid g-2" style="align-items:start">
        <article class="card reveal">
          <div class="card-head"><h2 class="section-title">${esc(U.MONTHS[m.getMonth()])} ${m.getFullYear()}</h2>
            <span class="row" style="gap:2px"><button class="icon-btn" data-act="cal-move" data-v="-1" aria-label="Mês anterior">${I('left')}</button><button class="icon-btn" data-act="cal-move" data-v="1" aria-label="Próximo mês" ${canNext ? '' : 'disabled style="opacity:.3"'}>${I('next')}</button></span></div>
          <div class="cal">${cells}</div>
          <div class="grid g-2 mt"><div><span class="small dim">Treinos no mês</span><div class="stat-val num" style="font-size:30px">${inMonth.length}</div></div><div><span class="small dim">Volume no mês</span><div class="stat-val num" style="font-size:30px">${U.tons(mVol)}</div></div></div>
        </article>
        <article class="card reveal">
          <div class="card-head"><h2 class="section-title">${vs.day ? esc(U.dateFull(vs.day)) : 'Treinos do mês'}</h2>${vs.day ? '<button class="card-link" data-act="cal-clear">Ver mês</button>' : ''}</div>
          ${shown.length ? `<div class="list">${shown.map(s => `<button class="list-item" data-act="session-view" data-id="${esc(s.id)}"><span class="li-ico">${I('dumbbell')}</span><span class="li-main"><span class="li-title">${esc(s.name)}</span><span class="li-sub">${esc(U.dateShort(s.startedAt))} · ${U.duration(s.endedAt - s.startedAt)} · ${U.plural(S.setCount(s), 'série', 'séries')}</span></span><span class="li-end"><strong>${U.tons(S.volume(s))}</strong></span></button>`).join('')}</div>` : empty('calendar', 'Nenhum treino neste mês', 'Os treinos concluídos aparecem aqui.')}
        </article>
      </section>
    </div>`;
  };

  function openSession(id) {
    const s = S.d.sessions.find(x => x.id === id);
    if (!s) return;
    const prs = S.sessionPRs(id);
    UI.modal({
      title: s.name, width: 600,
      body: `<p class="small dim">${esc(U.dateFull(s.startedAt))}${s.focus ? ` · ${esc(s.focus)}` : ''}</p>
        <div class="summary-stats" style="margin:14px 0">
          <div class="summary-stat" style="text-align:center"><strong style="font-size:25px">${U.tons(S.volume(s))}</strong><span>volume</span></div>
          <div class="summary-stat" style="text-align:center"><strong style="font-size:25px">${S.setCount(s)}</strong><span>séries</span></div>
          <div class="summary-stat" style="text-align:center"><strong style="font-size:25px">${U.duration(s.endedAt - s.startedAt)}</strong><span>duração</span></div>
        </div>
        ${s.exercises.map(e => { const pr = prs.find(p => p.exerciseId === e.exerciseId); return `<div style="margin-bottom:13px"><div class="row between"><strong>${esc(S.ex(e.exerciseId).name)}</strong>${pr ? `<span class="badge">${I('trophy')} Recorde</span>` : ''}</div>
          <div class="small muted num">${e.sets.map(x => `${U.num(x.w, 2)} kg × ${x.r}`).join('  ·  ')}</div></div>`; }).join('')}`,
      foot: `<button class="btn btn-danger" data-act="session-del" data-id="${esc(s.id)}">${I('trash')} Excluir</button><button class="btn" data-act="modal-close">Fechar</button>`,
    });
  }

  /* ---------- Ajustes ---------- */
  V.settings = () => {
    const p = S.d.profile, c = S.d.settings;
    const hasReal = S.d.sessions.length > 0 && !S.d.demo;
    return `<div class="page" style="max-width:860px">
      ${head('Ajustes', 'Seu perfil', 'Seus dados ficam guardados neste aparelho, mesmo sem internet.')}
      ${demoBanner()}
      <div class="stack">
        <article class="card reveal"><h2 class="section-title" style="margin-bottom:14px">Perfil e metas</h2>
          <form data-form="profile" class="form-grid">
            <label class="field full"><span>Nome</span><input class="input" name="name" maxlength="40" value="${esc(p.name)}"></label>
            <label class="field"><span>Altura (cm)</span><input class="input" name="height" inputmode="numeric" value="${p.height ?? ''}"></label>
            <label class="field"><span>Treinos por semana</span><input class="input" name="weeklyGoal" inputmode="numeric" value="${p.weeklyGoal}"></label>
            <button class="btn btn-primary full">Salvar perfil</button>
          </form></article>
        <article class="card reveal"><h2 class="section-title" style="margin-bottom:14px">Treino</h2>
          <form data-form="training" class="form-grid">
            <label class="field"><span>Descanso padrão (s)</span><input class="input" name="rest" inputmode="numeric" value="${c.rest}"></label>
            <label class="field"><span>Peso da barra (kg)</span><input class="input" name="bar" inputmode="decimal" value="${String(c.bar).replace('.', ',')}"></label>
            <label class="field"><span>Incremento de carga (kg)</span><input class="input" name="increment" inputmode="decimal" value="${String(c.increment).replace('.', ',')}"></label>
            <label class="row between" style="align-self:end;min-height:44px"><span class="label">Som ao fim do descanso</span><span class="switch"><input type="checkbox" name="sound" ${c.sound ? 'checked' : ''}><i></i></span></label>
            <button class="btn btn-primary full">Salvar preferências</button>
          </form></article>
        ${FF.Auth.settingsCard()}
        <article class="card reveal"><h2 class="section-title" style="margin-bottom:6px">Proteção dos dados</h2>
          <p class="small muted" style="margin-bottom:14px">Cada alteração é salva na hora, em dois lugares do aparelho. Para trocar de celular, guarde um backup fora dele.</p>
          <div class="goal-facts" id="protect" style="margin-bottom:16px"><div class="fact"><span>Verificando…</span></div></div>
          <div class="row wrap"><button class="btn btn-primary" data-act="backup-export">${I('download')} Salvar backup</button><button class="btn" data-act="backup-import">${I('upload')} Importar backup</button><button class="btn" data-act="snapshots-open">${I('clock')} Cópias automáticas</button><input type="file" id="backup-file" accept="application/json,.json" hidden></div></article>
        <article class="card reveal"><h2 class="section-title" style="margin-bottom:6px">Zona de risco</h2>
          <p class="small muted" style="margin-bottom:14px">${hasReal ? 'Apaga treinos, fichas, pesagens e metas deste navegador.' : 'Recomeça o app do zero.'}</p>
          <button class="btn btn-danger" data-act="data-reset">${I('trash')} Apagar todos os dados</button></article>
      </div>
    </div>`;
  };

  V.settings.after = async () => {
    const info = await S.protection();
    const el = UI.$('#protect');
    if (!el) return;
    const saved = S.d.savedAt ? `${U.relDay(S.d.savedAt)}, ${new Date(S.d.savedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Ainda não';
    const row = (label, value) => `<div class="fact"><span>${esc(label)}</span><strong>${value}</strong></div>`;
    el.innerHTML = row('Último salvamento', esc(saved))
      + row('Segunda cópia no aparelho', info.mirror ? 'Ativa' : 'Indisponível')
      + row('Cópias automáticas', `${info.copies} de 30`)
      + row('App instalado', info.installed ? 'Sim' : '<button class="card-link" data-act="install-open">Instalar agora</button>')
      + row('Proteção contra limpeza', info.persisted ? 'Ativa' : info.installed ? 'Pelo app instalado' : 'Instale o app')
      + row('Último backup externo', S.d.lastBackupAt ? esc(U.dateFull(S.d.lastBackupAt)) : 'Nunca');
  };

  function installModal() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const step = (n, text) => `<div class="list-item"><span class="li-ico">${n}</span><span class="li-main" style="white-space:normal">${text}</span></div>`;
    const steps = ios
      ? step(1, 'Abra este site no <b>Safari</b>.') + step(2, 'Toque em <b>Compartilhar</b>.') + step(3, 'Escolha <b>Adicionar à Tela de Início</b>.') + step(4, 'Abra sempre pelo <b>ícone do FreakyFit</b>.')
      : step(1, 'Abra este site no <b>Chrome</b>.') + step(2, 'Toque nos <b>três pontinhos</b>.') + step(3, 'Escolha <b>Adicionar à tela inicial</b> ou <b>Instalar app</b>.') + step(4, 'Abra sempre pelo <b>ícone do FreakyFit</b>.');
    UI.modal({
      title: 'Instalar app', width: 460,
      body: `${FF.installPrompt ? '<button class="btn btn-primary btn-lg btn-block" data-act="install-now" style="margin-bottom:12px">Instalar agora</button>' : ''}<div class="list">${steps}</div>
        ${ios ? '<p class="small muted mt"><b>Importante:</b> no iPhone, o app instalado guarda os dados separado do Safari. Se já registrou algo no Safari, salve um backup lá e importe no app.</p>' : ''}`,
    });
  }

  async function snapshotsModal() {
    let list = [];
    try { list = await S.snapshots(); } catch (_) { /* sem cópias */ }
    UI.modal({
      title: 'Cópias automáticas', width: 500,
      body: `<p class="small muted" style="margin-bottom:10px">O app guarda uma cópia por dia de uso e mantém as últimas 30.</p>
        ${list.length ? `<div class="list">${list.map(s => `<div class="list-item"><span class="li-ico">${I('clock')}</span><span class="li-main"><span class="li-title">${esc(U.dateFull(s.at))}</span><span class="li-sub">${U.plural(s.sessions, 'treino', 'treinos')}${s.id.includes('antes') ? ' · antes de restaurar' : ''}</span></span><button class="btn" data-act="snapshot-restore" data-id="${esc(s.id)}">Restaurar</button></div>`).join('')}</div>`
        : empty('clock', 'Nenhuma cópia ainda', 'A primeira aparece no próximo dia em que você usar o app.')}`,
    });
  }

  /* ---------- Onboarding ---------- */
  const Onb = (FF.Onboarding = {
    step: 0, draft: { name: '', weight: '', height: '', target: '', targetDate: '', weeklyGoal: 4 },
    open() {
      const account = FF.Auth.name();
      if (account && !Onb.draft.name) { Onb.draft.name = account; Onb.step = 1; }
      document.body.classList.add('locked');
      Onb.render();
    },
    close() { UI.$('#onboarding-root').innerHTML = ''; document.body.classList.remove('locked'); },
    render() {
      const d = Onb.draft;
      const bar = `<div class="onboard-steps">${[0, 1, 2].map(i => `<i class="${i <= Onb.step ? 'on' : ''}"></i>`).join('')}</div>`;
      const steps = [
        `<span class="eyebrow">Bem-vindo ao FreakyFit</span><h1 class="onboard-title">Vamos montar seu painel</h1><p class="muted" style="margin-bottom:18px">Três passos rápidos e seu primeiro treino está pronto.</p>
         <form data-form="onb" class="stack"><label class="field"><span>Como quer ser chamado?</span><input class="input" name="name" maxlength="40" autocomplete="given-name" value="${esc(d.name)}" placeholder="Seu nome"></label>
         <button class="btn btn-primary btn-lg btn-block">Continuar ${I('right')}</button></form>
         <button class="btn btn-ghost btn-block mt" data-act="demo-load">Explorar com dados de exemplo</button>`,
        `<span class="eyebrow">Passo 2 de 3</span><h1 class="onboard-title">Seu ponto de partida</h1><p class="muted" style="margin-bottom:18px">É daqui que sua evolução vai ser medida.</p>
         <form data-form="onb" class="stack"><div class="form-grid keep"><label class="field"><span>Peso atual (kg)</span><input class="input" name="weight" inputmode="decimal" value="${esc(d.weight)}" placeholder="80,0"></label>
         <label class="field"><span>Altura (cm)</span><input class="input" name="height" inputmode="numeric" value="${esc(d.height)}" placeholder="175"></label></div>
         <div class="row"><button type="button" class="btn" data-act="onb-back">Voltar</button><button class="btn btn-primary btn-lg" style="flex:1">Continuar ${I('right')}</button></div></form>
         <button class="btn btn-ghost btn-block mt" data-act="demo-load">Explorar com dados de exemplo</button>`,
        `<span class="eyebrow">Passo 3 de 3</span><h1 class="onboard-title">Qual é a meta?</h1><p class="muted" style="margin-bottom:18px">Serve para perder ou ganhar peso. Você pode mudar quando quiser.</p>
         <form data-form="onb" class="stack"><div class="form-grid keep"><label class="field"><span>Meta de peso (kg)</span><input class="input" name="target" inputmode="decimal" value="${esc(d.target)}" placeholder="75,0"></label>
         <label class="field"><span>Até quando (opcional)</span><input class="input" type="date" name="targetDate" min="${U.dayKey()}" value="${esc(d.targetDate)}"></label></div>
         <div class="field"><span>Treinos por semana</span><div class="freq">${[2, 3, 4, 5, 6, 7].map(n => `<button type="button" class="${d.weeklyGoal === n ? 'on' : ''}" data-act="onb-freq" data-v="${n}" aria-pressed="${d.weeklyGoal === n}">${n}</button>`).join('')}</div></div>
         <div class="row"><button type="button" class="btn" data-act="onb-back">Voltar</button><button class="btn btn-primary btn-lg" style="flex:1">Entrar ${I('right')}</button></div></form>`,
      ];
      UI.$('#onboarding-root').innerHTML = `<div class="onboard"><div class="onboard-card">${bar}<div class="onboard-step">${steps[Onb.step]}</div></div></div>`;
      const first = UI.$('#onboarding-root input');
      if (first && window.innerWidth > 620) first.focus();
    },
    finish() {
      const d = Onb.draft, w = U.parseNum(d.weight), t = U.parseNum(d.target);
      S.d.profile = { name: d.name.trim(), height: U.parseNum(d.height) || null, startWeight: w, targetWeight: t, targetDate: d.targetDate || '', weeklyGoal: d.weeklyGoal };
      S.d.bodyLogs = [{ date: U.dayKey(), weight: w }];
      S.d.routines = FF.Data.defaultRoutines();
      S.d.onboarded = true;
      S.save();
      Onb.close();
      FF.render(true);
      UI.toast('Painel pronto. Deixei 3 fichas para você ajustar.');
    },
  });
  FF.forms.onb = (v, form) => {
    const d = Onb.draft;
    if (Onb.step === 0) {
      if (!v.name.trim()) return UI.fail(form.elements.name, 'Digite seu nome.');
      d.name = v.name;
    } else if (Onb.step === 1) {
      const w = U.parseNum(v.weight), h = U.parseNum(v.height);
      if (!(w >= 25 && w <= 350)) return UI.fail(form.elements.weight, 'Informe um peso válido.');
      if (v.height && !(h >= 100 && h <= 250)) return UI.fail(form.elements.height, 'Altura em centímetros.');
      d.weight = v.weight; d.height = v.height;
    } else {
      const t = U.parseNum(v.target);
      if (!(t >= 25 && t <= 350)) return UI.fail(form.elements.target, 'Informe uma meta válida.');
      d.target = v.target; d.targetDate = v.targetDate;
      return Onb.finish();
    }
    Onb.step++;
    Onb.render();
  };

  /* ---------- Ações ---------- */
  const reload = () => FF.refresh();
  function goalModal() {
    const p = S.d.profile;
    UI.modal({
      title: 'Meta de peso', width: 460,
      body: `<form data-form="goal" class="form-grid keep">
        <label class="field"><span>Peso inicial (kg)</span><input class="input" name="startWeight" inputmode="decimal" value="${p.startWeight != null ? String(p.startWeight).replace('.', ',') : ''}"></label>
        <label class="field"><span>Meta (kg)</span><input class="input" name="targetWeight" inputmode="decimal" value="${p.targetWeight != null ? String(p.targetWeight).replace('.', ',') : ''}"></label>
        <label class="field full"><span>Data desejada (opcional)</span><input class="input" type="date" name="targetDate" value="${esc(p.targetDate || '')}"></label>
        <button class="btn btn-primary full">Salvar meta</button></form>`,
    });
  }

  Object.assign(FF.actions, {
    'mat-convite': () => UI.modal({
      title: 'Tenho um convite', width: 420,
      body: `<form data-form="mat-convite" class="stack"><p class="muted">Digite o código que a sua academia enviou.</p>
        <label class="field"><span>Código do convite</span><input class="input" name="codigo" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <p class="gate-err" role="alert"></p>
        <button class="btn btn-primary">Entrar na academia</button></form>`,
    }),
    'rt-new': () => FF.openRoutine(),
    'rt-edit': el => FF.openRoutine(el.dataset.id),
    'rt-del': async el => {
      const r = S.routine(el.dataset.id);
      const ok = await UI.confirm({ title: 'Excluir ficha?', text: `"${r.name}" será removida. Os treinos já feitos continuam no histórico.`, ok: 'Excluir', danger: true });
      if (ok) { S.d.routines = S.d.routines.filter(x => x.id !== r.id); S.save(); UI.toast('Ficha excluída.'); reload(); }
    },
    'tool-plates': () => FF.openPlates(60),
    'tool-1rm': () => FF.openOneRM(),
    'prog-metric': el => { vs.metric = el.dataset.v; FF.render(false, true); },
    'prog-range': el => { vs.range = el.dataset.v; FF.render(false, true); },
    'w-range': el => { vs.weightRange = el.dataset.v; FF.render(false, true); },
    'goal-new': () => FF.Picker.open(id => {
      const b = S.bests(id);
      UI.modal({
        title: 'Meta de carga', width: 420,
        body: `<form data-form="lift-goal" class="stack"><input type="hidden" name="exerciseId" value="${esc(id)}"><p class="muted">${esc(S.ex(id).name)}${b ? ` · recorde atual ${U.num(b.w, 2)} kg` : ''}</p>
          <label class="field"><span>Carga desejada (kg)</span><input class="input" name="target" inputmode="decimal" placeholder="${b ? U.num(b.w + 10, 2) : '100'}"></label><button class="btn btn-primary">Salvar meta</button></form>`,
      });
    }, 'Escolha o exercício'),
    'goal-del': el => { S.d.liftGoals = S.d.liftGoals.filter(g => g.id !== el.dataset.id); S.save(); reload(); },
    'goal-edit': goalModal,
    'measure-new': () => UI.modal({
      title: 'Registrar medidas', width: 480,
      body: `<form data-form="measure" class="form-grid keep"><label class="field full"><span>Data</span><input class="input" type="date" name="date" value="${U.dayKey()}" max="${U.dayKey()}"></label>
        ${MEAS.map(([k, l]) => `<label class="field"><span>${l} (cm)</span><input class="input" name="${k}" inputmode="decimal"></label>`).join('')}
        <button class="btn btn-primary full">Salvar medidas</button></form>`,
    }),
    'weight-del': async el => {
      const ok = await UI.confirm({ title: 'Excluir pesagem?', text: `Registro de ${U.dateFull(el.dataset.id)}.`, ok: 'Excluir', danger: true });
      if (ok) { S.d.bodyLogs = S.d.bodyLogs.filter(l => l.date !== el.dataset.id); S.save(); reload(); }
    },
    'cal-move': el => { const m = vs.month; vs.month = new Date(m.getFullYear(), m.getMonth() + Number(el.dataset.v), 1); vs.day = null; FF.render(false, true); },
    'cal-day': el => { vs.day = vs.day === el.dataset.k ? null : el.dataset.k; FF.render(false, true); },
    'cal-clear': () => { vs.day = null; FF.render(false, true); },
    'session-view': el => openSession(el.dataset.id),
    'session-del': async el => {
      const ok = await UI.confirm({ title: 'Excluir treino?', text: 'Esse treino sai do histórico e dos gráficos. Não dá para desfazer.', ok: 'Excluir', danger: true });
      if (!ok) return;
      S.d.sessions = S.d.sessions.filter(s => s.id !== el.dataset.id);
      S.save();
      UI.closeModal();
      UI.toast('Treino excluído.');
      reload();
    },
    'backup-export': async () => {
      const name = `freakyfit-backup-${U.dayKey()}.json`;
      const blob = new Blob([JSON.stringify(S.d, null, 2)], { type: 'application/json' });
      const file = new File([blob], name, { type: 'application/json' });
      let shared = false;
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Backup FreakyFit' }); shared = true; }
        catch (err) { if (err && err.name === 'AbortError') return; }
      }
      if (!shared) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
      S.d.lastBackupAt = Date.now();
      S.save();
      UI.toast('Backup salvo.');
      reload();
    },
    'install-open': installModal,
    'install-later': () => { try { localStorage.setItem('ff.hint.install', '1'); } catch (_) { /* indisponível */ } reload(); },
    'install-now': async () => {
      const prompt = FF.installPrompt;
      if (!prompt) return;
      FF.installPrompt = null;
      UI.closeModal();
      prompt.prompt();
      await prompt.userChoice.catch(() => {});
    },
    'snapshots-open': snapshotsModal,
    'snapshot-restore': async el => {
      const snap = await S.snapshot(el.dataset.id);
      if (!snap) return UI.toast('Cópia não encontrada.', 'bad');
      const ok = await UI.confirm({ title: 'Restaurar esta cópia?', text: `Os dados voltam para ${U.dateFull(snap.at)}, com ${U.plural(snap.sessions, 'treino', 'treinos')}. O estado atual fica guardado nas cópias.`, ok: 'Restaurar' });
      if (!ok) return;
      await S.snapshotNow();
      S.replace({ ...JSON.parse(snap.json), onboarded: true });
      UI.closeModal();
      UI.toast('Cópia restaurada.');
      FF.Session.pill();
      FF.render(true);
    },
    'backup-import': () => {
      const input = UI.$('#backup-file');
      input.onchange = async () => {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          if (!S.validBackup(data)) throw new Error('formato');
          const ok = await UI.confirm({ title: 'Importar backup?', text: `Os dados atuais serão substituídos por ${U.plural(data.sessions.length, 'treino', 'treinos')} do arquivo.`, ok: 'Importar', danger: true });
          if (!ok) return;
          await S.snapshotNow();
          S.replace({ ...data, onboarded: true });
          UI.toast('Backup restaurado.');
          FF.Session.pill();
          FF.render(true);
        } catch (_) { UI.toast('Arquivo de backup inválido.', 'bad'); }
      };
      input.click();
    },
    'data-reset': async () => {
      const ok = await UI.confirm({ title: 'Apagar tudo?', text: 'Sua conta, treinos, fichas, pesagens e metas serão apagados deste aparelho. Não dá para desfazer.', ok: 'Apagar tudo', danger: true });
      if (!ok) return;
      FF.restart(true);
    },
    'demo-load': () => {
      const settings = S.d.settings;
      S.replace({ ...S.d, ...FF.Data.buildDemo(), settings });
      Onb.close();
      FF.render(true);
    },
    'demo-exit': async () => {
      const ok = await UI.confirm({ title: 'Começar do zero?', text: 'Tudo o que está no app agora será removido, inclusive treinos feitos no modo de exemplo.', ok: 'Começar do zero', danger: true });
      if (ok) FF.restart();
    },
    'onb-back': () => { Onb.step = Math.max(0, Onb.step - 1); Onb.render(); },
    'onb-freq': el => { Onb.draft.weeklyGoal = Number(el.dataset.v); UI.$('.freq').querySelectorAll('button').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  });

  FF.changes['prog-ex'] = el => { vs.exId = el.value; FF.render(false, true); };

  Object.assign(FF.forms, {
    async 'mat-convite'(v, form) {
      const codigo = (v.codigo || '').trim().toUpperCase();
      const err = form.querySelector('.gate-err'), btn = form.querySelector('button');
      if (!codigo) { err.textContent = 'Digite o código do convite.'; return; }
      btn.disabled = true;
      try {
        const r = await FF.Cloud.aceitarConvite(codigo);
        UI.closeModal();
        UI.toast(`Bem-vindo à ${r.academiaNome}!`);
        await FF.Matricula.atualizar();
      } catch (e) {
        err.textContent = (e && e.message) || 'Algo deu errado. Tente novamente.';
        btn.disabled = false;
      }
    },
    weight(v, form) {
      const w = U.parseNum(v.weight);
      if (!(w >= 25 && w <= 350)) return UI.fail(form.elements.weight, 'Peso entre 25 e 350 kg.');
      if (!v.date || v.date > U.dayKey()) return UI.fail(form.elements.date, 'Escolha uma data válida.');
      const at = S.d.bodyLogs.findIndex(l => l.date === v.date);
      if (at >= 0) S.d.bodyLogs[at].weight = w; else S.d.bodyLogs.push({ date: v.date, weight: w });
      if (S.d.profile.startWeight == null) S.d.profile.startWeight = w;
      S.save();
      const g = S.goal();
      UI.toast(at >= 0 ? 'Pesagem atualizada.' : 'Pesagem salva.');
      if (g && g.reached) UI.celebrate(`${U.num(g.target)} kg`, 'Meta alcançada');
      reload();
    },
    goal(v, form) {
      const s = U.parseNum(v.startWeight), t = U.parseNum(v.targetWeight);
      if (!(s >= 25 && s <= 350)) return UI.fail(form.elements.startWeight, 'Peso inválido.');
      if (!(t >= 25 && t <= 350)) return UI.fail(form.elements.targetWeight, 'Meta inválida.');
      Object.assign(S.d.profile, { startWeight: s, targetWeight: t, targetDate: v.targetDate || '' });
      S.save(); UI.closeModal(); UI.toast('Meta atualizada.'); reload();
    },
    'lift-goal'(v, form) {
      const t = U.parseNum(v.target);
      if (!(t > 0 && t <= 1500)) return UI.fail(form.elements.target, 'Informe uma carga válida.');
      const at = S.d.liftGoals.findIndex(g => g.exerciseId === v.exerciseId);
      if (at >= 0) S.d.liftGoals[at].target = t; else S.d.liftGoals.push({ id: U.uid(), exerciseId: v.exerciseId, target: t });
      S.save(); UI.closeModal(); UI.toast('Meta de carga salva.'); reload();
    },
    measure(v, form) {
      if (!v.date || v.date > U.dayKey()) return UI.fail(form.elements.date, 'Escolha uma data válida.');
      const rec = { date: v.date };
      let any = false;
      for (const [k] of MEAS) {
        if (!v[k]) continue;
        const n = U.parseNum(v[k]);
        if (!(n >= 5 && n <= 300)) return UI.fail(form.elements[k], 'Medida inválida.');
        rec[k] = n; any = true;
      }
      if (!any) return UI.fail(form.elements.waist, 'Preencha ao menos uma medida.');
      const at = S.d.measures.findIndex(m => m.date === v.date);
      if (at >= 0) S.d.measures[at] = { ...S.d.measures[at], ...rec }; else S.d.measures.push(rec);
      S.save(); UI.closeModal(); UI.toast('Medidas salvas.'); reload();
    },
    profile(v, form) {
      const h = v.height ? U.parseNum(v.height) : null, g = U.parseNum(v.weeklyGoal);
      if (!v.name.trim()) return UI.fail(form.elements.name, 'Digite seu nome.');
      if (h !== null && !(h >= 100 && h <= 250)) return UI.fail(form.elements.height, 'Altura em centímetros.');
      if (!Number.isInteger(g) || g < 1 || g > 7) return UI.fail(form.elements.weeklyGoal, 'De 1 a 7 treinos.');
      Object.assign(S.d.profile, { name: v.name.trim(), height: h, weeklyGoal: g });
      S.save(); UI.toast('Perfil salvo.'); reload();
    },
    training(v, form) {
      const r = U.parseNum(v.rest), b = U.parseNum(v.bar), i = U.parseNum(v.increment);
      if (!(r >= 10 && r <= 900)) return UI.fail(form.elements.rest, 'De 10 a 900 segundos.');
      if (!(b >= 0 && b <= 60)) return UI.fail(form.elements.bar, 'Peso de barra inválido.');
      if (!(i >= 0.25 && i <= 20)) return UI.fail(form.elements.increment, 'De 0,25 a 20 kg.');
      Object.assign(S.d.settings, { rest: Math.round(r), bar: b, increment: i, sound: !!v.sound });
      S.save(); UI.toast('Preferências salvas.'); reload();
    },
  });
})();
