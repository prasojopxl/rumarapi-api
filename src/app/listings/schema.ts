import { endpoint } from '../../lib/api-router';

export const schema = {
  searchListings: endpoint('get', '/listings'),
  listOwnListings: endpoint('get', '/listings/mine'),
  getOwnListing: endpoint('get', '/listings/mine/{listingId}'),
  createListing: endpoint('post', '/listings'),
  updateListing: endpoint('patch', '/listings/{listingId}'),
  setListingStatus: endpoint('patch', '/listings/{listingId}/status'),
  getListing: endpoint('get', '/listings/{listingId}'),
};
