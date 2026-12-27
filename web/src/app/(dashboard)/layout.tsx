'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { apiClient } from '@/lib/apiClient';
import { NotificationBell } from '@/components/NotificationBell';
import { Button } from '@/components/ui/primitives';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/contracts', label: 'Contracts' },
  { href: '/settings/billing', label: 'Billing' },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const accessToken = useAuthStore((s) => s.accessToken);
  const clear = useAuthStore((s) => s.clear);

  useEffect(() => {
    if (!accessToken) router.replace('/login');
  }, [accessToken, router]);

  const handleLogout = async () => {
    await apiClient.auth.logout().catch(() => undefined);
    clear();
    router.push('/login');
  };

  if (!accessToken) return null;

  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex items-center gap-8">
          <span className="text-lg font-semibold text-brand-700">Covenant</span>
          <nav className="flex gap-4 text-sm">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} className={pathname.startsWith(item.href) ? 'font-medium text-brand-700' : 'text-slate-500 hover:text-slate-800'}>
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <NotificationBell />
          <Button variant="ghost" onClick={handleLogout}>Sign out</Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
