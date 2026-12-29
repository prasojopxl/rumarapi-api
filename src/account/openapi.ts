import contract from '../openapi/contract.json';
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const body = (name: string) => ({ required: true, content: { 'application/json': { schema: ref(name) } } });
const operation = (summary: string, schema?: string, secured = false, tag = 'Auth') => ({ tags: [tag], summary, ...(schema ? { requestBody: body(schema) } : {}), ...(secured ? { security: [{ bearerAuth: [] }], description: summary.includes('admin') ? '**Akses:** Admin.' : '**Akses:** Pengguna aktif.' } : {}), responses: { '200': { description: 'Berhasil' }, '201': { description: 'Akun dibuat' }, '202': { description: 'Permintaan diterima' }, '400': { description: 'JSON tidak valid' }, '401': { description: 'Sesi tidak valid' }, '403': { description: 'Akses ditolak' }, '409': { description: 'Konflik' }, '422': { description: 'Validasi gagal' }, '429': { description: 'Terlalu banyak permintaan' }, '503': { description: 'Email tidak tersedia' } } });
const str = (extra: object = {}) => ({ type: 'string', ...extra });
const object = (properties: object, required: string[] = []) => ({ type: 'object', additionalProperties: false, properties, required });
const profile = { fullName: str({ minLength: 2, maxLength: 150 }), phone: { type: 'string', nullable: true, pattern: '^\\+[1-9][0-9]{8,14}$' } };
const mediaResponses = { '200': { description: 'Berhasil' }, '201': { description: 'Media diunggah' }, '400': { description: 'Multipart tidak valid' }, '401': { description: 'Sesi tidak valid' }, '404': { description: 'Media tidak ditemukan' }, '413': { description: 'File terlalu besar' }, '415': { description: 'Gunakan multipart/form-data' }, '422': { description: 'Validasi gagal' } };
const mediaUpload = (batch: boolean) => ({ tags: ['Media'], summary: batch ? 'Unggah beberapa gambar' : 'Unggah gambar', description: 'JPEG, PNG, GIF atau WebP; maksimal 5 MiB per file dan 10 file per batch.', security: [{ bearerAuth: [] }], requestBody: { required: true, content: { 'multipart/form-data': { schema: batch ? object({ files: { type: 'array', minItems: 1, maxItems: 10, items: str({ format: 'binary' }) } }, ['files']) : object({ file: str({ format: 'binary' }) }, ['file']) } } }, responses: mediaResponses });
const existingOpenApi = {
  openapi: '3.0.3', info: { title: 'RumaRapi Account API', version: '1.0.0', description: 'API akun pelanggan dan administrasi pengguna. Operasi forgot password dan CRUD admin merupakan perluasan kontrak awal.' }, servers: [{ url: '/api/v1' }],
  tags: [
    { name: 'Auth', description: 'Autentikasi dan pengelolaan sesi.' },
    { name: 'Users', description: 'Profil dan administrasi pengguna.' },
    { name: 'Media', description: 'Unggah dan kelola media pengguna.' },
  ],
  paths: {
    '/auth/register/customer': { post: operation('Daftar pelanggan', 'Register') },
    '/auth/verify-email': { post: operation('Verifikasi email', 'Token') },
    '/auth/resend-verification': { post: operation('Kirim ulang verifikasi', 'Email') },
    '/auth/login': { post: operation('Login', 'Login') },
    '/auth/refresh': { post: operation('Rotasi refresh token', 'Refresh') },
    '/auth/logout': { post: operation('Akhiri sesi', 'Refresh') },
    '/auth/forgot-password': { post: operation('Kirim tautan reset', 'Email') },
    '/auth/reset-password': { post: operation('Reset password', 'ResetPassword') },
    '/media/upload': { post: mediaUpload(false) },
    '/media/upload/batch': { post: mediaUpload(true) },
    '/media': { get: { tags: ['Media'], summary: 'Daftar media milik pengguna', security: [{ bearerAuth: [] }], parameters: [{ in: 'query', name: 'page', schema: { type: 'integer', minimum: 1, default: 1 } }, { in: 'query', name: 'pageSize', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } }], responses: mediaResponses } },
    '/media/{mediaId}': { delete: { tags: ['Media'], summary: 'Hapus media milik pengguna', security: [{ bearerAuth: [] }], parameters: [{ in: 'path', name: 'mediaId', required: true, schema: str({ format: 'uuid' }) }], responses: mediaResponses } },
    '/users/me': { get: operation('Profil sendiri', undefined, true, 'Users'), patch: operation('Ubah profil sendiri', 'Profile', true, 'Users') },
    '/users': { get: operation('Daftar pengguna untuk admin', undefined, true, 'Users') },
    '/users/{id}': { parameters: [{ in: 'path', name: 'id', required: true, schema: str({ format: 'uuid' }) }], get: operation('Detail pengguna untuk admin', undefined, true, 'Users'), patch: operation('Ubah pengguna untuk admin', 'Profile', true, 'Users'), delete: operation('Nonaktifkan pengguna untuk admin', undefined, true, 'Users') },
  },
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }, schemas: {
    Register: object({ ...profile, phone: str({ pattern: '^\\+[1-9][0-9]{8,14}$' }), email: str({ format: 'email', maxLength: 255 }), password: str({ minLength: 10, maxLength: 128 }) }, ['fullName', 'email', 'password']),
    Email: object({ email: str({ format: 'email' }) }, ['email']), Token: object({ token: str() }, ['token']), Login: object({ email: str({ format: 'email' }), password: str() }, ['email', 'password']), Refresh: object({ refreshToken: str() }, ['refreshToken']), ResetPassword: object({ token: str(), password: str({ minLength: 15, maxLength: 128 }) }, ['token', 'password']), Profile: { ...object(profile), minProperties: 1 },
  } },
};

const accessLabels: Record<string, string> = {
  public: 'Publik', optional: 'Publik atau pelanggan yang login', user: 'Pengguna aktif',
  refresh: 'Pemegang refresh token', party: 'Pelanggan atau mitra terkait',
  customer: 'Pelanggan', provider: 'Mitra', admin: 'Admin', adapter: 'Adaptor pembayaran',
};

const contractPaths = Object.fromEntries(Object.entries(contract.paths).map(([path, item]) => [
  path,
  Object.fromEntries(Object.entries(item).map(([method, operation]) => {
    const op = operation as { description?: string; 'x-access': string };
    const access = accessLabels[op['x-access']];
    return [method, {
      ...operation,
      description: [access ? `**Akses:** ${access}.` : undefined, op.description?.replace(/^Akses [^.]+\.\s*/, '')].filter(Boolean).join('\n\n'),
    }];
  })),
]));

const paths = { ...contractPaths };
for (const [path, item] of Object.entries(existingOpenApi.paths)) {
  const merged = { ...item } as Record<string, any>;
  for (const [method, current] of Object.entries(merged)) {
    const fromContract = contractPaths[path]?.[method] as Record<string, unknown> | undefined;
    if (fromContract && current.responses) {
      merged[method] = { ...current, ...fromContract, requestBody: current.requestBody,
        responses: { ...current.responses, ...(fromContract.responses as object) } };
    }
  }
  paths[path] = merged;
}
export const accountOpenApi = {
  ...contract,
  tags: contract.tags.map(tag => existingOpenApi.tags.find(existing => existing.name === tag.name) ?? tag),
  paths,
  components: {
    ...contract.components,
    schemas: { ...contract.components.schemas, ...existingOpenApi.components.schemas },
  },
};
