import { randomBytes, createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { authenticate } from '../security/authenticate';
import { requirePermission } from '../security/rbac';
import { validateBody } from '../validation/validate';
import { userRepository } from '../repositories/userRepository';
import { organizationRepository } from '../repositories/organizationRepository';
import { auditLogRepository } from '../repositories/auditLogRepository';
import { withTransaction } from '../db/unitOfWork';
import { hashPassword } from '../security/passwords';
import { createMemberSchema, updateMemberSchema, createApiKeySchema } from '../domain/entities';
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors';

function generateApiKey(): { raw: string; prefix: string; hash: string } {
  const secret = randomBytes(24).toString('base64url');
  const raw = `cov_live_${secret}`;
  return { raw, prefix: raw.slice(0, 16), hash: createHash('sha256').update(raw).digest('hex') };
}

export async function organizationRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('preHandler', authenticate);

  fastify.get('/organizations/me', { preHandler: requirePermission('organization:read') }, async (request, reply) => {
    const org = await organizationRepository.findById(request.authContext!.orgId);
    if (!org) throw new NotFoundError('Organization not found');
    reply.send(org);
  });

  fastify.get('/organizations/members', { preHandler: requirePermission('organization:read') }, async (request, reply) => {
    const members = await userRepository.listByOrg(request.authContext!.orgId);
    reply.send(members.map(({ passwordHash, ...safe }) => safe));
  });

  fastify.post(
    '/organizations/members',
    { preHandler: [requirePermission('organization:manage_members'), validateBody(createMemberSchema)] },
    async (request, reply) => {
      const ctx = request.authContext!;
      const input = request.body as any;
      if (await userRepository.findByEmail(input.email)) throw new ConflictError('A user with that email already exists');

      const passwordHash = await hashPassword(input.password);
      const user = await withTransaction(ctx.orgId, async (client) => {
        const created = await userRepository.create(client, { orgId: ctx.orgId, email: input.email, passwordHash, fullName: input.fullName, role: input.role });
        await auditLogRepository.record(client, { orgId: ctx.orgId, actorUserId: ctx.userId, action: 'member.create', entityType: 'user', entityId: created.id });
        return created;
      });
      const { passwordHash: _omit, ...safe } = user;
      reply.code(201).send(safe);
    },
  );

  fastify.patch(
    '/organizations/members/:id',
    { preHandler: [requirePermission('organization:manage_members'), validateBody(updateMemberSchema)] },
    async (request, reply) => {
      const ctx = request.authContext!;
      const { id } = request.params as { id: string };
      const input = request.body as any;

      if (input.role && input.role !== 'OWNER') {
        const target = await userRepository.findById(id);
        if (target?.role === 'OWNER' && (await userRepository.countActiveOwners(ctx.orgId)) <= 1) {
          throw new ValidationError('Cannot demote the last remaining OWNER of the organization');
        }
      }

      const updated = await withTransaction(ctx.orgId, async (client) => {
        const result = await userRepository.update(ctx.orgId, id, input);
        if (!result) throw new NotFoundError('Member not found');
        await auditLogRepository.record(client, { orgId: ctx.orgId, actorUserId: ctx.userId, action: 'member.update', entityType: 'user', entityId: id, metadata: input });
        return result;
      });
      const { passwordHash: _omit, ...safe } = updated;
      reply.send(safe);
    },
  );

  fastify.get('/organizations/api-keys', { preHandler: requirePermission('apikeys:manage') }, async (request, reply) => {
    const keys = await organizationRepository.listApiKeys(request.authContext!.orgId);
    reply.send(keys.map(({ keyHash, ...safe }) => safe));
  });

  fastify.post(
    '/organizations/api-keys',
    { preHandler: [requirePermission('apikeys:manage'), validateBody(createApiKeySchema)] },
    async (request, reply) => {
      const ctx = request.authContext!;
      const input = request.body as any;
      const { raw, prefix, hash } = generateApiKey();
      const key = await organizationRepository.createApiKey(ctx.orgId, input.name, prefix, hash, input.scopes);
      // The raw key is visible in this one response only — the server
      // never stores or displays it again.
      reply.code(201).send({ id: key.id, name: key.name, keyPrefix: key.keyPrefix, rawKey: raw, createdAt: key.createdAt });
    },
  );

  fastify.delete('/organizations/api-keys/:id', { preHandler: requirePermission('apikeys:manage') }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await organizationRepository.revokeApiKey(request.authContext!.orgId, id);
    reply.code(204).send();
  });
}
