import { endpoint } from '../../lib/api-router';

export const schema = {
  listBookings: endpoint('get', '/bookings'),
  acceptQuote: endpoint('post', '/quotations/{quotationId}/accept'),
  getBooking: endpoint('get', '/bookings/{bookingId}'),
  cancelBooking: endpoint('post', '/bookings/{bookingId}/cancel'),
  departBooking: endpoint('post', '/bookings/{bookingId}/depart'),
  startBooking: endpoint('post', '/bookings/{bookingId}/start'),
  completeBooking: endpoint('post', '/bookings/{bookingId}/complete'),
  confirmBooking: endpoint('post', '/bookings/{bookingId}/confirm'),
};
