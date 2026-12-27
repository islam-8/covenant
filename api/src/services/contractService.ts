import { withTransaction } from '../db/unitOfWork';
import { contractRepository, type ListContractsFilters } from '../repositories/contractRepository';
import { documentRepository } from '../repositories/documentRepository';
import { clauseRepository } from '../repositories/clauseRepository';
import { obligationRepository } from '../repositories/obligationRepository';
import { auditLogRepository } from '../repositories/auditLogRepository';
import { subscriptionRepository } from '../repositories/subscriptionRepository';
import { storageService } from './storageService';
import { embeddingClient } from './embeddingClient';
import { queues } from '../queues/queues';
import { cacheGetJson, cacheSetJson, cacheDelete } from '../db/cache';
import { NotFoundError, QuotaExceededError } from '../domain/errors';
import { assertSafeFilename } from '../security/sanitize';
import type { Contract, CreateContractInput, UpdateContractInput } from '../domain/entities';

const CONTRACT_CACHE_TTL = 60;

// NOTE: actorUserId/uploader parameters below are `string | null` — an
// API-key-authenticated request (security/authenticate.ts) has no human
// user attached (`authContext.userId` is null), and every column these
// values map to has always been nullable. See docs/ARCHITECTURE.md §7.
export const contractService = {
  async create(orgId: string, actorUserId: string | null, input: CreateContractInput): Promise<Contract> {
    const subscription = await subscriptionRepository.findByOrgId(orgId);
    const currentCount = await contractRepository.countByOrg(orgId);
    if (subscription && currentCount >= subscription.contractQuota) {
      throw new QuotaExceededError(`Contract quota reached for the ${subscription.plan} plan (${subscription.contractQuota}). Upgrade to add more.`);
    }

    return withTransaction(orgId, async (client) => {
      const contract = await contractRepository.create(client, orgId, actorUserId, input);
      await auditLogRepository.record(client, {
        orgId, actorUserId, action: 'contract.create', entityType: 'contract', entityId: contract.id,
      });
      return contract;
    });
  },

  async getWithDetails(orgId: string, contractId: string) {
    const cacheKey = `contract:${contractId}`;
    const cached = await cacheGetJson<{ contract: Contract }>(cacheKey);
    let contract = cached?.contract ?? null;
    if (!contract) {
      contract = await contractRepository.findById(orgId, contractId);
      if (contract) await cacheSetJson(cacheKey, { contract }, CONTRACT_CACHE_TTL);
    }
    if (!contract) throw new NotFoundError('Contract not found');

    const [documents, clauses, obligations] = await Promise.all([
      documentRepository.listByContract(orgId, contractId),
      clauseRepository.listByContract(orgId, contractId),
      obligationRepository.listByContract(orgId, contractId),
    ]);
    return { contract, documents, clauses, obligations };
  },

  async list(orgId: string, filters: ListContractsFilters) {
    return contractRepository.list(orgId, filters);
  },

  async update(orgId: string, actorUserId: string | null, contractId: string, input: UpdateContractInput): Promise<Contract> {
    const updated = await withTransaction(orgId, async (client) => {
      const result = await contractRepository.update(orgId, contractId, input);
      if (!result) throw new NotFoundError('Contract not found');
      await auditLogRepository.record(client, {
        orgId, actorUserId, action: 'contract.update', entityType: 'contract', entityId: contractId, metadata: input,
      });
      return result;
    });
    await cacheDelete(`contract:${contractId}`);
    return updated;
  },

  async delete(orgId: string, actorUserId: string | null, contractId: string): Promise<void> {
    await withTransaction(orgId, async (client) => {
      await auditLogRepository.record(client, {
        orgId, actorUserId, action: 'contract.delete', entityType: 'contract', entityId: contractId,
      });
      const deleted = await contractRepository.delete(orgId, contractId);
      if (!deleted) throw new NotFoundError('Contract not found');
    });
    await cacheDelete(`contract:${contractId}`);
  },

  async requestUploadUrl(orgId: string, actorUserId: string | null, contractId: string, filename: string, contentType: string, sizeBytes: number) {
    const contract = await contractRepository.findById(orgId, contractId);
    if (!contract) throw new NotFoundError('Contract not found');

    const subscription = await subscriptionRepository.findByOrgId(orgId);
    if (subscription && subscription.plan === 'STARTER' && subscription.pagesUsedCurrentPeriod >= subscription.pagesIncluded) {
      throw new QuotaExceededError('Monthly document-processing quota reached on the Starter plan. Upgrade to Growth for metered overage.');
    }

    const safeName = assertSafeFilename(filename);
    const key = storageService.buildKey(orgId, contractId, safeName);
    const uploadUrl = await storageService.createUploadUrl(key, contentType);
    const version = await documentRepository.nextVersionForContract(contractId);

    const document = await withTransaction(orgId, async (client) => {
      return documentRepository.create(client, {
        orgId, contractId, storageKey: key, originalFilename: safeName, contentType, sizeBytes, uploadedByUserId: actorUserId, version,
      });
    });

    return { documentId: document.id, uploadUrl };
  },

  async confirmUpload(orgId: string, documentId: string): Promise<void> {
    const document = await documentRepository.findById(documentId);
    if (!document || document.orgId !== orgId) throw new NotFoundError('Document not found');
    await queues.documentIngestion.add('ingest', { documentId }, { attempts: 3, backoff: { type: 'exponential', delay: 5000 } });
  },

  async semanticSearch(orgId: string, query: string, limit: number) {
    const [queryEmbedding] = await embeddingClient.embedBatch([query]);
    return clauseRepository.semanticSearch(orgId, queryEmbedding, limit);
  },
};
