import express, { Request, Response, NextFunction } from 'express';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import Joi from 'joi';
import nodemailer from 'nodemailer';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../lib/prisma';
import swaggerUi from 'swagger-ui-express';
import { accountOpenApi } from './openapi';
import { getUser, present } from '../app/users/model';
import { problem, validate, ok } from '../lib/http';
import usersRouter from '../app/users';

const app = express();
const router = express.Router();
const email = Joi.string().trim().lowercase().email({ tlds: { allow: false } }).max(255).required();
const password = Joi.string().min(15).max(128).required();
const phone = Joi.string().pattern(/^\+[1-9][0-9]{8,14}$/);
const name = Joi.string().trim().min(2).max(150);
const token = Joi.string().min(32).max(256).required();
const digest = (v: string) => createHash('sha256').update(v).digest('hex');
const hashPassword = (v: string) => bcrypt.hash(digest(v), 12);
const checkPassword = (v: string, hash: string) => bcrypt.compare(digest(v), hash);
const newToken = () => randomBytes(32).toString('base64url');
function requireSecret() { if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required'); return process.env.JWT_SECRET; }
function mailConfigured() { return !!(process.env.EMAIL_USER && process.env.EMAIL_PASSWORD && process.env.APP_BASE_URL); }
async function sendToken(address: string, purpose: 'verify-email' | 'reset-password', raw: string) {
  if (!mailConfigured()) throw new Error('Email configuration is incomplete');
  const url = new URL(purpose, process.env.APP_BASE_URL!.replace(/\/?$/, '/')); url.searchParams.set('token', raw);
  const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port: Number(process.env.SMTP_PORT || 465), secure: (process.env.SMTP_SECURE || 'true') === 'true', auth: { user: process.env.EMAIL_USER!, pass: process.env.EMAIL_PASSWORD! } });
  await transport.sendMail({ from: process.env.EMAIL_FROM || process.env.EMAIL_USER, to: address, subject: purpose === 'verify-email' ? 'Verifikasi email RumaRapi' : 'Reset kata sandi RumaRapi', text: `Buka tautan berikut dalam 30 menit: ${url.toString()}` });
}
const limiter = () => rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false, handler: (_req, res) => { res.setHeader('Retry-After', '60'); problem(res, 429, 'RATE_LIMITED', 'Terlalu banyak permintaan.'); } });
app.use((req, res, next) => { res.locals.requestId = randomUUID(); res.setHeader('X-Request-Id', res.locals.requestId); res.setHeader('Cache-Control', 'no-store'); next(); });
app.use(express.json({ limit: '128kb' }));
async function issueToken(userId: string, address: string, purpose: 'verify_email' | 'reset_password') {
  const raw = newToken(), now = new Date();
  await prisma.$transaction(async tx => {
    await tx.actionTokens.updateMany({ where: { userId, purpose, consumedAt: null, revokedAt: null }, data: { revokedAt: now } });
    await tx.actionTokens.create({ data: { id: randomUUID(), purpose, userId, email: address, tokenHash: digest(raw), expiresAt: new Date(now.getTime() + 30 * 60_000), createdAt: now } });
  });
  await sendToken(address, purpose === 'verify_email' ? 'verify-email' : 'reset-password', raw);
}
router.post('/auth/register/customer', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ fullName: name.required(), email, phone, password: password.min(10) }).required()); if (!v) return;
  if (!mailConfigured()) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Pengiriman email belum dikonfigurasi.');
  const existing = await prisma.users.findFirst({ where: { email: { equals: v.email, mode: 'insensitive' } } });
  if (existing) return problem(res, 409, 'IDENTITY_IN_USE', 'Email sudah digunakan.');
  const now = new Date(), id = randomUUID(), hash = await hashPassword(v.password);
  try { await prisma.$transaction(async tx => {
    await tx.users.create({ data: { id, fullName: v.fullName, email: v.email, phone: v.phone || null, passwordHash: hash, status: 'pending', createdAt: now, updatedAt: now } });
    const role = await tx.roles.findUnique({ where: { name: 'customer' } });
    if (!role) throw new Error('Customer role missing');
    await tx.userRoles.create({ data: { userId: id, roleId: role.id } });
  }); } catch (e: any) { if (e.code === 'P2002') return problem(res, 409, 'IDENTITY_IN_USE', 'Email sudah digunakan.'); throw e; }
  try { await issueToken(id, v.email, 'verify_email'); } catch { return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Akun dibuat, tetapi email belum terkirim. Gunakan kirim ulang verifikasi.'); }
  return ok(res, { userId: id, status: 'pending', emailVerificationRequired: true }, 201);
});
router.post('/auth/resend-verification', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ email }).required()); if (!v) return;
  if (!mailConfigured()) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Pengiriman email belum dikonfigurasi.');
  const u = await prisma.users.findFirst({ where: { email: { equals: v.email, mode: 'insensitive' }, status: 'pending' } });
  if (u) { try { await issueToken(u.id, u.email, 'verify_email'); } catch { console.error('Verification email delivery failed'); } }
  return ok(res, { message: 'Jika akun memenuhi syarat, email akan dikirim.' }, 202);
});
async function consumeToken(raw: string, purpose: string, action: (tx: any, userId: string, now: Date) => Promise<void>) {
  return prisma.$transaction(async tx => {
    const now = new Date(); const t = await tx.actionTokens.findUnique({ where: { tokenHash: digest(raw) } });
    if (!t || t.purpose !== purpose || !t.userId || t.consumedAt || t.revokedAt || t.expiresAt <= now) return false;
    const updated = await tx.actionTokens.updateMany({ where: { id: t.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
    if (updated.count !== 1) return false;
    await action(tx, t.userId, now); return true;
  });
}
router.post('/auth/verify-email', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ token }).required()); if (!v) return;
  const done = await consumeToken(v.token, 'verify_email', async (tx, id, now) => { await tx.users.updateMany({ where: { id, status: 'pending' }, data: { status: 'active', emailVerifiedAt: now, updatedAt: now } }); });
  if (!done) return problem(res, 422, 'INVALID_TOKEN', 'Token tidak valid atau kedaluwarsa.');
  return ok(res, { message: 'Email berhasil diverifikasi.' });
});
router.post('/auth/forgot-password', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ email }).required()); if (!v) return;
  if (!mailConfigured()) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Pengiriman email belum dikonfigurasi.');
  const u = await prisma.users.findFirst({ where: { email: { equals: v.email, mode: 'insensitive' }, status: 'active' } });
  if (u) { try { await issueToken(u.id, u.email, 'reset_password'); } catch { console.error('Password reset email delivery failed'); } }
  return ok(res, { message: 'Jika akun memenuhi syarat, email akan dikirim.' }, 202);
});
router.post('/auth/reset-password', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ token, password }).required()); if (!v) return;
  const hash = await hashPassword(v.password);
  const done = await consumeToken(v.token, 'reset_password', async (tx, id, now) => {
    await tx.users.update({ where: { id }, data: { passwordHash: hash, updatedAt: now } });
    await tx.authSessions.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
    await tx.actionTokens.updateMany({ where: { userId: id, purpose: 'reset_password', consumedAt: null, revokedAt: null }, data: { revokedAt: now } });
  });
  if (!done) return problem(res, 422, 'INVALID_TOKEN', 'Token tidak valid atau kedaluwarsa.');
  return ok(res, { message: 'Kata sandi berhasil diperbarui.' });
});
async function sessionResult(userId: string, familyId = randomUUID(), familyExpiresAt = new Date(Date.now() + 30 * 86400_000)) {
  const raw = newToken(), now = new Date(), id = randomUUID();
  await prisma.authSessions.create({ data: { id, userId, familyId, refreshTokenHash: digest(raw), createdAt: now, expiresAt: familyExpiresAt, familyExpiresAt } });
  const user = await getUser(userId); if (!user) throw new Error('User not found');
  return { accessToken: jwt.sign({ type: 'access', sid: id }, requireSecret(), { subject: userId, expiresIn: 900, algorithm: 'HS256' }), tokenType: 'Bearer', expiresIn: 900, refreshToken: raw, user: present(user) };
}
router.post('/auth/login', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ email, password: Joi.string().max(128).required() }).required()); if (!v) return;
  const user = await prisma.users.findFirst({ where: { email: { equals: v.email, mode: 'insensitive' } } });
  if (!user || !(await checkPassword(v.password, user.passwordHash))) return problem(res, 401, 'UNAUTHENTICATED', 'Email atau kata sandi tidak valid.');
  if (user.status !== 'active') return problem(res, 403, 'FORBIDDEN', 'Akun belum aktif.');
  return ok(res, await sessionResult(user.id));
});
router.post('/auth/refresh', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ refreshToken: token }).required()); if (!v) return;
  const old = await prisma.authSessions.findUnique({ where: { refreshTokenHash: digest(v.refreshToken) } });
  if (!old || old.revokedAt || old.expiresAt <= new Date() || old.familyExpiresAt <= new Date()) return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  const u = await getUser(old.userId); if (!u || u.status !== 'active') return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  const raw = newToken(), now = new Date(), id = randomUUID();
  const result = await prisma.$transaction(async tx => {
    const updated = await tx.authSessions.updateMany({ where: { id: old.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now }, familyExpiresAt: { gt: now } }, data: { consumedAt: now } });
    if (!updated.count) { await tx.authSessions.updateMany({ where: { familyId: old.familyId, revokedAt: null }, data: { revokedAt: now } }); return false; }
    await tx.authSessions.create({ data: { id, userId: old.userId, familyId: old.familyId, refreshTokenHash: digest(raw), createdAt: now, expiresAt: old.familyExpiresAt, familyExpiresAt: old.familyExpiresAt } }); return true;
  });
  if (!result) return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  return ok(res, { accessToken: jwt.sign({ type: 'access', sid: id }, requireSecret(), { subject: u.id, expiresIn: 900, algorithm: 'HS256' }), tokenType: 'Bearer', expiresIn: 900, refreshToken: raw, user: present(u) });
});
router.post('/auth/logout', limiter(), async (req, res) => {
  const v = validate(req, res, Joi.object({ refreshToken: token }).required()); if (!v) return;
  const session = await prisma.authSessions.findUnique({ where: { refreshTokenHash: digest(v.refreshToken) } });
  if (!session) return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  await prisma.authSessions.updateMany({ where: { familyId: session.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  return ok(res, { message: 'Sesi diakhiri.' });
});
app.get('/docs.json', (_req, res) => res.json(accountOpenApi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(accountOpenApi));
app.use('/api/v1', router);
app.use('/api/v1/users', usersRouter);
app.use((_req, res) => problem(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan.'));
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err.type === 'entity.too.large') return problem(res, 413, 'PAYLOAD_TOO_LARGE', 'Body terlalu besar.');
  if (err instanceof SyntaxError) return problem(res, 400, 'BAD_REQUEST', 'JSON tidak valid.');
  console.error('Account request failed', err.code || err.name || 'Error'); return problem(res, 500, 'INTERNAL_ERROR', 'Terjadi kesalahan pada server.');
});
export default app;
