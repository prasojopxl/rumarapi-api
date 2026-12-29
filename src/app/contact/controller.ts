import { type Context, result } from '../../lib/api-router';
import * as model from './model';

export async function getTopics() {
  return result(await model.getTopics());
}

export async function createMessage(context: Context) {
  return result(await model.createMessage(context));
}

export function listContactMessages(context: Context) {
  return model.listContactMessages(context);
}

export async function updateContactMessage(context: Context) {
  return result(await model.updateContactMessage(context));
}
