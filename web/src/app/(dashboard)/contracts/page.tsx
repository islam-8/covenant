'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useContracts } from '@/hooks/useContracts';
import { Card, Badge, Input, Button } from '@/components/ui/primitives';

export default function ContractsPage() {
  const [q, setQ] = useState('');
  const { data, isLoading } = useContracts({ q: q || undefined });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Contracts</h1>
        <Link href="/contracts/new"><Button>Upload contract</Button></Link>
      </div>

      <Input placeholder="Search by title or counterparty…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />

      <Card className="p-0">
        {isLoading && <p className="p-6 text-sm text-slate-500">Loading…</p>}
        {!isLoading && data?.items.length === 0 && <p className="p-6 text-sm text-slate-500">No contracts yet — upload your first one.</p>}
        <ul className="divide-y divide-slate-100">
          {data?.items.map((c) => (
            <li key={c.id}>
              <Link href={`/contracts/${c.id}`} className="flex items-center justify-between px-5 py-4 hover:bg-slate-50">
                <div>
                  <p className="font-medium">{c.title}</p>
                  <p className="text-sm text-slate-500">{c.counterpartyName}</p>
                </div>
                <div className="flex items-center gap-3">
                  {c.termEndDate && <span className="text-sm text-slate-400">Ends {c.termEndDate}</span>}
                  <Badge tone={c.status}>{c.status}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
