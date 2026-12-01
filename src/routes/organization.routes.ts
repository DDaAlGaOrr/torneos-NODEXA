import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import * as organizationController from '../controllers/organization.controller';

export const organizationRoutes = Router();

organizationRoutes.get('/', requireAuth, requireRole('admin'), organizationController.getMine);
organizationRoutes.put('/', requireAuth, requireRole('admin'), organizationController.updateMine);
