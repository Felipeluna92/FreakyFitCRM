/* FreakyFit — utilitários de formatação, datas e ícones */
(function () {
  'use strict';
  const FF = (window.FF = window.FF || {});
  FF.actions = {};
  FF.forms = {};
  FF.changes = {};

  const pad = n => String(n).padStart(2, '0');
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MONTHS_S = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

  const U = (FF.U = {
    MONTHS, MONTHS_S, WEEKDAYS,
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
    reduced: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,

    /* Datas sempre no fuso local: toISOString() viraria o dia à noite no Brasil. */
    dayKey(d = new Date()) { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; },
    parseDay(k) { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); },
    addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; },
    startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; },
    startOfWeek(d = new Date()) { const x = U.startOfDay(d); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x; },
    daysBetween(a, b) { return Math.round((U.startOfDay(b) - U.startOfDay(a)) / 864e5); },
    dateShort(d) { const x = typeof d === 'string' && d.length === 10 ? U.parseDay(d) : new Date(d); return `${x.getDate()} ${MONTHS_S[x.getMonth()]}`; },
    dateFull(d) { const x = typeof d === 'string' && d.length === 10 ? U.parseDay(d) : new Date(d); return `${x.getDate()} de ${MONTHS[x.getMonth()]} de ${x.getFullYear()}`; },
    dateMed(d) { const x = typeof d === 'string' && d.length === 10 ? U.parseDay(d) : new Date(d); return `${pad(x.getDate())}/${pad(x.getMonth() + 1)}/${String(x.getFullYear()).slice(2)}`; },
    relDay(d) {
      const n = U.daysBetween(d, new Date());
      if (n === 0) return 'hoje';
      if (n === 1) return 'ontem';
      if (n < 7) return `há ${n} dias`;
      return U.dateShort(d);
    },

    num(n, d = 1) { return Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: d }); },
    kg(n) { return `${U.num(n, 2)} kg`; },
    tons(n) { return n >= 1000 ? `${U.num(n / 1000, 1)} t` : `${U.num(n, 0)} kg`; },
    parseNum(v) {
      if (v === null || v === undefined) return NaN;
      const s = String(v).trim().replace(/\s/g, '').replace(',', '.');
      return s === '' ? NaN : Number(s);
    },
    duration(ms) {
      const m = Math.max(0, Math.round(ms / 60000));
      if (m < 60) return `${m} min`;
      return `${Math.floor(m / 60)}h ${pad(m % 60)}`;
    },
    clock(sec) {
      const s = Math.max(0, Math.floor(sec));
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
      return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
    },
    plural: (n, one, many) => `${U.num(n, 0)} ${n === 1 ? one : many}`,
    coarse: () => window.matchMedia('(pointer: coarse)').matches,
    haptic(p = 6) { try { if (navigator.userActivation?.hasBeenActive !== false && navigator.vibrate) navigator.vibrate(p); } catch (_) { /* sem vibração */ } },
    greeting() {
      const h = new Date().getHours();
      return h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    },
  });

  const paths = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
    dumbbell: '<path d="M7 7v10M4 9.5v5M17 7v10M20 9.5v5M7 12h10"/>',
    chart: '<path d="M4 4v16h16"/><path d="m7.5 15 3.5-4.5 3.5 2.5 5-7"/>',
    body: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9a5.6 5.6 0 0 1 8 0l-2.4 2.4h-3.2z"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="15" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.6 4.6L19 7.5"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    next: '<path d="m9 6 6 6-6 6"/>',
    up: '<path d="m6 15 6-6 6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/>',
    flame: '<path d="M12 3c.6 3.2 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2 .9-3.3 2-4.4.2 1.5 1 2.4 1.9 2.7C10 9 10.4 5.5 12 3z"/>',
    trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.5c0 3 1.3 4.6 3.7 5M16 6h3.5c0 3-1.3 4.6-3.7 5M12 14v3.5M8.5 20.5h7M9.5 20.5c0-1.8 1-3 2.5-3s2.5 1.2 2.5 3"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".6"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    play: '<path d="M7.5 5v14l11-7z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    download: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 16V5M7.5 9.5 12 5l4.5 4.5M5 20h14"/>',
    bolt: '<path d="M13 3 5.5 13.5H11L10 21l8-11h-5.6z"/>',
    plate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/>',
    min: '<path d="m6 9 6 6 6-6"/>',
    ruler: '<rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 8v3M11 8v4M15 8v3M19 8v2"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
    trend: '<path d="M4 17 10 11l3.5 3.5L20 8"/><path d="M15 8h5v5"/>',
    alert: '<path d="M12 4 3 20h18z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2"/>',
    key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.3 11.7 8.2-8.2M16 7l3 3M13.5 9.5l2 2"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeOff: '<path d="M4 4l16 16M10 5.8a8.6 8.6 0 0 1 2-.3c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.4 7.4A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.3-1.1M10 10a2.8 2.8 0 0 0 4 4"/>',
    face: '<path d="M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2"/><path d="M9 9.5v1M15 9.5v1M12.3 9.5v3.6h-1M9.3 15.5c1.6 1.2 3.8 1.2 5.4 0"/>',
  };
  FF.I = (name, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${paths[name] || ''}</svg>`;
})();
