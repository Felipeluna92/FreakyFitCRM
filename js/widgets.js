/* FreakyFit — régua, editor de série, mapa muscular, níveis, medalhas e card de compartilhamento */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I, S, UI } = FF;
  const W = (FF.Widgets = {});
  const esc = U.esc;

  /* ---------- Régua com inércia ---------- */
  W.ruler = (host, { value, min, max, step, major = 10, onChange, label = v => U.num(v, 1) }) => {
    host.innerHTML = '<canvas aria-hidden="true"></canvas><i class="ruler-needle"></i>';
    const c = host.querySelector('canvas'), ctx = c.getContext('2d'), PX = 11;
    let v = U.clamp(value, min, max), cur = Math.round(v / step) * step, vel = 0, drag = null, raf = 0, w = 0, h = 0;
    const size = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = host.clientWidth || 320; h = host.clientHeight || 76;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };
    function draw() {
      ctx.clearRect(0, 0, w, h);
      const span = Math.ceil(w / 2 / PX) + 1, center = Math.round(v / step);
      ctx.textAlign = 'center';
      ctx.font = '600 13px "Barlow Condensed", Bahnschrift, sans-serif';
      for (let i = center - span; i <= center + span; i++) {
        const val = i * step;
        if (val < min - 1e-6 || val > max + 1e-6) continue;
        const x = w / 2 + ((val - v) / step) * PX, isMajor = i % major === 0, isMid = i % (major / 2) === 0;
        const near = 1 - Math.min(1, Math.abs(x - w / 2) / (w / 2));
        const len = isMajor ? 30 : isMid ? 21 : 13;
        ctx.strokeStyle = isMajor ? `rgba(198,222,255,${0.35 + near * 0.65})` : `rgba(148,178,226,${0.16 + near * 0.42})`;
        ctx.lineWidth = isMajor ? 2 : 1.25;
        ctx.beginPath(); ctx.moveTo(x, 6); ctx.lineTo(x, 6 + len); ctx.stroke();
        if (isMajor) { ctx.fillStyle = `rgba(190,208,235,${0.3 + near * 0.7})`; ctx.fillText(label(val), x, h - 8); }
      }
    }
    const emit = () => {
      const s = Math.round(U.clamp(Math.round(v / step) * step, min, max) * 1000) / 1000;
      if (s !== cur) { cur = s; U.haptic(3); onChange && onChange(s); }
    };
    const settle = () => {
      cancelAnimationFrame(raf);
      let last = performance.now();
      const tick = now => {
        const dt = Math.min(0.04, (now - last) / 1000);
        last = now;
        if (Math.abs(vel) > step * 1.5) {
          v = U.clamp(v + vel * dt, min, max);
          vel *= Math.pow(0.03, dt);
          if (v === min || v === max) vel = 0;
        } else {
          vel = 0;
          const target = U.clamp(Math.round(v / step) * step, min, max), d = target - v;
          if (Math.abs(d) < step * 0.01) { v = target; emit(); draw(); return; }
          v += d * Math.min(1, dt * 18);
        }
        emit(); draw();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    host.addEventListener('pointerdown', e => {
      cancelAnimationFrame(raf);
      vel = 0;
      drag = { x: e.clientX, v, lx: e.clientX, t: e.timeStamp };
      try { host.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
    });
    host.addEventListener('pointermove', e => {
      if (!drag) return;
      v = U.clamp(drag.v - ((e.clientX - drag.x) / PX) * step, min, max);
      const dt = Math.max(1, e.timeStamp - drag.t);
      vel = (-((e.clientX - drag.lx) / PX) * step * 1000) / dt;
      drag.lx = e.clientX; drag.t = e.timeStamp;
      emit(); draw();
    });
    const up = () => { if (!drag) return; drag = null; settle(); };
    host.addEventListener('pointerup', up);
    host.addEventListener('pointercancel', up);
    host.tabIndex = 0;
    host.setAttribute('role', 'slider');
    host.setAttribute('aria-valuemin', min); host.setAttribute('aria-valuemax', max);
    const aria = () => host.setAttribute('aria-valuenow', cur);
    host.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
      if (!d) return;
      e.preventDefault();
      v = U.clamp(cur + d, min, max);
      emit(); aria(); draw();
    });
    new ResizeObserver(size).observe(host);
    size(); aria();
    return { set(val) { cancelAnimationFrame(raf); vel = 0; v = U.clamp(val, min, max); cur = val; aria(); draw(); } };
  };

  /* ---------- Editor de série ---------- */
  FF.openSetSheet = (i, j) => {
    const a = S.d.active, e = a.exercises[i], set = e.sets[j], x = S.ex(e.exerciseId);
    const row = document.querySelector(`.set-row[data-ex="${i}"][data-set="${j}"]`);
    const wI = row.querySelector('[data-field=w]'), rI = row.querySelector('[data-field=r]');
    const pw = U.parseNum(wI.value || wI.placeholder), pr = U.parseNum(rI.value || rI.placeholder);
    let w = isFinite(pw) ? pw : x.bar ? S.d.settings.bar : 10;
    let r = Number.isInteger(pr) && pr > 0 ? pr : e.target.repMin;
    const fmt = v => String(Math.round(v * 100) / 100).replace('.', ',');
    UI.modal({
      title: x.name, width: 480, cls: 'sheet-set',
      body: `<p class="ss-meta">Série <b>${j + 1}</b> de ${e.sets.length} · meta ${U.esc(e.target.repMin)}–${U.esc(e.target.repMax)} reps</p>
        ${x.bar ? `<canvas class="bar3d ss-bar" data-kg="${w}" role="img" aria-label="Barra carregada; arraste para girar"></canvas>` : ''}
        <label class="ss-big"><input id="ss-w" inputmode="decimal" autocomplete="off" value="${fmt(w)}" aria-label="Carga em quilos"><span>kg</span></label>
        <div class="ruler" id="ss-ruler" aria-label="Régua de carga"></div>
        <div class="ss-chips">${[-5, -2.5, 2.5, 5].map(d => `<button type="button" data-d="${d}">${d > 0 ? '+' : '−'}${U.num(Math.abs(d), 2)}</button>`).join('')}</div>
        <div class="ss-reps"><button type="button" data-r="-1" aria-label="Menos uma repetição">−</button><div><output id="ss-r">${r}</output><span>repetições</span></div><button type="button" data-r="1" aria-label="Mais uma repetição">+</button></div>`,
      foot: `<button class="btn btn-primary btn-lg btn-block" id="ss-ok">${I('check')} ${set.done ? 'Salvar série' : 'Concluir série'}</button>`,
      onOpen(l) {
        FF.FX.mount(l);
        const input = l.querySelector('#ss-w'), bar = l.querySelector('.ss-bar'), out = l.querySelector('#ss-r');
        const apply = (val, fromRuler) => {
          w = Math.round(U.clamp(val, 0, 1500) * 100) / 100;
          input.value = fmt(w);
          if (bar && bar._bar) bar._bar.set(w);
          if (!fromRuler) ruler.set(w);
        };
        const ruler = W.ruler(l.querySelector('#ss-ruler'), { value: w, min: 0, max: 400, step: 0.5, major: 10, label: v => U.num(v, 0), onChange: v => apply(v, true) });
        input.addEventListener('input', () => {
          const n = U.parseNum(input.value);
          if (isFinite(n) && n >= 0 && n <= 1500) { w = n; if (bar && bar._bar) bar._bar.set(n); ruler.set(Math.min(n, 400)); }
        });
        input.addEventListener('focus', () => input.select());
        l.querySelector('.ss-chips').addEventListener('click', ev => {
          const b = ev.target.closest('[data-d]');
          if (b) { U.haptic(6); apply(w + Number(b.dataset.d)); }
        });
        l.querySelector('.ss-reps').addEventListener('click', ev => {
          const b = ev.target.closest('[data-r]');
          if (!b) return;
          r = U.clamp(r + Number(b.dataset.r), 1, 100);
          out.textContent = r;
          out.classList.remove('bump'); void out.offsetWidth; out.classList.add('bump');
          U.haptic(6);
        });
        l.querySelector('#ss-ok').addEventListener('click', () => {
          const n = U.parseNum(input.value);
          if (!isFinite(n) || n < 0 || n > 1500) return UI.fail(input);
          UI.closeModal();
          FF.Session.commitSet(i, j, n, r);
        });
      },
    });
  };

  /* ---------- Segurar para iniciar ---------- */
  W.launch = (el, cb) => {
    if (U.reduced()) { cb(); return; }
    const r = el.getBoundingClientRect(), d = document.createElement('div');
    d.className = 'launch';
    d.style.setProperty('--x', `${r.left + r.width / 2}px`);
    d.style.setProperty('--y', `${r.top + r.height / 2}px`);
    document.body.append(d);
    setTimeout(cb, 320);
    setTimeout(() => d.remove(), 820);
  };
  function bindHold() {
    let hold = null;
    const cancel = () => { if (!hold) return; clearTimeout(hold.timer); hold.el.classList.remove('holding'); hold = null; };
    const fire = el => { U.haptic([12, 30, 24]); W.launch(el, () => FF.Session.start(el.dataset.id || null)); };
    document.addEventListener('pointerdown', e => {
      const el = e.target.closest('[data-hold]');
      if (!el || e.button) return;
      el.classList.add('holding');
      U.haptic(8);
      hold = { el, at: e.timeStamp, x: e.clientX, y: e.clientY, timer: setTimeout(() => { const t = hold && hold.el; if (t) { t.classList.remove('holding'); hold = null; fire(t); } }, 560) };
    });
    document.addEventListener('pointermove', e => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 14) cancel(); }, { passive: true });
    document.addEventListener('pointerup', () => {
      if (!hold) return;
      const el = hold.el;
      cancel();
      el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge');
    });
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('contextmenu', e => { if (e.target.closest('[data-hold]')) e.preventDefault(); });
    document.addEventListener('click', e => { const el = e.target.closest('[data-hold]'); if (el && e.detail === 0) fire(el); });
  }

  /* Arrastar a folha para baixo para fechar */
  function bindSheetDrag() {
    let d = null;
    document.addEventListener('pointerdown', e => {
      if (window.innerWidth > 620) return;
      const head = e.target.closest('.modal-head');
      if (!head || e.target.closest('button')) return;
      const modal = head.closest('.modal');
      d = { modal, y: e.clientY, t: e.timeStamp, dy: 0 };
      modal.style.transition = 'none';
      try { head.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
    });
    document.addEventListener('pointermove', e => {
      if (!d) return;
      d.dy = Math.max(0, e.clientY - d.y);
      d.modal.style.transform = `translateY(${d.dy}px)`;
    }, { passive: true });
    const end = e => {
      if (!d) return;
      const { modal, dy, t } = d, v = dy / Math.max(1, e.timeStamp - t);
      d = null;
      modal.style.transition = 'transform 260ms cubic-bezier(.2,0,0,1)';
      if (dy > 110 || v > 0.7) { modal.style.transform = 'translateY(100%)'; setTimeout(() => UI.closeModal(), 120); }
      else modal.style.transform = '';
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }

  /* ---------- Semana ---------- */
  W.weekStrip = () => {
    const start = U.startOfWeek(), today = U.dayKey(), days = {};
    S.asc().forEach(s => { const k = U.dayKey(s.startedAt); days[k] = (days[k] || 0) + S.volume(s); });
    const labels = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
    const cells = labels.map((l, i) => {
      const d = U.addDays(start, i), k = U.dayKey(d), done = days[k] > 0, future = k > today;
      return `<span class="wd ${done ? 'done' : ''} ${k === today ? 'now' : ''} ${future ? 'future' : ''}" style="--n:${i}" title="${esc(U.dateFull(d))}${done ? `: ${U.tons(days[k])}` : ''}"><small>${l}</small><i>${done ? I('check') : d.getDate()}</i></span>`;
    }).join('');
    return `<section class="week-strip reveal" aria-label="Treinos desta semana">${cells}</section>`;
  };

  /* ---------- Níveis e medalhas ---------- */
  const LEVELS = [['Novato', 0], ['Aprendiz', 400], ['Ferro', 1200], ['Bronze', 2800], ['Prata', 5600], ['Ouro', 10000], ['Platina', 17000], ['Diamante', 27000], ['Titã', 42000], ['Freak', 65000]];
  const BADGES = [
    ['b-s1', 'Primeiro passo', 'Conclua seu primeiro treino', 'play', 'sessions', 1],
    ['b-s10', 'Pegando ritmo', 'Conclua 10 treinos', 'dumbbell', 'sessions', 10],
    ['b-s50', 'Rato de academia', 'Conclua 50 treinos', 'dumbbell', 'sessions', 50],
    ['b-s100', 'Centurião', 'Conclua 100 treinos', 'dumbbell', 'sessions', 100],
    ['b-s250', 'Lenda do ferro', 'Conclua 250 treinos', 'dumbbell', 'sessions', 250],
    ['b-v10', '10 toneladas', 'Levante 10 t no total', 'bolt', 'volume', 10000],
    ['b-v100', '100 toneladas', 'Levante 100 t no total', 'bolt', 'volume', 100000],
    ['b-v500', 'Guindaste', 'Levante 500 t no total', 'bolt', 'volume', 500000],
    ['b-v1000', 'Mil toneladas', 'Levante 1.000 t no total', 'bolt', 'volume', 1000000],
    ['b-p1', 'Novo patamar', 'Bata seu primeiro recorde', 'trophy', 'prs', 1],
    ['b-p10', 'Quebra-recordes', 'Bata 10 recordes', 'trophy', 'prs', 10],
    ['b-p50', 'Imparável', 'Bata 50 recordes', 'trophy', 'prs', 50],
    ['b-k2', 'Constância', 'Fique 2 semanas na meta', 'flame', 'streak', 2],
    ['b-k4', 'Um mês firme', 'Fique 4 semanas na meta', 'flame', 'streak', 4],
    ['b-k12', 'Disciplina', 'Fique 12 semanas na meta', 'flame', 'streak', 12],
    ['b-l60', 'Duas de 20', 'Levante 60 kg em um exercício', 'plate', 'maxLoad', 60],
    ['b-l100', 'Clube dos 100', 'Levante 100 kg em um exercício', 'plate', 'maxLoad', 100],
    ['b-l140', 'Três de 20', 'Levante 140 kg em um exercício', 'plate', 'maxLoad', 140],
    ['b-w10', 'De olho na balança', 'Registre 10 pesagens', 'body', 'logs', 10],
    ['b-goal', 'Meta alcançada', 'Chegue ao seu peso alvo', 'target', 'goal', 1],
  ].map(([id, name, desc, icon, key, goal]) => ({ id, name, desc, icon, key, goal }));

  const Game = (FF.Game = {
    stats() {
      const list = S.asc();
      let volume = 0, sets = 0, maxLoad = 0;
      for (const s of list) {
        volume += S.volume(s);
        sets += S.setCount(s);
        for (const e of s.exercises) for (const x of S.validSets(e)) maxLoad = Math.max(maxLoad, x.w);
      }
      const g = S.goal();
      return { sessions: list.length, volume, sets, maxLoad, prs: S.allPRs().length, streak: S.streak(), logs: S.d.bodyLogs.length, goal: g && g.reached && list.length ? 1 : 0 };
    },
    badges(st = Game.stats()) {
      return BADGES.map(b => ({ ...b, value: st[b.key], pct: U.clamp((st[b.key] / b.goal) * 100, 0, 100), on: st[b.key] >= b.goal }));
    },
    level(st = Game.stats(), badges = Game.badges(st)) {
      const xp = st.sessions * 100 + st.sets * 5 + st.prs * 50 + badges.filter(b => b.on).length * 150;
      let n = 0;
      LEVELS.forEach(([, min], i) => { if (xp >= min) n = i; });
      const cur = LEVELS[n], next = LEVELS[n + 1];
      return { n: n + 1, name: cur[0], xp, nextName: next && next[0], left: next ? next[1] - xp : 0, pct: next ? ((xp - cur[1]) / (next[1] - cur[1])) * 100 : 100 };
    },
    /* Na primeira vez marca o que já existe, para não comemorar conquistas antigas. */
    syncBadges() {
      const on = Game.badges().filter(b => b.on);
      if (!Array.isArray(S.d.seenBadges)) { S.d.seenBadges = on.map(b => b.id); S.save(); return []; }
      const fresh = on.filter(b => !S.d.seenBadges.includes(b.id));
      if (fresh.length) { S.d.seenBadges = [...S.d.seenBadges, ...fresh.map(b => b.id)]; S.save(); }
      return fresh;
    },
  });

  W.medal = (b, extra = '') => `<span class="medal ${b.on ? 'on' : ''} ${extra}">${I(b.icon)}</span>`;
  W.levelCard = () => {
    const st = Game.stats(), bs = Game.badges(st), lv = Game.level(st, bs), got = bs.filter(b => b.on).length;
    return `<button class="card level-card reveal" data-act="badges-open" aria-label="Nível ${lv.n}, ${esc(lv.name)}. Ver medalhas">
      <span class="level-hex"><b>${lv.n}</b></span>
      <span class="level-main"><span class="row between"><strong>${esc(lv.name)}</strong><span class="small dim num">${U.num(lv.xp, 0)} XP</span></span>
        <span class="mini-track"><i style="--p:${lv.pct}%"></i></span>
        <span class="small dim">${lv.nextName ? `${U.num(lv.left, 0)} XP para ${esc(lv.nextName)}` : 'Nível máximo'}</span></span>
      <span class="level-count"><b>${got}</b><small>/${bs.length}</small>${I('trophy')}</span>
    </button>`;
  };
  FF.actions['badges-open'] = () => {
    const st = Game.stats(), bs = Game.badges(st), lv = Game.level(st, bs);
    const fmt = (b, v) => (b.key === 'volume' ? U.tons(v) : b.key === 'maxLoad' ? `${U.num(v, 2)} kg` : U.num(v, 0));
    UI.modal({
      title: 'Medalhas', width: 560, cls: 'sheet-badges',
      body: `<div class="badge-hero"><span class="level-hex big"><b>${lv.n}</b></span><div><span class="eyebrow">Nível ${lv.n}</span><strong>${esc(lv.name)}</strong><span class="small dim">${bs.filter(b => b.on).length} de ${bs.length} medalhas</span></div></div>
        <div class="badge-detail" id="badge-detail" aria-live="polite">Toque em uma medalha para ver o desafio.</div>
        <div class="badge-grid">${bs.map((b, i) => `<button class="badge-cell ${b.on ? 'on' : ''}" data-i="${i}" style="--n:${i}" aria-label="${esc(b.name)}: ${b.on ? 'conquistada' : 'bloqueada'}">${W.medal(b)}<small>${esc(b.name)}</small>${b.on ? '' : `<span class="mini-track"><i style="--p:${b.pct}%"></i></span>`}</button>`).join('')}</div>`,
      onOpen(l) {
        const box = l.querySelector('#badge-detail');
        l.querySelector('.badge-grid').addEventListener('click', e => {
          const c = e.target.closest('.badge-cell');
          if (!c) return;
          const b = bs[+c.dataset.i];
          U.haptic(6);
          l.querySelectorAll('.badge-cell.sel').forEach(x => x.classList.remove('sel'));
          c.classList.add('sel');
          box.innerHTML = `<strong>${esc(b.name)}</strong><span>${esc(b.desc)}</span><em>${b.on ? 'Conquistada' : `${fmt(b, Math.min(b.value, b.goal))} de ${fmt(b, b.goal)}`}</em>`;
          box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
        });
      },
    });
  };

  /* ---------- Mapa muscular ---------- */
  const FRONT = {
    Ombros: ['118,66 134,68 146,80 148,100 138,106 128,90 116,78'],
    Peito: ['102,72 116,78 128,92 126,110 112,118 102,116'],
    'Bíceps': ['139,108 149,103 155,128 150,152 140,150 135,128'],
    'Antebraço': ['140,155 151,155 160,190 156,222 147,222 139,190'],
    'Abdômen': ['102,120 114,121 114,136 102,136', '102,139 115,139 115,155 102,155', '102,158 115,158 113,178 102,192', '118,122 128,114 128,150 122,178 116,176 118,150'],
    'Quadríceps': ['103,200 122,186 134,196 136,240 128,290 112,294 106,250'],
    Panturrilha: ['112,304 128,300 132,330 126,372 116,372 110,335'],
  };
  const BACK = {
    Ombros: ['120,76 134,68 146,80 148,100 138,106 128,88'],
    Costas: ['101,60 112,64 126,72 116,86 106,108 101,118', '118,90 130,94 128,118 120,150 106,170 101,162 101,124 108,112', '102,168 116,156 120,178 102,192'],
    'Tríceps': ['139,108 149,103 155,128 150,150 140,148 135,128'],
    'Antebraço': ['140,153 151,153 160,190 156,222 147,222 139,190'],
    'Glúteos': ['102,196 122,182 134,200 130,226 112,232 102,222'],
    Posterior: ['104,236 130,232 134,262 126,296 112,298 106,266'],
    Panturrilha: ['110,304 130,300 134,328 126,360 116,362 108,330'],
  };
  const NEUTRAL = ['147,226 157,226 160,244 150,250 145,240', '114,376 127,376 130,392 110,392', '112,296 127,293 129,299 112,303'];
  const HEAD = '100,6 113,11 118,26 115,42 107,52 100,54 93,52 85,42 82,26 87,11';
  const NECK = '92,52 108,52 110,64 90,64';

  const weeklySets = days => {
    const map = {}, since = U.addDays(U.startOfDay(), -days).getTime();
    for (const s of S.asc()) {
      if (s.startedAt < since) continue;
      for (const e of s.exercises) {
        const n = S.validSets(e).length;
        if (!n) continue;
        const m = S.ex(e.exerciseId).muscle;
        (map[m] = map[m] || { sets: 0, ex: {} }).sets += n;
        map[m].ex[e.exerciseId] = (map[m].ex[e.exerciseId] || 0) + n;
      }
    }
    Object.values(map).forEach(v => { v.week = v.sets / (days / 7); });
    return map;
  };
  const lvl = w => (!w ? 0 : w < 5 ? 1 : w < 10 ? 2 : w < 16 ? 3 : 4);

  function figure(defs, data, title) {
    const part = (m, pts) => `<polygon points="${pts}" class="mp l${lvl(data[m] && data[m].week)}" data-act="mm-pick" data-muscle="${esc(m)}"/>`;
    const half = Object.entries(defs).map(([m, list]) => list.map(p => part(m, p)).join('')).join('');
    const rest = NEUTRAL.map(p => `<polygon points="${p}" class="mn"/>`).join('');
    return `<svg viewBox="30 0 140 400" class="mm-svg" role="group" aria-label="${title}">
        <polygon points="${HEAD}" class="mn"/><polygon points="${NECK}" class="mn"/>
        <g>${half}${rest}</g><g transform="translate(200,0) scale(-1,1)">${half}${rest}</g>
      </svg>`;
  }

  W.muscleCard = () => {
    const vs = FF.vs;
    vs.mmDays = vs.mmDays || 7;
    vs.mmSide = vs.mmSide || 'front';
    const data = weeklySets(vs.mmDays);
    return `<article class="card mm-card-wrap reveal">
      <div class="card-head"><h2 class="section-title">Mapa muscular</h2>
        <div class="seg" role="group">${[[7, '7 dias'], [30, '30 dias']].map(([v, l]) => `<button data-act="mm-days" data-v="${v}" class="${v === vs.mmDays ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="mm-stage">
        <div class="mm-flip ${vs.mmSide === 'back' ? 'flipped' : ''}" id="mm-flip">
          <div class="mm-face">${figure(FRONT, data, 'Corpo de frente')}</div>
          <div class="mm-face mm-back">${figure(BACK, data, 'Corpo de costas')}</div>
        </div>
        <button class="mm-turn" data-act="mm-flip" aria-label="Girar o corpo"><span>${vs.mmSide === 'back' ? 'Ver frente' : 'Ver costas'}</span></button>
      </div>
      <div class="mm-info" id="mm-info">${mmInfo(vs.mmMuscle, data)}</div>
      <div class="mm-key"><span>séries/semana</span><i class="l0"></i>0<i class="l1"></i>1–4<i class="l2"></i>5–9<i class="l3"></i>10–15<i class="l4"></i>16+</div>
    </article>`;
  };
  function mmInfo(m, data) {
    if (!m) return '<span class="dim">Toque em um músculo para ver os detalhes.</span>';
    const d = data[m];
    if (!d) return `<strong>${esc(m)}</strong><span class="dim">Sem séries neste período.</span>`;
    const ex = Object.entries(d.ex).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return `<div class="row between"><strong>${esc(m)}</strong><b class="num">${U.num(d.week, 1)} <small>séries/sem</small></b></div>
      <span class="dim small">${ex.map(([id, n]) => `${esc(S.ex(id).name)} (${n})`).join(' · ')}</span>`;
  }
  Object.assign(FF.actions, {
    'mm-pick': el => {
      const m = el.dataset.muscle;
      FF.vs.mmMuscle = m;
      U.haptic(5);
      document.querySelectorAll('.mp').forEach(p => p.classList.toggle('sel', p.dataset.muscle === m));
      const box = UI.$('#mm-info');
      box.innerHTML = mmInfo(m, weeklySets(FF.vs.mmDays));
      box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
    },
    'mm-flip': el => {
      const vs = FF.vs;
      vs.mmSide = vs.mmSide === 'back' ? 'front' : 'back';
      UI.$('#mm-flip').classList.toggle('flipped', vs.mmSide === 'back');
      el.querySelector('span').textContent = vs.mmSide === 'back' ? 'Ver frente' : 'Ver costas';
      U.haptic(6);
    },
    'mm-days': el => { FF.vs.mmDays = Number(el.dataset.v); FF.render(false, true); },
  });
  W.mountMuscles = root => {
    const m = FF.vs.mmMuscle;
    if (m) root.querySelectorAll('.mp').forEach(p => p.classList.toggle('sel', p.dataset.muscle === m));
  };

  /* ---------- Card para compartilhar ---------- */
  W.shareCard = async session => {
    await document.fonts.ready.catch(() => {});
    const c = document.createElement('canvas');
    c.width = 1080; c.height = 1920;
    const x = c.getContext('2d');
    const display = (size, weight = 800, style = 'italic') => `${style} ${weight} ${size}px "Barlow Condensed", Bahnschrift, sans-serif`;
    const body = (size, weight = 500) => `${weight} ${size}px Barlow, "Segoe UI", sans-serif`;
    x.fillStyle = '#04060b'; x.fillRect(0, 0, 1080, 1920);
    [[860, 180, 980, 'rgba(42,123,255,.62)'], [120, 1500, 860, 'rgba(14,58,138,.6)'], [980, 1160, 520, 'rgba(92,163,255,.16)']].forEach(([a, b, r, col]) => {
      const g = x.createRadialGradient(a, b, 0, a, b, r);
      g.addColorStop(0, col); g.addColorStop(1, 'rgba(4,6,11,0)');
      x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    });
    x.textBaseline = 'alphabetic';
    x.font = display(58); x.fillStyle = '#f0f5fd'; x.fillText('FREAKY', 80, 130);
    const wWord = x.measureText('FREAKY').width;
    x.fillStyle = '#5ca3ff'; x.fillText('FIT', 80 + wWord, 130);
    x.font = body(34); x.fillStyle = '#a8b6ca'; x.textAlign = 'right'; x.fillText(U.dateFull(session.startedAt), 1000, 128); x.textAlign = 'left';
    x.font = display(44, 700, 'normal'); x.fillStyle = '#5ca3ff'; x.fillText('TREINO PAGO', 80, 330);
    let size = 190;
    const title = session.name.toUpperCase();
    x.font = display(size);
    while (x.measureText(title).width > 920 && size > 80) { size -= 6; x.font = display(size); }
    x.fillStyle = '#f0f5fd'; x.fillText(title, 76, 330 + size * 0.95);
    if (session.focus) { x.font = body(40); x.fillStyle = '#a8b6ca'; x.fillText(session.focus, 80, 330 + size * 0.95 + 68); }

    let top = 0;
    session.exercises.forEach(e => S.validSets(e).forEach(s => { if (S.ex(e.exerciseId).bar) top = Math.max(top, s.w); }));
    const off = document.createElement('canvas');
    off.width = 1080; off.height = 560;
    FF.FX.paintBar(off.getContext('2d'), 1080, 560, 0.62, FF.FX.stack(top || S.d.settings.bar, S.d.settings.bar));
    x.drawImage(off, 0, 610);

    const stats = [[U.tons(S.volume(session)), 'volume'], [String(S.setCount(session)), 'séries'], [U.duration(session.endedAt - session.startedAt), 'duração']];
    stats.forEach(([v, l], i) => {
      const bx = 80 + i * 314;
      x.fillStyle = 'rgba(20,30,48,.82)'; x.strokeStyle = 'rgba(148,178,226,.24)'; x.lineWidth = 2;
      x.beginPath(); x.roundRect(bx, 1210, 292, 200, 28); x.fill(); x.stroke();
      x.textAlign = 'center';
      let fs = 76;
      x.font = display(fs);
      while (x.measureText(v).width > 256 && fs > 40) { fs -= 4; x.font = display(fs); }
      x.fillStyle = '#f0f5fd'; x.fillText(v, bx + 146, 1310);
      x.font = body(32); x.fillStyle = '#a8b6ca'; x.fillText(l, bx + 146, 1368);
      x.textAlign = 'left';
    });

    const prs = S.sessionPRs(session.id).slice(0, 3);
    x.font = display(42, 700, 'normal'); x.fillStyle = '#5ca3ff';
    x.fillText(prs.length ? (prs.length === 1 ? 'NOVO RECORDE' : 'NOVOS RECORDES') : 'MAIS UM DIA NA CONTA', 80, 1500);
    prs.forEach((p, i) => {
      const y = 1566 + i * 66;
      x.font = body(38, 600); x.fillStyle = '#f0f5fd';
      let name = S.ex(p.exerciseId).name;
      while (x.measureText(name).width > 700 && name.length > 8) name = `${name.slice(0, -2)}…`;
      x.fillText(name, 80, y);
      x.textAlign = 'right'; x.font = display(50); x.fillText(`${U.num(p.w, 2)} kg`, 1000, y + 2); x.textAlign = 'left';
    });
    if (!prs.length) { x.font = body(40); x.fillStyle = '#a8b6ca'; x.fillText('A consistência é o verdadeiro recorde.', 80, 1566); }
    x.font = body(30); x.fillStyle = '#7c8ba1'; x.textAlign = 'center'; x.fillText('freakyfit.vercel.app', 540, 1850); x.textAlign = 'left';

    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const name = `freakyfit-${U.dayKey(session.startedAt)}.png`, file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return 'shared'; }
      catch (err) { if (err && err.name === 'AbortError') return 'cancelled'; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    return 'saved';
  };
  FF.actions['share-card'] = async el => {
    const s = S.d.sessions.find(x => x.id === el.dataset.id);
    if (!s) return;
    el.disabled = true;
    try {
      const r = await W.shareCard(s);
      if (r === 'saved') UI.toast('Imagem salva.');
    } catch (_) { UI.toast('Não foi possível criar a imagem.', 'bad'); }
    el.disabled = false;
  };

  W.mount = root => { FF.FX.mount(root); W.mountMuscles(root); };
  W.init = () => { bindHold(); bindSheetDrag(); };
})();
