'use client';

import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiClient } from '@/lib/apiClient';
import { useNotificationStore } from '@/store/useNotificationStore';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const { items, unreadCount, setAll, markReadLocally } = useNotificationStore();

  useEffect(() => {
    apiClient.notifications.list().then((res) => setAll(res.items, res.unreadCount)).catch(() => undefined);
  }, [setAll]);

  const handleMarkRead = async (id: string) => {
    markReadLocally(id);
    await apiClient.notifications.markRead(id).catch(() => undefined);
  };

  return (
    <div className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-full p-2 hover:bg-slate-100" aria-label="Notifications">
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 && <p className="p-4 text-sm text-slate-500">You&apos;re all caught up.</p>}
            {items.map((n) => (
              <button key={n.id} onClick={() => handleMarkRead(n.id)} className={`block w-full border-b border-slate-100 p-3 text-left text-sm last:border-0 hover:bg-slate-50 ${n.readAt ? 'opacity-60' : ''}`}>
                <p className="font-medium">{n.title}</p>
                <p className="mt-0.5 text-slate-500">{n.body}</p>
                {typeof n.metadata?.draftText === 'string' && (
                  <p className="mt-2 whitespace-pre-wrap rounded-md bg-slate-50 p-2 text-xs text-slate-600">{n.metadata.draftText as string}</p>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
