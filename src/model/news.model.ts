import pool from '../conection/index';
import { ResultSetHeader, RowDataPacket } from 'mysql2';

export interface NewsInput {
    tournament_id: number | null;
    title: string;
    summary: string | null;
    body: string;
    image_url: string | null;
    status: 'draft' | 'published';
    pinned: boolean;
}

const NEWS_SELECT = `
    SELECT n.id, n.tournament_id, t.name AS tournament_name, n.title, n.summary, n.body, n.image_url,
           n.status, n.pinned, DATE_FORMAT(n.published_at, '%Y-%m-%d %H:%i') AS published_at,
           DATE_FORMAT(n.updated_at, '%Y-%m-%d %H:%i') AS updated_at, u.name AS author_name
    FROM news n
    LEFT JOIN tournaments t ON t.id = n.tournament_id
    LEFT JOIN users u ON u.id = n.created_by`;

const normalize = (r: any) => ({ ...r, pinned: !!Number(r.pinned) });

/** Todas las noticias de la liga (panel): borradores primero, luego las más recientes. */
export async function findAllByOrganization(organizationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${NEWS_SELECT} WHERE n.organization_id = ?
         ORDER BY n.status = 'draft' DESC, n.pinned DESC, n.published_at DESC, n.id DESC`,
        [organizationId]
    );
    return rows.map(normalize);
}

export async function findById(id: number, organizationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(`${NEWS_SELECT} WHERE n.id = ? AND n.organization_id = ?`, [id, organizationId]);
    return rows[0] ? normalize(rows[0]) : null;
}

/** Noticias publicadas (sitio público): fijadas primero y luego por fecha. */
export async function findPublished(organizationId: number, limit: number, offset: number, tournamentId?: number) {
    const where = ["n.organization_id = ?", "n.status = 'published'"];
    const params: any[] = [organizationId];
    if (tournamentId) { where.push('n.tournament_id = ?'); params.push(tournamentId); }
    const [rows] = await pool.query<RowDataPacket[]>(
        `${NEWS_SELECT} WHERE ${where.join(' AND ')}
         ORDER BY n.pinned DESC, n.published_at DESC, n.id DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );
    const [count] = await pool.query<RowDataPacket[]>(
        `SELECT COUNT(*) AS total FROM news n WHERE ${where.join(' AND ')}`,
        params
    );
    return { items: rows.map(normalize), total: Number(count[0].total) };
}

export async function findPublishedById(id: number, organizationId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        `${NEWS_SELECT} WHERE n.id = ? AND n.organization_id = ? AND n.status = 'published'`,
        [id, organizationId]
    );
    return rows[0] ? normalize(rows[0]) : null;
}

export async function create(organizationId: number, userId: number, data: NewsInput) {
    const [result] = await pool.query<ResultSetHeader>(
        `INSERT INTO news (organization_id, tournament_id, title, summary, body, image_url, status, pinned, published_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, IF(? = 'published', NOW(), NULL), ?)`,
        [organizationId, data.tournament_id, data.title, data.summary, data.body, data.image_url, data.status,
            data.pinned ? 1 : 0, data.status, userId]
    );
    return result.insertId;
}

/** Al publicar por primera vez se fija la fecha de publicación; al volver a borrador se conserva. */
export async function update(id: number, organizationId: number, data: NewsInput) {
    const [result] = await pool.query<ResultSetHeader>(
        `UPDATE news SET tournament_id = ?, title = ?, summary = ?, body = ?, image_url = ?, status = ?, pinned = ?,
                published_at = IF(? = 'published' AND published_at IS NULL, NOW(), published_at)
         WHERE id = ? AND organization_id = ?`,
        [data.tournament_id, data.title, data.summary, data.body, data.image_url, data.status, data.pinned ? 1 : 0,
            data.status, id, organizationId]
    );
    return result.affectedRows > 0;
}

export async function remove(id: number, organizationId: number) {
    const [result] = await pool.query<ResultSetHeader>('DELETE FROM news WHERE id = ? AND organization_id = ?', [id, organizationId]);
    return result.affectedRows > 0;
}
