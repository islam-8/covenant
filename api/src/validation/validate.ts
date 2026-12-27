import type { FastifyRequest, FastifyReply } from 'fastify';
import type { ZodSchema } from 'zod';
import { ValidationError } from '../domain/errors';

/** A single reusable preHandler factory for zod-validated request bodies /
 * query strings, used across every route file instead of hand-rolled
 * per-route JSON Schema literals. Fastify's own JSON-schema response
 * serialization (fast-json-stringify) is still used natively on the
 * `contracts` routes as the representative example of that optimization
 * path — see routes/contracts.routes.ts. */
export function validateBody<T>(schema: ZodSchema<T>) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      throw new ValidationError(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    request.body = result.data as any;
  };
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const result = schema.safeParse(request.query);
    if (!result.success) {
      throw new ValidationError(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    }
    request.query = result.data as any;
  };
}
