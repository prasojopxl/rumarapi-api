import { Prisma } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { conflict, digest, found, invalid, newest, page, paging, unavailable, type Context, type DB } from '../../lib/api-router';
import { appLink, mailConfigured, sendMail } from '../../lib/mail';
import { publicListings } from '../listings/model';

export function inquiryOwner(userId: string, role?: 'customer' | 'provider'): Prisma.ServiceInquiriesWhereInput {
  const provider = { listingIdRelation: { providerIdRelation: { userId } } };
  if (role === 'provider') return provider;
  if (role === 'customer') return { customerId: userId };
  return { OR: [{ customerId: userId }, provider] };
}

const inquiryInclude = {
  conversations_Conversations_InquiryId: { select: { id: true } },
} satisfies Prisma.ServiceInquiriesInclude;

type Inquiry = Prisma.ServiceInquiriesGetPayload<{ include: typeof inquiryInclude }>;

function inquiryView(i: Inquiry) {
  return { id: i.id, listingId: i.listingId, senderName: i.senderName, message: i.message,
    customerId: i.customerId, conversationId: i.conversations_Conversations_InquiryId?.id ?? null, status: i.status, createdAt: i.createdAt };
}

async function issueClaim(db: DB, inquiryId: string, email: string, hooks: Context['afterCommit']) {
  const now = new Date(), raw = randomBytes(32).toString('base64url');
  await db.actionTokens.updateMany({ where: { inquiryId, purpose: 'claim_inquiry', consumedAt: null, revokedAt: null }, data: { revokedAt: now } });
  await db.actionTokens.create({ data: { id: randomUUID(), purpose: 'claim_inquiry', inquiryId, email, tokenHash: digest(raw), createdAt: now, expiresAt: new Date(now.getTime() + 86_400_000) } });
  hooks.push(async () => {
    try {
      const url = appLink('claim-inquiry');
      url.searchParams.set('inquiryId', inquiryId); url.searchParams.set('token', raw);
      await sendMail(email, 'Hubungkan permintaan RumaRapi', 'Buka tautan berikut dalam 24 jam: ' + url);
    } catch { console.error('Inquiry claim email delivery failed'); }
  });
}

export async function createInquiry({ db, body, user, afterCommit }: Context) {
  const listing = found(await db.serviceListings.findFirst({ where: { ...publicListings, id: body.listingId }, include: { providerIdRelation: true } }));
  if (user?.id === listing.providerIdRelation.userId) throw invalid('listingId', 'Tidak dapat mengirim permintaan ke listing sendiri.');
  if (user && user.email !== body.senderEmail) throw invalid('senderEmail', 'Alamat email harus sesuai akun.');
  if (!user && !mailConfigured()) throw unavailable();
  const now = new Date(), id = randomUUID();
  await db.serviceInquiries.create({ data: {
    id, listingId: listing.id, customerId: user?.id, senderName: body.senderName, senderEmail: body.senderEmail,
    senderPhone: body.senderPhone, message: body.message, status: 'new', createdAt: now, updatedAt: now,
    conversations_Conversations_InquiryId: { create: { id: randomUUID() } },
  } });
  if (!user) await issueClaim(db, id, body.senderEmail, afterCommit);
  return { id, status: 'new', claimRequired: !user };
}

export async function resendClaim({ db, params, body, afterCommit }: Context) {
  const inquiry = await db.serviceInquiries.findFirst({ where: { id: params.inquiryId, customerId: null, senderEmail: body.senderEmail } });
  if (inquiry && mailConfigured()) await issueClaim(db, inquiry.id, inquiry.senderEmail, afterCommit);
  return { message: 'Jika cocok, tautan baru akan dikirim.' };
}

export async function claimInquiry({ db, params, body, user }: Context) {
  const now = new Date();
  const inquiry = await db.serviceInquiries.findFirst({ where: { id: params.inquiryId, senderEmail: user.email }, include: inquiryInclude });
  const verified = await db.users.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
  if (!inquiry || !verified?.emailVerifiedAt) throw invalid('claimToken', 'Token klaim tidak valid.');
  if (inquiry.customerId) throw conflict('ALREADY_CLAIMED');
  const claim = await db.actionTokens.updateMany({ where: {
    inquiryId: inquiry.id, email: user.email, purpose: 'claim_inquiry', tokenHash: digest(body.claimToken),
    expiresAt: { gt: now }, revokedAt: null, consumedAt: null,
  }, data: { consumedAt: now } });
  if (claim.count !== 1) throw invalid('claimToken', 'Token klaim tidak valid.');
  return inquiryView(await db.serviceInquiries.update({ where: { id: inquiry.id }, data: { customerId: user.id, updatedAt: now }, include: inquiryInclude }));
}

export async function listInquiries({ db, user, query }: Context, role?: 'customer' | 'provider') {
  const where = { ...inquiryOwner(user.id, role), status: query.status };
  const rows = await db.serviceInquiries.findMany({ where, include: inquiryInclude, orderBy: [...newest], ...paging(query) });
  return page(query, rows.map(inquiryView), await db.serviceInquiries.count({ where }));
}

export async function getInquiry({ db, params, user }: Context) {
  return inquiryView(found(await db.serviceInquiries.findFirst({ where: { ...inquiryOwner(user.id), id: params.inquiryId }, include: inquiryInclude })));
}
