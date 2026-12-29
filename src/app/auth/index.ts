import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { mountContractRoutes } from '../../lib/api-router';
import { problem } from '../../lib/http';
import * as controller from './controller';
import { schema } from './schema';

const limiter = () => rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, handler: (_req, res) => { res.setHeader('Retry-After', '60'); problem(res, 429, 'RATE_LIMITED', 'Terlalu banyak permintaan.'); } });

const router = Router();
mountContractRoutes(router, schema, controller);
router.post('/auth/register/customer', limiter(), controller.registerCustomer);
router.post('/auth/resend-verification', limiter(), controller.resendVerification);
router.post('/auth/verify-email', limiter(), controller.verifyEmail);
router.post('/auth/forgot-password', limiter(), controller.forgotPassword);
router.post('/auth/reset-password', limiter(), controller.resetPassword);
router.post('/auth/login', limiter(), controller.login);
router.post('/auth/refresh', limiter(), controller.refresh);
router.post('/auth/logout', limiter(), controller.logout);
export default router;
