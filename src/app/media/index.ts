import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { deleteMedia, listMedia, uploadBatch, uploadFile } from './controller';
import { parse } from './schema';

const router = Router();
router.use(authenticate);
router.post('/upload', parse(true), uploadFile);
router.post('/upload/batch', parse(false), uploadBatch);
router.get('/', listMedia);
router.delete('/:mediaId', deleteMedia);
export default router;
