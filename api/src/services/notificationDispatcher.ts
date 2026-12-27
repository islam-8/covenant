import { withTransaction } from '../db/unitOfWork';
import { userRepository } from '../repositories/userRepository';
import { notificationRepository } from '../repositories/notificationRepository';
import { redis } from '../db/cache';
import { ACTIONABLE_ROLES } from '../security/rbac';
import { emailProvider } from './emailProvider';
import type { NotificationType } from '../domain/entities';
import { logger } from '../config/logger';

interface DispatchParams {
  orgId: string;
  type: NotificationType;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
  alsoEmail?: boolean;
}

export const notificationDispatcher = {
  /** Fans a single event out to every "actionable" user in the org (not
   * VIEWERs — see security/rbac.ts), each getting their own row with an
   * independent read receipt, then publishes on Redis so every API
   * replica can push it live to that org's connected WebSocket clients. */
  async dispatch(params: DispatchParams): Promise<void> {
    const members = await userRepository.listByOrg(params.orgId);
    const recipients = members.filter((u) => u.isActive && ACTIONABLE_ROLES.includes(u.role));
    if (recipients.length === 0) return;

    const created = await withTransaction(params.orgId, async (client) => {
      const rows = [];
      for (const user of recipients) {
        rows.push(
          await notificationRepository.create(client, {
            orgId: params.orgId,
            userId: user.id,
            type: params.type,
            title: params.title,
            body: params.body,
            metadata: params.metadata,
          }),
        );
      }
      return rows;
    });

    try {
      await redis.publish(`org:${params.orgId}:events`, JSON.stringify({ type: 'notification', notifications: created }));
    } catch (err) {
      logger.warn({ err }, 'failed to publish notification over redis pub/sub — clients will pick it up on next poll');
    }

    if (params.alsoEmail) {
      for (const user of recipients) {
        await emailProvider.send({ to: user.email, subject: params.title, text: params.body });
      }
    }
  },
};
