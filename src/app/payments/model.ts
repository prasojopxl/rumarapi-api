import { type Payments } from '@prisma/client';
import { createHash } from 'node:crypto';
import { conflict, digest, found, newest, page, paging, unavailable, type Context } from '../../lib/api-router';
import { ownBooking } from '../bookings/model';

function paymentView(p: Payments) {
  return { id: p.id, bookingId: p.bookingId, amount: Number(p.amount), currency: 'IDR', status: p.status,
    checkoutUrl: p.status === 'pending' ? p.checkoutUrl : null, expiresAt: p.status === 'pending' ? p.expiresAt : null };
}

export async function listPayments(ctx: Context) {
  const b = await ownBooking(ctx, 'customer'), { db, query } = ctx, where = { bookingId: b.id };
  const rows = await db.payments.findMany({ where, orderBy: [...newest], ...paging(query) });
  return page(query, rows.map(paymentView), await db.payments.count({ where }));
}

export async function getPayment({ db, user, params }: Context) {
  return paymentView(found(await db.payments.findFirst({ where: { id: params.paymentId, bookingIdRelation: { customerId: user.id } } })));
}

export async function createPayment(ctx: Context) {
  const b = await ownBooking(ctx, 'customer'), { db } = ctx;
  if (await db.payments.findFirst({ where: { bookingId: b.id, status: 'paid' } })) throw conflict('ALREADY_PAID');
  if (await db.payments.findFirst({ where: { bookingId: b.id, status: 'pending' } })) throw conflict('PAYMENT_PENDING');
  if (b.status !== 'pending_payment' || b.scheduledStartAt <= new Date()) throw conflict();
  const endpoint = process.env.PAYMENT_CHECKOUT_URL, credential = process.env.PAYMENT_ADAPTER_KEY;
  if (!endpoint || !credential || !URL.canParse(endpoint) || new URL(endpoint).protocol !== 'https:') throw unavailable();

  // Serialise payment attempts for this booking before calling the external adaptor.
  await db.$queryRaw`SELECT id FROM bookings WHERE id = ${b.id}::uuid FOR UPDATE`;
  await db.bookings.update({ where: { id: b.id }, data: { updatedAt: new Date() } });
  const attempt = await db.payments.count({ where: { bookingId: b.id } });
  const stableKey = b.id + ':' + attempt;
  const hex = createHash('sha256').update(stableKey).digest('hex');
  const id = hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16) + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
  let checkout: { gatewayReference?: unknown; checkoutUrl?: unknown; expiresAt?: unknown };
  try {
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(7_000),
      headers: { 'Content-Type': 'application/json', 'X-Adapter-Key': credential, 'Idempotency-Key': id },
      body: JSON.stringify({ paymentId: id, bookingId: b.id, amount: Number(b.totalAmount), currency: 'IDR' }),
    });
    if (!response.ok) throw unavailable();
    checkout = await response.json();
  } catch { throw unavailable(); }
  if (!checkout || typeof checkout.gatewayReference !== 'string' || !checkout.gatewayReference.trim()
    || checkout.gatewayReference.length > 100 || typeof checkout.checkoutUrl !== 'string'
    || !URL.canParse(checkout.checkoutUrl) || new URL(checkout.checkoutUrl).protocol !== 'https:'
    || typeof checkout.expiresAt !== 'string' || !Number.isFinite(Date.parse(checkout.expiresAt))
    || new Date(checkout.expiresAt) <= new Date()) throw unavailable();
  return paymentView(await db.payments.create({ data: { id, bookingId: b.id, status: 'pending',
    amount: b.totalAmount, gatewayReference: checkout.gatewayReference, checkoutUrl: checkout.checkoutUrl,
    expiresAt: new Date(checkout.expiresAt), createdAt: new Date(), updatedAt: new Date() } }));
}

export async function applyPaymentEvent({ db, body }: Context) {
  const { eventId, paymentId, gatewayReference, amount, status } = body;
  const occurredAt = new Date(body.occurredAt);
  const payloadHash = digest(JSON.stringify([paymentId, gatewayReference, amount, body.currency, status, occurredAt.toISOString()]));
  const previous = await db.paymentEvents.findUnique({ where: { eventId } });
  if (previous) {
    if (previous.payloadHash !== payloadHash) throw conflict('PAYMENT_MISMATCH');
    return { received: true, duplicate: true };
  }
  const p = found(await db.payments.findUnique({ where: { id: paymentId }, include: { bookingIdRelation: true } }));
  if (p.gatewayReference !== gatewayReference || p.amount !== BigInt(amount) || p.bookingIdRelation.totalAmount !== p.amount) throw conflict('PAYMENT_MISMATCH');
  if (p.status !== 'pending' && p.status !== status) throw conflict('PAYMENT_MISMATCH');
  const now = new Date();
  if (p.status === 'pending') {
    if (p.bookingIdRelation.status !== 'pending_payment') throw conflict();
    await db.payments.update({ where: { id: p.id }, data: { status, updatedAt: now } });
    if (status === 'paid') await db.bookings.update({ where: { id: p.bookingId }, data: { status: 'confirmed', updatedAt: now } });
  }
  await db.paymentEvents.create({ data: { eventId, paymentId, payload: body, payloadHash,
    state: 'processed', occurredAt, receivedAt: now, processedAt: now } });
  return { received: true, duplicate: false };
}
