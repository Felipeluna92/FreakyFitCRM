/* FreakyFit — modais, toasts, animações e efeitos */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, I } = FF;
  const $ = (s, r = document) => r.querySelector(s);

  const stack = [];
  const UI = (FF.UI = {
    $,
    toast(msg, kind = 'ok', ms = 3000) {
      /* Mesma mensagem já na tela (ex.: sessão terminada avisada pela página e pelo módulo): não repete. */
      if ([...$('#toast-root').children].some(t => !t.classList.contains('out') && t.textContent === msg)) return;
      const el = document.createElement('div');
      el.className = `toast ${kind === 'bad' ? 'bad' : ''}`;
      el.innerHTML = `${I(kind === 'bad' ? 'alert' : 'check')}<span>${U.esc(msg)}</span>`;
      $('#toast-root').append(el);
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 180); }, ms);
    },

    modal({ title, body, foot = '', width = 520, cls = '', onOpen, onClose }) {
      const layer = document.createElement('div');
      layer.className = 'modal-layer';
      layer.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true" aria-label="${U.esc(title)}" style="--mw:${width}px">
        <div class="modal-head"><h2 class="modal-title">${U.esc(title)}</h2><button class="icon-btn" data-act="modal-close" aria-label="Fechar">${I('x')}</button></div>
        <div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
      const entry = { layer, onClose, prev: document.activeElement };
      stack.push(entry);
      $('#modal-root').append(layer);
      document.body.classList.add('locked');
      layer.addEventListener('pointerdown', e => { entry.downOnLayer = e.target === layer; });
      layer.addEventListener('click', e => { if (e.target === layer && entry.downOnLayer) UI.closeModal(); });
      const focusable = layer.querySelector('.modal-body input:not([type=hidden]), .modal-body select, .modal-body textarea');
      if (focusable && window.innerWidth > 620) focusable.focus(); else layer.querySelector('.modal').setAttribute('tabindex', '-1');
      onOpen && onOpen(layer);
      return layer;
    },
    closeModal(value) {
      const entry = stack.pop();
      if (!entry) return;
      entry.onClose && entry.onClose(value);
      entry.layer.classList.add('closing');
      setTimeout(() => entry.layer.remove(), 150);
      if (!stack.length && !$('.session') && !$('.summary') && !$('.onboard')) document.body.classList.remove('locked');
      if (entry.prev && entry.prev.isConnected) entry.prev.focus({ preventScroll: true });
    },
    hasModal: () => stack.length > 0,
    confirm({ title, text, ok = 'Confirmar', danger = false }) {
      return new Promise(resolve => {
        let answer = false;
        UI.modal({
          title, width: 430,
          body: `<p class="muted">${U.esc(text)}</p>`,
          foot: `<button class="btn btn-ghost" data-act="modal-close">Cancelar</button><button class="btn ${danger ? 'btn-solid-danger' : 'btn-primary'}" data-confirm>${U.esc(ok)}</button>`,
          onOpen: l => { const b = l.querySelector('[data-confirm]'); b.focus(); b.addEventListener('click', () => { answer = true; UI.closeModal(); }); },
          onClose: () => resolve(answer),
        });
      });
    },

    fail(input, msg) {
      input.classList.add('err');
      input.classList.remove('shake'); void input.offsetWidth; input.classList.add('shake');
      input.focus();
      const host = input.closest('.field');
      if (host && msg) {
        let e = host.querySelector('.field-err');
        if (!e) { e = document.createElement('span'); e.className = 'field-err'; host.append(e); }
        e.textContent = msg;
      }
      input.addEventListener('input', () => { input.classList.remove('err'); host && host.querySelector('.field-err')?.remove(); }, { once: true });
      return false;
    },

    /* Contadores: o valor final já está no HTML, então nunca aparece zerado se a animação não rodar. */
    countUp(root) {
      if (U.reduced() || document.hidden) return;
      root.querySelectorAll('[data-count]').forEach(el => {
        const to = Number(el.dataset.count), dec = Number(el.dataset.dec || 0);
        if (!isFinite(to) || to === 0) return;
        const final = el.textContent, t0 = performance.now(), dur = 950;
        const tick = now => {
          if (!el.isConnected) return;
          const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 4);
          el.textContent = p < 1 ? U.num(to * e, dec) : final;
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    },
    stagger(root) { root.querySelectorAll('.reveal').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 11))); },

    ring(pct, { size = 170, stroke = 13, center = '' } = {}) {
      const r = (100 - stroke) / 2, c = 2 * Math.PI * r;
      return `<div class="ring-wrap" style="--size:${size}px"><svg viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9d2ff"/><stop offset="1" stop-color="#2a7bff"/></linearGradient></defs>
        <circle class="ring-bg" cx="50" cy="50" r="${r}" stroke-width="${stroke}"/>
        <circle class="ring-fg" cx="50" cy="50" r="${r}" stroke-width="${stroke}" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-ring="${c * (1 - U.clamp(pct, 0, 100) / 100)}"/>
      </svg><div class="ring-center">${center}</div></div>`;
    },
    animateRings(root, animated) {
      root.querySelectorAll('[data-ring]').forEach(el => {
        const v = el.dataset.ring;
        if (!animated || U.reduced()) { el.style.transition = 'none'; el.setAttribute('stroke-dashoffset', v); return; }
        requestAnimationFrame(() => requestAnimationFrame(() => el.setAttribute('stroke-dashoffset', v)));
      });
    },

    PLATES: [[25, '#2a7bff'], [20, '#1a58cc'], [15, '#5ca3ff'], [10, '#d9e9ff'], [5, '#8ea3c2'], [2.5, '#46566e'], [1.25, '#c6d1e1']],
    platesFor(total, bar) {
      let side = Math.max(0, (total - bar) / 2);
      const list = [];
      for (const [w, c] of UI.PLATES) {
        while (side + 1e-6 >= w) { list.push({ w, c }); side -= w; }
      }
      return { list, rest: Math.round(side * 2 * 100) / 100 };
    },
    barbell(total, bar = FF.S.d.settings.bar) {
      const { list } = UI.platesFor(total, bar);
      const shown = list.slice(0, 9);
      const plate = (p, i) => {
        const h = 46 + (p.w / 25) * 76, w = p.w >= 15 ? 15 : p.w >= 5 ? 11 : 8;
        return `<span class="plate" style="--h:${h.toFixed(0)}px;--w:${w}px;--c:${p.c};--n:${i}"></span>`;
      };
      const plates = shown.map(plate).join('');
      return `<div class="barbell" role="img" aria-label="Barra com ${U.num(total, 2)} quilos">
        <div class="bb-side left">${'<span class="bb-collar"></span>'}${plates}</div>
        <div class="bb-grip"></div>
        <div class="bb-side right"><span class="bb-collar"></span>${plates}</div>
      </div>`;
    },
    plateLegend(total, bar = FF.S.d.settings.bar) {
      const { list, rest } = UI.platesFor(total, bar);
      if (total < bar) return `<p class="small dim" style="text-align:center;margin-top:8px">A carga é menor que a barra de ${U.num(bar, 2)} kg.</p>`;
      if (!list.length) return `<p class="small dim" style="text-align:center;margin-top:8px">Só a barra, ${U.num(bar, 2)} kg.</p>`;
      const groups = [];
      list.forEach(p => { const g = groups.find(x => x.w === p.w); g ? g.n++ : groups.push({ ...p, n: 1 }); });
      return `<div class="plate-legend">${groups.map(g => `<span class="plate-chip" style="--c:${g.c}"><i></i>${g.n}× ${U.num(g.w, 2)} kg</span>`).join('')}</div>
        <p class="small dim" style="text-align:center;margin-top:6px">Por lado, com barra de ${U.num(bar, 2)} kg${rest > 0 ? `. Sobram ${U.num(rest, 2)} kg sem anilha.` : ''}</p>`;
    },

    beep() {
      if (!FF.S.d.settings.sound) return;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        UI._ac = UI._ac || new Ctx();
        const ac = UI._ac;
        [0, 0.17, 0.34].forEach((t, i) => {
          const o = ac.createOscillator(), g = ac.createGain();
          o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880;
          g.gain.setValueAtTime(0.0001, ac.currentTime + t);
          g.gain.exponentialRampToValueAtTime(0.16, ac.currentTime + t + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.15);
          o.connect(g).connect(ac.destination);
          o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.17);
        });
      } catch (_) { /* áudio indisponível */ }
    },

    celebrate(title, sub) {
      const el = document.createElement('div');
      el.className = 'pr-burst';
      el.innerHTML = `<small>${U.esc(sub)}</small><strong>${U.esc(title)}</strong>`;
      document.body.append(el);
      setTimeout(() => el.remove(), 2150);
      UI.burst(window.innerWidth / 2, window.innerHeight * 0.27, 90);
      navigator.vibrate && navigator.vibrate([30, 40, 60]);
    },

    /* Faíscas em canvas para recordes e fim de treino */
    burst(x, y, n = 60) {
      if (U.reduced()) return;
      const c = $('#fx'), ctx = c.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 2);
      c.width = innerWidth * dpr; c.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const colors = ['#2a7bff', '#5ca3ff', '#a9d2ff', '#ffffff'];
      const ps = Array.from({ length: n }, () => {
        const a = Math.random() * Math.PI * 2, v = 2.5 + Math.random() * 8;
        return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, l: 1, d: 0.011 + Math.random() * 0.016, s: 1.5 + Math.random() * 3.5, r: Math.random() * 6, c: colors[Math.floor(Math.random() * 4)] };
      });
      const tick = () => {
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        let alive = 0;
        for (const p of ps) {
          if (p.l <= 0) continue;
          alive++;
          p.x += p.vx; p.y += p.vy; p.vy += 0.13; p.vx *= 0.985; p.l -= p.d; p.r += 0.14;
          ctx.save(); ctx.globalAlpha = Math.max(0, p.l); ctx.fillStyle = p.c;
          ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillRect(-p.s, -p.s / 2.4, p.s * 2, p.s / 1.2); ctx.restore();
        }
        if (alive) requestAnimationFrame(tick); else ctx.clearRect(0, 0, innerWidth, innerHeight);
      };
      requestAnimationFrame(tick);
    },

    /* Fundo: linhas de pulso que respondem ao mouse */
    ambient() {
      const c = $('#ambient'), ctx = c.getContext('2d');
      let w, h, t = 0, mx = 0.5, tx = 0.5, last = 0;
      const size = () => {
        const dpr = Math.min(devicePixelRatio || 1, 1.5);
        w = innerWidth; h = innerHeight; c.width = w * dpr; c.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      const draw = () => {
        ctx.clearRect(0, 0, w, h);
        const lines = w < 700 ? 5 : 8;
        for (let i = 0; i < lines; i++) {
          const k = i / lines, base = h * (0.62 + k * 0.34);
          ctx.beginPath();
          for (let x = 0; x <= w + 16; x += 16) {
            const n = x / w;
            const y = base
              + Math.sin(n * 5.4 + t * (0.42 + k * 0.2) + i * 0.7) * (24 + k * 34)
              + Math.sin(n * 11 - t * 0.28 + i) * 8
              - Math.exp(-(((n - mx) * 5) ** 2)) * (20 + k * 26);
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${70 + k * 40}, ${140 + k * 30}, 255, ${0.045 + (1 - k) * 0.06})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      };
      const loop = now => {
        requestAnimationFrame(loop);
        if (document.hidden || now - last < 33) return;
        last = now; t += 0.024; mx += (tx - mx) * 0.05;
        draw();
      };
      size();
      addEventListener('resize', () => { size(); draw(); });
      addEventListener('pointermove', e => { tx = e.clientX / innerWidth; }, { passive: true });
      if (U.reduced()) draw(); else requestAnimationFrame(loop);
    },

    spotlight() {
      document.addEventListener('pointermove', e => {
        const card = e.target.closest && e.target.closest('.card');
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      }, { passive: true });
    },
  });

  FF.actions['modal-close'] = () => UI.closeModal();
})();
