import type { FastifyInstance } from 'fastify';
import { pingDatabase } from '../db/pool';
import { pingRedis } from '../db/cache';
import { embeddingClient } from '../services/embeddingClient';

export async function healthRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/healthz', async (_request, reply) => {
    reply.code(200).send({ status: 'ok' });
  });

  fastify.get('/readyz', async (_request, reply) => {
    const [dbOk, redisOk, embeddingOk] = await Promise.all([
      pingDatabase(),
      pingRedis(),
      embeddingClient.healthCheck(),
    ]);
    const checks = { database: dbOk, redis: redisOk, embeddingService: embeddingOk };

    // Postgres and Redis are load-bearing for every request; the
    // embedding-service is only on the critical path for ingestion and
    // semantic search. A brief embedding-service blip shouldn't pull the
    // whole API out of the load balancer's rotation, so it's reported but
    // doesn't gate readiness.
    const ready = dbOk && redisOk;
    if (!ready) {
      reply.code(503).send({ error: { code: 'NOT_READY', message: 'A required dependency is unavailable', checks } });
      return;
    }
    reply.code(200).send({ status: 'ready', checks });
  });
}
