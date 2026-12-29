import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export async function createQuote(context: Context) {
  return result(await model.createQuote(context));
}

export async function withdrawQuote(context: Context) {
  return result(await model.resolveQuote(context, 'provider'));
}

export async function rejectQuote(context: Context) {
  return result(await model.resolveQuote(context, 'customer'));
}

export async function getQuote(context: Context) {
  return result(await model.getQuote(context));
}

export function listQuotes(context: Context) {
  return model.listQuotes(context, context.query.view);
}
