import { z } from 'zod';

// Mirrors api/src/domain/entities.ts. In a true monorepo these would live
// in one shared package; kept as a deliberate, commented duplication here
// since web/ and api/ are separate deployable units in this layout.

export const loginFormSchema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
export type LoginFormValues = z.infer<typeof loginFormSchema>;

export const registerFormSchema = z.object({
  orgName: z.string().min(2, 'Organization name is too short').max(120),
  fullName: z.string().min(1, 'Your name is required').max(120),
  email: z.string().email('Enter a valid email'),
  password: z.string().min(10, 'Use at least 10 characters'),
});
export type RegisterFormValues = z.infer<typeof registerFormSchema>;

export const contractFormSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255),
  counterpartyName: z.string().min(1, 'Counterparty is required').max(255),
  contractType: z.enum(['VENDOR', 'CUSTOMER']),
  effectiveDate: z.string().optional().or(z.literal('')),
  termEndDate: z.string().optional().or(z.literal('')),
  noticePeriodDays: z.coerce.number().int().min(0).max(3650).optional(),
  autoRenews: z.boolean().optional(),
  currency: z.string().length(3).optional().or(z.literal('')),
  totalValue: z.coerce.number().nonnegative().optional(),
});
export type ContractFormValues = z.infer<typeof contractFormSchema>;

export type ContractType = 'VENDOR' | 'CUSTOMER';
export type ContractStatus = 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'TERMINATED';
export type ObligationStatus = 'UPCOMING' | 'ACTION_TAKEN' | 'MISSED' | 'DISMISSED';

export interface Contract {
  id: string;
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
  createdAt: string;
}

export interface ObligationEvent {
  id: string;
  contractId: string;
  obligationType: 'RENEWAL_DEADLINE' | 'NOTICE_DEADLINE' | 'PRICE_ESCALATION_TRIGGER';
  dueDate: string;
  status: ObligationStatus;
  detail: string | null;
}

export interface ContractClause {
  id: string;
  clauseType: string;
  clauseText: string;
  confidenceScore: number;
  pageNumber: number | null;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}
