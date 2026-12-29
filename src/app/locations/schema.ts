import { endpoint } from '../../lib/api-router';

export const schema = {
  searchLocations: endpoint('get', '/locations'),
  createLocation: endpoint('post', '/locations'),
  updateLocation: endpoint('patch', '/locations/{locationId}'),
  getLocation: endpoint('get', '/locations/{locationId}'),
  deleteLocation: endpoint('delete', '/locations/{locationId}'),
};
