import { describe, expect, it } from 'vitest';
import { subtractDays, daysUntil, obligationEngine, RENEWAL_THRESHOLDS_DAYS } from '../obligationEngine';
import type { Contract, ContractClause } from '../../domain/entities';

function makeContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: 'c1', orgId: 'o1', title: 'Test Contract', counterpartyName: 'Acme Corp',
    contractType: 'VENDOR', status: 'ACTIVE', effectiveDate: '2025-01-01',
    termEndDate: '2026-12-31', noticePeriodDays: 30, autoRenews: false,
    currency: 'USD', totalValue: null, ownerUserId: null,
    createdAt: '2025-01-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('subtractDays', () => {
  it('subtracts across a month boundary', () => {
    expect(subtractDays('2026-03-01', 5)).toBe('2026-02-24');
  });
  it('subtracts across a year boundary', () => {
    expect(subtractDays('2027-01-05', 10)).toBe('2026-12-26');
  });
});

describe('daysUntil', () => {
  it('is 0 for today', () => {
    const today = new Date('2026-06-15T09:00:00Z');
    expect(daysUntil('2026-06-15', today)).toBe(0);
  });
  it('is positive for a future date and ignores time-of-day', () => {
    const today = new Date('2026-06-15T23:59:00Z');
    expect(daysUntil('2026-06-20', today)).toBe(5);
  });
});

describe('obligationEngine.deriveObligations', () => {
  it('creates a renewal deadline and a notice deadline offset by noticePeriodDays', () => {
    const contract = makeContract({ termEndDate: '2026-12-31', noticePeriodDays: 30 });
    const result = obligationEngine.deriveObligations(contract, []);

    const renewal = result.find((o) => o.obligationType === 'RENEWAL_DEADLINE');
    const notice = result.find((o) => o.obligationType === 'NOTICE_DEADLINE');

    expect(renewal?.dueDate).toBe('2026-12-31');
    expect(notice?.dueDate).toBe('2026-12-01');
  });

  it('skips the notice deadline when noticePeriodDays is unset', () => {
    const contract = makeContract({ noticePeriodDays: null });
    const result = obligationEngine.deriveObligations(contract, []);
    expect(result.find((o) => o.obligationType === 'NOTICE_DEADLINE')).toBeUndefined();
  });

  it('adds a price-escalation trigger only for high-confidence clauses', () => {
    const contract = makeContract();
    const clauses: ContractClause[] = [
      { id: 'cl1', orgId: 'o1', contractId: 'c1', documentId: 'd1', clauseType: 'PRICE_ESCALATION', clauseText: 'fees increase annually', pageNumber: 1, confidenceScore: 0.7, embedding: null, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'cl2', orgId: 'o1', contractId: 'c1', documentId: 'd1', clauseType: 'PRICE_ESCALATION', clauseText: 'low confidence match', pageNumber: 1, confidenceScore: 0.2, embedding: null, createdAt: '2026-01-01T00:00:00Z' },
    ];
    const result = obligationEngine.deriveObligations(contract, clauses);
    const trigger = result.find((o) => o.obligationType === 'PRICE_ESCALATION_TRIGGER');
    expect(trigger?.sourceClauseId).toBe('cl1');
  });

  it('produces no obligations when the contract has no term end date', () => {
    const contract = makeContract({ termEndDate: null, noticePeriodDays: null });
    expect(obligationEngine.deriveObligations(contract, [])).toHaveLength(0);
  });
});

describe('obligationEngine.nearestCrossedThreshold', () => {
  it('returns the smallest threshold at or above the days remaining', () => {
    expect(obligationEngine.nearestCrossedThreshold(25)).toBe(30);
    expect(obligationEngine.nearestCrossedThreshold(10)).toBe(14);
    expect(obligationEngine.nearestCrossedThreshold(1)).toBe(1);
    expect(obligationEngine.nearestCrossedThreshold(0)).toBe(1);
  });
  it('returns null once nothing is left to cross', () => {
    expect(obligationEngine.nearestCrossedThreshold(-1)).toBe(null);
    expect(obligationEngine.nearestCrossedThreshold(45)).toBe(null);
  });
  it('exposes the threshold list in descending order for callers that iterate it', () => {
    expect([...RENEWAL_THRESHOLDS_DAYS]).toEqual([30, 14, 7, 1]);
  });
});
