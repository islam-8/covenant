import type { FastifyInstance } from 'fastify';
import { authenticate } from '../security/authenticate';
import { requirePermission } from '../security/rbac';
import { validateBody } from '../validation/validate';
import { contractService } from '../services/contractService';
import { uploadUrlRequestSchema } from '../domain/entities';
import { assertUuid } from '../security/sanitize';

export async function documentRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  fastify.post(
    '/contracts/:contractId/documents/upload-url',
    { preHandler: [requirePermission('documents:upload'), validateBody(uploadUrlRequestSchema)] },
    async (request, reply) => {
      const ctx = request.authContext!;
      const { contractId } = request.params as { contractId: string };
      const { filename, contentType, sizeBytes } = request.body as any;
      reply.send(await contractService.requestUploadUrl(ctx.orgId, ctx.userId, assertUuid(contractId), filename, contentType, sizeBytes));
    },
  );

  fastify.post('/documents/:documentId/confirm', { preHandler: requirePermission('documents:upload') }, async (request, reply) => {
    const { documentId } = request.params as { documentId: string };
    await contractService.confirmUpload(request.authContext!.orgId, assertUuid(documentId));
    reply.code(202).send({ status: 'queued' });
  });
}
