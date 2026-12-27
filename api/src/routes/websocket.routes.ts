import type { FastifyInstance } from 'fastify';
import type { WebSocket } from '@fastify/websocket';
import Redis from 'ioredis';
import { verifyAccessToken } from '../security/jwt';
import { redis } from '../db/cache';
import { env } from '../config/env';
import { logger } from '../config/logger';

// Tracks local sockets per org so the shared Redis subscriber below can
// fan a pub/sub message out to every locally-held connection, regardless
// of which API replica originally accepted it.
const localSocketsByOrg = new Map<string, Set<WebSocket>>();

// ioredis requires a DEDICATED connection for subscribe mode — a
// subscribed client can't issue other commands. One such connection per
// process, created once here.
const subscriber = new Redis(env.REDIS_URL);
const subscribedChannels = new Set<string>();

subscriber.on('message', (channel, message) => {
  const orgId = channel.split(':')[1];
  const sockets = localSocketsByOrg.get(orgId);
  if (!sockets) return;
  for (const socket of sockets) {
    if (socket.readyState === socket.OPEN) socket.send(message);
  }
});

async function ensureSubscribed(orgId: string): Promise<void> {
  const channel = `org:${orgId}:events`;
  if (subscribedChannels.has(channel)) return;
  await subscriber.subscribe(channel);
  subscribedChannels.add(channel);
}

export async function websocketRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/ws', { websocket: true }, async (socket, request) => {
    // Browsers can't set custom headers on a WebSocket upgrade, so the
    // short-lived (15 min) access token travels as a query param.
    // Tradeoff, stated plainly: URL-embedded tokens can end up in access
    // logs. The short TTL bounds the exposure window; a stricter
    // deployment would issue a dedicated, seconds-lived "ws ticket" from
    // its own REST endpoint instead of reusing the access token directly.
    const token = (request.query as { token?: string }).token;
    if (!token) return socket.close(4001, 'missing token');

    let orgId: string;
    try {
      const claims = verifyAccessToken(token);
      if (await redis.get(`denylist:${claims.jti}`)) throw new Error('revoked');
      orgId = claims.org;
    } catch {
      return socket.close(4001, 'invalid or expired token');
    }

    await ensureSubscribed(orgId);
    if (!localSocketsByOrg.has(orgId)) localSocketsByOrg.set(orgId, new Set());
    localSocketsByOrg.get(orgId)!.add(socket);

    const heartbeat = setInterval(() => {
      if (socket.readyState === socket.OPEN) socket.ping();
    }, 30000);

    socket.on('message', (raw: Buffer) => {
      try {
        const parsed = JSON.parse(raw.toString());
        if (parsed.type === 'ping') socket.send(JSON.stringify({ type: 'pong' }));
      } catch {
        // ignore malformed client frames — this channel is server-push-first
      }
    });

    socket.on('close', () => {
      clearInterval(heartbeat);
      localSocketsByOrg.get(orgId)?.delete(socket);
      if (localSocketsByOrg.get(orgId)?.size === 0) localSocketsByOrg.delete(orgId);
    });

    socket.on('error', (err) => logger.warn({ err, orgId }, 'websocket connection error'));
  });
}
