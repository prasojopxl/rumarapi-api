import { endpoint } from '../../lib/api-router';

export const schema = {
  enrollProvider: endpoint('post', '/providers'),
  getOwnProvider: endpoint('get', '/providers/me'),
  updateProvider: endpoint('patch', '/providers/me'),
  setSkills: endpoint('put', '/providers/me/skills'),
  listProviders: endpoint('get', '/providers'),
  verifyProvider: endpoint('patch', '/providers/{providerId}/verification'),
  getProvider: endpoint('get', '/providers/{providerSlug}'),
};
