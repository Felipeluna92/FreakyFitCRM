/* FreakyFit — gráficos SVG sem dependências */
(function () {
  'use strict';
  const FF = window.FF;
  const { U } = FF;

  function ticks(min, max, count = 4) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / count, mag = 10 ** Math.floor(Math.log10(raw)), norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }

  /* Curva monotônica: suaviza sem inventar picos entre os pontos reais. */
  function smooth(pts) {
    if (pts.length < 2) return pts.length ? `M${pts[0].x},${pts[0].y}` : '';
    if (pts.length === 2) return `M${pts[0].x},${pts[0].y}L${pts[1].x},${pts[1].y}`;
    const n = pts.length, dx = [], m = [], t = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1].x - pts[i].x || 1; m[i] = (pts[i + 1].y - pts[i].y) / dx[i]; }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (2 * m[i - 1] * m[i]) / (m[i - 1] + m[i]);
    let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      d += `C${(pts[i].x + h).toFixed(1)},${(pts[i].y + t[i] * h).toFixed(1)} ${(pts[i + 1].x - h).toFixed(1)},${(pts[i + 1].y - t[i + 1] * h).toFixed(1)} ${pts[i + 1].x.toFixed(1)},${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
  }

  function placeTip(tip, el, x, y) {
    const w = tip.offsetWidth, max = el.clientWidth - w;
    tip.style.transform = `translate(${U.clamp(x + 14 + w > el.clientWidth ? x - w - 14 : x + 14, 0, Math.max(0, max))}px, ${Math.max(0, y - 18)}px)`;
  }

  function observe(el, draw) {
    el._ro && el._ro.disconnect();
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth && Math.abs(el.clientWidth - width) > 2) { width = el.clientWidth; el.classList.add('static'); draw(); }
    });
    ro.observe(el);
    el._ro = ro;
  }

  /* series: [{ name, color, points:[{t,v}], dashed, primary, area }] */
  function line(el, opts) {
    const { series, height = 270, fmt = v => U.num(v), ref } = opts;
    const draw = () => {
      const W = el.clientWidth || 640, H = height, m = { l: 46, r: ref ? 14 : 16, t: 14, b: 28 };
      const all = series.flatMap(s => s.points);
      if (!all.length) { el.innerHTML = ''; return; }
      let vs = all.map(p => p.v);
      if (ref != null && ref.value != null) vs = vs.concat(ref.value);
      const yt = ticks(Math.min(...vs), Math.max(...vs));
      const y0 = yt[0], y1 = yt[yt.length - 1];
      const ts = all.map(p => p.t), t0 = Math.min(...ts), t1 = Math.max(...ts);
      const X = t => (t1 === t0 ? (m.l + W - m.r) / 2 : m.l + ((t - t0) / (t1 - t0)) * (W - m.l - m.r));
      const Y = v => m.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);

      const nX = Math.max(2, Math.min(6, Math.floor(W / 120)));
      const xLabels = t1 === t0 ? [t0] : Array.from({ length: nX }, (_, i) => t0 + ((t1 - t0) * i) / (nX - 1));
      const gridY = yt.map(v => `<line class="grid-line" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l - 9}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('');
      const labelsX = xLabels.map((t, i) => `<text x="${X(t)}" y="${H - 7}" text-anchor="${i === 0 && xLabels.length > 1 ? 'start' : i === xLabels.length - 1 && xLabels.length > 1 ? 'end' : 'middle'}">${U.dateShort(t)}</text>`).join('');

      let body = '';
      const main = series.find(s => s.primary) || series[0];
      series.forEach((s, si) => {
        if (!s.points.length) return;
        const pts = s.points.map(p => ({ x: X(p.t), y: Y(p.v) }));
        const d = smooth(pts);
        if (s.area && pts.length > 1) {
          body += `<defs><linearGradient id="area${si}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".3"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>`;
          body += `<path class="area" fill="url(#area${si})" d="${d}L${pts[pts.length - 1].x},${H - m.b}L${pts[0].x},${H - m.b}Z"/>`;
        }
        body += `<path class="line draw" pathLength="1" stroke="${s.color}" stroke-width="${s.width || 2.25}" opacity="${s.opacity || 1}" d="${d}"/>`;
        if (s === main) {
          const e = pts[pts.length - 1];
          body += `<circle class="end-pulse" cx="${e.x}" cy="${e.y}" r="5"/><circle class="end-dot" cx="${e.x}" cy="${e.y}" r="4.5" fill="${s.color}" stroke="#04060b" stroke-width="2"/>`;
        }
      });
      const refSvg = ref && ref.value != null
        ? `<line class="ref-line" x1="${m.l}" x2="${W - m.r}" y1="${Y(ref.value)}" y2="${Y(ref.value)}"/><text class="ref-label" x="${W - m.r}" y="${Y(ref.value) - 6}" text-anchor="end">${U.esc(ref.label)}</text>`
        : '';

      el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${U.esc(opts.label || 'Gráfico')}">${gridY}${labelsX}${refSvg}${body}
        <g class="hover" style="display:none"><line class="cross" y1="${m.t}" y2="${H - m.b}"/>${series.map(s => `<circle r="4.5" fill="${s.color}" stroke="#04060b" stroke-width="2" data-s="${U.esc(s.name)}"/>`).join('')}</g>
        <rect x="${m.l}" y="0" width="${Math.max(1, W - m.l - m.r)}" height="${H - m.b}" fill="transparent"/></svg><div class="chart-tip"></div>`;

      const svg = el.querySelector('svg'), hover = svg.querySelector('.hover'), cross = hover.querySelector('line'), tip = el.querySelector('.chart-tip');
      const dots = [...hover.querySelectorAll('circle')];
      const move = e => {
        const r = svg.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
        let best = main.points[0], dist = Infinity;
        for (const p of main.points) { const dd = Math.abs(X(p.t) - px); if (dd < dist) { dist = dd; best = p; } }
        const cx = X(best.t);
        hover.style.display = '';
        cross.setAttribute('x1', cx); cross.setAttribute('x2', cx);
        let rows = '';
        series.forEach((s, i) => {
          const p = s.points.find(q => q.t === best.t);
          if (!p) { dots[i].style.display = 'none'; return; }
          dots[i].style.display = '';
          dots[i].setAttribute('cx', cx); dots[i].setAttribute('cy', Y(p.v));
          rows += `<div><span><i style="--c:${s.color}"></i>${U.esc(s.name)}</span><strong>${fmt(p.v)}${opts.unit || ''}</strong></div>`;
        });
        if (opts.onScrub) {
          if (best !== shown) { shown = best; U.haptic(2); opts.onScrub(best); }
          return;
        }
        tip.innerHTML = `<b>${U.dateFull(best.t)}</b>${rows}${best.note ? `<div class="dim">${U.esc(best.note)}</div>` : ''}`;
        tip.classList.add('show');
        placeTip(tip, el, cx, Y(best.v));
      };
      let shown = null;
      const leave = () => {
        hover.style.display = 'none';
        tip.classList.remove('show');
        if (opts.onScrub && shown) { shown = null; opts.onScrub(null); }
      };
      svg.addEventListener('pointermove', move);
      svg.addEventListener('pointerdown', e => {
        if (e.pointerType === 'touch') { try { svg.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ } }
        move(e);
      });
      svg.addEventListener('pointerleave', leave);
      svg.addEventListener('pointerup', e => { if (e.pointerType === 'touch') leave(); });
      svg.addEventListener('pointercancel', leave);
    };
    draw();
    observe(el, draw);
  }

  function bars(el, opts) {
    const { data, height = 210, fmt = v => U.num(v), tip: tipFmt } = opts;
    const draw = () => {
      const W = el.clientWidth || 500, H = height, m = { l: 42, r: 4, t: 10, b: 26 };
      const max = Math.max(...data.map(d => d.value), 1), yt = ticks(0, max, 3), top = yt[yt.length - 1];
      const band = (W - m.l - m.r) / data.length, bw = Math.min(34, band * 0.62);
      const Y = v => m.t + (1 - v / top) * (H - m.t - m.b);
      const grid = yt.map(v => `<line class="grid-line" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('');
      const every = W < 420 && data.length > 6 ? 2 : 1;
      const rects = data.map((d, i) => {
        const x = m.l + band * i + (band - bw) / 2, y = Y(d.value), h = Math.max(d.value ? 3 : 0, H - m.b - y), r = Math.min(4, bw / 2, h);
        const path = h ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${y + h}Z` : '';
        const label = (data.length - 1 - i) % every === 0 ? `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${U.esc(d.label)}</text>` : '';
        return `<g data-i="${i}"><rect x="${m.l + band * i}" y="0" width="${band}" height="${H - m.b}" fill="transparent"/>${path ? `<path class="bar" style="--n:${i}" fill="${d.current ? '#5ca3ff' : '#1f5fcf'}" d="${path}"/>` : ''}${label}</g>`;
      }).join('');
      el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${U.esc(opts.label || 'Gráfico de barras')}">${grid}${rects}</svg><div class="chart-tip"></div>`;
      const tip = el.querySelector('.chart-tip'), svg = el.querySelector('svg');
      const show = e => {
        const g = e.target.closest('g[data-i]');
        if (!g) { tip.classList.remove('show'); return; }
        const d = data[+g.dataset.i], r = svg.getBoundingClientRect();
        tip.innerHTML = tipFmt ? tipFmt(d) : `<b>${U.esc(d.label)}</b><strong>${fmt(d.value)}</strong>`;
        tip.classList.add('show');
        placeTip(tip, el, e.clientX - r.left, e.clientY - r.top - 20);
      };
      svg.addEventListener('pointermove', show);
      svg.addEventListener('pointerdown', show);
      svg.addEventListener('pointerleave', () => tip.classList.remove('show'));
    };
    draw();
    observe(el, draw);
  }

  function heatmap(weeks = 18) {
    const S = FF.S, today = U.startOfDay(), first = U.addDays(U.startOfWeek(today), -7 * (weeks - 1));
    const byDay = {};
    S.asc().forEach(s => { const k = U.dayKey(s.startedAt); byDay[k] = (byDay[k] || 0) + S.volume(s); });
    const vals = Object.values(byDay).sort((a, b) => a - b);
    const q = p => (vals.length ? vals[Math.floor((vals.length - 1) * p)] : 0);
    const [a, b, c] = [q(0.3), q(0.6), q(0.88)];
    let html = '', n = 0;
    for (let i = 0; i < weeks * 7; i++) {
      const d = U.addDays(first, i), k = U.dayKey(d), v = byDay[k] || 0;
      if (d > today) { html += '<span class="heat-cell future"></span>'; continue; }
      const lvl = !v ? '' : v <= a ? 'l1' : v <= b ? 'l2' : v <= c ? 'l3' : 'l4';
      const title = v ? `${U.dateFull(d)}: ${U.tons(v)}` : `${U.dateFull(d)}: sem treino`;
      html += `<span class="heat-cell ${lvl} ${k === U.dayKey(today) ? 'today' : ''}" style="--n:${n++}" title="${U.esc(title)}"></span>`;
    }
    return `<div class="heat" role="img" aria-label="Mapa de consistência das últimas ${weeks} semanas">${html}</div>
      <div class="heat-key"><span>menos</span><span class="heat-cell"></span><span class="heat-cell l1"></span><span class="heat-cell l2"></span><span class="heat-cell l3"></span><span class="heat-cell l4"></span><span>mais volume</span></div>`;
  }

  FF.Charts = { line, bars, heatmap };
})();
