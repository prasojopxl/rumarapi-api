import express, { type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import swaggerUi from 'swagger-ui-express';
import apiRouter from '../app';
import { mediaDirectory } from '../app/media/model';
import { ApiError } from '../lib/api-router';
import { problem } from '../lib/http';
import { accountOpenApi } from './openapi';

const app = express();
app.use((req, res, next) => { res.locals.requestId = randomUUID(); res.setHeader('X-Request-Id', res.locals.requestId); res.setHeader('Cache-Control', 'no-store'); next(); });
app.use(express.json({ limit: '128kb' }));
app.get('/docs.json', (_req, res) => res.json(accountOpenApi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(accountOpenApi, { customSiteTitle: 'RumaRapi API', swaggerOptions: { docExpansion: 'none', filter: true, displayRequestDuration: true } }));
app.use('/api/v1', apiRouter);
app.use('/uploads/media', (_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); next(); }, express.static(mediaDirectory, { fallthrough: true, dotfiles: 'deny', index: false }));
app.use((_req, res) => problem(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'));
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) return problem(res, err.status, err.code, err.message, err.extra);
  if (err.type === 'entity.too.large') return problem(res, 413, 'PAYLOAD_TOO_LARGE', 'Body terlalu besar.');
  if (err instanceof SyntaxError) return problem(res, 400, 'BAD_REQUEST', 'JSON tidak valid.');
  console.error('Account request failed', err.code || err.name || 'Error'); return problem(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server.');
});
export default app;
