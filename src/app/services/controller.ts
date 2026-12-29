import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function listServices(context: Context) {
  return model.listServices(context);
}

export async function createService(context: Context) {
  return result(await model.saveService(context, 'post'));
}

export async function updateService(context: Context) {
  return result(await model.saveService(context, 'patch'));
}

export async function getService(context: Context) {
  return result(await model.getService(context));
}

export async function deleteService(context: Context) {
  await model.deleteService(context);
  return result(null);
}
