'use client';

import { useState } from 'react';
import { apiClient } from '@/lib/apiClient';
import { Button, Card, Badge } from '@/components/ui/primitives';

const PLANS = [
  { id: 'STARTER', name: 'Starter', price: '$99/mo', blurb: '3 seats · 25 contracts · 500 pages/mo, no overage' },
  { id: 'GROWTH', name: 'Growth', price: '$399/mo', blurb: '15 seats · 150 contracts · 3,000 pages/mo + metered overage' },
  { id: 'ENTERPRISE', name: 'Enterprise', price: 'Custom', blurb: '500 seats · 5,000 contracts · API access · SSO' },
];

export default function BillingPage() {
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startCheckout = async (plan: string) => {
    setError(null);
    setLoadingPlan(plan);
    try {
      const { url } = await apiClient.billing.checkout(plan);
      window.location.href = url;
    } catch (err) {
      setError(
        err instanceof Error && err.message.includes('not configured')
          ? "Billing isn't configured on this deployment yet — set STRIPE_SECRET_KEY to enable checkout."
          : 'Could not start checkout — try again.',
      );
      setLoadingPlan(null);
    }
  };

  const openPortal = async () => {
    setError(null);
    try {
      const { url } = await apiClient.billing.portal();
      window.location.href = url;
    } catch {
      setError("Billing portal isn't available on this deployment yet.");
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Billing</h1>
        <Button variant="secondary" onClick={openPortal}>Manage billing</Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {PLANS.map((plan) => (
          <Card key={plan.id} className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium">{plan.name}</h2>
              <Badge>{plan.price}</Badge>
            </div>
            <p className="text-sm text-slate-500">{plan.blurb}</p>
            <Button onClick={() => startCheckout(plan.id)} disabled={loadingPlan !== null}>
              {loadingPlan === plan.id ? 'Redirecting…' : `Choose ${plan.name}`}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
