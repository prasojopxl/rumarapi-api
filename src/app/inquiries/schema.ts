import { endpoint } from '../../lib/api-router';

export const schema = {
  listInquiries: endpoint('get', '/inquiries'),
  createInquiry: endpoint('post', '/inquiries'),
  resendClaim: endpoint('post', '/inquiries/{inquiryId}/resend-claim'),
  claimInquiry: endpoint('post', '/inquiries/{inquiryId}/claim'),
  getInquiry: endpoint('get', '/inquiries/{inquiryId}'),
};
