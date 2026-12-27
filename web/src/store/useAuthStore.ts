import { create } from 'zustand';

interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  setAccessToken: (token: string) => void;
  setUser: (user: AuthUser) => void;
  clear: () => void;
}

// Deliberately in-memory only (no zustand `persist` middleware, no
// localStorage) — keeping the access token out of any browser storage an
// XSS payload could read narrows the blast radius of that class of bug.
// The httpOnly refresh cookie (set by the API, invisible to JS) is what
// survives a page reload; apiClient.ts silently re-derives a fresh access
// token from it on the first request after reload.
export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  setAccessToken: (accessToken) => set({ accessToken }),
  setUser: (user) => set({ user }),
  clear: () => set({ accessToken: null, user: null }),
}));
