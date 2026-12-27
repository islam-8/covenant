import type { Contract, ContractClause } from '../domain/entities';
import type { NewObligation } from '../repositories/obligationRepository';

export const RENEWAL_THRESHOLDS_DAYS = [30, 14, 7, 1] as const;

/** Pure date math — no I/O — which is exactly why it's the one thing in
 * this codebase with a dedicated unit test (see __tests__/). */
export function subtractDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const target = new Date(`${isoDate}T00:00:00Z`);
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  return Math.round((target.getTime() - todayUtc.getTime()) / 86_400_000);
}

export const obligationEngine = {
  /** Derives the obligation timeline for a contract from its structured
   * fields plus any clause evidence found during ingestion. Called once
   * right after ingestion, and can be re-run idempotently if the contract
   * is edited later (callers are responsible for not double-inserting —
   * ingestionService only calls this once, at ingestion time). */
  deriveObligations(contract: Contract, clauses: ContractClause[]): NewObligation[] {
    const obligations: NewObligation[] = [];

    if (contract.termEndDate) {
      obligations.push({
        contractId: contract.id,
        obligationType: 'RENEWAL_DEADLINE',
        dueDate: contract.termEndDate,
        detail: `"${contract.title}" reaches its term end date.`,
        sourceClauseId: null,
      });

      if (contract.noticePeriodDays && contract.noticePeriodDays > 0) {
        obligations.push({
          contractId: contract.id,
          obligationType: 'NOTICE_DEADLINE',
          dueDate: subtractDays(contract.termEndDate, contract.noticePeriodDays),
          detail: `Last day to send non-renewal notice under the ${contract.noticePeriodDays}-day notice period.`,
          sourceClauseId: null,
        });
      }
    }

    const escalationClause = clauses.find((c) => c.clauseType === 'PRICE_ESCALATION' && c.confidenceScore >= 0.5);
    if (escalationClause && contract.termEndDate) {
      obligations.push({
        contractId: contract.id,
        obligationType: 'PRICE_ESCALATION_TRIGGER',
        dueDate: contract.termEndDate,
        detail: 'Renewal may trigger a price increase per a detected escalation clause — worth renegotiating before it auto-applies.',
        sourceClauseId: escalationClause.id,
      });
    }

    return obligations;
  },

  /** Nearest threshold (from RENEWAL_THRESHOLDS_DAYS) that `daysRemaining`
   * has crossed, or null if none. Only the nearest is returned so a scan
   * that missed a few days (e.g. the worker was down) notifies once, not
   * once per skipped threshold. */
  nearestCrossedThreshold(daysRemaining: number): number | null {
    const crossed = RENEWAL_THRESHOLDS_DAYS.filter((t) => daysRemaining <= t);
    if (crossed.length === 0) return null;
    return Math.min(...crossed);
  },
};
