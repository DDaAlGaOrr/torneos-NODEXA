import { catchAsync } from '../middlewares/error.handler';
import { AuthRequest } from '../middlewares/auth.middleware';
import * as auditModel from '../model/audit.model';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /audit-logs?entity_type=match&entity_id=5&action=match.finish&user_id=1&date_from=2026-11-01&date_to=2026-11-30&limit=50&offset=0
 * Con `with_total=1` responde { items, total } para paginar; sin él, la lista (compatibilidad).
 */
export const getAll = catchAsync(async (req: AuthRequest, res) => {
    const q = req.query as Record<string, string | undefined>;
    const int = (v: string | undefined) => (v !== undefined && /^\d+$/.test(v) ? Number(v) : undefined);
    const date = (v: string | undefined) => (v && DATE_RE.test(v) ? v : undefined);

    const filters: auditModel.AuditFilters = {
        entity_type: q.entity_type || undefined,
        entity_id: int(q.entity_id),
        action: q.action || undefined,
        user_id: int(q.user_id),
        date_from: date(q.date_from),
        date_to: date(q.date_to),
        limit: Math.min(int(q.limit) ?? 50, 200),
        offset: int(q.offset) ?? 0,
    };
    const items = await auditModel.findByOrganization(req.user.organization_id, filters);
    if (q.with_total !== '1') return { code: 200, data: items };
    const total = await auditModel.countByOrganization(req.user.organization_id, filters);
    return { code: 200, data: { items, total } };
});

/** GET /audit-logs/facets — acciones y usuarios que aparecen en la bitácora (para los filtros). */
export const getFacets = catchAsync(async (req: AuthRequest, res) => {
    return { code: 200, data: await auditModel.findFacets(req.user.organization_id) };
});
