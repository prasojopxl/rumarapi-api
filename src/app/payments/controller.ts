import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function listPayments(context: Context) {
  return model.listPayments(context);
}

export async function getPayment(context: Context) {
  return result(await model.getPayment(context));
}

export async function createPayment(context: Context) {
  return result(await model.createPayment(context));
}

export async function applyPaymentEvent(context: Context) {
  return result(await model.applyPaymentEvent(context));
}
