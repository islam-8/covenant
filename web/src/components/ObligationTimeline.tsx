'use client';

import { Badge } from '@/components/ui/primitives';
import { useUpdateObligationStatus } from '@/hooks/useContracts';
import type { ObligationEvent } from '@/lib/schemas';

const TYPE_LABELS: Record<string, string> = {
  RENEWAL_DEADLINE: 'Renewal deadline',
  NOTICE_DEADLINE: 'Notice deadline',
  PRICE_ESCALATION_TRIGGER: 'Possible price increase',
};

export function ObligationTimeline({ obligations }: { obligations: ObligationEvent[] }) {
  const updateStatus = useUpdateObligationStatus();
  if (obligations.length === 0) return null;

  return (
    <ul className="flex flex-col divide-y divide-slate-100">
      {obligations.map((o) => (
        <li key={o.id} className="flex items-center justify-between py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{TYPE_LABELS[o.obligationType] ?? o.obligationType}</span>
              <Badge tone={o.status}>{o.status}</Badge>
            </div>
            <p className="mt-0.5 text-sm text-slate-500">{o.detail}</p>
            <p className="text-xs text-slate-400">Due {o.dueDate}</p>
          </div>
          {o.status === 'UPCOMING' && (
            <div className="flex gap-2">
              <button className="text-xs text-brand-600 hover:underline" onClick={() => updateStatus.mutate({ id: o.id, status: 'ACTION_TAKEN' })}>Mark handled</button>
              <button className="text-xs text-slate-400 hover:underline" onClick={() => updateStatus.mutate({ id: o.id, status: 'DISMISSED' })}>Dismiss</button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
