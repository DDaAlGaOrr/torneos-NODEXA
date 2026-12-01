import { NextFunction, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2';
import pool from '../conection/index';
import { LOCKED_STATUSES } from '../model/tournament.model';

const STATUS_TEXT: Record<string, string> = {
    finished: 'terminado',
    archived: 'archivado',
    cancelled: 'cancelado',
};

function reject(res: Response, status: string) {
    const message = `El torneo está ${STATUS_TEXT[status] ?? 'cerrado'}: reábrelo para hacer cambios`;
    return res.status(409).json({ status: 'error', message, data: { message, tournament_status: status } });
}

async function tournamentStatus(sql: string, id: number): Promise<string | null> {
    const [rows] = await pool.query<RowDataPacket[]>(sql, [id]);
    return rows[0]?.status ?? null;
}

/**
 * Bloquea los cambios (todo lo que no sea GET) en los torneos terminados, archivados o cancelados:
 * resultados, incidencias, calendario, grupos, llaves e inscripciones.
 * Se monta en /tournaments/:tournamentId; los datos del torneo en sí (PUT /tournaments/:id)
 * y su cambio de estatus quedan fuera para poder reabrirlo.
 */
export async function lockByTournament(req: Request, res: Response, next: NextFunction) {
    try {
        if (req.method === 'GET' || req.method === 'HEAD') return next();
        if (req.path === '/' || req.path === '/status') return next();
        const id = Number(req.params.tournamentId);
        if (!Number.isInteger(id) || id <= 0) return next();
        const status = await tournamentStatus('SELECT status FROM tournaments WHERE id = ?', id);
        if (status && LOCKED_STATUSES.includes(status)) return reject(res, status);
        next();
    } catch (error) {
        next(error);
    }
}

/** Igual que lockByTournament, para las rutas que llegan por partido (/matches/:matchId/...). */
export async function lockByMatch(req: Request, res: Response, next: NextFunction) {
    try {
        if (req.method === 'GET' || req.method === 'HEAD') return next();
        const id = Number(req.params.matchId);
        if (!Number.isInteger(id) || id <= 0) return next();
        const status = await tournamentStatus(
            'SELECT t.status FROM matches m INNER JOIN tournaments t ON t.id = m.tournament_id WHERE m.id = ?',
            id
        );
        if (status && LOCKED_STATUSES.includes(status)) return reject(res, status);
        next();
    } catch (error) {
        next(error);
    }
}
