import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { conflict, found, invalid, newest, page, paging, type Context } from '../../lib/api-router';
import { inquiryOwner } from '../inquiries/model';
import { ownQuote, usableQuote } from '../quotations/model';

export const bookingInclude = {
  quotationIdRelation: { include: { inquiryIdRelation: { include: { listingIdRelation: { include: { providerIdRelation: true } } } } } },
} satisfies Prisma.BookingsInclude;

type Booking = Prisma.BookingsGetPayload<{ include: typeof bookingInclude }>;

function bookingView(b: Booking) {
  const inquiry = b.quotationIdRelation.inquiryIdRelation;
  return { id: b.id, quotationId: b.quotationId, customerId: b.customerId, providerId: inquiry.listingIdRelation.providerId,
    listingId: inquiry.listingId, scheduledStartAt: b.scheduledStartAt, addressSnapshot: b.addressSnapshot,
    totalAmount: Number(b.totalAmount), currency: 'IDR', status: b.status };
}

function bookingOwner(userId: string, role?: 'customer' | 'provider'): Prisma.BookingsWhereInput {
  const provider = { quotationIdRelation: { inquiryIdRelation: inquiryOwner(userId, 'provider') } };
  if (role === 'provider') return provider;
  if (role === 'customer') return { customerId: userId };
  return { OR: [{ customerId: userId }, provider] };
}

export async function ownBooking({ db, user, params }: Context, role?: 'customer' | 'provider') {
  return found(await db.bookings.findFirst({ where: { ...bookingOwner(user.id, role), id: params.bookingId }, include: bookingInclude }));
}

export async function acceptQuote(ctx: Context) {
  const { db, body, user } = ctx, q = await ownQuote(ctx, 'customer');
  usableQuote(q);
  const inquiry = found(await db.serviceInquiries.findUnique({ where: { id: q.inquiryId }, include: { listingIdRelation: { include: { providerIdRelation: { include: { userIdRelation: true } } } } } }));
  const provider = inquiry.listingIdRelation.providerIdRelation;
  if (provider.verificationStatus !== 'verified' || provider.userIdRelation.status !== 'active') throw conflict();
  if (inquiry.status === 'converted' || await db.bookings.findFirst({ where: { quotationIdRelation: { inquiryId: inquiry.id } } })) throw conflict('INQUIRY_CONVERTED');
  if (!['new', 'responded'].includes(inquiry.status)) throw conflict();
  const now = new Date(), scheduledStartAt = new Date(body.scheduledStartAt);
  if (scheduledStartAt <= now) throw invalid('scheduledStartAt', 'Jadwal harus di masa depan.');
  if (!await db.listingAreas.findFirst({ where: { listingId: inquiry.listingId, locationId: body.address.locationId } })) throw invalid('address.locationId', 'Lokasi di luar cakupan listing.');
  await db.quotations.update({ where: { id: q.id }, data: { status: 'accepted', updatedAt: now } });
  await db.serviceInquiries.update({ where: { id: inquiry.id }, data: { status: 'converted', updatedAt: now } });
  return bookingView(await db.bookings.create({ data: {
    id: randomUUID(), quotationId: q.id, customerId: user.id, scheduledStartAt, addressSnapshot: body.address,
    totalAmount: q.totalAmount, status: 'pending_payment', createdAt: now, updatedAt: now,
  }, include: bookingInclude }));
}

export async function getBooking(ctx: Context) {
  return bookingView(await ownBooking(ctx));
}

export async function listBookings({ db, user, query }: Context, role?: 'customer' | 'provider') {
  const from = query.from ? new Date(query.from) : undefined, to = query.to ? new Date(query.to) : undefined;
  if (from && to && from >= to) throw invalid('from', 'from harus sebelum to.', 'query');
  const where = { ...bookingOwner(user.id, role), status: query.status, scheduledStartAt: { gte: from, lt: to } };
  const rows = await db.bookings.findMany({ where, include: bookingInclude, orderBy: [...newest], ...paging(query) });
  return page(query, rows.map(bookingView), await db.bookings.count({ where }));
}

export async function transitionBooking(ctx: Context, role: 'customer' | 'provider', from: 'pending_payment' | 'confirmed' | 'on_the_way' | 'in_progress' | 'awaiting_confirmation', status: 'cancelled' | 'on_the_way' | 'in_progress' | 'awaiting_confirmation' | 'completed') {
  const { db } = ctx, b = await ownBooking(ctx, role);
  if (b.status !== from) throw conflict();
  if (status === 'cancelled' && await db.payments.findFirst({ where: { bookingId: b.id, status: { in: ['pending', 'paid'] } } })) throw conflict();
  if (status === 'on_the_way' && (b.quotationIdRelation.inquiryIdRelation.listingIdRelation.providerIdRelation.verificationStatus !== 'verified'
    || !await db.payments.findFirst({ where: { bookingId: b.id, status: 'paid' } }))) throw conflict();
  const now = new Date();
  if (status === 'completed') await db.serviceInquiries.update({ where: { id: b.quotationIdRelation.inquiryId }, data: { status: 'closed', updatedAt: now } });
  return bookingView(await db.bookings.update({ where: { id: b.id }, data: { status, updatedAt: now }, include: bookingInclude }));
}
