import { Router } from 'express';
import { mountContractRoutes } from '../../lib/api-router';
import * as controller from './controller';
import { schema } from './schema';

const router = Router();
mountContractRoutes(router, schema, controller);
export default router;
