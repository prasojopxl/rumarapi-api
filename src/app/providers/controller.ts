import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export async function getProvider(context: Context) {
  return result(await model.getProvider(context));
}

export async function enrollProvider(context: Context) {
  return result(await model.enrollProvider(context));
}

export async function getOwnProvider(context: Context) {
  return result(await model.getOwnProvider(context));
}

export async function updateProvider(context: Context) {
  return result(await model.updateProvider(context));
}

export async function setSkills(context: Context) {
  return result(await model.setSkills(context));
}

export function listProviders(context: Context) {
  return model.listProviders(context);
}

export async function verifyProvider(context: Context) {
  return result(await model.verifyProvider(context));
}
