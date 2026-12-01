/**
 * Carga datos de demostración en una liga a través de la API (las mismas reglas que el panel):
 * categoría, 2 canchas, 8 equipos con 7 jugadores cada uno (incluye portero), un torneo de
 * grupos + eliminatoria con sorteo y calendario desde hoy, y una noticia publicada.
 * Con PLAY_ROUNDS=N juega las primeras N jornadas con resultados al azar (0 = ninguna).
 *
 * Uso (PowerShell), con la API corriendo:
 *   $env:BASE_URL = "http://localhost:3000/api"
 *   $env:ADMIN_EMAIL = "<correo del administrador>"
 *   $env:ADMIN_PASSWORD = "<contraseña>"
 *   $env:PLAY_ROUNDS = "2"      # opcional
 *   node scripts/seed-demo.cjs
 *
 * No borra nada: cada corrida crea datos nuevos con la fecha en el nombre.
 */
const BASE = process.env.BASE_URL || 'http://localhost:3000/api';
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
const SPORT_ID = Number(process.env.SPORT_ID || 1);
const PLAY_ROUNDS = Number(process.env.PLAY_ROUNDS || 0);

if (!EMAIL || !PASSWORD) {
  console.error('Faltan ADMIN_EMAIL y ADMIN_PASSWORD');
  process.exit(1);
}

let token = '';
async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (res.status >= 400) throw new Error(`${method} ${path} -> ${res.status}: ${json?.message ?? ''}`);
  return json?.data;
}

const TEAMS = [
  ['Halcones FC', 'HAL', '#1d4ed8'], ['Toros Rojos', 'TOR', '#dc2626'], ['Pumas del Valle', 'PUM', '#ca8a04'],
  ['Atlético Norte', 'ATN', '#059669'], ['Deportivo Sur', 'DSU', '#7c3aed'], ['Real Costa', 'RCO', '#0891b2'],
  ['Club Centenario', 'CEN', '#ea580c'], ['Leones Unidos', 'LEO', '#111827'],
];
const FIRST = ['Luis', 'Carlos', 'Jorge', 'Miguel', 'Andrés', 'Diego', 'Raúl', 'Iván', 'Pablo', 'Héctor', 'Omar', 'Sergio', 'Adrián', 'Emilio'];
const LAST = ['García', 'López', 'Martínez', 'Hernández', 'Ramírez', 'Torres', 'Flores', 'Rivera', 'Gómez', 'Díaz', 'Reyes', 'Cruz', 'Morales', 'Ortiz'];
const POSITIONS = ['Portero', 'Defensa', 'Defensa', 'Medio', 'Medio', 'Delantero', 'Delantero'];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

(async () => {
  token = (await api('POST', '/auth', { email: EMAIL, password: PASSWORD })).token;
  const stamp = today();
  console.log(`Creando demo ${stamp} en ${BASE}`);

  const category = await api('POST', '/categories', { name: `Demo ${stamp}` });
  const f1 = await api('POST', '/fields', { name: `Cancha Principal ${stamp}` });
  const f2 = await api('POST', '/fields', { name: `Cancha 2 ${stamp}` });

  const teams = [];
  for (const [name, short, color] of TEAMS) {
    const team = await api('POST', '/teams', { name: `${name} ${stamp.slice(5)}`, short_name: short, primary_color: color, category_id: category.id });
    for (let i = 0; i < POSITIONS.length; i++) {
      await api('POST', '/players', {
        team_id: team.id, name: `${pick(FIRST)} ${pick(LAST)}`, jersey_number: String(i === 0 ? 1 : i + 2 + Math.floor(Math.random() * 3) * 7),
        position: POSITIONS[i],
      }).catch(() => undefined); // número repetido: se omite ese jugador
    }
    teams.push(team);
  }
  console.log(`  ${teams.length} equipos con jugadores`);

  const tournament = await api('POST', '/tournaments', {
    sport_id: SPORT_ID, category_id: category.id, name: `Copa Demo ${stamp}`, format: 'groups_knockout', max_teams: 16,
    start_date: stamp, description: 'Torneo de demostración: fase de grupos y eliminatoria.',
  });
  for (const t of teams) await api('POST', `/tournaments/${tournament.id}/teams`, { team_id: t.id });
  await api('POST', `/tournaments/${tournament.id}/groups/draw`, { groups: 2, shuffle: true });
  await api('POST', `/tournaments/${tournament.id}/schedule/generate`, {
    start_date: stamp, days_between_rounds: 7, times: ['09:00', '10:45', '12:30'], field_ids: [f1.id, f2.id],
  });
  console.log(`  Torneo "${tournament.name}" (id ${tournament.id}) con grupos y calendario`);

  if (PLAY_ROUNDS > 0) {
    const matches = await api('GET', `/tournaments/${tournament.id}/matches`);
    const rounds = [...new Set(matches.map((m) => m.round_order))].sort((a, b) => a - b).slice(0, PLAY_ROUNDS);
    let played = 0;
    for (const m of matches.filter((x) => rounds.includes(x.round_order))) {
      for (const side of ['home', 'away']) {
        const goals = Math.floor(Math.random() * 4);
        const teamId = m[`${side}_team_id`];
        const players = (await api('GET', `/players/team/${teamId}`).catch(() => [])) ?? [];
        for (let g = 0; g < goals; g++) {
          const scorer = players.length ? pick(players.filter((p) => p.position !== 'Portero')) : null;
          await api('POST', `/matches/${m.id}/events`, {
            team_id: teamId, event_type: 'goal', player_id: scorer?.id ?? null, minute: 5 + Math.floor(Math.random() * 80),
          });
        }
      }
      await api('PUT', `/tournaments/${tournament.id}/matches/${m.id}/finish`, {});
      played++;
    }
    console.log(`  ${played} partidos jugados`);
  }

  await api('POST', '/news', {
    title: `Arranca la ${tournament.name}`,
    summary: 'Ocho equipos, dos grupos y la eliminatoria al final. Consulta el calendario y sigue los resultados en vivo.',
    body: 'Este fin de semana arranca el torneo con ocho equipos repartidos en dos grupos.\n\nLos dos primeros de cada grupo pasan a semifinales. Consulta el calendario, la tabla y las estadísticas en esta página.',
    status: 'published', pinned: true, tournament_id: tournament.id,
  });
  console.log('  Noticia publicada');
  console.log('Listo.');
})().catch((e) => {
  console.error('No se pudo completar:', e.message);
  process.exit(1);
});
