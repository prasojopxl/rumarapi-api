import { randomUUID } from 'node:crypto';
import { alphabetical, conflict, found, page, paging, search, type Context } from '../../lib/api-router';
import { checkHierarchy } from '../categories/model';

export async function searchLocations({ db, query: q }: Context) {
  const where = { name: search(q.q), parentId: q.parentId, type: q.type };
  return page(q, await db.locations.findMany({ where, orderBy: [...alphabetical], ...paging(q) }), await db.locations.count({ where }));
}

export async function saveLocation({ db, params, body }: Context, method: 'post' | 'patch') {
  const existing = method === 'patch' ? found(await db.locations.findUnique({ where: { id: params.locationId } })) : null;
  const id = existing?.id ?? randomUUID(), name = body.name ?? existing?.name, type = body.type ?? existing?.type, parentId = body.parentId === undefined ? existing?.parentId ?? null : body.parentId;
  await checkHierarchy(id, parentId, id => db.locations.findUnique({ where: { id } }));
  if (existing && (parentId !== existing.parentId || type !== existing.type)) {
    const descendants = [id];
    for (let i = 0; i < descendants.length; i++) {
      const children = await db.locations.findMany({ where: { parentId: descendants[i] }, select: { id: true } });
      descendants.push(...children.map(row => row.id));
    }
    const active = await db.bookings.findFirst({ where: { status: { notIn: ['completed', 'cancelled'] }, OR: descendants.map(locationId => ({ addressSnapshot: { path: ['locationId'], equals: locationId } })) } });
    if (active) throw conflict();
  }
  if (await db.locations.findFirst({ where: { id: { not: id }, parentId, name: { equals: name, mode: 'insensitive' } } })) throw conflict('UNIQUE_CONFLICT');
  return existing ? await db.locations.update({ where: { id }, data: { name, type, parentId } }) : await db.locations.create({ data: { id, name, type, parentId } });
}

export async function getLocation({ db, params }: Context) {
  return found(await db.locations.findUnique({ where: { id: params.locationId } }));
}

export async function deleteLocation({ db, params }: Context) {
  await db.locations.delete({ where: { id: params.locationId } });
}
