import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { UserRole } from '../domain/entities';

export interface AccessTokenClaims {
  sub: string; // user id
  org: string; // org id
  role: UserRole;
  jti: string;
  type: 'access';
}

export interface RefreshTokenClaims {
  sub: string;
  org: string;
  jti: string;
  type: 'refresh';
}

export function signAccessToken(userId: string, orgId: string, role: UserRole): { token: string; jti: string; expiresIn: string } {
  const jti = randomUUID();
  const token = jwt.sign({ sub: userId, org: orgId, role, jti, type: 'access' } satisfies AccessTokenClaims, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL,
  });
  return { token, jti, expiresIn: env.JWT_ACCESS_TTL };
}

export function signRefreshToken(userId: string, orgId: string): { token: string; jti: string } {
  const jti = randomUUID();
  const token = jwt.sign({ sub: userId, org: orgId, jti, type: 'refresh' } satisfies RefreshTokenClaims, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL,
  });
  return { token, jti };
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  const claims = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenClaims;
  if (claims.type !== 'access') throw new Error('not an access token');
  return claims;
}

export function verifyRefreshToken(token: string): RefreshTokenClaims {
  const claims = jwt.verify(token, env.JWT_REFRESH_SECRET) as RefreshTokenClaims;
  if (claims.type !== 'refresh') throw new Error('not a refresh token');
  return claims;
}

/** Remaining seconds until a JWT's `exp`, used to size the Redis denylist
 * TTL exactly — no point denylisting a token past its own expiry. */
export function remainingTtlSeconds(claims: { exp?: number }): number {
  if (!claims.exp) return 0;
  return Math.max(0, claims.exp - Math.floor(Date.now() / 1000));
}
