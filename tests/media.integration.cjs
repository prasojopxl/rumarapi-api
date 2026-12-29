// Run against an isolated, migrated PostgreSQL database with DATABASE_URL set.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mkdtemp, rm } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const jwt = require('jsonwebtoken');
async function run() {
  process.env.JWT_SECRET = 'media-test-secret';
  process.env.MEDIA_UPLOAD_DIR = await mkdtemp(path.join(os.tmpdir(), 'rumarapi-media-'));
  const { prisma } = require('../build/lib/prisma');
  const app = require('../build/account/app').default;
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const now = new Date(), userId = randomUUID(), otherId = randomUUID();
  async function token(id) {
    await prisma.users.create({ data: { id, fullName: 'Test', email: `${id}@example.test`, passwordHash: 'unused', status: 'active', createdAt: now, updatedAt: now } });
    const sid = randomUUID(), expires = new Date(Date.now() + 3600000);
    await prisma.authSessions.create({ data: { id: sid, userId: id, familyId: randomUUID(), refreshTokenHash: randomUUID().replaceAll('-', '').padEnd(64, '0'), createdAt: now, expiresAt: expires, familyExpiresAt: expires } });
    return jwt.sign({ type: 'access', sid }, process.env.JWT_SECRET, { subject: id });
  }
  try {
    const a = await token(userId), b = await token(otherId);
    const request = (url, options = {}, auth = a) => fetch(base + url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${auth}` } });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXcAAAAASUVORK5CYII=', 'base64');
    const form = () => { const f = new FormData(); f.append('file', new Blob([png], { type: 'image/png' }), 'image.png'); return f; };
    let r = await request('/api/v1/media/upload', { method: 'POST', body: form() }); assert.equal(r.status, 201); const media = (await r.json()).data;
    r = await fetch(base + media.url); assert.equal(r.status, 200); assert.deepEqual(Buffer.from(await r.arrayBuffer()), png);
    r = await request('/api/v1/media'); assert.equal((await r.json()).data.length, 1);
    r = await request(`/api/v1/media/${media.id}`, { method: 'DELETE' }, b); assert.equal(r.status, 404);
    const invalid = new FormData(); invalid.append('file', new Blob(['wrong'], { type: 'image/png' }), 'bad.png');
    r = await request('/api/v1/media/upload', { method: 'POST', body: invalid }); assert.equal(r.status, 422);
    const batch = new FormData(); for (let i = 0; i < 2; i++) batch.append('files', new Blob([png], { type: 'image/png' }), 'image.png');
    r = await request('/api/v1/media/upload/batch', { method: 'POST', body: batch }); assert.equal(r.status, 201); assert.equal((await r.json()).data.length, 2);
    r = await request(`/api/v1/media/${media.id}`, { method: 'DELETE' }); assert.equal(r.status, 200);
    r = await fetch(base + media.url); assert.equal(r.status, 404);
    console.log('Media integration tests passed');
  } finally {
    await prisma.media.deleteMany({ where: { userId: { in: [userId, otherId] } } });
    await prisma.authSessions.deleteMany({ where: { userId: { in: [userId, otherId] } } });
    await prisma.users.deleteMany({ where: { id: { in: [userId, otherId] } } });
    await prisma.$disconnect(); await new Promise(resolve => server.close(resolve)); await rm(process.env.MEDIA_UPLOAD_DIR, { recursive: true, force: true });
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
