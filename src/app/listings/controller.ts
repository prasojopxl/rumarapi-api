import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function searchListings(context: Context) {
  return model.searchListings(context);
}

export async function getListing(context: Context) {
  return result(await model.getListing(context));
}

export function listOwnListings(context: Context) {
  return model.listOwnListings(context);
}

export async function getOwnListing(context: Context) {
  return result(await model.getOwnListing(context));
}

export async function createListing(context: Context) {
  return result(await model.createListing(context));
}

export async function updateListing(context: Context) {
  return result(await model.updateListing(context));
}

export async function setListingStatus(context: Context) {
  return result(await model.setListingStatus(context));
}
