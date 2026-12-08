import type { ApiErrorBody, ErrorCode, FieldError } from './shared';

// API 주소는 비밀값이 아니다. 기본값은 루트 `npm run dev`(wrangler 로컬)의 주소.
export const API_BASE: string = (import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:8787').replace(/\/+$/, '');

export type ClientErrorCode = ErrorCode | 'network' | 'timeout' | 'bad_response';

/** 공통 envelope(API-CONTRACT 1.2)의 error 를 던질 수 있는 형태로 바꾼 것. 사용자 문구는 lib/messages.ts 가 code 기준으로 정한다. */
export class ApiRequestError extends Error {
  constructor(
    public readonly code: ClientErrorCode,
    public readonly status: number,
    public readonly fields: FieldError[] = [],
    public readonly retryable = false,
    public readonly requestId: string | null = null,
  ) {
    super(code); // 사용자에게 보이는 문구로 쓰지 않는다(내부 코드 노출 금지).
  }
}

export interface ApiResult<T, M = Record<string, unknown>> {
  data: T;
  meta: M | undefined;
}

interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  headers?: Record<string, string>;
  signal?: AbortSignal | undefined;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 15_000;

export async function request<T, M = Record<string, unknown>>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  opts: RequestOptions = {},
): Promise<ApiResult<T, M>> {
  const url = new URL(API_BASE + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort);

  try {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        credentials: 'include', // 쿠키 세션: 모든 요청에 포함
        headers: { ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}), ...opts.headers },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : null,
        signal: controller.signal,
      });
    } catch (e) {
      if (opts.signal?.aborted) throw e; // 호출자가 취소: 오류로 취급하지 않고 그대로 전달
      throw new ApiRequestError(timedOut ? 'timeout' : 'network', 0, [], true);
    }

    if (res.status === 204) return { data: undefined as T, meta: undefined };

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new ApiRequestError('bad_response', res.status, [], res.status >= 500);
    }

    if (!res.ok) {
      const err = (json as Partial<ApiErrorBody> | null)?.error;
      if (err && typeof err.code === 'string') {
        throw new ApiRequestError(err.code, res.status, err.fields ?? [], err.retryable === true, err.requestId ?? null);
      }
      throw new ApiRequestError('bad_response', res.status, [], res.status >= 500);
    }
    const body = json as { data: T; meta?: M };
    return { data: body.data, meta: body.meta };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export const isAbort = (e: unknown): boolean => e instanceof DOMException && e.name === 'AbortError';

/** 필드 오류 배열 → { 'before.regionCode': FieldError } */
export function fieldMap(e: unknown): Record<string, FieldError> {
  const out: Record<string, FieldError> = {};
  if (e instanceof ApiRequestError) for (const f of e.fields) if (!(f.field in out)) out[f.field] = f;
  return out;
}
