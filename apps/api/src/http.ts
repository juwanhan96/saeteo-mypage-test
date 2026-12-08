import type { ApiErrorBody, ErrorCode, FieldError } from '@saeteo/shared';
import { LIMITS, toFieldErrors } from '@saeteo/shared';
import type { z } from 'zod';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly fields?: FieldError[],
    public readonly retryable = false,
  ) {
    super(message);
  }
}

export const unauthorized = () => new ApiError(401, 'unauthorized', '로그인이 필요합니다.');
export const forbidden = (m = '권한이 없습니다.') => new ApiError(403, 'forbidden', m);
export const notFound = () => new ApiError(404, 'not_found', '찾을 수 없습니다.');
export const validationError = (fields: FieldError[]) =>
  new ApiError(400, 'validation_error', '입력값이 올바르지 않습니다.', fields);
export const upstreamError = () => new ApiError(502, 'upstream_error', '외부 서비스를 사용할 수 없습니다.', undefined, true);

export function errorResponse(e: ApiError, requestId: string): Response {
  const body: ApiErrorBody = {
    error: { code: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}), retryable: e.retryable, requestId },
  };
  return json(body, e.status);
}

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

export const ok = <T>(data: T, meta?: Record<string, unknown>, status = 200) =>
  json(meta ? { data, meta } : { data }, status);
export const noContent = (headers: HeadersInit = {}) => new Response(null, { status: 204, headers });

const tooLarge = () => validationError([{ field: '(body)', code: 'too_long', message: '요청 본문이 너무 큽니다.' }]);

/** 본문 읽기: 64KB 상한, JSON 파싱 실패는 validation_error. */
export async function readJson(req: Request): Promise<unknown> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > LIMITS.bodyMaxBytes) throw tooLarge();
  const text = await req.text();
  if (new TextEncoder().encode(text).length > LIMITS.bodyMaxBytes) throw tooLarge();
  if (text.trim() === '') throw validationError([{ field: '(body)', code: 'required', message: '본문이 필요합니다.' }]);
  try {
    return JSON.parse(text);
  } catch {
    throw validationError([{ field: '(body)', code: 'invalid_format', message: 'JSON 형식이 올바르지 않습니다.' }]);
  }
}

export function parseWith<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw validationError(toFieldErrors(r.error, input));
  return r.data;
}

export function parseQuery<S extends z.ZodType>(schema: S, url: URL): z.output<S> {
  const obj: Record<string, string> = {};
  for (const [k, v] of url.searchParams) obj[k] = v;
  return parseWith(schema, obj);
}

export function cookieValue(req: Request, name: string): string | null {
  const header = req.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
