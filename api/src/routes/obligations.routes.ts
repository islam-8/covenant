import type { FastifyInstance } from 'fastify';
import { authenticate } from '../security/authenticate';
import { requirePermission } from '../security/rbac';
import { validateBody } from '../validation/validate';
import { obligationRepository } from '../repositories/obligationRepository';
import { auditLogRepository } from '../repositories/auditLogRepository';
import { withTransaction } from '../db/unitOfWork';
import { dismissObligationSchema } from '../domain/entities';
import { NotFoundError } from '../domain/errors';
import { assertUuid } from '../security/sanitize';

export async function obligationRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  fastify.get('/obligations', { preHandler: requirePermission('obligations:read') }, async (request, reply) => {
    reply.send(await obligationRepository.listUpcoming(request.authContext!.orgId));
  });

  fastify.patch(
    '/obligations/:id',
    { preHandler: [requirePermission('obligations:write'), validateBody(dismissObligationSchema)] },
    async (request, reply) => {
      const ctx = request.authContext!;
      const { id } = request.params as { id: string };
      const { status } = request.body as any;

      const updated = await withTransaction(ctx.orgId, async (client) => {
        const result = await obligationRepository.updateStatus(ctx.orgId, assertUuid(id), status);
        if (!result) throw new NotFoundError('Obligation not found');
        await auditLogRepository.record(client, { orgId: ctx.orgId, actorUserId: ctx.userId, action: 'obligation.update_status', entityType: 'obligation_event', entityId: id, metadata: { status } });
        return result;
      });
      reply.send(updated);
    },
  );
}
