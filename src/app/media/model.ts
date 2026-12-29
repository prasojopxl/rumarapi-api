import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { prisma } from '../../lib/prisma';
import { imageType } from './schema';

type File = Express.Multer.File;

export const mediaDirectory = path.resolve(process.env.MEDIA_UPLOAD_DIR || 'uploads/media');

export const present = (m: { id: string; originalName: string; mimeType: string; size: number; storageKey: string; createdAt: Date }) => ({ id: m.id, originalName: m.originalName, mimeType: m.mimeType, size: m.size, url: `/uploads/media/${m.storageKey}`, createdAt: m.createdAt });

export async function save(files: File[], userId: string) {
  const prepared = files.map(f => ({ file: f, type: imageType(f.buffer) }));
  if (prepared.some(x => !x.type || x.file.mimetype !== x.type.mime)) return null;
  await fs.mkdir(mediaDirectory, { recursive: true });
  const written: string[] = [];
  try {
    const rows = [];
    for (const { file, type } of prepared) {
      const id = randomUUID(), storageKey = `${id}.${type!.ext}`;
      await fs.writeFile(path.join(mediaDirectory, storageKey), file.buffer, { flag: 'wx' });
      written.push(storageKey);
      rows.push({ id, userId, storageKey, originalName: path.basename(file.originalname.replace(/\\/g, '/')).slice(0, 255), mimeType: type!.mime, size: file.size });
    }
    return await prisma.$transaction(rows.map(data => prisma.media.create({ data })));
  } catch (e) {
    await Promise.allSettled(written.map(key => fs.unlink(path.join(mediaDirectory, key))));
    throw e;
  }
}

export function list(userId: string, page: number, pageSize: number) {
  const where = { userId };
  return prisma.$transaction([
    prisma.media.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.media.count({ where }),
  ]);
}

export async function remove(id: string, userId: string) {
  const row = await prisma.media.findFirst({ where: { id, userId } });
  if (!row) return false;
  try {
    await fs.unlink(path.join(mediaDirectory, row.storageKey));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  await prisma.media.deleteMany({ where: { id, userId } });
  return true;
}
