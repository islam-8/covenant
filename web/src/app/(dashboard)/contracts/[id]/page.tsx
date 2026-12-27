'use client';

import { useParams } from 'next/navigation';
import { useContract } from '@/hooks/useContracts';
import { Card, Badge } from '@/components/ui/primitives';
import { ObligationTimeline } from '@/components/ObligationTimeline';

export default function ContractDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, isLoading } = useContract(params.id);

  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (!data) return <p className="text-sm text-slate-500">Contract not found.</p>;

  const { contract, clauses, obligations } = data;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold">{contract.title}</h1>
          <Badge tone={contract.status}>{contract.status}</Badge>
        </div>
        <p className="text-slate-500">{contract.counterpartyName}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="mb-3 text-lg font-medium">Obligation timeline</h2>
          <ObligationTimeline obligations={obligations} />
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-medium">Contract facts</h2>
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Type</dt><dd>{contract.contractType}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Effective</dt><dd>{contract.effectiveDate ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Term end</dt><dd>{contract.termEndDate ?? '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Notice period</dt><dd>{contract.noticePeriodDays ?? '—'} days</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Auto-renews</dt><dd>{contract.autoRenews ? 'Yes' : 'No'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Value</dt><dd>{contract.totalValue ? `${contract.currency} ${contract.totalValue}` : '—'}</dd></div>
          </dl>
        </Card>
      </div>

      <Card>
        <h2 className="mb-3 text-lg font-medium">Extracted clauses</h2>
        {clauses.length === 0 && <p className="text-sm text-slate-500">No clauses extracted yet — processing may still be in progress.</p>}
        <ul className="flex flex-col gap-3">
          {clauses.map((clause) => (
            <li key={clause.id} className="rounded-lg border border-slate-100 p-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wide text-brand-600">{clause.clauseType.replace(/_/g, ' ')}</span>
                <span className="text-xs text-slate-400">{Math.round(clause.confidenceScore * 100)}% confidence</span>
              </div>
              <p className="text-sm text-slate-600">{clause.clauseText}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
