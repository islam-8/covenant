import { create } from 'zustand';
import type { NotificationItem } from '@/lib/schemas';

interface NotificationState {
  items: NotificationItem[];
  unreadCount: number;
  setAll: (items: NotificationItem[], unreadCount: number) => void;
  pushLive: (items: NotificationItem[]) => void;
  markReadLocally: (id: string) => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  items: [],
  unreadCount: 0,
  setAll: (items, unreadCount) => set({ items, unreadCount }),
  pushLive: (incoming) =>
    set((state) => ({ items: [...incoming, ...state.items].slice(0, 100), unreadCount: state.unreadCount + incoming.length })),
  markReadLocally: (id) =>
    set((state) => {
      const alreadyRead = state.items.find((n) => n.id === id)?.readAt;
      return {
        items: state.items.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n)),
        unreadCount: alreadyRead ? state.unreadCount : Math.max(0, state.unreadCount - 1),
      };
    }),
}));
