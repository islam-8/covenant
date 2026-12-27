import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import websocketPlugin from '@fastify/websocket';
import { env } from './config/env';
import { registerRequestContext, registerErrorHandler } from './middleware/observability';
import { registerRateLimiter } from './middleware/rateLimiter';
import { healthRoutes } from './routes/health.routes';
import { authRoutes } from './routes/auth.routes';
import { organizationRoutes } from './routes/organizations.routes';
import { contractRoutes } from './routes/contracts.routes';
import { documentRoutes } from './routes/documents.routes';
import { obligationRoutes } from './routes/obligations.routes';
import { notificationRoutes } from './routes/notifications.routes';
import { billingRoutes } from './routes/billing.routes';
import { websocketRoutes } from './routes/websocket.routes';

export async function buildApp(): Promise<FastifyInstance> {
  const fastify = Fastify({ logger: false, trustProxy: true }); // pino is wired in via middleware/observability.ts instead

  registerRequestContext(fastify);
  registerRateLimiter(fastify);

  await fastify.register(helmet, { contentSecurityPolicy: env.NODE_ENV === 'production' ? undefined : false });
  await fastify.register(cors, { origin: env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()), credentials: true });
  await fastify.register(websocketPlugin, { options: { maxPayload: 64 * 1024 } });

  registerErrorHandler(fastify);

  await fastify.register(healthRoutes);
  await fastify.register(websocketRoutes);

  await fastify.register(
    async (v1) => {
      await v1.register(authRoutes);
      await v1.register(organizationRoutes);
      await v1.register(contractRoutes);
      await v1.register(documentRoutes);
      await v1.register(obligationRoutes);
      await v1.register(notificationRoutes);
      await v1.register(billingRoutes);
    },
    { prefix: '/api/v1' },
  );

  return fastify;
}
