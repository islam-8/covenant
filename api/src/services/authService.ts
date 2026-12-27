import { withTransaction } from '../db/unitOfWork';
import { userRepository } from '../repositories/userRepository';
import { organizationRepository } from '../repositories/organizationRepository';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import { auditLogRepository } from '../repositories/auditLogRepository';
import { hashPassword, verifyPassword } from '../security/passwords';
import { signAccessToken, signRefreshToken, verifyRefreshToken, remainingTtlSeconds } from '../security/jwt';
import { denylistToken } from '../security/authenticate';
import { redis } from '../db/cache';
import { ConflictError, UnauthorizedError } from '../domain/errors';
import type { RegisterInput, LoginInput } from '../domain/entities';
import jwt from 'jsonwebtoken';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  refreshJti: string;
}

export const authService = {
  async register(input: RegisterInput, ipAddress: string | null): Promise<{ tokens: TokenPair; userId: string; orgId: string }> {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) throw new ConflictError('An account with that email already exists');

    const passwordHash = await hashPassword(input.password);

    return withTransaction(null, async (client) => {
      const org = await organizationRepository.create(client, input.orgName);
      const user = await userRepository.create(client, {
        orgId: org.id,
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        role: 'OWNER',
      });
      await subscriptionRepository.create(client, org.id);
      await auditLogRepository.record(client, {
        orgId: org.id,
        actorUserId: user.id,
        action: 'user.register',
        entityType: 'user',
        entityId: user.id,
        ipAddress,
      });

      const access = signAccessToken(user.id, org.id, user.role);
      const refresh = signRefreshToken(user.id, org.id);
      return {
        tokens: { accessToken: access.token, refreshToken: refresh.token, refreshJti: refresh.jti },
        userId: user.id,
        orgId: org.id,
      };
    });
  },

  async login(input: LoginInput, ipAddress: string | null): Promise<TokenPair> {
    const user = await userRepository.findByEmail(input.email);
    if (!user || !user.isActive) throw new UnauthorizedError('Invalid email or password');

    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) throw new UnauthorizedError('Invalid email or password');

    await withTransaction(user.orgId, async (client) => {
      await auditLogRepository.record(client, {
        orgId: user.orgId,
        actorUserId: user.id,
        action: 'user.login',
        entityType: 'user',
        entityId: user.id,
        ipAddress,
      });
    });

    const access = signAccessToken(user.id, user.orgId, user.role);
    const refresh = signRefreshToken(user.id, user.orgId);
    return { accessToken: access.token, refreshToken: refresh.token, refreshJti: refresh.jti };
  },

  async refresh(refreshToken: string): Promise<TokenPair> {
    let claims;
    try {
      claims = verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }
    if (await redis.get(`denylist:${claims.jti}`)) {
      throw new UnauthorizedError('Refresh token has been revoked');
    }
    const user = await userRepository.findById(claims.sub);
    if (!user || !user.isActive) throw new UnauthorizedError('Account no longer active');

    // Rotate: denylist the old refresh token so it can't be replayed.
    await denylistToken(claims.jti, remainingTtlSeconds(jwt.decode(refreshToken) as { exp?: number }));

    const access = signAccessToken(user.id, user.orgId, user.role);
    const refresh = signRefreshToken(user.id, user.orgId);
    return { accessToken: access.token, refreshToken: refresh.token, refreshJti: refresh.jti };
  },

  async logout(accessJti: string, accessExp: number, refreshToken: string | undefined): Promise<void> {
    await denylistToken(accessJti, remainingTtlSeconds({ exp: accessExp }));
    if (refreshToken) {
      try {
        const claims = verifyRefreshToken(refreshToken);
        await denylistToken(claims.jti, remainingTtlSeconds(jwt.decode(refreshToken) as { exp?: number }));
      } catch {
        // already invalid/expired — nothing further to revoke
      }
    }
  },
};
