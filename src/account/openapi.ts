const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const body = (name: string) => ({ required: true, content: { 'application/json': { schema: ref(name) } } });
const operation = (summary: string, schema?: string, secured = false) => ({ summary, ...(schema ? { requestBody: body(schema) } : {}), ...(secured ? { security: [{ bearerAuth: [] }] } : {}), responses: { '200': { description: 'Berhasil' }, '201': { description: 'Akun dibuat' }, '202': { description: 'Permintaan diterima' }, '400': { description: 'JSON tidak valid' }, '401': { description: 'Sesi tidak valid' }, '403': { description: 'Akses ditolak' }, '409': { description: 'Konflik' }, '422': { description: 'Validasi gagal' }, '429': { description: 'Terlalu banyak permintaan' }, '503': { description: 'Email tidak tersedia' } } });
const str = (extra: object = {}) => ({ type: 'string', ...extra });
const object = (properties: object, required: string[] = []) => ({ type: 'object', additionalProperties: false, properties, required });
const profile = { fullName: str({ minLength: 2, maxLength: 150 }), phone: { type: 'string', nullable: true, pattern: '^\\+[1-9][0-9]{8,14}$' } };
export const accountOpenApi = {
  openapi: '3.0.3', info: { title: 'RumaRapi Account API', version: '1.0.0', description: 'API akun pelanggan dan administrasi pengguna. Operasi forgot password dan CRUD admin merupakan perluasan kontrak awal.' }, servers: [{ url: '/api/v1' }],
  paths: {
    '/auth/register/customer': { post: operation('Daftar pelanggan', 'Register') },
    '/auth/verify-email': { post: operation('Verifikasi email', 'Token') },
    '/auth/resend-verification': { post: operation('Kirim ulang verifikasi', 'Email') },
    '/auth/login': { post: operation('Login', 'Login') },
    '/auth/refresh': { post: operation('Rotasi refresh token', 'Refresh') },
    '/auth/logout': { post: operation('Akhiri sesi', 'Refresh') },
    '/auth/forgot-password': { post: operation('Kirim tautan reset', 'Email') },
    '/auth/reset-password': { post: operation('Reset password', 'ResetPassword') },
    '/users/me': { get: operation('Profil sendiri', undefined, true), patch: operation('Ubah profil sendiri', 'Profile', true) },
    '/users': { get: operation('Daftar pengguna untuk admin', undefined, true) },
    '/users/{id}': { parameters: [{ in: 'path', name: 'id', required: true, schema: str({ format: 'uuid' }) }], get: operation('Detail pengguna untuk admin', undefined, true), patch: operation('Ubah pengguna untuk admin', 'Profile', true), delete: operation('Nonaktifkan pengguna untuk admin', undefined, true) },
  },
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } }, schemas: {
    Register: object({ ...profile, phone: str({ pattern: '^\\+[1-9][0-9]{8,14}$' }), email: str({ format: 'email', maxLength: 255 }), password: str({ minLength: 10, maxLength: 128 }) }, ['fullName', 'email', 'password']),
    Email: object({ email: str({ format: 'email' }) }, ['email']), Token: object({ token: str() }, ['token']), Login: object({ email: str({ format: 'email' }), password: str() }, ['email', 'password']), Refresh: object({ refreshToken: str() }, ['refreshToken']), ResetPassword: object({ token: str(), password: str({ minLength: 15, maxLength: 128 }) }, ['token', 'password']), Profile: { ...object(profile), minProperties: 1 },
  } },
};
