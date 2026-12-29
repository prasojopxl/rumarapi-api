import type { Request, Response } from 'express';
import Joi from 'joi';
export const requestId = (res: Response) => res.locals.requestId as string;
export function problem(res: Response, status: number, code: string, detail: string, extra: object = {}) { return res.status(status).type('application/problem+json').json({ type: 'about:blank', title: code, status, code, detail, ...extra, requestId: requestId(res) }); }
export function validate(req: Request, res: Response, schema: Joi.ObjectSchema): any | undefined {
  const result = schema.validate(req.body, { abortEarly: false, stripUnknown: false });
  if (result.error) { problem(res, 422, 'VALIDATION_ERROR', result.error.details.map(x => x.message).join('; ')); return; }
  return result.value;
}
export const ok = (res: Response, data: unknown, status = 200) => res.status(status).json({ data, requestId: requestId(res) });
