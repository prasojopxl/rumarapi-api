import { randomUUID } from 'node:crypto';
import { conflict, found, page, paging, type Context } from '../../lib/api-router';
import { ownBooking } from '../bookings/model';
import { publicListings } from '../listings/model';

export async function listReviews({ db, params, query: q }: Context) {
  const listing = found(await db.serviceListings.findFirst({ where: { ...publicListings, slug: params.listingSlug }, select: { id: true } }));
  const where = { rating: q.rating, bookingIdRelation: { quotationIdRelation: { inquiryIdRelation: { listingId: listing.id } } } };
  const rows = await db.reviews.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...paging(q), include: { bookingIdRelation: { include: { customerIdRelation: { select: { fullName: true } } } } } });
  return page(q, rows.map(({ id, rating, comment, createdAt, bookingIdRelation }) => {
    const [first, ...rest] = bookingIdRelation.customerIdRelation.fullName.trim().split(/\s+/);
    return { id, rating, comment, createdAt, authorLabel: rest.length ? first + ' ' + rest[rest.length - 1][0] + '.' : first + '***' };
  }), await db.reviews.count({ where }));
}

export async function createReview(ctx: Context) {
  const b = await ownBooking(ctx, 'customer'), { db, body } = ctx;
  if (b.status !== 'completed') throw conflict();
  if (await db.reviews.findUnique({ where: { bookingId: b.id } })) throw conflict('REVIEW_EXISTS');
  return await db.reviews.create({ data: { id: randomUUID(), bookingId: b.id, rating: body.rating, comment: body.comment, createdAt: new Date() } });
}
