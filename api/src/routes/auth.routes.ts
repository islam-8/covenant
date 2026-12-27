import type { FastifyInstance } from 'fastify';
import jwt from 'jsonwebtoken';
import { authService } from '../services/authService';
import { authenticate } from '../security/authenticate';
import { validateBody } from '../validation/validate';
import { registerSchema, loginSchema } from '../domain/entities';
import { verifyAccessToken } from '../security/jwt';
import { env } from '../config/env';

function ttlToSeconds(ttl: string): number {
  const match = ttl.match(/^(\d+)([smhd])$/);
  if (!match) return 604800;
  const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return Number(match[1]) * multipliers[match[2]];
}

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return Object.fromEntries(
    header.split(';').map((pair) => {
      const [key, ...rest] = pair.trim().split('=');
      return [key, decodeURIComponent(rest.join('='))];
    }),
  );
}

function refreshCookie(token: string): string {
  const secure = env.NODE_ENV === 'production' ? '; Secure' : '';
  return `covenant_refresh=${encodeURIComponent(token)}; HttpOnly; Path=/api/v1/auth; Max-Age=${ttlToSeconds(env.JWT_REFRESH_TTL)}; SameSite=Lax${secure}`;
}

function clearedRefreshCookie(): string {
  const secure = env.NODE_ENV === 'production' ? '; Secure' : '';
  return `covenant_refresh=; HttpOnly; Path=/api/v1/auth; Max-Age=0; SameSite=Lax${secure}`;
}

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/auth/register', { preHandler: validateBody(registerSchema) }, async (request, reply) => {
    const result = await authService.register(request.body as any, request.ip);
    reply.header('set-cookie', refreshCookie(result.tokens.refreshToken));
    reply.code(201).send({ accessToken: result.tokens.accessToken });
  });

  fastify.post('/auth/login', { preHandler: validateBody(loginSchema) }, async (request, reply) => {
    const tokens = await authService.login(request.body as any, request.ip);
    reply.header('set-cookie', refreshCookie(tokens.refreshToken));
    reply.send({ accessToken: tokens.accessToken });
  });

  fastify.post('/auth/refresh', async (request, reply) => {
    const cookies = parseCookies(request.headers.cookie);
    const existing = cookies['covenant_refresh'];
    if (!existing) {
      reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'No refresh cookie present' } });
      return;
    }
    const tokens = await authService.refresh(existing);
    reply.header('set-cookie', refreshCookie(tokens.refreshToken));
    reply.send({ accessToken: tokens.accessToken });
  });

  fastify.post('/auth/logout', { preHandler: authenticate }, async (request, reply) => {
    const header = request.headers.authorization!;
    const token = header.slice('Bearer '.length).trim();
    const claims = verifyAccessToken(token);
    const decoded = jwt.decode(token) as jwt.JwtPayload | null;
    const cookies = parseCookies(request.headers.cookie);
    await authService.logout(claims.jti, decoded?.exp ?? 0, cookies['covenant_refresh']);
    reply.header('set-cookie', clearedRefreshCookie());
    reply.code(204).send();
  });
}
