import { randomUUID } from 'node:crypto';
import { alphabetical, conflict, found, invalid, page, paging, search, slug, type Context } from '../../lib/api-router';

export async function listServices({ db, query: q }: Context) {
  const where = { name: search(q.q), categoryId: q.categoryId };
  return page(q, await db.services.findMany({ where, orderBy: [...alphabetical], ...paging(q) }), await db.services.count({ where }));
}

export async function saveService({ db, params, body }: Context, method: 'post' | 'patch') {
  const existing = method === 'patch' ? found(await db.services.findUnique({ where: { id: params.serviceId } })) : null;
  const id = existing?.id ?? randomUUID(), name = body.name, categoryId = existing?.categoryId ?? body.categoryId;
  if (!await db.serviceCategories.findUnique({ where: { id: categoryId } })) throw invalid('categoryId', 'Kategori tidak ditemukan.');
  if (await db.services.findFirst({ where: { id: { not: id }, categoryId, name: { equals: name, mode: 'insensitive' } } })) throw conflict('UNIQUE_CONFLICT');
  return existing ? await db.services.update({ where: { id }, data: { name } }) : await db.services.create({ data: { id, categoryId, name, slug: slug(name) } });
}

export async function getService({ db, params }: Context) {
  return found(await db.services.findUnique({ where: { id: params.serviceId } }));
}

export async function deleteService({ db, params }: Context) {
  await db.services.delete({ where: { id: params.serviceId } });
}
