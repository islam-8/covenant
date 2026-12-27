import { startTelemetry, shutdownTelemetry } from './config/telemetry';
startTelemetry();

import { Worker } from 'bullmq';
import { env } from './config/env';
import { logger } from './config/logger';
import { pool } from './db/pool';
import { redis, markNotifiedOnce } from './db/cache';
import { domainEvents } from './domain/events';
import { ingestionService } from './services/ingestionService';
import { notificationDispatcher } from './services/notificationDispatcher';
import { clauseClassifier } from './services/clauseClassifier';
import { obligationEngine, daysUntil } from './services/obligationEngine';
import { obligationRepository } from './repositories/obligationRepository';
import { contractRepository } from './repositories/contractRepository';
import { clauseRepository } from './repositories/clauseRepository';

const connection = { url: env.REDIS_URL };

// ── In-process domain event wiring ──────────────────────────────────────
domainEvents.subscribe('ContractIngested', async (event) => {
  const contract = await contractRepository.findById(event.orgId, event.contractId);
  const clauses = await clauseRepository.listByContract(event.orgId, event.contractId);
  await notificationDispatcher.dispatch({
    orgId: event.orgId,
    type: 'INGESTION_COMPLETE',
    title: 'Document processed',
    body: `We finished analyzing "${contract?.title ?? 'your contract'}" — ${clauses.length} clauses extracted and its obligation timeline is up to date.`,
    metadata: { contractId: event.contractId, documentId: event.documentId, clauseCount: clauses.length },
  });
});

domainEvents.subscribe('IngestionFailed', async (event) => {
  const contract = await contractRepository.findById(event.orgId, event.contractId);
  await notificationDispatcher.dispatch({
    orgId: event.orgId,
    type: 'INGESTION_FAILED',
    title: 'Document processing failed',
    body: `We couldn't process the document for "${contract?.title ?? 'your contract'}": ${event.reason}. Try re-uploading, or a text-based PDF instead of a scanned image.`,
    metadata: { contractId: event.contractId, documentId: event.documentId, reason: event.reason },
    alsoEmail: true,
  });
});

// ── Queue workers ──────────────────────────────────────────────────────
const ingestionWorker = new Worker(
  'document-ingestion',
  async (job) => {
    const { documentId } = job.data as { documentId: string };
    await ingestionService.processDocument(documentId);
  },
  { connection, concurrency: 4 },
);
ingestionWorker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'document-ingestion job failed after all retries'));

/** Daily renewal scanner: walks every org's upcoming obligations,
 * notifies at the 30/14/7/1-day thresholds (deduped per obligation +
 * threshold via Redis so a rerun doesn't spam), and inside the 14-day
 * notice window also asks Claude to draft the cancellation letter when
 * ANTHROPIC_API_KEY is configured. */
async function runObligationScan(): Promise<void> {
  const obligations = await obligationRepository.listAllUpcomingWithinDays(30);
  logger.info({ count: obligations.length }, 'obligation scan starting');

  for (const obligation of obligations) {
    const remaining = daysUntil(obligation.dueDate);
    const threshold = obligationEngine.nearestCrossedThreshold(remaining);
    if (threshold === null) continue;

    const ttlSeconds = Math.max(86400, (remaining + 5) * 86400); // self-expires past the due date
    if (!(await markNotifiedOnce(obligation.id, threshold, ttlSeconds))) continue;

    const contract = await contractRepository.findById(obligation.orgId, obligation.contractId);
    if (!contract) continue;

    const isNoticeDeadline = obligation.obligationType === 'NOTICE_DEADLINE';
    await notificationDispatcher.dispatch({
      orgId: obligation.orgId,
      type: isNoticeDeadline ? 'NOTICE_DEADLINE_APPROACHING' : 'RENEWAL_APPROACHING',
      title: isNoticeDeadline ? `Notice deadline in ${remaining} day${remaining === 1 ? '' : 's'}` : `Renewal deadline in ${remaining} day${remaining === 1 ? '' : 's'}`,
      body: isNoticeDeadline
        ? `To avoid auto-renewing "${contract.title}", you must send notice to ${contract.counterpartyName} by ${obligation.dueDate}.`
        : `"${contract.title}" with ${contract.counterpartyName} reaches its term end on ${obligation.dueDate}.`,
      metadata: { obligationId: obligation.id, contractId: contract.id, dueDate: obligation.dueDate },
      alsoEmail: threshold <= 7,
    });

    if (isNoticeDeadline && threshold <= 14 && env.ANTHROPIC_API_KEY) {
      try {
        const clauses = await clauseRepository.listByContract(obligation.orgId, contract.id);
        const draftText = await clauseClassifier.draftCancellationNotice(contract, clauses);
        if (draftText) {
          await notificationDispatcher.dispatch({
            orgId: obligation.orgId,
            type: 'DRAFT_NOTICE_READY',
            title: 'Draft cancellation notice ready',
            body: `We drafted a non-renewal notice letter for "${contract.title}" — review and send before the deadline.`,
            metadata: { contractId: contract.id, draftText },
          });
        }
      } catch (err) {
        logger.warn({ err, contractId: contract.id }, 'failed to draft cancellation notice — the plain deadline notification was already sent');
      }
    }
  }
  logger.info('obligation scan complete');
}

const scanWorker = new Worker('obligation-scan', async () => runObligationScan(), { connection, concurrency: 1 });
scanWorker.on('failed', (job, err) => logger.error({ jobId: job?.id, err }, 'obligation-scan job failed'));

logger.info('covenant-worker started — listening on document-ingestion, obligation-scan');

const shutdown = async (signal: string) => {
  logger.info({ signal }, 'worker shutting down gracefully');
  await Promise.all([ingestionWorker.close(), scanWorker.close()]);
  await pool.end();
  redis.disconnect();
  await shutdownTelemetry();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
