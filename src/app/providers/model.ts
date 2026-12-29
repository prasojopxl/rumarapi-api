import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { conflict, found, invalid, newest, page, paging, slug, type Context, type DB } from '../../lib/api-router';
import { statistics } from '../reviews/statistics';

export async function getProvider({ db, params }: Context) {
  const p = found(await db.providerProfiles.findFirst({ where: { slug: params.providerSlug, verificationStatus: 'verified', userIdRelation: { status: 'active' } }, include: providerInclude }));
  return { ...providerView(p), statistics: await statistics(db, { providerId: p.id }) };
}

export const providerInclude = { providerSkills_ProviderSkills_ProviderId: { orderBy: { categoryId: 'asc' } } } satisfies Prisma.ProviderProfilesInclude;

export type Provider = Prisma.ProviderProfilesGetPayload<{ include: typeof providerInclude }>;

export const providerView = (p: Provider) => ({
  id: p.id, slug: p.slug, displayName: p.displayName, providerType: p.providerType, bio: p.bio,
  verificationStatus: p.verificationStatus, experienceStartedAt: p.experienceStartedAt?.toISOString().slice(0, 10) ?? null,
  categoryIds: p.providerSkills_ProviderSkills_ProviderId.map(s => s.categoryId),
});

export async function skills(db: DB, ids: string[]) {
  if (await db.serviceCategories.count({ where: { id: { in: ids } } }) !== ids.length) throw invalid('categoryIds', 'Kategori tidak ditemukan.');
}

export async function createProvider(db: DB, userId: string, fullName: string, body: Context['body']) {
  await skills(db, body.categoryIds);
  const displayName = body.displayName ?? fullName;
  return db.providerProfiles.create({ data: {
    id: randomUUID(), userId, displayName, slug: slug(displayName), providerType: body.providerType ?? 'individual',
    bio: body.bio, experienceStartedAt: experience(body.experienceStartedAt), verificationStatus: 'pending', createdAt: new Date(), updatedAt: new Date(),
    providerSkills_ProviderSkills_ProviderId: { createMany: { data: body.categoryIds.map((categoryId: string) => ({ categoryId })) } },
  }, include: providerInclude });
}

export async function ownProvider({ db, user }: Context, writable = false) {
  const p = found(await db.providerProfiles.findUnique({ where: { userId: user.id }, include: providerInclude }));
  if (writable && p.verificationStatus === 'suspended') throw conflict();
  return p;
}

function experience(value?: string | null) {
  if (value && value > new Date().toISOString().slice(0, 10)) throw invalid('experienceStartedAt', 'Tanggal pengalaman tidak boleh di masa depan.');
  return value ? new Date(value) : value;
}

export async function enrollProvider({ db, user, body }: Context) {
  if (!user.phone) throw invalid('phone', 'Isi nomor telepon di profil sebelum mendaftar.');
  if (await db.providerProfiles.findUnique({ where: { userId: user.id } })) throw conflict('PROFILE_EXISTS');
  const role = found(await db.roles.findUnique({ where: { name: 'provider' } }));
  await db.userRoles.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, create: { userId: user.id, roleId: role.id }, update: {} });
  return providerView(await createProvider(db, user.id, user.fullName, body));
}

export async function getOwnProvider(ctx: Context) {
  return providerView(await ownProvider(ctx));
}

export async function updateProvider(ctx: Context) {
  const p = await ownProvider(ctx, true), { displayName, bio, experienceStartedAt } = ctx.body;
  return providerView(await ctx.db.providerProfiles.update({ where: { id: p.id }, data: { displayName, bio, experienceStartedAt: experience(experienceStartedAt), updatedAt: new Date() }, include: providerInclude }));
}

export async function setSkills(ctx: Context) {
  const p = await ownProvider(ctx, true), { db, body: { categoryIds } } = ctx;
  await skills(db, categoryIds);
  if (await db.serviceListings.findFirst({ where: { providerId: p.id, status: { not: 'archived' }, serviceIdRelation: { categoryId: { notIn: categoryIds } } } })) throw conflict('SKILL_IN_USE');
  await db.providerSkills.deleteMany({ where: { providerId: p.id } });
  await db.providerSkills.createMany({ data: categoryIds.map((categoryId: string) => ({ providerId: p.id, categoryId })) });
  return providerView(await ownProvider(ctx));
}

export async function listProviders({ db, query }: Context) {
  const where = { verificationStatus: query.verificationStatus };
  const rows = await db.providerProfiles.findMany({ where, orderBy: [...newest], include: providerInclude, ...paging(query) });
  return page(query, rows.map(providerView), await db.providerProfiles.count({ where }));
}

export async function verifyProvider({ db, params, user, body }: Context) {
  const p = found(await db.providerProfiles.findUnique({ where: { id: params.providerId } }));
  const { verificationStatus, reason } = body;
  const transitions: Record<string, string[]> = { pending: ['verified', 'rejected'], verified: ['suspended'], rejected: ['verified'], suspended: ['verified'] };
  if (!transitions[p.verificationStatus]?.includes(verificationStatus)) throw conflict();
  if (verificationStatus !== 'verified' && !reason) throw invalid('reason', 'Alasan wajib diisi.');
  const now = new Date();
  if (verificationStatus === 'suspended') await db.serviceListings.updateMany({ where: { providerId: p.id, status: 'published' }, data: { status: 'paused', updatedAt: now } });
  await db.auditLogs.create({ data: { id: randomUUID(), actorUserId: user.id, entityType: 'provider', entityId: p.id, action: 'verification_status_changed', reason, metadata: { from: p.verificationStatus, to: verificationStatus }, createdAt: now } });
  return providerView(await db.providerProfiles.update({ where: { id: p.id }, data: { verificationStatus, updatedAt: now }, include: providerInclude }));
}
