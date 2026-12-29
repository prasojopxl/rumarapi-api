import { randomUUID } from 'node:crypto';
import { alphabetical, conflict, found, invalid, page, paging, search, slug, uuid, type Context } from '../../lib/api-router';

export async function listCategories({ db, query: q }: Context) {
  if (q.parentId && q.rootsOnly) throw invalid('rootsOnly', 'Jangan gabungkan rootsOnly dan parentId.', 'query');
  const where = { name: search(q.q), parentId: q.rootsOnly ? null : q.parentId };
  return page(q, await db.serviceCategories.findMany({ where, orderBy: [...alphabetical], ...paging(q) }), await db.serviceCategories.count({ where }));
}

export async function getCategory({ db, params }: Context) {
  const value = params.categoryId;
  const where = uuid.test(value) ? { OR: [{ id: value }, { slug: value }] } : { slug: value };
  return found(await db.serviceCategories.findFirst({ where }));
}

export async function checkHierarchy(id: string, parentId: string | null, get: (id: string) => Promise<{ parentId: string | null } | null>) {
  const seen = new Set([id]);
  for (let parent = parentId; parent;) {
    if (seen.has(parent)) throw invalid('parentId', 'Induk membentuk siklus.');
    seen.add(parent);
    const row = await get(parent);
    if (!row) throw invalid('parentId', 'Induk tidak ditemukan.');
    parent = row.parentId;
  }
}

export async function saveCategory({ db, params, body }: Context, method: 'post' | 'patch') {
  const existing = method === 'patch' ? found(await db.serviceCategories.findUnique({ where: { id: params.categoryId } })) : null;
  const id = existing?.id ?? randomUUID(), name = body.name ?? existing?.name, parentId = body.parentId === undefined ? existing?.parentId ?? null : body.parentId;
  await checkHierarchy(id, parentId, id => db.serviceCategories.findUnique({ where: { id } }));
  if (await db.serviceCategories.findFirst({ where: { id: { not: id }, parentId, name: { equals: name, mode: 'insensitive' } } })) throw conflict('UNIQUE_CONFLICT');
  return existing ? await db.serviceCategories.update({ where: { id }, data: { name, parentId } }) : await db.serviceCategories.create({ data: { id, name, parentId, slug: slug(name) } });
}

export async function deleteCategory({ db, params }: Context) {
  await db.serviceCategories.delete({ where: { id: params.categoryId } });
}
