import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes, randomUUID } from 'node:crypto';
import { conflict, digest, unavailable, type Context, type DB } from '../../lib/api-router';
import { appLink, mailConfigured, sendMail } from '../../lib/mail';
import { prisma } from '../../lib/prisma';
import { createProvider } from '../providers/model';
import { getUser, present } from '../users/model';

export async function registerProvider(ctx: Context) {
  const { db, body, afterCommit } = ctx;
  if (!mailConfigured()) throw unavailable();
  if (await db.users.findFirst({ where: { email: { equals: body.email, mode: 'insensitive' } } })) throw conflict('IDENTITY_IN_USE');
  const now = new Date(), id = randomUUID();
  const roles = await db.roles.findMany({ where: { name: { in: ['customer', 'provider'] } } });
  if (roles.length !== 2) throw new Error('Missing account roles');
  await db.users.create({ data: {
    id, email: body.email, fullName: body.fullName, phone: body.phone, status: 'pending',
    passwordHash: await bcrypt.hash(digest(body.password), 12), createdAt: now, updatedAt: now,
    userRoles_UserRoles_UserId: { createMany: { data: roles.map(role => ({ roleId: role.id })) } },
  } });
  await createProvider(db, id, body.fullName, body);
  const raw = randomBytes(32).toString('base64url');
  await db.actionTokens.create({ data: { id: randomUUID(), purpose: 'verify_email', userId: id, email: body.email, tokenHash: digest(raw), createdAt: now, expiresAt: new Date(now.getTime() + 1_800_000) } });
  afterCommit.push(async () => {
    const url = appLink('verify-email'); url.searchParams.set('token', raw);
    try { await sendMail(body.email, 'Verifikasi email RumaRapi', 'Buka tautan berikut dalam 30 menit: ' + url); }
    catch { throw unavailable(); }
  });
  return { userId: id, status: 'pending', emailVerificationRequired: true };
}

const hashPassword = (v: string) => bcrypt.hash(digest(v), 12);

export const checkPassword = (v: string, hash: string) => bcrypt.compare(digest(v), hash);

const newToken = () => randomBytes(32).toString('base64url');

function requireSecret() { if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required'); return process.env.JWT_SECRET; }

async function sendToken(address: string, purpose: 'verify-email' | 'reset-password', raw: string) {
  const url = appLink(purpose);
  url.searchParams.set('token', raw);
  await sendMail(address, purpose === 'verify-email' ? 'Verifikasi email RumaRapi' : 'Reset kata sandi RumaRapi', `Buka tautan berikut dalam 30 menit: ${url}`);
}

export async function issueToken(userId: string, address: string, purpose: 'verify_email' | 'reset_password') {
  const raw = newToken(), now = new Date();
  await prisma.$transaction(async tx => {
    await tx.actionTokens.updateMany({ where: { userId, purpose, consumedAt: null, revokedAt: null }, data: { revokedAt: now } });
    await tx.actionTokens.create({ data: { id: randomUUID(), purpose, userId, email: address, tokenHash: digest(raw), expiresAt: new Date(now.getTime() + 30 * 60_000), createdAt: now } });
  });
  await sendToken(address, purpose === 'verify_email' ? 'verify-email' : 'reset-password', raw);
}

async function consumeToken(raw: string, purpose: string, action: (tx: DB, userId: string, now: Date) => Promise<void>) {
  return prisma.$transaction(async tx => {
    const now = new Date(); const t = await tx.actionTokens.findUnique({ where: { tokenHash: digest(raw) } });
    if (!t || t.purpose !== purpose || !t.userId || t.consumedAt || t.revokedAt || t.expiresAt <= now) return false;
    const updated = await tx.actionTokens.updateMany({ where: { id: t.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
    if (updated.count !== 1) return false;
    await action(tx, t.userId, now); return true;
  });
}

export async function sessionResult(userId: string, familyId = randomUUID(), familyExpiresAt = new Date(Date.now() + 30 * 86400_000)) {
  const raw = newToken(), now = new Date(), id = randomUUID();
  await prisma.authSessions.create({ data: { id, userId, familyId, refreshTokenHash: digest(raw), createdAt: now, expiresAt: familyExpiresAt, familyExpiresAt } });
  const user = await getUser(userId); if (!user) throw new Error('User not found');
  return { accessToken: jwt.sign({ type: 'access', sid: id }, requireSecret(), { subject: userId, expiresIn: 900, algorithm: 'HS256' }), tokenType: 'Bearer', expiresIn: 900, refreshToken: raw, user: present(user) };
}

export function findAccount(email: string, status?: string) {
  return prisma.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' }, status } });
}

export async function createCustomer(input: { fullName: string; email: string; phone?: string; password: string }) {
  const now = new Date();
  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  await prisma.$transaction(async tx => {
    await tx.users.create({ data: {
      id, fullName: input.fullName, email: input.email, phone: input.phone || null,
      passwordHash, status: 'pending', createdAt: now, updatedAt: now,
    } });
    const role = await tx.roles.findUnique({ where: { name: 'customer' } });
    if (!role) throw new Error('Customer role missing');
    await tx.userRoles.create({ data: { userId: id, roleId: role.id } });
  });
  return id;
}

export function activateAccount(token: string) {
  return consumeToken(token, 'verify_email', async (tx, id, now) => {
    await tx.users.updateMany({ where: { id, status: 'pending' }, data: { status: 'active', emailVerifiedAt: now, updatedAt: now } });
  });
}

export async function changePassword(token: string, password: string) {
  const hash = await hashPassword(password);
  return consumeToken(token, 'reset_password', async (tx, id, now) => {
    await tx.users.update({ where: { id }, data: { passwordHash: hash, updatedAt: now } });
    await tx.authSessions.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
    await tx.actionTokens.updateMany({ where: { userId: id, purpose: 'reset_password', consumedAt: null, revokedAt: null }, data: { revokedAt: now } });
  });
}

export async function renewSession(refreshToken: string) {
  const old = await prisma.authSessions.findUnique({ where: { refreshTokenHash: digest(refreshToken) } });
  if (!old || old.revokedAt || old.expiresAt <= new Date() || old.familyExpiresAt <= new Date()) return null;
  const user = await getUser(old.userId);
  if (!user || user.status !== 'active') return null;

  const raw = newToken(), now = new Date(), id = randomUUID();
  const rotated = await prisma.$transaction(async tx => {
    const updated = await tx.authSessions.updateMany({
      where: { id: old.id, consumedAt: null, revokedAt: null, expiresAt: { gt: now }, familyExpiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (!updated.count) {
      await tx.authSessions.updateMany({ where: { familyId: old.familyId, revokedAt: null }, data: { revokedAt: now } });
      return false;
    }
    await tx.authSessions.create({ data: { id, userId: old.userId, familyId: old.familyId, refreshTokenHash: digest(raw), createdAt: now, expiresAt: old.familyExpiresAt, familyExpiresAt: old.familyExpiresAt } });
    return true;
  });
  if (!rotated) return null;
  return { accessToken: jwt.sign({ type: 'access', sid: id }, requireSecret(), { subject: user.id, expiresIn: 900, algorithm: 'HS256' }), tokenType: 'Bearer', expiresIn: 900, refreshToken: raw, user: present(user) };
}

export async function revokeSession(refreshToken: string) {
  const session = await prisma.authSessions.findUnique({ where: { refreshTokenHash: digest(refreshToken) } });
  if (!session) return false;
  await prisma.authSessions.updateMany({ where: { familyId: session.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
  return true;
}
