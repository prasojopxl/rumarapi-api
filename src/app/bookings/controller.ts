import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export async function acceptQuote(context: Context) {
  return result(await model.acceptQuote(context));
}

export async function getBooking(context: Context) {
  return result(await model.getBooking(context));
}

export async function cancelBooking(context: Context) {
  return result(await model.transitionBooking(context, 'customer', 'pending_payment', 'cancelled'));
}

export async function departBooking(context: Context) {
  return result(await model.transitionBooking(context, 'provider', 'confirmed', 'on_the_way'));
}

export async function startBooking(context: Context) {
  return result(await model.transitionBooking(context, 'provider', 'on_the_way', 'in_progress'));
}

export async function completeBooking(context: Context) {
  return result(await model.transitionBooking(context, 'provider', 'in_progress', 'awaiting_confirmation'));
}

export async function confirmBooking(context: Context) {
  return result(await model.transitionBooking(context, 'customer', 'awaiting_confirmation', 'completed'));
}

export function listBookings(context: Context) {
  return model.listBookings(context, context.query.view);
}
