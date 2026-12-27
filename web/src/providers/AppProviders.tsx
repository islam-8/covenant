'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import { useNotificationStore } from '@/store/useNotificationStore';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:4000';

function WebSocketBridge() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const pushLive = useNotificationStore((s) => s.pushLive);

  useEffect(() => {
    if (!accessToken) return;
    const socket = new WebSocket(`${WS_URL}/ws?token=${encodeURIComponent(accessToken)}`);

    socket.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'notification') pushLive(parsed.notifications);
      } catch {
        // ignore malformed frames
      }
    };

    const heartbeat = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'ping' }));
    }, 25000);

    return () => {
      clearInterval(heartbeat);
      socket.close();
    };
  }, [accessToken, pushLive]);

  return null;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1 } } }));

  return (
    <QueryClientProvider client={queryClient}>
      <WebSocketBridge />
      {children}
    </QueryClientProvider>
  );
}
