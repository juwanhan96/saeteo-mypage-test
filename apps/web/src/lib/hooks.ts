import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbort } from './api';
import { SERVICE_NAME } from './copy';

export type LoadState<T> =
  | { status: 'loading'; data: T | null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'error'; data: T | null; error: unknown };

/**
 * 데이터 조회 훅. deps 가 바뀌거나 reload() 하면 다시 조회한다.
 * 재조회(reload) 중에는 기존 data 를 유지한 채 status 만 loading 이 된다(깜빡임 최소화).
 * silent reload(재연결 시 조용한 재조회)는 status 를 바꾸지 않는다.
 */
export function useLoad<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]): LoadState<T> & { reload: (silent?: boolean) => void } {
  const [state, setState] = useState<LoadState<T>>({ status: 'loading', data: null, error: null });
  const [tick, setTick] = useState(0);
  const silentRef = useRef(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    const c = new AbortController();
    if (!silentRef.current) setState((s) => ({ status: 'loading', data: s.data, error: null }));
    silentRef.current = false;
    fnRef.current(c.signal).then(
      (data) => setState({ status: 'ready', data, error: null }),
      (error: unknown) => {
        if (c.signal.aborted || isAbort(error)) return;
        setState((s) => ({ status: 'error', data: s.data, error }));
      },
    );
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback((silent = false) => {
    silentRef.current = silent;
    setTick((t) => t + 1);
  }, []);
  return { ...state, reload };
}

export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · ${SERVICE_NAME}`;
  }, [title]);
}

/** 입력값을 브라우저에 임시 보관(민감정보 아님). 저장소 접근이 막힌 환경에서도 오류 없이 동작한다. */
export function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
export function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 실패는 무시: 화면 상태로는 계속 사용할 수 있다 */
  }
}
export function removeKey(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* noop */
  }
}
