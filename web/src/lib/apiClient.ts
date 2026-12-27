import { useAuthStore } from '@/store/useAuthStore';
import type { Contract, ContractClause, NotificationItem, ObligationEvent } from './schemas';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  skipAuthRetry?: boolean;
}

async function rawRequest(path: string, options: RequestOptions = {}): Promise<Response> {
  const accessToken = useAuthStore.getState().accessToken;
  return fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    credentials: 'include', // sends the httpOnly refresh cookie for /auth/refresh
    headers: { 'content-type': 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await rawRequest(path, options);

  // Transparent access-token refresh on a single 401, using the httpOnly
  // refresh cookie — one retry only, to avoid an infinite loop if refresh
  // itself is failing.
  if (response.status === 401 && !options.skipAuthRetry) {
    const refreshed = await rawRequest('/api/v1/auth/refresh', { method: 'POST' });
    if (refreshed.ok) {
      const { accessToken } = await refreshed.json();
      useAuthStore.getState().setAccessToken(accessToken);
      response = await rawRequest(path, { ...options, skipAuthRetry: true });
    } else {
      useAuthStore.getState().clear();
    }
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: { code: 'UNKNOWN', message: response.statusText } }));
    throw new ApiError(response.status, payload.error?.code ?? 'UNKNOWN', payload.error?.message ?? 'Request failed');
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const apiClient = {
  auth: {
    register: (input: { orgName: string; email: string; password: string; fullName: string }) =>
      request<{ accessToken: string }>('/api/v1/auth/register', { method: 'POST', body: input }),
    login: (input: { email: string; password: string }) =>
      request<{ accessToken: string }>('/api/v1/auth/login', { method: 'POST', body: input }),
    logout: () => request<void>('/api/v1/auth/logout', { method: 'POST' }),
  },
  contracts: {
    list: (params: { status?: string; q?: string; page?: number } = {}) => {
      const qs = new URLSearchParams(params as Record<string, string>).toString();
      return request<{ items: Contract[]; total: number }>(`/api/v1/contracts${qs ? `?${qs}` : ''}`);
    },
    get: (id: string) =>
      request<{ contract: Contract; clauses: ContractClause[]; obligations: ObligationEvent[]; documents: unknown[] }>(`/api/v1/contracts/${id}`),
    create: (input: Record<string, unknown>) => request<Contract>('/api/v1/contracts', { method: 'POST', body: input }),
    update: (id: string, input: Record<string, unknown>) => request<Contract>(`/api/v1/contracts/${id}`, { method: 'PATCH', body: input }),
    remove: (id: string) => request<void>(`/api/v1/contracts/${id}`, { method: 'DELETE' }),
    requestUploadUrl: (contractId: string, input: { filename: string; contentType: string; sizeBytes: number }) =>
      request<{ documentId: string; uploadUrl: string }>(`/api/v1/contracts/${contractId}/documents/upload-url`, { method: 'POST', body: input }),
    confirmUpload: (documentId: string) => request<{ status: string }>(`/api/v1/documents/${documentId}/confirm`, { method: 'POST' }),
  },
  obligations: {
    list: () => request<ObligationEvent[]>('/api/v1/obligations'),
    updateStatus: (id: string, status: string) => request(`/api/v1/obligations/${id}`, { method: 'PATCH', body: { status } }),
  },
  notifications: {
    list: () => request<{ items: NotificationItem[]; unreadCount: number }>('/api/v1/notifications'),
    markRead: (id: string) => request(`/api/v1/notifications/${id}/read`, { method: 'PATCH' }),
  },
  billing: {
    checkout: (plan: string) => request<{ url: string }>('/api/v1/billing/checkout-session', { method: 'POST', body: { plan } }),
    portal: () => request<{ url: string }>('/api/v1/billing/portal-session', { method: 'POST' }),
    subscription: () => request('/api/v1/billing/subscription'),
  },
};

export async function uploadFileToPresignedUrl(uploadUrl: string, file: File): Promise<void> {
  const response = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': file.type }, body: file });
  if (!response.ok) throw new Error('Upload to storage failed');
}
