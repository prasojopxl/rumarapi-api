import { uuid } from '../../lib/api-router';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { conflict, found, invalid, newest, page, paging, search, slug, type Context, type DB } from '../../lib/api-router';
import { ownProvider, providerInclude, providerView, type Provider } from '../providers/model';
import { statistics } from '../reviews/statistics';

export async function searchListings({ db, query: q }: Context) {
  if (q.minPrice > q.maxPrice) throw invalid('minPrice', 'Harga minimum melebihi maksimum.', 'query');
  const locationIds = q.locationId ? (await db.$queryRaw<Array<{ id: string }>>`
    WITH RECURSIVE coverage(id) AS (
      SELECT id FROM locations WHERE id = ${q.locationId}::uuid
      UNION SELECT l.id FROM locations l JOIN coverage c ON l.parent_id = c.id
    )
    SELECT id FROM coverage
  `).map(row => row.id) : undefined;
  const where: Prisma.ServiceListingsWhereInput = {
    ...publicListings, serviceId: q.serviceId, providerId: q.providerId,
    serviceIdRelation: { categoryId: q.categoryId },
    ...(q.q ? { OR: [{ title: search(q.q) }, { description: search(q.q) }, { serviceIdRelation: { name: search(q.q) } }] } : {}),
    listingAreas_ListingAreas_ListingId: locationIds ? { some: { locationId: { in: locationIds } } } : undefined,
    startingPrice: q.minPrice !== undefined || q.maxPrice !== undefined ? { gte: q.minPrice, lte: q.maxPrice } : undefined,
  };
  const orderBy: Prisma.ServiceListingsOrderByWithRelationInput[] = q.sort === 'price_asc' || q.sort === 'price_desc'
    ? [{ startingPrice: { sort: q.sort === 'price_asc' ? 'asc' : 'desc', nulls: 'last' } }, { id: 'asc' }]
    : [{ createdAt: 'desc' }, { id: 'asc' }];
  const aggregate = q.minRating !== undefined || ['popular', 'rating'].includes(q.sort);
  const rows = await db.serviceListings.findMany({ where, include: listingInclude, orderBy, ...(aggregate ? {} : paging(q)) });
  const cards = await Promise.all(rows.map(async row => {
    const stats = await statistics(db, { id: row.id }, false);
    return { card: listingCard(row, stats.rating), stats };
  }));
  if (!aggregate) return page(q, cards.map(x => x.card), await db.serviceListings.count({ where }));
  const filtered = cards.filter(x => q.minRating === undefined || (x.stats.rating.average !== null && x.stats.rating.average >= q.minRating));
  if (q.sort === 'popular' || q.sort === 'rating') filtered.sort((a, b) =>
    (q.sort === 'popular' ? b.stats.completedJobs - a.stats.completedJobs : (b.stats.rating.average ?? -1) - (a.stats.rating.average ?? -1))
    || a.card.id.localeCompare(b.card.id));
  const { skip, take } = paging(q);
  return page(q, filtered.slice(skip, skip + take).map(x => x.card), filtered.length);
}

export async function getListing({ db, params }: Context) {
  const value = params.listingId;
  const reference = uuid.test(value) ? { OR: [{ id: value }, { slug: value }] } : { slug: value };
  const row = found(await db.serviceListings.findFirst({ where: { ...publicListings, ...reference }, include: listingInclude }));
  return await listingDetail(db, row);
}

export const publicListings: Prisma.ServiceListingsWhereInput = { status: 'published', providerIdRelation: { verificationStatus: 'verified', userIdRelation: { status: 'active' } } };

export const listingInclude = {
  serviceIdRelation: { include: { categoryIdRelation: true } },
  providerIdRelation: { include: providerInclude },
  listingImages_ListingImages_ListingId: { orderBy: { sortOrder: 'asc' } },
  listingInclusions_ListingInclusions_ListingId: { orderBy: { sortOrder: 'asc' } },
  listingAreas_ListingAreas_ListingId: { include: { locationIdRelation: true }, orderBy: { locationId: 'asc' } },
} satisfies Prisma.ServiceListingsInclude;

type Listing = Prisma.ServiceListingsGetPayload<{ include: typeof listingInclude }>;

export function listingCard(row: Listing, rating: { average: number | null; total: number }) {
  const { categoryIdRelation: category, ...service } = row.serviceIdRelation;
  const { id, slug, displayName, verificationStatus } = row.providerIdRelation;
  return { id: row.id, slug: row.slug, title: row.title, category, service,
    pricing: { type: row.pricingType, amount: row.startingPrice === null ? null : Number(row.startingPrice), currency: 'IDR' },
    locations: row.listingAreas_ListingAreas_ListingId.map(a => a.locationIdRelation),
    rating, thumbnailUrl: row.listingImages_ListingImages_ListingId[0]?.imageUrl ?? null, status: row.status,
    provider: { id, slug, displayName, verificationStatus } };
}

export async function listingDetail(db: DB, row: Listing) {
  const listing = await statistics(db, { id: row.id }, false);
  const provider = await statistics(db, { providerId: row.providerId });
  return { ...listingCard(row, listing.rating), description: row.description,
    provider: { ...providerView(row.providerIdRelation), statistics: provider },
    images: row.listingImages_ListingImages_ListingId.map(({ id, imageUrl, sortOrder }) => ({ id, imageUrl, sortOrder })),
    inclusions: row.listingInclusions_ListingInclusions_ListingId.map(i => i.description) };
}

async function ownedListing(ctx: Context, p: Provider) {
  return found(await ctx.db.serviceListings.findFirst({ where: { id: ctx.params.listingId, providerId: p.id }, include: listingInclude }));
}

async function listingInput(ctx: Context, provider: Provider, serviceId: string) {
  const { db, body, user } = ctx;
  const service = await db.services.findUnique({ where: { id: serviceId } });
  if (!service || !providerView(provider).categoryIds.includes(service.categoryId)) throw invalid('serviceId', 'Layanan tidak ditemukan atau di luar keahlian mitra.');
  if (body.locationIds && await db.locations.count({ where: { id: { in: body.locationIds } } }) !== body.locationIds.length) throw invalid('locationIds', 'Lokasi tidak ditemukan.');
  if (body.imageUrls) {
    const keys = body.imageUrls.map((url: string) => url.slice(url.lastIndexOf('/') + 1));
    if (await db.media.count({ where: { userId: user.id, storageKey: { in: keys } } }) !== keys.length) throw invalid('imageUrls', 'Gunakan URL media milik sendiri.');
  }
  return {
    title: body.title, description: body.description,
    ...(body.pricing ? { pricingType: body.pricing.type, startingPrice: body.pricing.amount ?? null } : {}),
    updatedAt: new Date(),
  };
}

function listingRelations(body: Context['body'], replace = false) {
  const update = replace ? { deleteMany: {} } : {};
  return {
    listingAreas_ListingAreas_ListingId: body.locationIds && { ...update, createMany: { data: body.locationIds.map((locationId: string) => ({ locationId })) } },
    listingImages_ListingImages_ListingId: body.imageUrls && { ...update, createMany: { data: body.imageUrls.map((imageUrl: string, sortOrder: number) => ({ id: randomUUID(), imageUrl, sortOrder })) } },
    listingInclusions_ListingInclusions_ListingId: body.inclusions && { ...update, createMany: { data: body.inclusions.map((description: string, sortOrder: number) => ({ id: randomUUID(), description, sortOrder })) } },
  };
}

export async function listOwnListings(ctx: Context) {
  const p = await ownProvider(ctx), { db, query } = ctx;
  const where = { providerId: p.id, status: query.status };
  const rows = await db.serviceListings.findMany({ where, include: listingInclude, orderBy: [...newest], ...paging(query) });
  return page(query, await Promise.all(rows.map(async r => listingCard(r, (await statistics(db, { id: r.id }, false)).rating))), await db.serviceListings.count({ where }));
}

export async function getOwnListing(ctx: Context) {
  return await listingDetail(ctx.db, await ownedListing(ctx, await ownProvider(ctx)));
}

export async function createListing(ctx: Context) {
  const p = await ownProvider(ctx, true), { db, body } = ctx;
  const input = await listingInput(ctx, p, body.serviceId);
  const row = await db.serviceListings.create({ data: { ...input, pricingType: input.pricingType!, id: randomUUID(), providerId: p.id, serviceId: body.serviceId, slug: slug(body.title), status: 'draft', createdAt: new Date(), ...listingRelations(body) }, include: listingInclude });
  return await listingDetail(db, row);
}

export async function updateListing(ctx: Context) {
  const p = await ownProvider(ctx, true), old = await ownedListing(ctx, p);
  if (!['draft', 'paused'].includes(old.status)) throw conflict();
  const data = await listingInput(ctx, p, old.serviceId);
  return await listingDetail(ctx.db, await ctx.db.serviceListings.update({ where: { id: old.id }, data: { ...data, ...listingRelations(ctx.body, true) }, include: listingInclude }));
}

export async function setListingStatus(ctx: Context) {
  const p = await ownProvider(ctx, true), old = await ownedListing(ctx, p), { db, body: { status } } = ctx;
  if (status === 'paused' ? old.status !== 'published' : !['draft', 'paused'].includes(old.status)) throw conflict();
  if (status === 'published') {
    if (p.verificationStatus !== 'verified') throw conflict();
    await listingInput({ ...ctx, body: { locationIds: old.listingAreas_ListingAreas_ListingId.map(x => x.locationId), imageUrls: old.listingImages_ListingImages_ListingId.map(x => x.imageUrl) } }, p, old.serviceId);
  }
  if (status === 'archived') {
    const inquiryIdRelation = { listingId: old.id };
    if (await db.quotations.findFirst({ where: { inquiryIdRelation, status: 'sent', validUntil: { gt: new Date() } } })
      || await db.bookings.findFirst({ where: { quotationIdRelation: { inquiryIdRelation }, status: { notIn: ['completed', 'cancelled'] } } })) throw conflict();
  }
  return await listingDetail(db, await db.serviceListings.update({ where: { id: old.id }, data: { status, updatedAt: new Date() }, include: listingInclude }));
}
