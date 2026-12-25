import pool from '../conection/index';
import { RowDataPacket } from 'mysql2';

// Lecturas del sitio público. Solo devuelven datos públicos: nada de correos, teléfonos,
// documentos de identidad ni usuarios. Un torneo es público si no está archivado ni cancelado
// y ya salió de borrador (o en borrador pero con calendario generado).

const VISIBLE_TOURNAMENT = `
    t.status NOT IN ('archived', 'cancelled')
    AND (t.status <> 'draft' OR EXISTS (SELECT 1 FROM matches mx WHERE mx.tournament_id = t.id))`;

export async function findVisibleTournaments(organizationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT t.id, t.name, t.description, t.format, t.status,
                DATE_FORMAT(t.start_date, '%Y-%m-%d') AS start_date, DATE_FORMAT(t.end_date, '%Y-%m-%d') AS end_date,
                s.name AS sport_name, s.slug AS sport_slug, c.name AS category_name,
                (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id = t.id AND tt.status = 'confirmed') AS teams_count,
                (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id AND m.status <> 'cancelled') AS matches_total,
                (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id AND m.status = 'finished') AS matches_finished,
                (SELECT COUNT(*) FROM matches m WHERE m.tournament_id = t.id AND m.status = 'in_progress') AS matches_live
         FROM tournaments t
         INNER JOIN sports s ON s.id = t.sport_id
         LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.organization_id = ? AND ${VISIBLE_TOURNAMENT}
         ORDER BY FIELD(t.status, 'in_progress', 'registration', 'draft', 'finished'), t.start_date DESC, t.id DESC`,
        [organizationId]
    );
    return rows.map((r): any => ({
        ...r,
        teams_count: Number(r.teams_count), matches_total: Number(r.matches_total),
        matches_finished: Number(r.matches_finished), matches_live: Number(r.matches_live),
    }));
}

export async function findVisibleTournament(id: number, organizationId: number) {
    const all = await findVisibleTournaments(organizationId);
    return all.find((t) => Number(t.id) === id) ?? null;
}

const MATCH_SELECT = `
    SELECT m.id, m.tournament_id, t.name AS tournament_name, m.status,
           DATE_FORMAT(m.scheduled_at, '%Y-%m-%d %H:%i') AS scheduled_local,
           r.id AS round_id, r.name AS round_name, r.type AS round_type, r.round_order, g.name AS group_name,
           f.name AS field_name, f.maps_url,
           m.score_home, m.score_away, m.penalties_home, m.penalties_away, m.winner_team_id,
           m.home_team_id, th.name AS home_team, th.short_name AS home_short, th.logo_url AS home_logo, th.primary_color AS home_color,
           m.away_team_id, ta.name AS away_team, ta.short_name AS away_short, ta.logo_url AS away_logo, ta.primary_color AS away_color
    FROM matches m
    INNER JOIN tournaments t ON t.id = m.tournament_id
    INNER JOIN rounds r ON r.id = m.round_id
    LEFT JOIN \`groups\` g ON g.id = r.group_id
    LEFT JOIN teams th ON th.id = m.home_team_id
    LEFT JOIN teams ta ON ta.id = m.away_team_id
    LEFT JOIN fields f ON f.id = m.field_id`;

const ids = (list: number[]) => (list.length ? list : [0]);

export async function findMatchesOfTournament(tournamentId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${MATCH_SELECT} WHERE m.tournament_id = ?
         ORDER BY r.round_order, m.scheduled_at IS NULL, m.scheduled_at, m.id`,
        [tournamentId]
    );
    return rows;
}

export async function findLiveMatches(tournamentIds: number[]) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${MATCH_SELECT} WHERE m.tournament_id IN (?) AND m.status = 'in_progress' ORDER BY m.started_at, m.id`,
        [ids(tournamentIds)]
    );
    return rows;
}

export async function findMatch(matchId: number, tournamentId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(`${MATCH_SELECT} WHERE m.id = ? AND m.tournament_id = ?`, [matchId, tournamentId]);
    return rows[0] ?? null;
}

/** Goles y tarjetas del partido (sin incidencias internas ni datos del capturista) */
export async function findMatchEvents(matchId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT e.id, e.event_type, e.minute, e.team_id,
                e.player_id, p.name AS player_name, p.jersey_number,
                e.assist_player_id, a.name AS assist_player_name
         FROM match_events e
         LEFT JOIN players p ON p.id = e.player_id
         LEFT JOIN players a ON a.id = e.assist_player_id
         WHERE e.match_id = ? AND e.event_type IN ('goal', 'own_goal', 'yellow_card', 'red_card')
         ORDER BY e.minute IS NULL, e.minute, e.id`,
        [matchId]
    );
    return rows;
}

/** Próximos partidos programados (de hoy en adelante) */
export async function findUpcomingMatches(tournamentIds: number[], limit: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${MATCH_SELECT}
         WHERE m.tournament_id IN (?) AND m.status = 'scheduled' AND m.scheduled_at >= CURDATE()
         ORDER BY m.scheduled_at, m.id LIMIT ?`,
        [ids(tournamentIds), limit]
    );
    return rows;
}

export async function findRecentResults(tournamentIds: number[], limit: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${MATCH_SELECT} WHERE m.tournament_id IN (?) AND m.status = 'finished'
         ORDER BY m.finished_at DESC, m.id DESC LIMIT ?`,
        [ids(tournamentIds), limit]
    );
    return rows;
}

export async function findTeamMatches(teamId: number, tournamentIds: number[]) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${MATCH_SELECT}
         WHERE (m.home_team_id = ? OR m.away_team_id = ?) AND m.tournament_id IN (?) AND m.status <> 'cancelled'
         ORDER BY m.scheduled_at IS NULL, m.scheduled_at, m.id`,
        [teamId, teamId, ids(tournamentIds)]
    );
    return rows;
}

export async function findTeam(teamId: number, organizationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT t.id, t.name, t.short_name, t.logo_url, t.primary_color, t.captain_player_id, c.name AS category_name
         FROM teams t LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.id = ? AND t.organization_id = ?`,
        [teamId, organizationId]
    );
    return rows[0] ?? null;
}

/** Plantilla pública: sin documentos ni jugadores dados de baja */
export async function findTeamPlayers(teamId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT p.id, p.name, p.jersey_number, p.position, p.photo_url,
                COALESCE(SUM(st.goals), 0) AS goals, COALESCE(SUM(st.assists), 0) AS assists,
                COALESCE(SUM(st.yellow_cards), 0) AS yellow_cards, COALESCE(SUM(st.red_cards), 0) AS red_cards
         FROM players p
         LEFT JOIN player_tournament_stats st ON st.player_id = p.id
         WHERE p.team_id = ? AND p.status <> 'inactive'
         GROUP BY p.id
         ORDER BY CAST(p.jersey_number AS UNSIGNED) = 0, CAST(p.jersey_number AS UNSIGNED), p.name`,
        [teamId]
    );
    return rows.map((r): any => ({
        ...r, goals: Number(r.goals), assists: Number(r.assists), yellow_cards: Number(r.yellow_cards), red_cards: Number(r.red_cards),
    }));
}

/** Torneos públicos en los que el equipo está inscrito */
export async function findTeamTournamentIds(teamId: number, visibleIds: number[]) {
    const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT tournament_id FROM tournament_teams WHERE team_id = ? AND status = 'confirmed' AND tournament_id IN (?)",
        [teamId, ids(visibleIds)]
    );
    return rows.map((r) => Number(r.tournament_id));
}

export async function findPlayer(playerId: number, organizationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT p.id, p.name, p.jersey_number, p.position, p.photo_url,
                t.id AS team_id, t.name AS team_name, t.short_name AS team_short, t.primary_color AS team_color,
                (t.captain_player_id = p.id) AS is_captain
         FROM players p INNER JOIN teams t ON t.id = p.team_id AND t.organization_id = ?
         WHERE p.id = ? AND p.status <> 'inactive'`,
        [organizationId, playerId]
    );
    return rows[0] ? ({ ...rows[0], is_captain: !!Number(rows[0].is_captain) } as any) : null;
}

/** Búsqueda en la liga: equipos, jugadores y torneos públicos */
export async function search(organizationId: number, q: string, visibleIds: number[]) {
    const like = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`;
    const [teams] = await pool.query<RowDataPacket[]>(
        `SELECT t.id, t.name, t.short_name, t.primary_color, c.name AS category_name
         FROM teams t LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.organization_id = ? AND (t.name LIKE ? OR t.short_name LIKE ?)
         ORDER BY t.name LIMIT 10`,
        [organizationId, like, like]
    );
    const [players] = await pool.query<RowDataPacket[]>(
        `SELECT p.id, p.name, p.jersey_number, p.position, t.id AS team_id, t.name AS team_name, t.primary_color AS team_color
         FROM players p INNER JOIN teams t ON t.id = p.team_id
         WHERE t.organization_id = ? AND p.status <> 'inactive' AND p.name LIKE ?
         ORDER BY p.name LIMIT 10`,
        [organizationId, like]
    );
    const [tournaments] = await pool.query<RowDataPacket[]>(
        `SELECT t.id, t.name, t.status FROM tournaments t
         WHERE t.organization_id = ? AND t.id IN (?) AND t.name LIKE ?
         ORDER BY t.name LIMIT 10`,
        [organizationId, ids(visibleIds), like]
    );
    return { teams, players, tournaments };
}
