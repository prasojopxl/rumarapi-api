import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function searchLocations(context: Context) {
  return model.searchLocations(context);
}

export async function createLocation(context: Context) {
  return result(await model.saveLocation(context, 'post'));
}

export async function updateLocation(context: Context) {
  return result(await model.saveLocation(context, 'patch'));
}

export async function getLocation(context: Context) {
  return result(await model.getLocation(context));
}

export async function deleteLocation(context: Context) {
  await model.deleteLocation(context);
  return result(null);
}
