import { catchAsync } from '../middlewares/error.handler';
import { AuthRequest } from '../middlewares/auth.middleware';
import * as categoryService from '../services/category.service';

/** categories.name es varchar(50): se exige texto real (sin solo espacios) de 2 a 50 caracteres. */
function validName(name: any): string | null {
    if (typeof name !== 'string') return null;
    const n = name.trim();
    return n.length >= 2 && n.length <= 50 ? n : null;
}
const NAME_ERROR = { code: 400, data: { message: 'El nombre de la categoría es obligatorio y debe tener entre 2 y 50 caracteres' } };

export const create = catchAsync(async (req: AuthRequest, res) => {
    const { name } = req.body;
    const organizationId = req.user.organization_id;

    const clean = validName(name);
    if (!clean) return NAME_ERROR;

    const result = await categoryService.createCategory(clean, organizationId);

    return {
        code: 201,
        data: result
    };
});

export const getAll = catchAsync(async (req: AuthRequest, res) => {
    const organizationId = req.user.organization_id;
    const result = await categoryService.getCategories(organizationId);

    return {
        code: 200,
        data: result
    };
});

export const update = catchAsync(async (req: AuthRequest, res) => {
    const { id } = req.params;
    const { name } = req.body;
    const organizationId = req.user.organization_id;

    const clean = validName(name);
    if (!clean) return NAME_ERROR;

    const success = await categoryService.updateCategory(Number(id), clean, organizationId);

    if (!success) {
        return { code: 404, data: { message: 'Categoría no encontrada o no tienes permisos' } };
    }

    return { code: 200, data: { message: 'Categoría actualizada correctamente' } };
});

export const remove = catchAsync(async (req: AuthRequest, res) => {
    const { id } = req.params;
    const organizationId = req.user.organization_id;

    const success = await categoryService.deleteCategory(Number(id), organizationId);

    if (!success) {
        return { code: 404, data: { message: 'Categoría no encontrada o no tienes permisos' } };
    }

    return { code: 200, data: { message: 'Categoría eliminada correctamente' } };
});