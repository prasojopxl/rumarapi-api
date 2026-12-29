import type { Request,Response } from 'express';
import { type Context, result } from '../../lib/api-router';
import { ok, problem, validate } from '../../lib/http';
import { mailConfigured } from '../../lib/mail';
import * as model from './model';
import { forgotPasswordSchema, loginSchema, logoutSchema, refreshSchema, registerCustomerSchema, resendVerificationSchema, resetPasswordSchema, verifyEmailSchema } from './schema';

export async function registerProvider(context: Context) {
  return result(await model.registerProvider(context));
}

export async function registerCustomer(req: Request, res: Response) {
  const v = validate(req, res, registerCustomerSchema); if (!v) return;
  if (!mailConfigured()) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Pengiriman email belum dikonfigurasi.');
  const existing = await model.findAccount(v.email);
  if (existing) return problem(res, 409, 'IDENTITY_IN_USE', 'Email sudah digunakan.');
  let id: string;
  try {
    id = await model.createCustomer(v);
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return problem(res, 409, 'IDENTITY_IN_USE', 'Email sudah digunakan.');
    throw error;
  }
  try { await model.issueToken(id, v.email, 'verify_email'); } catch { return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Akun dibuat, tetapi email belum terkirim. Gunakan kirim ulang verifikasi.'); }
  return ok(res, { userId: id, status: 'pending', emailVerificationRequired: true }, 201);
}

export async function resendVerification(req: Request, res: Response) {
  const v = validate(req, res, resendVerificationSchema); if (!v) return;
  if (!mailConfigured()) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Pengiriman email belum dikonfigurasi.');
  const u = await model.findAccount(v.email, 'pending');
  if (u) { try { await model.issueToken(u.id, u.email, 'verify_email'); } catch { console.error('Verification email delivery failed'); } }
  return ok(res, { message: 'Jika akun memenuhi syarat, email akan dikirim.' }, 202);
}

export async function verifyEmail(req: Request, res: Response) {
  const v = validate(req, res, verifyEmailSchema); if (!v) return;
  const done = await model.activateAccount(v.token);
  if (!done) return problem(res, 422, 'INVALID_TOKEN', 'Token tidak valid atau kedaluwarsa.');
  return ok(res, { message: 'Email berhasil diverifikasi.' });
}

export async function forgotPassword(req: Request, res: Response) {
  const v = validate(req, res, forgotPasswordSchema); if (!v) return;
  if (!mailConfigured()) return problem(res, 503, 'DEPENDENCY_UNAVAILABLE', 'Pengiriman email belum dikonfigurasi.');
  const u = await model.findAccount(v.email, 'active');
  if (u) { try { await model.issueToken(u.id, u.email, 'reset_password'); } catch { console.error('Password reset email delivery failed'); } }
  return ok(res, { message: 'Jika akun memenuhi syarat, email akan dikirim.' }, 202);
}

export async function resetPassword(req: Request, res: Response) {
  const v = validate(req, res, resetPasswordSchema); if (!v) return;
  const done = await model.changePassword(v.token, v.password);
  if (!done) return problem(res, 422, 'INVALID_TOKEN', 'Token tidak valid atau kedaluwarsa.');
  return ok(res, { message: 'Kata sandi berhasil diperbarui.' });
}

export async function login(req: Request, res: Response) {
  const v = validate(req, res, loginSchema); if (!v) return;
  const user = await model.findAccount(v.email);
  if (!user || !(await model.checkPassword(v.password, user.passwordHash))) return problem(res, 401, 'UNAUTHENTICATED', 'Email atau kata sandi tidak valid.');
  if (user.status !== 'active') return problem(res, 403, 'FORBIDDEN', 'Akun belum aktif.');
  return ok(res, await model.sessionResult(user.id));
}

export async function refresh(req: Request, res: Response) {
  const v = validate(req, res, refreshSchema); if (!v) return;
  const session = await model.renewSession(v.refreshToken);
  if (!session) return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  return ok(res, session);
}

export async function logout(req: Request, res: Response) {
  const v = validate(req, res, logoutSchema); if (!v) return;
  if (!await model.revokeSession(v.refreshToken)) return problem(res, 401, 'UNAUTHENTICATED', 'Sesi tidak valid.');
  return ok(res, { message: 'Sesi diakhiri.' });
}
