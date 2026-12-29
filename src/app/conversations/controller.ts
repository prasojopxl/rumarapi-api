import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export function listConversations(context: Context) {
  return model.listConversations(context);
}

export function listMessages(context: Context) {
  return model.listMessages(context);
}

export async function sendMessage(context: Context) {
  return result(await model.sendMessage(context));
}
