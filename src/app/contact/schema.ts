import { endpoint } from '../../lib/api-router';

export const schema = {
  getTopics: endpoint('get', '/contact/topics'),
  createMessage: endpoint('post', '/contact/messages'),
  listContactMessages: endpoint('get', '/contact/messages'),
  updateContactMessage: endpoint('patch', '/contact/messages/{contactId}'),
};
