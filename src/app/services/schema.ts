import { endpoint } from '../../lib/api-router';

export const schema = {
  listServices: endpoint('get', '/services'),
  createService: endpoint('post', '/services'),
  updateService: endpoint('patch', '/services/{serviceId}'),
  getService: endpoint('get', '/services/{serviceId}'),
  deleteService: endpoint('delete', '/services/{serviceId}'),
};
