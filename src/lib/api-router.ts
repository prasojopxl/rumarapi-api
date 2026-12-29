import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Router, Request } from 'express';
import { rateLimit } from 'express-rate-limit';
import Ajv from 'ajv/dist/2020';
import type { Prisma } from '@prisma/client';
import { authenticate } from '../app/middleware/auth';
import { present, type PublicUser } from '../app/users/model';
import { prisma } from './prisma';
import { problem, requestId } from './http';
import contract from '../openapi/contract.json';

export type DB = Prisma.TransactionClient;
type Input = Record<string, any>;
export type Context = {
  db: DB; user: PublicUser; body: Input; query: Input; params: Record<string, string>;
  key?: string; afterCommit: (() => Promise<void>)[];
};
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export class ApiError extends Error {
  constructor(public status: number, public code: string, detail: string, public extra: object = {}) { super(detail); }
}
export const invalid = (field: string, message: string, location = 'body') => new ApiError(422, 'VALIDATION_ERROR', message, { errors: [{ location, field, code: 'INVALID_VALUE', message }] });
export const missing = () => new ApiError(404, 'NOT_FOUND', 'Data tidak ditemukan.');
export const conflict = (reason = 'INVALID_STATE') => new ApiError(409, 'CONFLICT', 'Aksi tidak dapat dilakukan pada kondisi saat ini.', { reason });
export const unavailable = () => new ApiError(503, 'DEPENDENCY_UNAVAILABLE', 'Layanan pendukung belum tersedia.');
export function found<T>(value: T | null): T { if (value === null) throw missing(); return value; }
export function slug(name: string) {
  const base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 140).replace(/-$/, '');
  return (base || 'item') + '-' + randomUUID().slice(0, 12);
}
export const search = (q?: string) => q ? { contains: q, mode: 'insensitive' as const } : undefined;
export const newest = [{ createdAt: 'desc' }, { id: 'asc' }] as const;
export const alphabetical = [{ name: 'asc' }, { id: 'asc' }] as const;
export const paging = (q: Input) => ({ skip: ((q.page ?? 1) - 1) * (q.pageSize ?? 20), take: q.pageSize ?? 20 });
export function page(query: Input, data: unknown[], total: number) {
  const { page = 1, pageSize = 20 } = query;
  return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}
export const result = (data: unknown) => ({ data });

const ajv = new Ajv({ strict: false, allErrors: true, useDefaults: true });
export const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const date = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
ajv.addFormat('uuid', uuid);
ajv.addFormat('password', true);
ajv.addFormat('date', date);
ajv.addFormat('date-time', s => date(s.slice(0, 10)) && /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(s) && !isNaN(Date.parse(s)));
ajv.addFormat('email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
ajv.addFormat('uri', s => URL.canParse(s));
ajv.addSchema({ components: { schemas: contract.components.schemas } }, 'urn:rumarapi:contract');
const deref = (p: any) => p.$ref ? (contract.components.parameters as Input)[p.$ref.split('/').at(-1)] : p;
const normalize = (value: unknown, key = ''): any => {
  if (typeof value === 'string') {
    if (/password|token/i.test(key)) return value;
    const trimmed = value.trim();
    return /email$/i.test(key) || uuid.test(trimmed) ? trimmed.toLowerCase() : trimmed;
  }
  if (Array.isArray(value)) return value.map(v => normalize(v, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v, k)]));
  return value;
};
function canonical(value: any): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
const limiter = (limit: number, byUser = false) => rateLimit({
  windowMs: 60_000, limit, standardHeaders: true, legacyHeaders: false,
  ...(byUser ? { keyGenerator: (_req: Request, res: any) => res.locals.user.id } : {}),
  handler: (_req, res) => { problem(res, 429, 'RATE_LIMITED', 'Terlalu banyak permintaan.'); },
});
const publicRead = limiter(120), publicWrite = limiter(10), privateRead = limiter(120, true), privateWrite = limiter(60, true);
const adapterLimit = limiter(300);

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
type ContractPath = keyof typeof contract.paths;
type Endpoint = { method: Method; path: ContractPath };
type Controller = (context: Context) => Promise<{ data: unknown; meta?: object }> | { data: unknown; meta?: object };

export const endpoint = (method: Method, path: ContractPath): Endpoint => ({ method, path });

export function mountContractRoutes<K extends string>(
  router: Router,
  schema: Record<K, Endpoint>,
  controllers: Record<NoInfer<K>, Controller>,
) {
  for (const name of Object.keys(schema) as K[]) {
    mountContractRoute(router, schema[name], controllers[name]);
  }
}

function mountContractRoute(router: Router, { method, path }: Endpoint, action: Controller) {
  const pathItem: any = contract.paths[path];
  const operation = pathItem[method];
  if (!operation) throw new Error('Operasi tidak ditemukan di kontrak: ' + method + ' ' + path);
  const parameters = [...(pathItem.parameters || []), ...(operation.parameters || [])].map(deref);
  const bodySchema = operation.requestBody?.content?.['application/json']?.schema;
  const validateBody = bodySchema && ajv.compile(bodySchema.$ref ? { $ref: 'urn:rumarapi:contract' + bodySchema.$ref } : bodySchema);
  const queryParams = parameters.filter(p => p.in === 'query');
  const validateQuery = ajv.compile({
    type: 'object', additionalProperties: false,
    properties: Object.fromEntries(queryParams.map(p => [p.name, p.schema])),
    required: queryParams.filter(p => p.required).map(p => p.name),
  });
  const validatePath = parameters.filter(p => p.in === 'path').map(p => [p.name, ajv.compile(p.schema)] as const);
  const requiresKey = parameters.some(p => p.name.toLowerCase() === 'idempotency-key');
  const status = Number(Object.keys(operation.responses).find(code => code.startsWith('2')));
  const access = operation['x-access'];
  const isPublic = ['public', 'optional', 'adapter'].includes(access);
  router[method](path.replace(/\{(\w+)\}/g, ':$1'), (req, res, next) => {
    if (!isPublic || (access === 'optional' && req.get('authorization') !== undefined)) return authenticate(req, res, next);
    if (access === 'adapter') {
      const expected = process.env.PAYMENT_ADAPTER_KEY;
      if (!expected) return next(unavailable());
      const a = Buffer.from(digest(req.get('X-Adapter-Key') || '')), b = Buffer.from(digest(expected));
      if (!timingSafeEqual(a, b)) return problem(res, 401, 'UNAUTHENTICATED', 'Kredensial adaptor tidak valid.');
    }
    next();
  }, (req, res, next) => {
    const limit = access === 'adapter' ? adapterLimit
      : res.locals.user ? (method === 'get' ? privateRead : privateWrite)
      : method === 'get' ? publicRead : publicWrite;
    return limit(req, res, next);
  }, async (req, res) => {
    const user: PublicUser = res.locals.user;
    const roles = user ? present(user).roles : [];
    if ((['admin', 'customer', 'provider'].includes(access) && !roles.includes(access))
      || (access === 'optional' && user && !roles.includes('customer'))
      || (access === 'party' && !roles.some(r => r === 'customer' || r === 'provider'))) {
      return problem(res, 403, 'FORBIDDEN', 'Peran akun tidak memiliki akses.');
    }
    for (const [name, validate] of validatePath) if (!validate(req.params[name])) throw invalid(name, 'Parameter path tidak valid.', 'path');
    const query: Input = { ...req.query };
    for (const p of queryParams) {
      const val = query[p.name];
      if (typeof val !== 'string') continue;
      query[p.name] = normalize(val, p.name);
      if (p.schema.type === 'integer' && /^\d+$/.test(val) && Number.isSafeInteger(Number(val))) query[p.name] = Number(val);
      if (p.schema.type === 'number' && /^\d+(\.\d+)?$/.test(val)) query[p.name] = Number(val);
      if (p.schema.type === 'boolean' && ['true', 'false'].includes(val)) query[p.name] = val === 'true';
    }
    if (!validateQuery(query)) throw invalid(validateQuery.errors?.[0]?.instancePath.slice(1) || 'query', 'Parameter query tidak valid.', 'query');
    if (access === 'party' && queryParams.some(p => p.name === 'view') && query.view && !roles.includes(query.view)) {
      return problem(res, 403, 'FORBIDDEN', 'Peran akun tidak memiliki akses ke tampilan ini.');
    }
    if (validateBody && !req.is('application/json')) return problem(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Gunakan application/json.');
    if (!validateBody && (req.get('transfer-encoding') || Number(req.get('content-length')) > 0)) return problem(res, 400, 'BAD_REQUEST', 'Endpoint ini tidak menerima body.');
    const body = normalize(req.body);
    if (validateBody && !validateBody(body)) {
      const issue = validateBody.errors?.[0];
      const field = [issue?.instancePath.slice(1).replaceAll('/', '.'), issue?.params.missingProperty || issue?.params.additionalProperty].filter(Boolean).join('.');
      throw invalid(field || 'body', 'Nilai tidak memenuhi skema: ' + (issue?.message || 'body tidak valid'));
    }
    const key = req.get('Idempotency-Key');
    if (requiresKey && (!key || !uuid.test(key))) throw invalid('Idempotency-Key', 'Gunakan UUID sebagai Idempotency-Key.', 'header');
    const afterCommit: Context['afterCommit'] = [];
    const run = async (db: DB) => {
      const context = { db, user, body, query, params: req.params as Context['params'], key, afterCommit };
      const envelope = (value: Awaited<ReturnType<typeof action>>) => ({ ...value, requestId: requestId(res) });
      if (!requiresKey || !key) return envelope(await action(context));
      const scope = { userId: user.id, method: method.toUpperCase(), requestPath: req.path, key: key.toLowerCase() };
      const requestHash = digest(canonical(body ?? null));
      const now = new Date();
      const previous = await db.idempotencyKeys.findUnique({ where: { userId_method_requestPath_key: scope } });
      if (previous && previous.expiresAt > now) {
        if (previous.requestHash !== requestHash) throw conflict('IDEMPOTENCY_MISMATCH');
        if (previous.state !== 'completed') throw conflict('REQUEST_IN_PROGRESS');
        return previous.responseBody as ReturnType<typeof envelope>;
      }
      if (previous) await db.idempotencyKeys.delete({ where: { id: previous.id } });
      // The reservation and action commit together. A concurrent retry cannot execute the action twice.
      const reservation = await db.idempotencyKeys.create({ data: { ...scope, id: randomUUID(), requestHash, state: 'processing', createdAt: now, expiresAt: new Date(now.getTime() + 86_400_000) } });
      const response = envelope(await action(context));
      await db.idempotencyKeys.update({ where: { id: reservation.id }, data: { state: 'completed', responseStatus: status, responseBody: JSON.parse(JSON.stringify(response)) } });
      return response;
    };
    let response;
    try {
      response = method === 'get' ? await run(prisma) : await prisma.$transaction(run, { isolationLevel: 'Serializable', timeout: 15_000 });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'P2034') throw conflict('REQUEST_IN_PROGRESS');
      if (code === 'P2002') throw conflict(requiresKey ? 'REQUEST_IN_PROGRESS' : 'UNIQUE_CONFLICT');
      if (code === 'P2003' && method === 'delete') throw conflict();
      if (code === 'P2025') throw missing();
      throw err;
    }
    for (const hook of afterCommit) await hook();
    res.setHeader('X-Request-Id', response.requestId);
    if (status === 204) return res.status(status).end();
    return res.status(status).json(response);
  });
}
