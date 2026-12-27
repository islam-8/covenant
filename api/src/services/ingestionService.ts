// @ts-ignore -- pdf-parse ships CJS types that don't always resolve cleanly under NodeNext; safe to ignore here.
import pdfParse from 'pdf-parse';
import { withTransaction } from '../db/unitOfWork';
import { documentRepository } from '../repositories/documentRepository';
import { contractRepository } from '../repositories/contractRepository';
import { clauseRepository } from '../repositories/clauseRepository';
import { storageService } from './storageService';
import { embeddingClient } from './embeddingClient';
import { clauseClassifier } from './clauseClassifier';
import { obligationEngine } from './obligationEngine';
import { obligationRepository } from '../repositories/obligationRepository';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import { billingService } from './billingService';
import { domainEvents } from '../domain/events';
import { logger } from '../config/logger';

export const ingestionService = {
  async processDocument(documentId: string): Promise<void> {
    const document = await documentRepository.findById(documentId);
    if (!document) {
      logger.warn({ documentId }, 'ingestion job for unknown document, skipping');
      return;
    }

    await documentRepository.setIngestionStatus(document.id, 'PROCESSING');

    try {
      const buffer = await storageService.getObjectBuffer(document.storageKey);
      const parsed = await pdfParse(buffer);
      const text = parsed.text.trim();
      if (text.length < 20) {
        throw new Error('Extracted text too short — file may be a scanned image without OCR support in this build');
      }

      const classified = await clauseClassifier.classify(text);
      const meaningful = classified.filter((c) => c.confidence >= 0.3 && c.text.length >= 20);
      const embeddings = await embeddingClient.embedBatch(meaningful.map((c) => c.text));

      const contract = await contractRepository.findById(document.orgId, document.contractId);
      if (!contract) throw new Error('Parent contract no longer exists');

      const insertedClauses = await withTransaction(document.orgId, async (client) => {
        const clauses = await clauseRepository.bulkInsert(
          client,
          document.orgId,
          document.contractId,
          meaningful.map((c, i) => ({
            documentId: document.id,
            clauseType: c.clauseType,
            clauseText: c.text,
            pageNumber: null,
            confidenceScore: c.confidence,
            embedding: embeddings[i],
          })),
        );

        const hasHighConfidenceAutoRenewal = clauses.some((c) => c.clauseType === 'AUTO_RENEWAL' && c.confidenceScore >= 0.6);
        if (hasHighConfidenceAutoRenewal && !contract.autoRenews) {
          await contractRepository.setAutoRenews(document.orgId, contract.id, true);
        }

        const derived = obligationEngine.deriveObligations(
          { ...contract, autoRenews: contract.autoRenews || hasHighConfidenceAutoRenewal },
          clauses,
        );
        await obligationRepository.bulkInsert(client, document.orgId, derived);

        return clauses;
      });

      await documentRepository.setIngestionStatus(document.id, 'PROCESSED');

      const pages = parsed.numpages || Math.max(1, Math.ceil(text.length / 3000));
      await subscriptionRepository.incrementPagesUsed(document.orgId, pages);
      await billingService.reportPageUsage(document.orgId, pages, document.id);

      domainEvents.publish({ type: 'ContractIngested', orgId: document.orgId, contractId: document.contractId, documentId: document.id });
      logger.info({ documentId: document.id, clauseCount: insertedClauses.length }, 'ingestion complete');
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'unknown error';
      await documentRepository.setIngestionStatus(document.id, 'FAILED', reason);
      domainEvents.publish({ type: 'IngestionFailed', orgId: document.orgId, contractId: document.contractId, documentId: document.id, reason });
      logger.error({ err, documentId: document.id }, 'ingestion failed');
    }
  },
};
