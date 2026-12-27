import type { FastifyRequest, FastifyReply } from 'fastify';
import type { UserRole, Permission } from '../domain/entities';
import { ForbiddenError } from '../domain/errors';

const OWNER_ADMIN_SHARED: Permission[] = [
  'contracts:read', 'contracts:write', 'contracts:delete',
  'documents:upload',
  'obligations:read', 'obligations:write',
  'notifications:read',
  'search:read',
  'billing:read', 'billing:manage',
  'organization:read', 'organization:manage_members',
  'apikeys:manage',
  'audit:read',
];

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  OWNER: [...OWNER_ADMIN_SHARED, 'organization:delete'],
  ADMIN: OWNER_ADMIN_SHARED,
  FINANCE: ['contracts:read', 'contracts:write', 'documents:upload', 'obligations:read', 'obligations:write', 'notifications:read', 'search:read', 'billing:read', 'organization:read'],
  PROCUREMENT: ['contracts:read', 'contracts:write', 'documents:upload', 'obligations:read', 'obligations:write', 'notifications:read', 'search:read', 'organization:read'],
  VIEWER: ['contracts:read', 'obligations:read', 'notifications:read', 'search:read', 'organization:read'],
};

export function roleHasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** The set of roles who should actually receive proactive alerts — VIEWERs
 * can look things up but aren't accountable for acting on a deadline. */
export const ACTIONABLE_ROLES: UserRole[] = ['OWNER', 'ADMIN', 'FINANCE', 'PROCUREMENT'];

export function requirePermission(permission: Permission) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const ctx = request.authContext;
    if (!ctx) throw new ForbiddenError('Authentication required');
    if (!roleHasPermission(ctx.role, permission)) {
      throw new ForbiddenError(`Missing required permission: ${permission}`);
    }
  };
}
