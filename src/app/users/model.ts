import { prisma } from '../../lib/prisma';
export const selectUser = { id: true, fullName: true, email: true, phone: true, status: true, createdAt: true, userRoles_UserRoles_UserId: { include: { roleIdRelation: true } } } as const;
export type PublicUser = NonNullable<Awaited<ReturnType<typeof getUser>>>;
export const getUser = (id: string) => prisma.users.findUnique({ where: { id }, select: selectUser });
export const present = (u: PublicUser) => ({ id: u.id, fullName: u.fullName, email: u.email, phone: u.phone, status: u.status, roles: u.userRoles_UserRoles_UserId.map(r => r.roleIdRelation.name) });
export async function listUsers(page: number, pageSize: number) {
  const [users, total] = await prisma.$transaction([prisma.users.findMany({ select: selectUser, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }), prisma.users.count()]);
  return { users, total };
}
export async function updateUser(id: string, data: { fullName?: string; phone?: string | null }) {
  await prisma.users.update({ where: { id }, data: { ...data, updatedAt: new Date() } });
  return getUser(id);
}
export async function disableUser(id: string) {
  const now = new Date();
  await prisma.$transaction([prisma.users.update({ where: { id }, data: { status: 'disabled', updatedAt: now } }), prisma.authSessions.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } })]);
}
