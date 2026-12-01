import { catchAsync } from '../middlewares/error.handler';
import { AuthRequest } from '../middlewares/auth.middleware';
import * as newsModel from '../model/news.model';
import * as tournamentModel from '../model/tournament.model';
import { logAudit } from '../utils/audit';
import { notifyChange } from '../utils/live';

const bad = (message: string) => ({ code: 400, data: { message } });
const URL_RE = /^https?:\/\/\S+$/i;

async function parseNews(body: any, organizationId: number): Promise<{ error: string } | { value: newsModel.NewsInput }> {
    const b = body ?? {};
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    if (title.length < 3 || title.length > 200) return { error: 'El título debe tener entre 3 y 200 caracteres' };

    const summary = b.summary == null ? '' : b.summary;
    if (typeof summary !== 'string' || summary.trim().length > 300) return { error: 'El resumen no puede pasar de 300 caracteres' };

    const text = typeof b.body === 'string' ? b.body.trim() : '';
    if (text.length < 1 || text.length > 20000) return { error: 'El contenido es obligatorio (máximo 20,000 caracteres)' };

    const image = b.image_url == null ? '' : b.image_url;
    if (typeof image !== 'string' || image.trim().length > 500 || (image.trim() && !URL_RE.test(image.trim()))) {
        return { error: 'La imagen debe ser un enlace que empiece con http:// o https:// (máx. 500 caracteres)' };
    }

    const status = b.status ?? 'draft';
    if (status !== 'draft' && status !== 'published') return { error: 'El estatus debe ser draft o published' };
    if (b.pinned !== undefined && typeof b.pinned !== 'boolean') return { error: 'pinned debe ser verdadero o falso' };

    let tournamentId: number | null = null;
    if (b.tournament_id !== undefined && b.tournament_id !== null && b.tournament_id !== '') {
        tournamentId = Number(b.tournament_id);
        if (!Number.isInteger(tournamentId) || !(await tournamentModel.findBasic(tournamentId, organizationId))) {
            return { error: 'El torneo no existe en tu liga' };
        }
    }

    return {
        value: {
            tournament_id: tournamentId,
            title,
            summary: summary.trim() || null,
            body: text,
            image_url: image.trim() || null,
            status,
            pinned: b.pinned === true,
        },
    };
}

export const getAll = catchAsync(async (req: AuthRequest, res) => {
    return { code: 200, data: await newsModel.findAllByOrganization(req.user.organization_id) };
});

export const getOne = catchAsync(async (req: AuthRequest, res) => {
    const item = await newsModel.findById(Number(req.params.id), req.user.organization_id);
    return item ? { code: 200, data: item } : { code: 404, data: { message: 'Noticia no encontrada' } };
});

export const create = catchAsync(async (req: AuthRequest, res) => {
    const parsed = await parseNews(req.body, req.user.organization_id);
    if ('error' in parsed) return bad(parsed.error);

    const id = await newsModel.create(req.user.organization_id, req.user.id, parsed.value);
    await logAudit(req.user, { action: 'news.create', entityType: 'news', entityId: id, newValues: parsed.value });
    if (parsed.value.status === 'published') notifyChange({ kind: 'news', organization_id: req.user.organization_id });
    return { code: 201, data: await newsModel.findById(id, req.user.organization_id) };
});

export const update = catchAsync(async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const current = await newsModel.findById(id, req.user.organization_id);
    if (!current) return { code: 404, data: { message: 'Noticia no encontrada' } };

    const parsed = await parseNews(req.body, req.user.organization_id);
    if ('error' in parsed) return bad(parsed.error);

    await newsModel.update(id, req.user.organization_id, parsed.value);
    await logAudit(req.user, {
        action: current.status !== parsed.value.status ? `news.${parsed.value.status === 'published' ? 'publish' : 'unpublish'}` : 'news.update',
        entityType: 'news',
        entityId: id,
        oldValues: { title: current.title, status: current.status, pinned: current.pinned },
        newValues: { title: parsed.value.title, status: parsed.value.status, pinned: parsed.value.pinned },
    });
    notifyChange({ kind: 'news', organization_id: req.user.organization_id });
    return { code: 200, data: await newsModel.findById(id, req.user.organization_id) };
});

export const remove = catchAsync(async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const current = await newsModel.findById(id, req.user.organization_id);
    if (!current) return { code: 404, data: { message: 'Noticia no encontrada' } };

    await newsModel.remove(id, req.user.organization_id);
    await logAudit(req.user, { action: 'news.delete', entityType: 'news', entityId: id, oldValues: { title: current.title, status: current.status } });
    notifyChange({ kind: 'news', organization_id: req.user.organization_id });
    return { code: 200, data: { message: 'Noticia eliminada' } };
});
