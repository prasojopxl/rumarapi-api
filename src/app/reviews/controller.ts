import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function listReviews(context: Context) {
  return model.listReviews(context);
}

export async function createReview(context: Context) {
  return result(await model.createReview(context));
}
