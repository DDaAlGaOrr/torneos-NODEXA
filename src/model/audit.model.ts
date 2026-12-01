import pool from '../conection/index';
import { RowDataPacket } from 'mysql2';

export interface AuditFilters {
    entity_type?: string;
    entity_id?: number;
    action?: string;
    user_id?: number;
    /** 'AAAA-MM-DD', inclusive */
    date_from?: string;
    date_to?: string;
    limit: number;
    offset: number;
}

function whereClause(organizationId: number, f: AuditFilters) {
    const where = ['a.organization_id = ?'];
    const params: any[] = [organizationId];
    if (f.entity_type) { where.push('a.entity_type = ?'); params.push(f.entity_type); }
    if (f.entity_id) { where.push('a.entity_id = ?'); params.push(f.entity_id); }
    if (f.action) { where.push('a.action = ?'); params.push(f.action); }
    if (f.user_id) { where.push('a.user_id = ?'); params.push(f.user_id); }
    if (f.date_from) { where.push('a.created_at >= ?'); params.push(`${f.date_from} 00:00:00`); }
    if (f.date_to) { where.push('a.created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(f.date_to); }
    return { sql: where.join(' AND '), params };
}

export async function findByOrganization(organizationId: number, f: AuditFilters) {
    const { sql, params } = whereClause(organizationId, f);
    const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.old_values, a.new_values, a.created_at,
                DATE_FORMAT(a.created_at, '%Y-%m-%d %H:%i:%s') AS created_local,
                a.user_id, u.name AS user_name, u.role AS user_role
         FROM audit_logs a
         INNER JOIN users u ON u.id = a.user_id
         WHERE ${sql}
         ORDER BY a.id DESC
         LIMIT ? OFFSET ?`,
        [...params, f.limit, f.offset]
    );
    const parse = (v: any) => (typeof v === 'string' ? JSON.parse(v) : v);
    return rows.map(r => ({ ...r, old_values: parse(r.old_values), new_values: parse(r.new_values) }));
}

export async function countByOrganization(organizationId: number, f: AuditFilters) {
    const { sql, params } = whereClause(organizationId, f);
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS total FROM audit_logs a WHERE ${sql}`, params);
    return Number(rows[0].total);
}

/** Valores que existen en la bitácora de la liga, para llenar los filtros. */
export async function findFacets(organizationId: number) {
    const [actions] = await pool.query<RowDataPacket[]>(
        'SELECT action, COUNT(*) AS total FROM audit_logs WHERE organization_id = ? GROUP BY action ORDER BY action',
        [organizationId]
    );
    const [users] = await pool.query<RowDataPacket[]>(
        `SELECT DISTINCT u.id, u.name, u.role
         FROM audit_logs a INNER JOIN users u ON u.id = a.user_id
         WHERE a.organization_id = ? ORDER BY u.name`,
        [organizationId]
    );
    return {
        actions: actions.map((a) => ({ action: String(a.action), total: Number(a.total) })),
        users: users.map((u) => ({ id: Number(u.id), name: String(u.name), role: String(u.role) })),
    };
}
