import type { Request,Response } from 'express';
import { ok, problem, requestId } from '../../lib/http';
import { list, present, remove, save } from './model';
import { mediaIdSchema, paginationSchema } from './schema';

type File = Express.Multer.File;

export async function uploadFile(req: Request, res: Response) {
  if (!req.file) return problem(res, 422, 'VALIDATION_ERROR', 'Field file wajib diisi.');
  const rows = await save([req.file], res.locals.user.id);
  return rows ? ok(res, present(rows[0]), 201) : problem(res, 422, 'VALIDATION_ERROR', 'Hanya gambar JPEG, PNG, GIF, atau WebP yang valid diizinkan.');
}

export async function uploadBatch(req: Request, res: Response) {
  const files = req.files as File[] | undefined;
  if (!files?.length) return problem(res, 422, 'VALIDATION_ERROR', 'Field files wajib diisi.');
  const rows = await save(files, res.locals.user.id);
  return rows ? ok(res, rows.map(present), 201) : problem(res, 422, 'VALIDATION_ERROR', 'Hanya gambar JPEG, PNG, GIF, atau WebP yang valid diizinkan.');
}

export async function listMedia(req: Request, res: Response) {
  const p = paginationSchema.validate(req.query); if (p.error) return problem(res, 422, 'VALIDATION_ERROR', p.error.message);
  const { page, pageSize } = p.value;
  const [rows, total] = await list(res.locals.user.id, page, pageSize);
  return res.json({ data: rows.map(present), meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }, requestId: requestId(res) });
}

export async function deleteMedia(req: Request, res: Response) {
  if (mediaIdSchema.validate(req.params.mediaId).error) return problem(res, 404, 'NOT_FOUND', 'Media tidak ditemukan.');
  const deleted = await remove(String(req.params.mediaId), res.locals.user.id);
  if (!deleted) return problem(res, 404, 'NOT_FOUND', 'Media tidak ditemukan.');
  return ok(res, { message: 'Media dihapus.' });
}
