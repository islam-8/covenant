import Redis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../config/logger';

// Primary Redis connection: used for cache, the JWT denylist, and rate
// limiting. Pub/Sub subscribe mode requires its OWN dedicated connection
// in ioredis (a subscribed client can't issue other commands), so
// websocket.routes.ts creates a separate `.duplicate()` client for that.
export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });

redis.on('error', (err) => logger.error({ err }, 'redis connection error'));

export async function pingRedis(): Promise<boolean> {
  try {
    const pong = await redis.ping();
    return pong === 'PONG';
  } catch (err) {
    logger.warn({ err }, 'redis readiness check failed');
    return false;
  }
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const raw = await redis.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSetJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
}

export async function cacheDelete(...keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await redis.del(...keys);
}

/** Fixed-window dedup used by the renewal scanner so the same obligation
 * doesn't re-notify at the same threshold if the scan re-runs. TTL is set
 * generously past the due date so the key self-expires. */
export async function markNotifiedOnce(obligationId: string, thresholdDays: number, ttlSeconds: number): Promise<boolean> {
  const key = `notified:${obligationId}:${thresholdDays}`;
  const result = await redis.set(key, '1', 'EX', ttlSeconds, 'NX');
  return result === 'OK';
}
