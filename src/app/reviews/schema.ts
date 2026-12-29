import { endpoint } from '../../lib/api-router';

export const schema = {
  listReviews: endpoint('get', '/reviews/listings/{listingSlug}'),
  createReview: endpoint('post', '/reviews/bookings/{bookingId}'),
};
