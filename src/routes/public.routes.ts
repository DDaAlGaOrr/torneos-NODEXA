import { Router } from 'express';
import * as publicController from '../controllers/public.controller';

/** Sitio público de cada liga: sin sesión. Todo cuelga de la dirección pública de la liga (:slug). */
export const publicRoutes = Router();

publicRoutes.get('/leagues', publicController.leagues);

const league = Router({ mergeParams: true });
league.use(publicController.resolveLeague);
league.get('/', publicController.home);
league.get('/stream', publicController.stream);
league.get('/news', publicController.newsList);
league.get('/news/:id', publicController.newsDetail);
league.get('/tournaments/:id', publicController.tournament);
league.get('/tournaments/:id/matches', publicController.tournamentMatches);
league.get('/tournaments/:id/matches/:matchId', publicController.tournamentMatch);
league.get('/tournaments/:id/bracket', publicController.tournamentBracket);
league.get('/tournaments/:id/stats', publicController.tournamentStats);
league.get('/teams/:id', publicController.team);
league.get('/players/:id', publicController.player);
league.get('/search', publicController.search);

publicRoutes.use('/:slug', league);
