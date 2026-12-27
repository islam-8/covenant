import { z } from 'zod';

export type UserRole = 'OWNER' | 'ADMIN' | 'FINANCE' | 'PROCUREMENT' | 'VIEWER';
export type ContractType = 'VENDOR' | 'CUSTOMER';
export type ContractStatus = 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED';
export type IngestionStatus = 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
export type ClauseType =
  | 'AUTO_RENEWAL'
  | 'NOTICE_PERIOD'
  | 'PRICE_ESCALATION'
  | 'TERMINATION'
  | 'LIABILITY'
  | 'CONFIDENTIALITY'
  | 'OTHER';
export type ObligationType = 'RENEWAL_DEADLINE' | 'NOTICE_DEADLINE' | 'PRICE_ESCALATION_TRIGGER';
export type ObligationStatus = 'UPCOMING' | 'ACTION_TAKEN' | 'MISSED' | 'DISMISSED';
export type SubscriptionPlan = 'STARTER' | 'GROWTH' | 'ENTERPRISE';
export type SubscriptionStatus = 'TRIALING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED';
export type NotificationType =
  | 'RENEWAL_APPROACHING'
  | 'NOTICE_DEADLINE_APPROACHING'
  | 'INGESTION_COMPLETE'
  | 'INGESTION_FAILED'
  | 'DRAFT_NOTICE_READY';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  stripeCustomerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  orgId: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Contract {
  id: string;
  orgId: string;
  title: string;
  counterpartyName: string;
  contractType: ContractType;
  status: ContractStatus;
  effectiveDate: string | null;
  termEndDate: string | null;
  noticePeriodDays: number | null;
  autoRenews: boolean;
  currency: string;
  totalValue: string | null;
  ownerUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContractDocument {
  id: string;
  orgId: string;
  contractId: string;
  storageKey: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  version: number;
  ingestionStatus: IngestionStatus;
  ingestionError: string | null;
  uploadedByUserId: string | null;
  createdAt: string;
}

export interface ContractClause {
  id: string;
  orgId: string;
  contractId: string;
  documentId: string;
  clauseType: ClauseType;
  clauseText: string;
  pageNumber: number | null;
  confidenceScore: number;
  embedding: number[] | null;
  createdAt: string;
}

export interface ObligationEvent {
  id: string;
  orgId: string;
  contractId: string;
  obligationType: ObligationType;
  dueDate: string;
  status: ObligationStatus;
  detail: string | null;
  sourceClauseId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  orgId: string;
  userId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface Subscription {
  id: string;
  orgId: string;
  stripeSubscriptionId: string | null;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  seatLimit: number;
  contractQuota: number;
  pagesIncluded: number;
  pagesUsedCurrentPeriod: number;
  currentPeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiKey {
  id: string;
  orgId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  orgId: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

export const PERMISSIONS = [
  'contracts:read',
  'contracts:write',
  'contracts:delete',
  'documents:upload',
  'obligations:read',
  'obligations:write',
  'notifications:read',
  'search:read',
  'billing:read',
  'billing:manage',
  'organization:read',
  'organization:manage_members',
  'organization:delete',
  'apikeys:manage',
  'audit:read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

// ── Request DTO schemas ─────────────────────────────────────────────────
export const registerSchema = z.object({
  orgName: z.string().min(2).max(120),
  email: z.string().email().max(255),
  password: z.string().min(10).max(128),
  fullName: z.string().min(1).max(120),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const createContractSchema = z.object({
  title: z.string().min(1).max(255),
  counterpartyName: z.string().min(1).max(255),
  contractType: z.enum(['VENDOR', 'CUSTOMER']),
  effectiveDate: z.string().date().optional(),
  termEndDate: z.string().date().optional(),
  noticePeriodDays: z.number().int().min(0).max(3650).optional(),
  autoRenews: z.boolean().optional(),
  currency: z.string().length(3).optional(),
  totalValue: z.number().nonnegative().optional(),
});
export type CreateContractInput = z.infer<typeof createContractSchema>;

export const updateContractSchema = createContractSchema.partial().extend({
  status: z.enum(['DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED']).optional(),
});
export type UpdateContractInput = z.infer<typeof updateContractSchema>;

export const listContractsQuerySchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED']).optional(),
  contractType: z.enum(['VENDOR', 'CUSTOMER']).optional(),
  q: z.string().max(255).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const uploadUrlRequestSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(25 * 1024 * 1024),
});

export const createMemberSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(1).max(120),
  password: z.string().min(10).max(128),
  role: z.enum(['ADMIN', 'FINANCE', 'PROCUREMENT', 'VIEWER']),
});

export const updateMemberSchema = z.object({
  role: z.enum(['OWNER', 'ADMIN', 'FINANCE', 'PROCUREMENT', 'VIEWER']).optional(),
  isActive: z.boolean().optional(),
});

export const createApiKeySchema = z.object({
  name: z.string().min(1).max(120),
  scopes: z.array(z.string()).default([]),
});

export const dismissObligationSchema = z.object({
  status: z.enum(['ACTION_TAKEN', 'DISMISSED']),
});

export const checkoutSessionSchema = z.object({
  plan: z.enum(['STARTER', 'GROWTH', 'ENTERPRISE']),
});

export const semanticSearchQuerySchema = z.object({
  q: z.string().min(3).max(500),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
