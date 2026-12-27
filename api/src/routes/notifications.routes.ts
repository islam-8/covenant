import type { FastifyInstance } from 'fastify';
import { authenticate } from '../security/authenticate';
import { requirePermission } from '../security/rbac';
import { notificationRepository } from '../repositories/notificationRepository';
import { NotFoundError, ForbiddenError } from '../domain/errors';
import { assertUuid } from '../security/sanitize';

export async function notificationRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  fastify.get('/notifications', { preHandler: requirePermission('notifications:read') }, async (request, reply) => {
    const ctx = request.authContext!;
    if (!ctx.userId) throw new ForbiddenError('Notifications require a signed-in user, not an API key');
    const [items, unreadCount] = await Promise.all([
      notificationRepository.listForUser(ctx.orgId, ctx.userId),
      notificationRepository.unreadCount(ctx.orgId, ctx.userId),
    ]);
    reply.send({ items, unreadCount });
  });

  fastify.patch('/notifications/:id/read', { preHandler: requirePermission('notifications:read') }, async (request, reply) => {
    const ctx = request.authContext!;
    if (!ctx.userId) throw new ForbiddenError('Notifications require a signed-in user, not an API key');
    const { id } = request.params as { id: string };
    const updated = await notificationRepository.markRead(ctx.orgId, ctx.userId, assertUuid(id));
    if (!updated) throw new NotFoundError('Notification not found');
    reply.send(updated);
  });
}
