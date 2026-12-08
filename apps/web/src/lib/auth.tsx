import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './endpoints';
import type { User } from './types';

type Status = 'loading' | 'ready' | 'error';
interface AuthState {
  status: Status;
  user: User | null;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, displayName?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);

  const refresh = useCallback(async () => {
    try {
      setUser(await api.me());
      setStatus('ready');
    } catch {
      // 로그인 상태를 확인하지 못해도 비회원 흐름은 계속 쓸 수 있게 둔다.
      setUser(null);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      refresh,
      login: async (email, password) => {
        setUser(await api.login(email, password));
        setStatus('ready');
      },
      signup: async (email, password, displayName) => {
        setUser(await api.signup(email, password, displayName));
        setStatus('ready');
      },
      logout: async () => {
        await api.logout();
        setUser(null);
        setStatus('ready');
      },
    }),
    [status, user, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider 가 필요해요');
  return c;
}
