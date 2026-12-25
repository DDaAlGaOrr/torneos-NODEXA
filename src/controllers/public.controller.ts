import { NextFunction, Request, Response } from 'express';
import { catchAsync } from '../middlewares/error.handler';
import * as organizationModel from '../model/organization.model';
import * as publicModel from '../model/public.model';
import * as newsModel from '../model/news.model';
import * as playerStatsModel from '../model/player_stats.model';
import { getRules } from '../model/recalc.model';
import * as standingService from '../services/standing.service';
import * as statisticService from '../services/statistic.service';
import * as playerStatsService from '../services/player_stats.service';
import * as bracketService from '../services/bracket.service';
import { subscribe } from '../utils/live';

/** Request con la liga resuelta por su dirección pública (:slug) */
interface PublicRequest extends Request {
    org?: any;
}

const notFound = (message: string) => ({ code: 404, data: { message } });

/** Datos públicos de la liga (sin reglas internas ni configuración privada). */
function presentOrg(org: any) {
    const c = org.config ?? {};
    return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo_url: org.logo_url,
        primary_color: c.primary_color ?? '#1f7a4d',
        secondary_color: c.secondary_color ?? '#f5b301',
        about: c.about ?? '',
        contact_email: c.contact_email ?? '',
        contact_phone: c.contact_phone ?? '',
        facebook_url: c.facebook_url ?? '',
        instagram_url: c.instagram_url ?? '',
        website_url: c.website_url ?? '',
    };
}

/** Busca la liga por :slug; si no existe o su sitio está apagado, 404. */
export async function resolveLeague(req: PublicRequest, res: Response, next: NextFunction) {
    try {
        const org = await organizationModel.findPublicBySlug(String(req.params.slug ?? '').toLowerCase());
        if (!org) return res.status(404).json({ status: 'error', message: 'Liga no encontrada' });
        req.org = org;
        next();
    } catch (error) {
        next(error);
    }
}

const visibleIds = async (orgId: number) => (await publicModel.findVisibleTournaments(orgId)).map((t) => Number(t.id));

/** GET /public/leagues — ligas con sitio público */
export const leagues = catchAsync(async (req, res) => {
    const list = await organizationModel.findPublicList();
    return { code: 200, data: list.map((o: any) => ({ name: o.name, slug: o.slug, logo_url: o.logo_url, primary_color: o.config.primary_color ?? '#1f7a4d' })) };
});

/** GET /public/:slug — portada: liga, torneos, en vivo, próximos, resultados y noticias */
export const home = catchAsync(async (req: PublicRequest, res) => {
    const org = req.org;
    const tournaments = await publicModel.findVisibleTournaments(org.id);
    const ids = tournaments.map((t) => Number(t.id));
    const [live, upcoming, results, news] = await Promise.all([
        publicModel.findLiveMatches(ids),
        publicModel.findUpcomingMatches(ids, 8),
        publicModel.findRecentResults(ids, 8),
        newsModel.findPublished(org.id, 4, 0),
    ]);
    return { code: 200, data: { league: presentOrg(org), tournaments, live, upcoming, results, news: news.items } };
});

/** GET /public/:slug/news?limit=&offset=&tournament_id= */
export const newsList = catchAsync(async (req: PublicRequest, res) => {
    const q = req.query as Record<string, string | undefined>;
    const int = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d);
    const tournamentId = q.tournament_id && /^\d+$/.test(q.tournament_id) ? Number(q.tournament_id) : undefined;
    return { code: 200, data: await newsModel.findPublished(req.org.id, Math.min(int(q.limit, 12), 50), int(q.offset, 0), tournamentId) };
});

export const newsDetail = catchAsync(async (req: PublicRequest, res) => {
    const item = await newsModel.findPublishedById(Number(req.params.id), req.org.id);
    return item ? { code: 200, data: item } : notFound('Noticia no encontrada');
});

/** GET /public/:slug/tournaments/:id — torneo, tabla por grupo y cómo se ordena */
export const tournament = catchAsync(async (req: PublicRequest, res) => {
    const t = await publicModel.findVisibleTournament(Number(req.params.id), req.org.id);
    if (!t) return notFound('Torneo no encontrado');
    const [groups, rules] = await Promise.all([
        standingService.getTournamentStandingsByGroup(Number(t.id)),
        getRules(Number(t.id)),
    ]);
    return {
        code: 200,
        data: {
            tournament: t,
            standings: groups,
            rules: { points: rules.points, tiebreakers: rules.tiebreakers, match_duration_minutes: rules.match_duration_minutes },
        },
    };
});

export const tournamentMatches = catchAsync(async (req: PublicRequest, res) => {
    const t = await publicModel.findVisibleTournament(Number(req.params.id), req.org.id);
    if (!t) return notFound('Torneo no encontrado');
    return { code: 200, data: await publicModel.findMatchesOfTournament(Number(t.id)) };
});

export const tournamentBracket = catchAsync(async (req: PublicRequest, res) => {
    const t = await publicModel.findVisibleTournament(Number(req.params.id), req.org.id);
    if (!t) return notFound('Torneo no encontrado');
    return { code: 200, data: await bracketService.getTournamentBracket(Number(t.id)) };
});

/** GET /public/:slug/tournaments/:id/stats — goleadores, asistencias, porteros, equipos y fair play */
export const tournamentStats = catchAsync(async (req: PublicRequest, res) => {
    const t = await publicModel.findVisibleTournament(Number(req.params.id), req.org.id);
    if (!t) return notFound('Torneo no encontrado');
    const id = Number(t.id);
    const [scorers, assists, goalkeepers, teams, fairPlay] = await Promise.all([
        statisticService.getTournamentTopScorers(id),
        statisticService.getTournamentTopAssists(id),
        playerStatsService.getGoalkeepers(id),
        playerStatsService.getTournamentTeamStats(id),
        statisticService.getTournamentFairPlay(id),
    ]);
    return { code: 200, data: { scorers, assists, goalkeepers, teams, fair_play: fairPlay } };
});

/** GET /public/:slug/tournaments/:id/matches/:matchId — un partido con sus goles y tarjetas */
export const tournamentMatch = catchAsync(async (req: PublicRequest, res) => {
    const t = await publicModel.findVisibleTournament(Number(req.params.id), req.org.id);
    if (!t) return notFound('Torneo no encontrado');
    const match = await publicModel.findMatch(Number(req.params.matchId), Number(t.id));
    if (!match) return notFound('Partido no encontrado');
    const events = await publicModel.findMatchEvents(Number(match.id));
    return { code: 200, data: { match, events } };
});

/** GET /public/:slug/teams/:id — equipo, plantilla, torneos y partidos */
export const team = catchAsync(async (req: PublicRequest, res) => {
    const t = await publicModel.findTeam(Number(req.params.id), req.org.id);
    if (!t) return notFound('Equipo no encontrado');
    const visible = await publicModel.findVisibleTournaments(req.org.id);
    const tournamentIds = await publicModel.findTeamTournamentIds(Number(t.id), visible.map((x) => Number(x.id)));
    const [players, matches, totals] = await Promise.all([
        publicModel.findTeamPlayers(Number(t.id)),
        publicModel.findTeamMatches(Number(t.id), tournamentIds),
        playerStatsModel.findTeamTotals({ teamId: Number(t.id) }),
    ]);
    const { captain_player_id, ...teamData } = t;
    return {
        code: 200,
        data: {
            team: teamData,
            players: players.map((p) => ({ ...p, is_captain: Number(p.id) === Number(captain_player_id) })),
            tournaments: visible.filter((x) => tournamentIds.includes(Number(x.id))),
            matches,
            totals: totals.filter((x) => tournamentIds.includes(Number(x.tournament_id))),
        },
    };
});

/** GET /public/:slug/players/:id — ficha del jugador con sus números por torneo y su cronología */
export const player = catchAsync(async (req: PublicRequest, res) => {
    const p = await publicModel.findPlayer(Number(req.params.id), req.org.id);
    if (!p) return notFound('Jugador no encontrado');
    const ids = await visibleIds(req.org.id);
    const [stats, events] = await Promise.all([
        playerStatsModel.findPlayerTournamentStats(Number(p.id)),
        playerStatsModel.findPlayerEvents(Number(p.id)),
    ]);
    const tStats = stats.filter((s) => ids.includes(Number(s.tournament_id)));
    const sum = (k: string) => tStats.reduce((acc, s) => acc + Number(s[k] ?? 0), 0);
    return {
        code: 200,
        data: {
            player: p,
            totals: { goals: sum('goals'), assists: sum('assists'), yellow_cards: sum('yellow_cards'), red_cards: sum('red_cards') },
            tournaments: tStats,
            events: events.filter((e) => ids.includes(Number(e.tournament_id))),
        },
    };
});

/** GET /public/:slug/search?q= */
export const search = catchAsync(async (req: PublicRequest, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return { code: 200, data: { teams: [], players: [], tournaments: [] } };
    return { code: 200, data: await publicModel.search(req.org.id, q.slice(0, 60), await visibleIds(req.org.id)) };
});

/**
 * GET /public/:slug/stream — avisos en vivo para el sitio público (Server-Sent Events).
 * Solo manda qué cambió (tipo, torneo, partido); la página vuelve a pedir los datos públicos.
 */
export const stream = (req: PublicRequest, res: Response) => {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
    });
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    res.write('retry: 5000\n\n');
    send('hello', { at: new Date().toISOString() });

    const unsubscribe = subscribe(Number(req.org.id), ({ kind, tournament_id, match_id, at }) => {
        send('change', { kind, tournament_id, match_id, at });
    });
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
    });
};
