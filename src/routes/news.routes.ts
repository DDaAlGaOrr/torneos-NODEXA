import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import * as newsController from '../controllers/news.controller';

export const newsRoutes = Router();

newsRoutes.get('/', requireAuth, requireRole('admin'), newsController.getAll);
newsRoutes.get('/:id', requireAuth, requireRole('admin'), newsController.getOne);
newsRoutes.post('/', requireAuth, requireRole('admin'), newsController.create);
newsRoutes.put('/:id', requireAuth, requireRole('admin'), newsController.update);
newsRoutes.delete('/:id', requireAuth, requireRole('admin'), newsController.remove);
