import { startTelemetry, shutdownTelemetry } from './config/telemetry';
startTelemetry(); // must run before any instrumented module below is imported

import { buildApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { scheduleRepeatableJobs } from './queues/queues';
import { pool } from './db/pool';
import { redis } from './db/cache';

async function main(): Promise<void> {
  const app = await buildApp();
  await scheduleRepeatableJobs();
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  logger.info({ port: env.PORT }, 'covenant-api listening');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down gracefully');
    await app.close();
    await pool.end();
    redis.disconnect();
    await shutdownTelemetry();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'fatal startup error');
  process.exit(1);
});
