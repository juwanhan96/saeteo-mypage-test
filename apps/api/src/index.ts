import { loadSessionUser } from './auth';
import type { Ctx } from './context';
import { Db } from './db';
import type { Env } from './env';
import { ApiError, errorResponse, forbidden, notFound } from './http';
import { authorize, matchRoute } from './router';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(origin: string | null, allowed: string[]): Record<string, string> {
  if (!origin || !allowed.includes(origin)) return {};
  return { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'Origin' };
}

function withHeaders(res: Response, extra: Record<string, string>): Response {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(extra)) r.headers.set(k, v);
  return r;
}

export default {
  async fetch(req: Request, env: Env, exec?: ExecutionContext): Promise<Response> {
    const started = Date.now();
    const requestId = `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const url = new URL(req.url);
    const origin = req.headers.get('origin');
    const allowed = allowedOrigins(env);
    const cors = corsHeaders(origin, allowed);
    let status = 500;
    let userId: string | null = null;
    let label = `${req.method} ${url.pathname}`;

    try {
      if (req.method === 'OPTIONS') {
        status = 204;
        return new Response(null, {
          status,
          headers: {
            ...cors,
            'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
            'access-control-allow-headers': 'content-type,idempotency-key',
            'access-control-max-age': '600',
          },
        });
      }

      // CSRF 방어: 쿠키 인증이므로 상태 변경 요청의 Origin이 있으면 허용 목록(또는 같은 origin)이어야 한다.
      if (UNSAFE.has(req.method) && origin && origin !== url.origin && !allowed.includes(origin)) throw forbidden('허용되지 않은 출처입니다.');

      const match = matchRoute(req.method, url.pathname);
      if (!match) throw notFound();
      label = match.route.label;

      const db = new Db(env.DB);
      const now = new Date();
      const ctx: Ctx = { req, env, db, url, params: match.params, user: null, requestId, now };
      if (exec) ctx.waitUntil = (task) => exec.waitUntil(task);
      ctx.user = await loadSessionUser(db, req, now.toISOString());
      userId = ctx.user?.id ?? null;
      authorize(match.route.access, ctx);

      const res = await match.route.handler(ctx);
      status = res.status;
      return withHeaders(res, {
        ...cors,
        'x-content-type-options': 'nosniff',
        ...(res.headers.get('content-type')?.startsWith('text/event-stream') ? {} : { 'cache-control': 'no-store' }),
      });
    } catch (e) {
      let apiErr: ApiError;
      if (e instanceof ApiError) {
        apiErr = e;
      } else {
        // 상세는 서버 로그에만. 요청 본문·SQL 바인딩 값은 기록하지 않는다.
        console.error(JSON.stringify({ level: 'error', msg: 'unhandled', requestId, name: e instanceof Error ? e.name : 'unknown', detail: e instanceof Error ? e.message.slice(0, 300) : '' }));
        apiErr = new ApiError(500, 'internal_error', '서버 오류가 발생했습니다.');
      }
      status = apiErr.status;
      return withHeaders(errorResponse(apiErr, requestId), { ...cors, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    } finally {
      // 로그: requestId, 라우트, 상태, 내부 사용자 ID만 (이메일·본문·쿠키·토큰 금지)
      console.log(JSON.stringify({ requestId, route: label, status, userId, ms: Date.now() - started }));
    }
  },
};
