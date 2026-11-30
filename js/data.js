/* FreakyFit — biblioteca de exercícios, fichas iniciais e dados de exemplo */
(function () {
  'use strict';
  const FF = window.FF;
  const U = FF.U;

  const MUSCLES = ['Peito', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Quadríceps', 'Posterior', 'Glúteos', 'Panturrilha', 'Abdômen', 'Antebraço'];

  const raw = {
    Peito: [['supino-reto', 'Supino reto com barra', 1], ['supino-inclinado', 'Supino inclinado com barra', 1], ['supino-declinado', 'Supino declinado com barra', 1], ['supino-halteres', 'Supino reto com halteres'], ['supino-inc-halteres', 'Supino inclinado com halteres'], ['crucifixo', 'Crucifixo com halteres'], ['crossover', 'Crossover na polia'], ['peck-deck', 'Peck deck'], ['supino-maquina', 'Supino na máquina'], ['flexao', 'Flexão de braço'], ['paralelas-peito', 'Paralelas para peito']],
    Costas: [['terra', 'Levantamento terra', 1], ['remada-curvada', 'Remada curvada com barra', 1], ['barra-fixa', 'Barra fixa'], ['puxada-frente', 'Puxada frontal'], ['puxada-neutra', 'Puxada com pegada neutra'], ['remada-baixa', 'Remada baixa'], ['remada-unilateral', 'Remada unilateral com halter'], ['remada-cavalinho', 'Remada cavalinho', 1], ['pulldown', 'Pulldown na polia'], ['hiperextensao', 'Hiperextensão lombar']],
    Ombros: [['desenvolvimento-barra', 'Desenvolvimento com barra', 1], ['desenvolvimento-halteres', 'Desenvolvimento com halteres'], ['desenvolvimento-maquina', 'Desenvolvimento na máquina'], ['elevacao-lateral', 'Elevação lateral'], ['elevacao-lateral-polia', 'Elevação lateral na polia'], ['elevacao-frontal', 'Elevação frontal'], ['crucifixo-inverso', 'Crucifixo inverso'], ['face-pull', 'Face pull'], ['encolhimento', 'Encolhimento']],
    'Bíceps': [['rosca-direta', 'Rosca direta com barra', 1], ['rosca-w', 'Rosca com barra W', 1], ['rosca-alternada', 'Rosca alternada'], ['rosca-martelo', 'Rosca martelo'], ['rosca-scott', 'Rosca Scott'], ['rosca-concentrada', 'Rosca concentrada'], ['rosca-polia', 'Rosca na polia']],
    'Tríceps': [['triceps-corda', 'Tríceps na corda'], ['triceps-pulley', 'Tríceps pulley'], ['triceps-testa', 'Tríceps testa', 1], ['triceps-frances', 'Tríceps francês'], ['supino-fechado', 'Supino pegada fechada', 1], ['paralelas', 'Paralelas'], ['mergulho-banco', 'Mergulho no banco']],
    'Quadríceps': [['agachamento', 'Agachamento livre', 1], ['agachamento-frontal', 'Agachamento frontal', 1], ['leg-press', 'Leg press 45°'], ['hack', 'Agachamento hack'], ['extensora', 'Cadeira extensora'], ['bulgaro', 'Agachamento búlgaro'], ['afundo', 'Afundo'], ['smith', 'Agachamento no Smith']],
    Posterior: [['stiff', 'Stiff', 1], ['terra-romeno', 'Terra romeno', 1], ['mesa-flexora', 'Mesa flexora'], ['cadeira-flexora', 'Cadeira flexora'], ['flexora-em-pe', 'Flexora em pé'], ['good-morning', 'Good morning', 1]],
    'Glúteos': [['elevacao-pelvica', 'Elevação pélvica', 1], ['abdutora', 'Cadeira abdutora'], ['gluteo-polia', 'Glúteo na polia'], ['coice', 'Coice na máquina'], ['passada', 'Passada']],
    Panturrilha: [['panturrilha-pe', 'Panturrilha em pé'], ['panturrilha-sentado', 'Panturrilha sentado'], ['panturrilha-leg', 'Panturrilha no leg press']],
    'Abdômen': [['abdominal', 'Abdominal supra'], ['abdominal-polia', 'Abdominal na polia'], ['elevacao-pernas', 'Elevação de pernas'], ['prancha', 'Prancha'], ['abdominal-maquina', 'Abdominal na máquina'], ['roda', 'Roda abdominal']],
    'Antebraço': [['rosca-punho', 'Rosca de punho'], ['rosca-inversa', 'Rosca inversa', 1], ['farmer', 'Caminhada do fazendeiro']],
  };

  const LIBRARY = [];
  Object.entries(raw).forEach(([muscle, list]) => list.forEach(([id, name, bar]) => LIBRARY.push({ id, name, muscle, bar: !!bar })));

  const item = (exerciseId, sets, repMin, repMax, rest = 90) => ({ exerciseId, sets, repMin, repMax, rest });

  const defaultRoutines = () => [
    { id: 'r-a', name: 'Treino A', focus: 'Peito, ombro e tríceps', items: [item('supino-reto', 4, 6, 10, 150), item('supino-inc-halteres', 3, 8, 12, 120), item('desenvolvimento-halteres', 3, 8, 12, 120), item('elevacao-lateral', 4, 12, 15, 60), item('triceps-corda', 3, 10, 15, 60)] },
    { id: 'r-b', name: 'Treino B', focus: 'Costas e bíceps', items: [item('puxada-frente', 4, 8, 12, 120), item('remada-curvada', 4, 6, 10, 150), item('remada-baixa', 3, 10, 12, 90), item('face-pull', 3, 12, 15, 60), item('rosca-direta', 3, 8, 12, 75), item('rosca-martelo', 3, 10, 12, 60)] },
    { id: 'r-c', name: 'Treino C', focus: 'Pernas completas', items: [item('agachamento', 4, 6, 10, 180), item('leg-press', 3, 10, 12, 120), item('stiff', 3, 8, 12, 120), item('mesa-flexora', 3, 10, 15, 75), item('extensora', 3, 12, 15, 60), item('panturrilha-pe', 4, 10, 15, 60)] },
  ];

  /* Dados fictícios e determinísticos para explorar o app antes de registrar os próprios. */
  function buildDemo() {
    let seed = 1830;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const base = {
      'supino-reto': 62.5, 'supino-inc-halteres': 22, 'desenvolvimento-halteres': 18, 'elevacao-lateral': 7, 'triceps-corda': 22.5,
      'puxada-frente': 50, 'remada-curvada': 50, 'remada-baixa': 45, 'face-pull': 17.5, 'rosca-direta': 25, 'rosca-martelo': 11,
      agachamento: 75, 'leg-press': 140, stiff: 55, 'mesa-flexora': 35, extensora: 40, 'panturrilha-pe': 60,
    };
    const routines = defaultRoutines();
    const today = U.startOfDay();
    const firstWeek = U.addDays(U.startOfWeek(today), -7 * 17);
    const sessions = [];
    const weekdays = [0, 1, 3, 4];
    let idx = 0;

    for (let wk = 0; wk < 18; wk++) {
      const deload = wk === 8;
      for (const wd of weekdays) {
        const day = U.addDays(firstWeek, wk * 7 + wd);
        if (day >= today) continue;
        if (rnd() < 0.09) continue;
        const r = routines[idx++ % routines.length];
        const start = new Date(day); start.setHours(18, Math.floor(rnd() * 50));
        let total = 0;
        const exercises = r.items.map(it => {
          const step = base[it.exerciseId] >= 100 ? 5 : base[it.exerciseId] >= 30 ? 2.5 : base[it.exerciseId] >= 15 ? 1.25 : 0.5;
          const gain = 1 + wk * 0.0145 + (wk > 8 ? 0.006 * (wk - 8) : 0);
          const load = Math.round((base[it.exerciseId] * gain * (deload ? 0.88 : 1)) / step) * step;
          const sets = [];
          let reps = it.repMax - Math.floor(rnd() * 2);
          for (let s = 0; s < it.sets; s++) {
            sets.push({ w: load, r: Math.max(it.repMin, reps), done: true });
            total += 1;
            if (rnd() > 0.45) reps -= 1;
          }
          return { exerciseId: it.exerciseId, sets };
        });
        const end = new Date(start.getTime() + (total * 2.6 + rnd() * 9) * 60000);
        sessions.push({ id: `demo-${wk}-${wd}`, routineId: r.id, name: r.name, focus: r.focus, startedAt: start.getTime(), endedAt: end.getTime(), notes: '', exercises });
      }
    }

    const bodyLogs = [];
    const dStart = U.addDays(today, -120);
    for (let i = 0; i <= 120; i += 2 + Math.floor(rnd() * 2)) {
      const weight = 86.4 - i * 0.052 + Math.sin(i / 6) * 0.3 + (rnd() - 0.5) * 0.45;
      bodyLogs.push({ date: U.dayKey(U.addDays(dStart, i)), weight: Math.round(weight * 10) / 10 });
    }
    const measures = [0, 30, 60, 90, 118].map((d, i) => ({
      date: U.dayKey(U.addDays(dStart, d)), waist: 92 - i * 1.3, chest: 103 + i * 0.4, arm: 36.5 + i * 0.35, thigh: 59 + i * 0.3, hip: 101 - i * 0.6,
    }));

    return {
      onboarded: true, demo: true,
      profile: { name: 'Atleta', height: 178, startWeight: bodyLogs[0].weight, targetWeight: 76, targetDate: U.dayKey(U.addDays(today, 90)), weeklyGoal: 4 },
      routines, sessions, bodyLogs, measures,
      liftGoals: [{ id: 'g1', exerciseId: 'supino-reto', target: 100 }, { id: 'g2', exerciseId: 'agachamento', target: 120 }, { id: 'g3', exerciseId: 'remada-curvada', target: 80 }],
    };
  }

  FF.Data = { MUSCLES, LIBRARY, defaultRoutines, buildDemo };
})();
