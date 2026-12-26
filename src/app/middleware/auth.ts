import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../../lib/prisma';
import { problem } from '../../lib/http';
import { getUser, present } from '../users/model';
function requireSecret() { if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required'); return process.env.JWT_SECRET; }
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const match = /^Bearer ([^ ]+)$/.exec(req.get('authorization') || '');
  if (!match) return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  try {
    const payload = jwt.verify(match[1], requireSecret(), { algorithms: ['HS256'] });
    if (typeof payload === 'string' || payload.type !== 'access' || typeof payload.sub !== 'string' || typeof payload.sid !== 'string') throw new Error('Invalid token');
    const session = await prisma.authSessions.findUnique({ where: { id: payload.sid } });
    if (!session || session.userId !== payload.sub || session.revokedAt || session.expiresAt <= new Date() || session.familyExpiresAt <= new Date()) throw new Error('Inactive session');
    const u = await getUser(payload.sub); if (!u || u.status !== 'active') throw new Error('Inactive user');
    res.locals.user = u; next();
  } catch { return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.'); }
}
export function admin(_req: Request, res: Response, next: NextFunction) { if (!present(res.locals.user).roles.includes('admin')) return problem(res, 403, 'FORBIDDEN', 'Akses admin diperlukan.'); next(); }
