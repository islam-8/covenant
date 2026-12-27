import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { childLogger } from '../config/logger';
import { DomainError } from '../domain/errors';
import { env } from '../config/env';

declare module 'fastify' {
  interface FastifyRequest {
    requestId: string;
    log: ReturnType<typeof childLogger>;
  }
}

export function registerRequestContext(fastify: FastifyInstance): void {
  fastify.addHook('onRequest', async (request, reply) => {
    const incoming = request.headers['x-request-id'];
    request.requestId = typeof incoming === 'string' ? incoming : randomUUID();
    request.log = childLogger({ requestId: request.requestId, method: request.method, path: request.url });
    reply.header('x-request-id', request.requestId);
  });

  fastify.addHook('onResponse', async (request, reply) => {
    request.log.info({ statusCode: reply.statusCode, durationMs: reply.elapsedTime }, 'request completed');
  });
}

export function registerErrorHandler(fastify: FastifyInstance): void {
  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof DomainError) {
      request.log?.warn({ err: error }, 'domain error');
      reply.code(error.statusCode).send({ error: { code: error.code, message: error.message, requestId: request.requestId } });
      return;
    }
    if ((error as any).validation) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: error.message, requestId: request.requestId } });
      return;
    }
    request.log?.error({ err: error }, 'unhandled error');
    reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: env.NODE_ENV === 'production' ? 'An unexpected error occurred' : error.message,
        requestId: request.requestId,
      },
    });
  });

  fastify.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Route ${request.method} ${request.url} not found`, requestId: request.requestId } });
  });
}
