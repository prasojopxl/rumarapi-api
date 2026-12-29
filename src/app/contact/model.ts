import { randomUUID } from 'node:crypto';
import { conflict, found, newest, page, paging, type Context } from '../../lib/api-router';

const topics = [
  { code: 'general', label: 'Pertanyaan umum' }, { code: 'provider', label: 'Kemitraan' },
  { code: 'booking', label: 'Pesanan' }, { code: 'payment', label: 'Pembayaran' },
  { code: 'complaint', label: 'Keluhan' }, { code: 'other', label: 'Lainnya' },
];

const select = { id: true, senderName: true, senderEmail: true, topic: true, message: true, status: true, createdAt: true } as const;

export function getTopics() {
  return { topics };
}

export async function createMessage({ db, body }: Context) {
  const { senderName, senderEmail, topic, message } = body, now = new Date();
  return await db.contactMessages.create({ data: { id: randomUUID(), senderName, senderEmail, topic, message, status: 'new', createdAt: now, updatedAt: now }, select: { id: true, status: true } });
}

export async function listContactMessages({ db, query }: Context) {
  const where = { status: query.status, topic: query.topic };
  return page(query, await db.contactMessages.findMany({ where, select, orderBy: [...newest], ...paging(query) }), await db.contactMessages.count({ where }));
}

export async function updateContactMessage({ db, params, body }: Context) {
  const row = found(await db.contactMessages.findUnique({ where: { id: params.contactId } }));
  const transitions: Record<string, string[]> = { new: ['in_progress', 'spam'], in_progress: ['resolved', 'spam'] };
  if (!transitions[row.status]?.includes(body.status)) throw conflict();
  return await db.contactMessages.update({ where: { id: row.id }, data: { status: body.status, updatedAt: new Date() }, select });
}
