import type { FastifyInstance } from 'fastify';
import { authenticate } from '../security/authenticate';
import { requirePermission } from '../security/rbac';
import { validateBody, validateQuery } from '../validation/validate';
import { contractService } from '../services/contractService';
import { createContractSchema, updateContractSchema, listContractsQuerySchema, semanticSearchQuerySchema } from '../domain/entities';
import { assertUuid } from '../security/sanitize';

// Fastify's native response-schema serialization (fast-json-stringify) is
// measurably faster than JSON.stringify because it skips property-name
// inference at serialize time. Applied here as the representative
// example — see api/src/validation/validate.ts for why every other route
// uses the simpler zod preHandler instead of a JSON Schema literal.
const contractResponseSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    orgId: { type: 'string' },
    title: { type: 'string' },
    counterpartyName: { type: 'string' },
    contractType: { type: 'string' },
    status: { type: 'string' },
    effectiveDate: { type: ['string', 'null'] },
    termEndDate: { type: ['string', 'null'] },
    noticePeriodDays: { type: ['number', 'null'] },
    autoRenews: { type: 'boolean' },
    currency: { type: 'string' },
    totalValue: { type: ['string', 'null'] },
    ownerUserId: { type: ['string', 'null'] },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
} as const;

export async function contractRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  fastify.post(
    '/contracts',
    { preHandler: [requirePermission('contracts:write'), validateBody(createContractSchema)], schema: { response: { 201: contractResponseSchema } } },
    async (request, reply) => {
      const ctx = request.authContext!;
      const contract = await contractService.create(ctx.orgId, ctx.userId, request.body as any);
      reply.code(201).send(contract);
    },
  );

  fastify.get('/contracts', { preHandler: [requirePermission('contracts:read'), validateQuery(listContractsQuerySchema)] }, async (request, reply) => {
    const result = await contractService.list(request.authContext!.orgId, request.query as any);
    reply.send(result);
  });

  fastify.get(
    '/contracts/search/clauses',
    { preHandler: [requirePermission('search:read'), validateQuery(semanticSearchQuerySchema)] },
    async (request, reply) => {
      const { q, limit } = request.query as any;
      reply.send(await contractService.semanticSearch(request.authContext!.orgId, q, limit));
    },
  );

  fastify.get('/contracts/:id', { preHandler: requirePermission('contracts:read') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    reply.send(await contractService.getWithDetails(request.authContext!.orgId, assertUuid(id)));
  });

  fastify.patch(
    '/contracts/:id',
    { preHandler: [requirePermission('contracts:write'), validateBody(updateContractSchema)] },
    async (request, reply) => {
      const ctx = request.authContext!;
      const { id } = request.params as { id: string };
      reply.send(await contractService.update(ctx.orgId, ctx.userId, assertUuid(id), request.body as any));
    },
  );

  fastify.delete('/contracts/:id', { preHandler: requirePermission('contracts:delete') }, async (request, reply) => {
    const ctx = request.authContext!;
    const { id } = request.params as { id: string };
    await contractService.delete(ctx.orgId, ctx.userId, assertUuid(id));
    reply.code(204).send();
  });
}
