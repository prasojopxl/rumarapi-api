import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { conflict, found, invalid, newest, page, paging, type Context } from '../../lib/api-router';
import { inquiryOwner } from '../inquiries/model';

const quoteInclude = { quotationItems_QuotationItems_QuotationId: { orderBy: { sortOrder: 'asc' } } } satisfies Prisma.QuotationsInclude;

type Quote = Prisma.QuotationsGetPayload<{ include: typeof quoteInclude }>;

const maxAmount = 1_000_000_000_000;

function lineTotal(quantity: string | Prisma.Decimal, unitPrice: bigint | number) {
  return new Prisma.Decimal(quantity).mul(unitPrice.toString()).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
}

function quoteView(q: Quote, now = new Date()) {
  return { id: q.id, inquiryId: q.inquiryId, validUntil: q.validUntil,
    status: q.status === 'sent' && q.validUntil <= now ? 'expired' : q.status,
    totalAmount: Number(q.totalAmount), currency: 'IDR',
    items: q.quotationItems_QuotationItems_QuotationId.map(i => ({ id: i.id, itemName: i.itemName, quantity: i.quantity.toString(), unitPrice: Number(i.unitPrice), lineTotal: lineTotal(i.quantity, i.unitPrice).toNumber() })) };
}

export async function ownQuote({ db, params, user }: Context, role?: 'customer' | 'provider') {
  return found(await db.quotations.findFirst({ where: { id: params.quotationId, inquiryIdRelation: inquiryOwner(user.id, role) }, include: quoteInclude }));
}

export function usableQuote(q: Quote) {
  if (q.status === 'superseded') throw conflict('QUOTE_SUPERSEDED');
  if (q.status !== 'sent') throw conflict();
  if (q.validUntil <= new Date()) throw conflict('QUOTE_EXPIRED');
}

export async function createQuote({ db, body, user }: Context) {
  const inquiry = found(await db.serviceInquiries.findFirst({
    where: { ...inquiryOwner(user.id, 'provider'), id: body.inquiryId },
    include: { listingIdRelation: { include: { providerIdRelation: true } } },
  }));
  if (inquiry.status === 'converted') throw conflict('INQUIRY_CONVERTED');
  if (!['new', 'responded'].includes(inquiry.status) || inquiry.listingIdRelation.providerIdRelation.verificationStatus !== 'verified') throw conflict();
  const now = new Date(), validUntil = new Date(body.validUntil);
  if (validUntil <= now || validUntil.getTime() - now.getTime() > 30 * 86_400_000) throw invalid('validUntil', 'Batas berlaku harus dalam 30 hari ke depan.');
  let total = new Prisma.Decimal(0);
  const items = body.items.map((item: { quantity: string; unitPrice: number; itemName: string }, sortOrder: number) => {
    const amount = lineTotal(item.quantity, item.unitPrice);
    if (amount.lessThan(1) || amount.greaterThan(maxAmount)) throw invalid(`items.${sortOrder}`, 'Total baris di luar batas.');
    total = total.plus(amount);
    return { ...item, id: randomUUID(), sortOrder };
  });
  if (total.greaterThan(maxAmount)) throw invalid('items', 'Total penawaran di luar batas.');
  const inquiryId = inquiry.id;
  if (await db.quotations.findFirst({ where: { inquiryId, status: 'accepted' } })) throw conflict('INQUIRY_CONVERTED');
  await db.quotations.updateMany({ where: { inquiryId, status: 'sent', validUntil: { lte: now } }, data: { status: 'expired', updatedAt: now } });
  await db.quotations.updateMany({ where: { inquiryId, status: 'sent', validUntil: { gt: now } }, data: { status: 'superseded', updatedAt: now } });
  await db.serviceInquiries.update({ where: { id: inquiryId }, data: { status: 'responded', updatedAt: now } });
  return quoteView(await db.quotations.create({ data: {
    id: randomUUID(), inquiryId, status: 'sent', validUntil, totalAmount: total.toNumber(), createdAt: now, updatedAt: now,
    quotationItems_QuotationItems_QuotationId: { createMany: { data: items } },
  }, include: quoteInclude }));
}

export async function listQuotes({ db, query, user }: Context, role?: 'provider' | 'customer') {
  const now = new Date();
  const status = query.status;
  const filter = status === 'expired' ? { OR: [{ status: 'expired' }, { status: 'sent', validUntil: { lte: now } }] }
    : status === 'sent' ? { status, validUntil: { gt: now } } : { status };
  const where = { inquiryId: query.inquiryId, inquiryIdRelation: inquiryOwner(user.id, role), ...filter };
  const rows = await db.quotations.findMany({ where, include: quoteInclude, orderBy: [...newest], ...paging(query) });
  return page(query, rows.map(q => quoteView(q, now)), await db.quotations.count({ where }));
}

export async function resolveQuote(ctx: Context, role: 'provider' | 'customer') {
  const q = await ownQuote(ctx, role);
  usableQuote(q);
  return quoteView(await ctx.db.quotations.update({ where: { id: q.id }, data: { status: role === 'provider' ? 'withdrawn' : 'rejected', updatedAt: new Date() }, include: quoteInclude }));
}

export async function getQuote(ctx: Context) {
  return quoteView(await ownQuote(ctx));
}
