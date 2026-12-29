import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export async function createInquiry(context: Context) {
  return result(await model.createInquiry(context));
}

export async function resendClaim(context: Context) {
  return result(await model.resendClaim(context));
}

export async function claimInquiry(context: Context) {
  return result(await model.claimInquiry(context));
}

export async function getInquiry(context: Context) {
  return result(await model.getInquiry(context));
}

export function listInquiries(context: Context) {
  return model.listInquiries(context, context.query.view);
}
