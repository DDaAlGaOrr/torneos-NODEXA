import { Router } from 'express';
import { authRoutes } from './auth.routes'
import { categoryRoutes } from './category.routes'
import { fieldsRoutes } from './field.routes'
import { userRoutes } from './user.routes'
import { teamRoutes } from './team.routes'
import { playerRoutes } from './player.routes'
import { tournamentRoutes } from './tournament.routes'
import { tournamentTeamRoutes } from './tournament_team.routes'
import { roundsRoutes } from './round.routes'
import { matchRoutes } from './match.routes'
import { matchesRoutes } from './match_event.routes'
import { standingsRoutes } from './standing.routes'
import { statisticsRoutes } from './statistic.router'
import { bracketRoutes } from './bracket.routes'
import { groupRoutes } from './group.routes'
import { sportRoutes } from './sport.routes'
import { auditRoutes } from './audit.routes'
import { scheduleRoutes } from './schedule.routes'
import { meRoutes } from './me.routes'
import { sanctionRoutes } from './sanction.routes'
import { dashboardRoutes } from './dashboard.routes'
import { organizationRoutes } from './organization.routes'
import { newsRoutes } from './news.routes'
import { publicRoutes } from './public.routes'
import { lockByMatch, lockByTournament } from '../middlewares/tournament-lock.middleware'

export const router = Router();

router.use('/auth', authRoutes);
router.use('/categories', categoryRoutes);
router.use('/sports', sportRoutes);
router.use('/fields', fieldsRoutes);
router.use('/users', userRoutes);
router.use('/teams', teamRoutes)
router.use('/players', playerRoutes)
// Torneos terminados, archivados o cancelados: solo lectura hasta reabrirlos
router.use('/tournaments/:tournamentId', lockByTournament)
router.use('/matches/:matchId', lockByMatch)
router.use('/tournaments', tournamentRoutes)
router.use('/tournaments', tournamentTeamRoutes)
router.use('/tournaments', roundsRoutes)
router.use('/tournaments', matchRoutes)
router.use('/matches', matchesRoutes)
router.use('/tournaments', standingsRoutes)
router.use('/tournaments', statisticsRoutes)
router.use('/tournaments', bracketRoutes)
router.use('/tournaments', groupRoutes)
router.use('/tournaments', scheduleRoutes)
router.use('/audit-logs', auditRoutes)
router.use('/me', meRoutes)
router.use('/sanctions', sanctionRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/organization', organizationRoutes)
router.use('/news', newsRoutes)
// Sitio público de cada liga: sin sesión, solo datos públicos
router.use('/public', publicRoutes)
