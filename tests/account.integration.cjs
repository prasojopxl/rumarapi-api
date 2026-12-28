// Run against an isolated, migrated PostgreSQL database with DATABASE_URL set.
const assert = require('node:assert/strict');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
process.env.JWT_SECRET = 'integration-only-secret';
process.env.EMAIL_USER = 'test@example.test';
process.env.EMAIL_PASSWORD = 'test-password';
process.env.APP_BASE_URL = 'http://localhost:3000/';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_SECURE = 'false';
let messages = [];
const smtp = net.createServer(socket => {
  let buffer = '', data = false, message = '';
  socket.write('220 localhost SMTP\r\n');
  socket.on('data', chunk => {
    buffer += chunk.toString();
    while (buffer.includes('\r\n')) {
      const pos = buffer.indexOf('\r\n'), line = buffer.slice(0,pos); buffer = buffer.slice(pos+2);
      if (data) { if (line === '.') { data = false; messages.push(message); message = ''; socket.write('250 queued\r\n'); } else message += line + '\n'; continue; }
      if (/^EHLO/i.test(line)) socket.write('250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n');
      else if (/^AUTH PLAIN/i.test(line)) socket.write('235 authenticated\r\n');
      else if (/^MAIL FROM|^RCPT TO/i.test(line)) socket.write('250 OK\r\n');
      else if (/^DATA/i.test(line)) { data = true; socket.write('354 send data\r\n'); }
      else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});
async function run() {
  await new Promise(resolve => smtp.listen(0,'127.0.0.1',resolve));
  process.env.SMTP_PORT = String(smtp.address().port);
  const app = require('../build/account/app').default;
  const { prisma } = require('../build/lib/prisma');
  const server = await new Promise(resolve => { const s = app.listen(0,'127.0.0.1',()=>resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}/api/v1`, email = `${randomUUID()}@example.test`, pass='1234567890';
  async function request(path, method = 'GET', data, bearer) {
    const r = await fetch(base+path, { method, headers: { ...(data ? { 'Content-Type':'application/json' } : {}), ...(bearer ? { Authorization:`Bearer ${bearer}` } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return { status:r.status, body:await r.json() };
  }
  function lastToken() { const match = messages.at(-1).replace(/=\n/g, '').match(/token=3D([A-Za-z0-9_-]+)/); assert.ok(match, 'email contains token'); return match[1]; }
  try {
    let r = await request('/auth/register/customer','POST',{fullName:'Test User',email,password:'123456789'}); assert.equal(r.status,422);
    r = await request('/auth/register/customer','POST',{fullName:'Test User',email,password:pass}); assert.equal(r.status,201);
    const userId = r.body.data.userId; let verification = lastToken();
    r = await request('/auth/login','POST',{email,password:pass}); assert.equal(r.status,403);
    r = await request('/auth/verify-email','POST',{token:verification}); assert.equal(r.status,200);
    r = await request('/auth/verify-email','POST',{token:verification}); assert.equal(r.status,422);
    r = await request('/auth/login','POST',{email,password:pass}); assert.equal(r.status,200); const session = r.body.data;
    r = await request('/users/me','GET',undefined,session.accessToken); assert.equal(r.status,200); assert.equal(r.body.data.email,email); assert.equal(r.body.data.passwordHash,undefined);
    r = await request('/users','GET',undefined,session.accessToken); assert.equal(r.status,403);
    r = await request('/users/me','PATCH',{fullName:'New Name'},session.accessToken); assert.equal(r.status,200); assert.equal(r.body.data.fullName,'New Name');
    r = await request('/auth/forgot-password','POST',{email}); assert.equal(r.status,202); const reset = lastToken();
    r = await request('/auth/reset-password','POST',{token:reset,password:'Another-long-password!'}); assert.equal(r.status,200);
    r = await request('/users/me','GET',undefined,session.accessToken); assert.equal(r.status,401);
    r = await request('/auth/reset-password','POST',{token:reset,password:'Another-long-password!'}); assert.equal(r.status,422);
    r = await request('/auth/login','POST',{email,password:'Another-long-password!'}); assert.equal(r.status,200);
    const current = r.body.data;
    await prisma.userRoles.create({ data: { userId, roleId: 3 } });
    r = await request('/users','GET',undefined,current.accessToken); assert.equal(r.status,200); assert.ok(r.body.data.some(u => u.id === userId));
    r = await request('/users/'+userId,'GET',undefined,current.accessToken); assert.equal(r.status,200);
    r = await request('/users/'+userId,'PATCH',{fullName:'Admin Changed'},current.accessToken); assert.equal(r.status,200); assert.equal(r.body.data.fullName,'Admin Changed');
    r = await request('/users/'+userId,'DELETE',undefined,current.accessToken); assert.equal(r.status,409);
    const otherId = randomUUID(), now = new Date();
    await prisma.users.create({ data: { id:otherId, fullName:'Other User', email:`${otherId}@example.test`, passwordHash:'unused', status:'active', createdAt:now, updatedAt:now } });
    r = await request('/users/'+otherId,'DELETE',undefined,current.accessToken); assert.equal(r.status,200);
    assert.equal((await prisma.users.findUnique({where:{id:otherId}})).status,'disabled');
    r = await request('/auth/refresh','POST',{refreshToken:current.refreshToken}); assert.equal(r.status,200);
    const rotated = r.body.data; r = await request('/auth/logout','POST',{refreshToken:rotated.refreshToken}); assert.equal(r.status,200);
    r = await request('/users/me','GET',undefined,rotated.accessToken); assert.equal(r.status,401);
    console.log('Account integration tests passed, user', userId);
  } finally { server.close(); smtp.close(); await prisma.$disconnect(); }
}
run().catch(e=>{ console.error(e); process.exitCode=1; smtp.close(); });
