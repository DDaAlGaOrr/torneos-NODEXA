import pool from '../conection/index';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import { parseJson } from '../utils/rules';

export async function findById(id: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT id, name, subdomain AS slug, logo_url, config FROM organizations WHERE id = ?',
        [id]
    );
    if (!rows[0]) return null;
    return { ...rows[0], config: parseJson(rows[0].config) } as any;
}

/** Liga por su dirección pública (slug); solo si su sitio público está activo. */
export async function findPublicBySlug(slug: string) {
    const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT id, name, subdomain AS slug, logo_url, config FROM organizations WHERE subdomain = ?',
        [slug]
    );
    if (!rows[0]) return null;
    const config = parseJson(rows[0].config);
    if (config.public_enabled === false) return null;
    return { ...rows[0], config } as any;
}

/** Ligas con sitio público (para la portada general). */
export async function findPublicList() {
    const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT id, name, subdomain AS slug, logo_url, config FROM organizations WHERE subdomain IS NOT NULL ORDER BY name'
    );
    return rows
        .map((r) => ({ ...r, config: parseJson(r.config) }))
        .filter((r: any) => r.config.public_enabled !== false);
}

export async function slugTaken(slug: string, exceptId: number) {
    const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM organizations WHERE subdomain = ? AND id <> ?',
        [slug, exceptId]
    );
    return rows.length > 0;
}

export async function update(id: number, data: { name: string; slug: string | null; logo_url: string | null; config: any }) {
    const [result] = await pool.query<ResultSetHeader>(
        'UPDATE organizations SET name = ?, subdomain = ?, logo_url = ?, config = ? WHERE id = ?',
        [data.name, data.slug, data.logo_url, JSON.stringify(data.config), id]
    );
    return result.affectedRows > 0;
}
