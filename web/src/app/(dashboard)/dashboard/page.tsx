'use client';

import Link from 'next/link';
import { useObligations, useContracts } from '@/hooks/useContracts';
import { Card } from '@/components/ui/primitives';
import { ObligationTimeline } from '@/components/ObligationTimeline';

export default function DashboardPage() {
  const { data: obligations, isLoading: obligationsLoading } = useObligations();
  const { data: contractsPage, isLoading: contractsLoading } = useContracts();
  const upcoming = (obligations ?? []).filter((o) => o.status === 'UPCOMING').slice(0, 8);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Overview</h1>
        <p className="text-slate-500">What needs your attention this week.</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <p className="text-sm text-slate-500">Contracts under management</p>
          <p className="mt-1 text-3xl font-semibold">{contractsLoading ? '—' : contractsPage?.total ?? 0}</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-500">Upcoming obligations (30 days)</p>
          <p className="mt-1 text-3xl font-semibold">{obligationsLoading ? '—' : upcoming.length}</p>
        </Card>
        <Card>
          <p className="text-sm text-slate-500">Quick action</p>
          <Link href="/contracts/new" className="mt-2 inline-block text-sm text-brand-600 hover:underline">Upload a new contract →</Link>
        </Card>
      </div>

      <Card>
        <h2 className="mb-4 text-lg font-medium">Upcoming deadlines</h2>
        {obligationsLoading && <p className="text-sm text-slate-500">Loading…</p>}
        {!obligationsLoading && upcoming.length === 0 && <p className="text-sm text-slate-500">Nothing due in the next 30 days.</p>}
        <ObligationTimeline obligations={upcoming} />
      </Card>
    </div>
  );
}
