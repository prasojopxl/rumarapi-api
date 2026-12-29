import type { Prisma } from '@prisma/client';
import type { DB } from '../../lib/api-router';

export async function statistics(db: DB, listing: Prisma.ServiceListingsWhereInput, responseTime = true) {
  const inquiry = { listingIdRelation: listing };
  const booking = { quotationIdRelation: { inquiryIdRelation: inquiry } };
  const completedJobs = await db.bookings.count({ where: { ...booking, status: 'completed' } });
  const reviews = await db.reviews.aggregate({ where: { bookingIdRelation: booking }, _avg: { rating: true }, _count: true });
  const inquiries = responseTime ? await db.serviceInquiries.findMany({
    where: inquiry,
    select: {
      createdAt: true,
      listingIdRelation: { select: { providerIdRelation: { select: { userId: true } } } },
      conversations_Conversations_InquiryId: {
        select: { messages_Messages_ConversationId: { orderBy: { createdAt: 'asc' }, select: { senderId: true, createdAt: true } } },
      },
    },
  }) : [];
  const seconds = inquiries.flatMap(i => {
    const first = i.conversations_Conversations_InquiryId?.messages_Messages_ConversationId.find(m => m.senderId === i.listingIdRelation.providerIdRelation.userId);
    return first ? [(first.createdAt.getTime() - i.createdAt.getTime()) / 1000] : [];
  });
  return { completedJobs, averageResponseSeconds: seconds.length ? Math.round(seconds.reduce((a, b) => a + b, 0) / seconds.length) : null, rating: { average: reviews._avg.rating === null ? null : Math.round(reviews._avg.rating * 10) / 10, total: reviews._count } };
}
