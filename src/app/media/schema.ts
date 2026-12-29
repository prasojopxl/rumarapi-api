import type { NextFunction,Request,Response } from 'express';
import Joi from 'joi';
import multer from 'multer';
import { problem } from '../../lib/http';

export { paginationSchema } from '../users/schema';
export const mediaIdSchema = Joi.string().guid().required();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 10, fields: 0, parts: 10 } });

export function imageType(b: Buffer): { mime: string; ext: string } | undefined {
  if (b.length >= 3 && b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return { mime: 'image/jpeg', ext: 'jpg' };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { mime: 'image/png', ext: 'png' };
  if (b.length >= 6 && ['GIF87a', 'GIF89a'].includes(b.toString('ascii', 0, 6))) return { mime: 'image/gif', ext: 'gif' };
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
}

export function parse(single: boolean) {
  const handler = single ? upload.single('file') : upload.array('files', 10);
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.is('multipart/form-data')) return problem(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Gunakan multipart/form-data.');
    handler(req, res, err => {
      if (err instanceof multer.MulterError) return problem(res, err.code === 'LIMIT_FILE_SIZE' ? 413 : 422, 'VALIDATION_ERROR', 'Unggahan melebihi batas atau field tidak valid.');
      if (err) return problem(res, 400, 'INVALID_MULTIPART', 'Data multipart tidak valid.');
      next();
    });
  };
}
