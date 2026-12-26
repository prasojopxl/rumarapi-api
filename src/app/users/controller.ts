import type { Request, Response } from 'express';
import { ok, problem, requestId, validate } from '../../lib/http';
import { getUser as findUser, present, listUsers, updateUser as saveUser, disableUser, type PublicUser } from './model';
import { updateUserSchema, paginationSchema, userIdSchema } from './schema';

export function getMe(_req: Request, res: Response) { return ok(res, present(res.locals.user)); }
async function updateProfile(req: Request, res: Response, user: PublicUser) {
  const value = validate(req, res, updateUserSchema); if (!value) return;
  if (value.phone === null && present(user).roles.includes('provider')) return problem(res, 409, 'CONFLICT', 'Nomor telepon mitra wajib diisi.');
  return ok(res, present((await saveUser(user.id, value))!));
}
export async function updateMe(req: Request, res: Response) { return updateProfile(req, res, res.locals.user); }
export async function listAllUsers(req: Request, res: Response) {
  const p = paginationSchema.validate(req.query); if (p.error) return problem(res, 422, 'VALIDATION_ERROR', p.error.message);
  const { page, pageSize } = p.value; const { users, total } = await listUsers(page, pageSize);
  return res.json({ data: users.map(present), meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }, requestId: requestId(res) });
}
export async function getUser(req: Request, res: Response) {
  if (!userIdSchema.validate(req.params.id).error) { const user = await findUser(String(req.params.id)); if (user) return ok(res, present(user)); }
  return problem(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
}
export async function updateUser(req: Request, res: Response) {
  if (userIdSchema.validate(req.params.id).error) return problem(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
  // Preserve validation order: invalid bodies are rejected before checking whether the user exists.
  const value = validate(req, res, updateUserSchema); if (!value) return;
  const user = await findUser(String(req.params.id)); if (!user) return problem(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
  if (value.phone === null && present(user).roles.includes('provider')) return problem(res, 409, 'CONFLICT', 'Nomor telepon mitra wajib diisi.');
  return ok(res, present((await saveUser(user.id, value))!));
}
export async function deleteUser(req: Request, res: Response) {
  if (userIdSchema.validate(req.params.id).error) return problem(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
  const user = await findUser(String(req.params.id)); if (!user) return problem(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
  if (user.id === res.locals.user.id) return problem(res, 409, 'CONFLICT', 'Admin tidak dapat menonaktifkan diri sendiri.');
  await disableUser(user.id);
  return ok(res, { message: 'Pengguna dinonaktifkan.' });
}
