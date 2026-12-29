import { endpoint } from '../../lib/api-router';

export const schema = {
  listPayments: endpoint('get', '/payments/bookings/{bookingId}'),
  getPayment: endpoint('get', '/payments/{paymentId}'),
  createPayment: endpoint('post', '/payments/bookings/{bookingId}'),
  applyPaymentEvent: endpoint('post', '/payments/webhook'),
};
