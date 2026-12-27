import { createHash } from 'node:crypto';
import type { FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';
import { verifyAccessToken } from './jwt';
import { redis } from '../db/cache';
import { organizationRepository } from '../repositories/organizationRepository';
import { UnauthorizedError } from '../domain/errors';
import type { UserRole } from '../domain/entities';

export interface AuthContext {
  userId: string | null; // null for API-key auth (no specific human user)
  orgId: string;
  role: UserRole;
  authMethod: 'jwt' | 'apiKey';
}

declare module 'fastify' {
  interface FastifyRequest {
    authContext?: AuthContext;
  }
}

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

async function isDenylisted(jti: string): Promise<boolean> {
  const hit = await redis.get(`denylist:${jti}`);
  return hit !== null;
}

/**
 * Unified auth: accepts either a short-lived JWT (browser/web client) or a
 * long-lived API key (Enterprise server-to-server integrations), both via
 * `Authorization: Bearer <token>`. This is the single composition point
 * for jwt.ts (token mechanics) + the Redis denylist (revocation) +
 * organizationRepository (API key lookup) — kept out of jwt.ts so that
 * file stays pure token math with no I/O.
 */
export async function authenticate(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing bearer token');
  }
  const token = header.slice('Bearer '.length).trim();

  if (token.startsWith('cov_live_') || token.startsWith('cov_test_')) {
    const keyHash = sha256(token);
    const apiKey = await organizationRepository.findApiKeyByHash(keyHash);
    if (!apiKey) throw new UnauthorizedError('Invalid or revoked API key');
    void organizationRepository.touchApiKeyLastUsed(apiKey.id);
    request.authContext = { userId: null, orgId: apiKey.orgId, role: 'ADMIN', authMethod: 'apiKey' };
    return;
  }

  try {
    const claims = verifyAccessToken(token);
    if (await isDenylisted(claims.jti)) {
      throw new UnauthorizedError('Token has been revoked');
    }
    request.authContext = { userId: claims.sub, orgId: claims.org, role: claims.role, authMethod: 'jwt' };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) throw new UnauthorizedError('Access token expired');
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError('Invalid access token');
  }
}

export async function denylistToken(jti: string, ttlSeconds: number): Promise<void> {
  if (ttlSeconds <= 0) return;
  await redis.set(`denylist:${jti}`, '1', 'EX', ttlSeconds);
}
