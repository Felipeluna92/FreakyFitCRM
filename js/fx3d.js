/* FreakyFit — barra 3D em canvas e fundo aurora em WebGL, sem dependências */
(function () {
  'use strict';
  const FF = window.FF;
  const { U, UI } = FF;
  const TAU = Math.PI * 2;

  const META = {
    25: { r: 1, t: 0.17, c: '#2a7bff' },
    20: { r: 0.94, t: 0.15, c: '#1a58cc' },
    15: { r: 0.84, t: 0.125, c: '#5ca3ff' },
    10: { r: 0.72, t: 0.1, c: '#d9e9ff' },
    5: { r: 0.53, t: 0.075, c: '#8ea3c2' },
    2.5: { r: 0.41, t: 0.055, c: '#46566e' },
    1.25: { r: 0.33, t: 0.04, c: '#c6d1e1' },
  };
  const START = 0.73, END = 2.08;

  const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const tone = (h, f) => { const [r, g, b] = rgb(h); return `rgb(${Math.min(255, r * f) | 0},${Math.min(255, g * f) | 0},${Math.min(255, b * f) | 0})`; };

  function stack(kg, bar) {
    const list = UI.platesFor(kg, bar).list;
    const total = list.reduce((t, p) => t + META[p.w].t + 0.008, 0);
    const fit = Math.min(1, (END - START) / (total || 1));
    let x = START;
    return list.map(p => {
      const m = META[p.w], t = m.t * fit;
      const item = { w: p.w, r: m.r, c: m.c, x, t, p: 1 };
      x += t + 0.008 * fit;
      return item;
    });
  }

  function paintBar(ctx, W, H, yaw, plates) {
    ctx.clearRect(0, 0, W, H);
    const sin = Math.sin(yaw), cos = Math.cos(yaw), S = Math.min(H / 2.5, W / 4.55), cx = W / 2, cy = H * 0.46, D = 5.8;
    const L = [-0.42, 0.72, -0.55];
    const P = (x, y, z) => { const X = x * cos + z * sin, Z = -x * sin + z * cos, k = D / (D + Z); return [cx + X * S * k, cy - y * S * k, k]; };

    const floorY = cy + S * 1.1;
    ctx.save();
    ctx.translate(cx, floorY);
    ctx.scale(1, 0.12);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, S * 2.2);
    glow.addColorStop(0, 'rgba(62,140,255,.5)');
    glow.addColorStop(0.5, 'rgba(32,90,210,.16)');
    glow.addColorStop(1, 'rgba(10,30,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, S * 2.2, 0, TAU); ctx.fill();
    ctx.restore();

    const items = [
      { a: -0.66, b: 0.66, r: 0.045, c: '#aab6c7', knurl: true },
      { a: 0.66, b: 0.72, r: 0.115, c: '#e6ecf5' }, { a: -0.72, b: -0.66, r: 0.115, c: '#e6ecf5' },
      { a: 0.72, b: 2.14, r: 0.072, c: '#cfd8e4' }, { a: -2.14, b: -0.72, r: 0.072, c: '#cfd8e4' },
    ];
    for (const p of plates) {
      const e = 1 - Math.pow(1 - p.p, 3), slide = (1 - e) * 0.95;
      const a = p.x + slide, b = p.x + p.t + slide;
      items.push({ a, b, r: p.r, c: p.c, w: p.w, alpha: e }, { a: -b, b: -a, r: p.r, c: p.c, w: p.w, alpha: e });
    }
    items.sort((p, q) => -(q.a + q.b) * sin - -(p.a + p.b) * sin);

    const ring = (x, r, n) => {
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * TAU, q = P(x, r * Math.cos(t), r * Math.sin(t));
        i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
      }
      ctx.closePath();
    };

    for (const it of items) {
      const n = it.r > 0.25 ? 44 : 14;
      ctx.globalAlpha = it.alpha === undefined ? 1 : it.alpha;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU, am = (a0 + a1) / 2, sa = Math.sin(am), ca = Math.cos(am);
        const nx = sa * sin, ny = ca, nz = sa * cos;
        if (nz > 0.1) continue;
        const dot = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
        const f = 0.3 + 0.8 * dot + Math.pow(dot, 18) * 0.55;
        const q0 = P(it.a, it.r * Math.cos(a0), it.r * Math.sin(a0)), q1 = P(it.b, it.r * Math.cos(a0), it.r * Math.sin(a0));
        const q2 = P(it.b, it.r * Math.cos(a1), it.r * Math.sin(a1)), q3 = P(it.a, it.r * Math.cos(a1), it.r * Math.sin(a1));
        ctx.beginPath();
        ctx.moveTo(q0[0], q0[1]); ctx.lineTo(q1[0], q1[1]); ctx.lineTo(q2[0], q2[1]); ctx.lineTo(q3[0], q3[1]);
        ctx.closePath();
        const col = tone(it.c, f);
        ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 0.7;
        ctx.fill(); ctx.stroke();
      }
      if (it.knurl && Math.abs(cos) > 0.2) {
        ctx.strokeStyle = 'rgba(24,32,46,.5)';
        ctx.lineWidth = 1;
        for (let x = it.a + 0.08; x < it.b - 0.04; x += 0.035) {
          if (Math.abs(x) < 0.09) continue;
          const u = P(x, it.r, 0), d = P(x, -it.r, 0);
          ctx.beginPath(); ctx.moveTo(u[0], u[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
        }
      }
      if (Math.abs(sin) < 0.015) continue;
      const capX = sin > 0 ? it.b : it.a, top = P(capX, it.r, 0), bottom = P(capX, -it.r, 0);
      if (!it.w) {
        ring(capX, it.r, n);
        ctx.fillStyle = tone(it.c, 0.86);
        ctx.fill();
        continue;
      }
      const grad = ctx.createLinearGradient(top[0], top[1], bottom[0], bottom[1]);
      grad.addColorStop(0, tone(it.c, 1.22)); grad.addColorStop(0.5, tone(it.c, 0.9)); grad.addColorStop(1, tone(it.c, 0.56));
      ring(capX, it.r, n); ctx.fillStyle = grad; ctx.fill();
      ring(capX, it.r * 0.965, n); ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 1; ctx.stroke();
      ring(capX, it.r * 0.8, n); ctx.strokeStyle = tone(it.c, 0.5); ctx.lineWidth = Math.max(1, it.r * S * 0.024); ctx.stroke();
      ring(capX, it.r * 0.3, 24); ctx.fillStyle = tone(it.c, 0.62); ctx.fill();
      ring(capX, Math.min(0.1, it.r * 0.2), 18); ctx.fillStyle = '#05080e'; ctx.fill();
      if (it.r > 0.5 && Math.abs(sin) > 0.3) {
        const c = P(capX, it.r * 0.56, 0);
        ctx.save();
        ctx.translate(c[0], c[1]);
        ctx.scale(Math.abs(sin), 1);
        ctx.font = `italic 800 ${Math.max(9, it.r * S * 0.27)}px "Barlow Condensed", Bahnschrift, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = it.w === 10 ? 'rgba(10,30,70,.82)' : 'rgba(255,255,255,.9)';
        ctx.fillText(String(it.w).replace('.', ','), 0, 0);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  class Bar3D {
    constructor(c, o) {
      this.c = c; this.ctx = c.getContext('2d');
      this.kg = o.kg; this.bar = o.bar;
      this.yaw = o.yaw === undefined ? 0.62 : o.yaw; this.vel = 0; this.base = this.yaw;
      this.plates = stack(this.kg, this.bar).map((p, i) => ({ ...p, p: 0, delay: 0.12 + i * 0.07 }));
      this.out = []; this.seen = true; this.last = 0; this.time = 0; this.dirty = true;
      this.reduced = U.reduced();
      if (this.reduced) this.plates.forEach(p => { p.p = 1; });
      this.size();
      this.ro = new ResizeObserver(() => { this.size(); this.dirty = true; this.paint(); });
      this.ro.observe(c);
      this.io = new IntersectionObserver(es => { this.seen = es[0].isIntersecting; });
      this.io.observe(c);
      this.bind();
      this.paint();
      if (!this.reduced) requestAnimationFrame(t => this.loop(t));
    }
    size() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      this.W = this.c.clientWidth || 320; this.H = this.c.clientHeight || 200;
      this.c.width = Math.round(this.W * dpr); this.c.height = Math.round(this.H * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    bind() {
      let drag = null;
      this.c.addEventListener('pointerdown', e => {
        drag = { x: e.clientX, yaw: this.yaw, t: e.timeStamp, lx: e.clientX };
        this.vel = 0;
        try { this.c.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
      });
      this.c.addEventListener('pointermove', e => {
        if (!drag) return;
        this.yaw = drag.yaw + (e.clientX - drag.x) * 0.012;
        const dt = Math.max(1, e.timeStamp - drag.t);
        this.vel = ((e.clientX - drag.lx) * 0.012 * 1000) / dt;
        drag.t = e.timeStamp; drag.lx = e.clientX;
        this.dirty = true;
        if (this.reduced) this.paint();
      });
      const end = () => { drag = null; this.base = this.yaw; };
      this.c.addEventListener('pointerup', end);
      this.c.addEventListener('pointercancel', end);
      this.dragging = () => !!drag;
    }
    set(kg, bar = this.bar) {
      if (kg === this.kg && bar === this.bar) return;
      this.kg = kg; this.bar = bar;
      const next = stack(kg, bar), old = this.plates;
      this.plates = next.map((p, i) => {
        const same = old[i] && old[i].w === p.w;
        return { ...p, p: same ? old[i].p : this.reduced ? 1 : 0, delay: same ? 0 : (i - Math.min(i, old.length)) * 0.04 };
      });
      this.dirty = true;
      if (this.reduced) this.paint();
    }
    paint() { paintBar(this.ctx, this.W, this.H, this.yaw, this.plates); this.dirty = false; }
    loop(now) {
      if (!this.c.isConnected) { this.ro.disconnect(); this.io.disconnect(); return; }
      requestAnimationFrame(t => this.loop(t));
      if (!this.seen || document.hidden || now - this.last < 28) return;
      const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
      this.last = now; this.time += dt;
      for (const p of this.plates) {
        if (p.p >= 1) continue;
        if (p.delay > 0) { p.delay -= dt; continue; }
        p.p = Math.min(1, p.p + dt / 0.42);
        this.dirty = true;
      }
      if (!this.dragging()) {
        if (Math.abs(this.vel) > 0.02) {
          this.yaw += this.vel * dt;
          this.vel *= Math.pow(0.05, dt);
          this.base = this.yaw;
        } else {
          this.yaw = this.base + Math.sin(this.time * 0.55) * 0.09;
        }
        this.dirty = true;
      }
      if (this.dirty) this.paint();
    }
  }

  /* ---------- Fundo aurora ---------- */
  const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  const FRAG = `precision mediump float;uniform vec2 R;uniform float T;uniform vec2 M;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
    void main(){vec2 uv=gl_FragCoord.xy/R;vec2 p=vec2(uv.x*R.x/R.y,uv.y);
      float q=fbm(p*1.35+vec2(T*.035,-T*.02));
      float f=fbm(p*1.9+q*1.25+vec2(-T*.025,T*.03)+M*.12);
      float top=smoothstep(.15,1.05,uv.y);
      float band=smoothstep(.42,.86,f)*(.2+.8*top);
      vec3 c=vec3(.012,.018,.035);
      c+=vec3(.02,.11,.42)*band;
      c+=vec3(.10,.36,.95)*pow(band,2.6)*.55;
      c*=1.-.35*length(uv-vec2(.5,.62));
      c+=(h(gl_FragCoord.xy+fract(T))-.5)*.012;
      gl_FragColor=vec4(c,1.);}`;

  function aurora(canvas) {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return false;
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, 'R'), uT = gl.getUniformLocation(prog, 'T'), uM = gl.getUniformLocation(prog, 'M');
    let mx = 0.5, my = 0.5, tx = 0.5, ty = 0.5, last = 0, time = Math.random() * 40;
    const size = () => {
      canvas.width = Math.max(120, Math.round(innerWidth * 0.34));
      canvas.height = Math.max(200, Math.round(innerHeight * 0.34));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uR, canvas.width, canvas.height);
    };
    const draw = () => { gl.uniform1f(uT, time); gl.uniform2f(uM, mx, my); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    const loop = now => {
      requestAnimationFrame(loop);
      if (document.hidden || document.body.classList.contains('locked') || now - last < 42) return;
      time += Math.min(0.08, (now - last) / 1000);
      last = now;
      mx += (tx - mx) * 0.04; my += (ty - my) * 0.04;
      draw();
    };
    size();
    addEventListener('resize', () => { size(); draw(); });
    addEventListener('pointermove', e => { tx = e.clientX / innerWidth; ty = 1 - e.clientY / innerHeight; }, { passive: true });
    draw();
    if (!U.reduced()) requestAnimationFrame(loop);
    return true;
  }

  FF.FX = {
    aurora,
    paintBar,
    stack,
    mount(root) {
      root.querySelectorAll('canvas.bar3d').forEach(c => {
        if (c._bar) return;
        c._bar = new Bar3D(c, { kg: Number(c.dataset.kg) || 20, bar: Number(c.dataset.bar) || FF.S.d.settings.bar });
      });
    },
  };
})();
