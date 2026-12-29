import { endpoint } from '../../lib/api-router';

export const schema = {
  listConversations: endpoint('get', '/conversations'),
  listMessages: endpoint('get', '/conversations/{conversationId}/messages'),
  sendMessage: endpoint('post', '/conversations/{conversationId}/messages'),
};
