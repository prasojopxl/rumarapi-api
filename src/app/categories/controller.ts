import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function listCategories(context: Context) {
  return model.listCategories(context);
}

export async function getCategory(context: Context) {
  return result(await model.getCategory(context));
}

export async function createCategory(context: Context) {
  return result(await model.saveCategory(context, 'post'));
}

export async function updateCategory(context: Context) {
  return result(await model.saveCategory(context, 'patch'));
}

export async function deleteCategory(context: Context) {
  await model.deleteCategory(context);
  return result(null);
}
