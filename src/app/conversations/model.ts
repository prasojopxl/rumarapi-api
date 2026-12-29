import { randomUUID } from 'node:crypto';
import { conflict, found, page, paging, type Context } from '../../lib/api-router';
import { mailConfigured, sendMail } from '../../lib/mail';
import { inquiryOwner } from '../inquiries/model';

export async function listConversations({ db, user, query }: Context) {
  // Keep sorting and pagination in PostgreSQL, including conversations without replies.
  const { skip, take } = paging(query);
  const where = { inquiryIdRelation: inquiryOwner(user.id) };
  const rows = await db.$queryRaw<Array<{ id: string; inquiryId: string; listingId: string; initialMessage: string; lastMessageAt: Date }>>`
    SELECT c.id, i.id AS "inquiryId", i.listing_id AS "listingId", i.message AS "initialMessage",
      COALESCE(last_message.created_at, i.created_at) AS "lastMessageAt"
    FROM conversations c
    JOIN service_inquiries i ON i.id = c.inquiry_id
    JOIN service_listings l ON l.id = i.listing_id
    JOIN provider_profiles p ON p.id = l.provider_id
    LEFT JOIN LATERAL (SELECT MAX(created_at) AS created_at FROM messages WHERE conversation_id = c.id) last_message ON true
    WHERE i.customer_id = ${user.id}::uuid OR p.user_id = ${user.id}::uuid
    ORDER BY "lastMessageAt" DESC, c.id ASC OFFSET ${skip} LIMIT ${take}
  `;
  return page(query, rows, await db.conversations.count({ where }));
}

async function ownConversation({ db, params, user }: Context) {
  return found(await db.conversations.findFirst({
    where: { id: params.conversationId, inquiryIdRelation: inquiryOwner(user.id) },
    include: { inquiryIdRelation: true },
  }));
}

export async function listMessages(ctx: Context) {
  const c = await ownConversation(ctx), { db, query } = ctx, where = { conversationId: c.id };
  return page(query, await db.messages.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], ...paging(query) }), await db.messages.count({ where }));
}

export async function sendMessage(ctx: Context) {
  const c = await ownConversation(ctx), { db, user, body, afterCommit } = ctx, inquiry = c.inquiryIdRelation;
  if (['closed', 'spam'].includes(inquiry.status)) throw conflict();
  const now = new Date();
  const message = await db.messages.create({ data: { id: randomUUID(), conversationId: c.id, senderId: user.id, content: body.content, createdAt: now } });
  if (inquiry.customerId !== user.id && inquiry.status === 'new') {
    await db.serviceInquiries.update({ where: { id: inquiry.id }, data: { status: 'responded', updatedAt: now } });
    if (!inquiry.customerId && mailConfigured()) afterCommit.push(async () => {
      try { await sendMail(inquiry.senderEmail, 'Balasan baru di RumaRapi', 'Gunakan tautan klaim permintaan untuk membuka balasan.'); }
      catch { console.error('Guest notification delivery failed'); }
    });
  }
  return message;
}
