import { endpoint } from '../../lib/api-router';

export const schema = {
  listQuotes: endpoint('get', '/quotations'),
  createQuote: endpoint('post', '/quotations'),
  withdrawQuote: endpoint('post', '/quotations/{quotationId}/withdraw'),
  rejectQuote: endpoint('post', '/quotations/{quotationId}/reject'),
  getQuote: endpoint('get', '/quotations/{quotationId}'),
};
