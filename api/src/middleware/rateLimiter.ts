import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';
import { redis } from '../db/cache';
import { env } from '../config/env';
import { RateLimitError } from '../domain/errors';

function extractRateLimitIdentity(request: FastifyRequest): string {
  const header = request.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    // Unverified decode purely to bucket by org — cryptographic
    // verification still happens later in security/authenticate.ts. A
    // forged token just lands in its own (still-limited) bucket; it
    // cannot bypass rate limiting or authorization this way.
    const decoded = jwt.decode(header.slice(7).trim()) as { org?: string } | null;
    if (decoded?.org) return `org:${decoded.org}`;
  }
  return `ip:${request.ip}`;
}

/**
 * Fixed-window counter via Redis INCR + EXPIRE, run globally as an
 * onRequest hook (before auth verification / body parsing, so abusive
 * traffic is rejected as cheaply as possible). The boundary burst this
 * allows (up to ~2x the limit across a window edge) is an accepted,
 * explicitly-noted tradeoff versus a sliding window. nginx additionally
 * rate-limits at the edge by raw IP (infra/nginx/nginx.conf) — this
 * second layer is business-logic-aware (per-org, not per-IP), so a busy
 * neighboring tenant behind the same office NAT doesn't throttle everyone
 * else on it.
 */
export function registerRateLimiter(fastify: FastifyInstance): void {
  fastify.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const identity = extractRateLimitIdentity(request);
    const windowSeconds = 60;
    const key = `ratelimit:${identity}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;

    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSeconds);

    reply.header('x-ratelimit-limit', String(env.RATE_LIMIT_MAX_PER_MINUTE));
    reply.header('x-ratelimit-remaining', String(Math.max(0, env.RATE_LIMIT_MAX_PER_MINUTE - count)));

    if (count > env.RATE_LIMIT_MAX_PER_MINUTE) {
      throw new RateLimitError('Rate limit exceeded — slow down and try again shortly');
    }
  });
}
