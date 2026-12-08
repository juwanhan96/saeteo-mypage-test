import type { Ctx } from './context';
import { forbidden, unauthorized } from './http';
import * as admin from './handlers/admin';
import * as auth from './handlers/auth';
import { createContact } from './handlers/contact';
import * as plans from './handlers/plans';
import * as pub from './handlers/public';
import { sseResponse } from './sse';
import * as support from './handlers/support';

type Access = 'public' | 'user' | 'admin';
type Handler = (ctx: Ctx) => Response | Promise<Response>;
interface Route { method: string; segments: string[]; access: Access; handler: Handler; label: string }

const routes: Route[] = [];
function add(method: string, path: string, access: Access, handler: Handler): void {
  routes.push({ method, segments: path.split('/').filter(Boolean), access, handler, label: `${method} ${path}` });
}

add('GET', '/api/options', 'public', () => pub.options());
add('POST', '/api/compare', 'public', pub.compare);
add('GET', '/api/policies', 'public', pub.policiesList);
add('GET', '/api/events', 'public', (ctx) => sseResponse(ctx.req.signal));
add('GET', '/api/me', 'public', auth.me);
add('POST', '/api/auth/signup', 'public', auth.signup);
add('POST', '/api/auth/login', 'public', auth.login);
add('POST', '/api/auth/logout', 'public', auth.logout);
add('POST', '/api/reports', 'public', admin.createReport); // 로그인 선택: 세션이 있으면 user_id 기록
add('POST', '/api/contact', 'public', createContact);
add('POST', '/api/support', 'public', support.createSupport);
add('GET', '/api/support', 'user', (ctx) => support.listSupport(ctx));
add('GET', '/api/admin/support', 'admin', (ctx) => support.listSupport(ctx, true));
add('PATCH', '/api/admin/support/:id', 'admin', support.patchSupport);
add('POST', '/api/admin/support/:id/email', 'admin', support.emailSupport);

add('POST', '/api/plans', 'user', plans.createPlan);
add('GET', '/api/plans', 'user', plans.listPlans);
add('GET', '/api/plans/:id', 'user', plans.getPlan);
add('DELETE', '/api/plans/:id', 'user', plans.deletePlan);
add('PATCH', '/api/plans/:id/tasks/:taskId', 'user', plans.patchTask);

add('GET', '/api/admin/rules', 'admin', admin.listRules);
add('POST', '/api/admin/rules', 'admin', admin.createRule);
add('PUT', '/api/admin/rules/:id', 'admin', admin.updateRule);
add('GET', '/api/admin/reports', 'admin', admin.listReports);
add('PATCH', '/api/admin/reports/:id', 'admin', admin.patchReport);
add('GET', '/api/admin/policy-status', 'admin', admin.policyStatus);

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export interface Match { route: Route; params: Record<string, string> }

/** 경로·메서드가 정의되지 않았거나 ID 형식이 아니면 null (→ 404). */
export function matchRoute(method: string, pathname: string): Match | null {
  const parts = pathname.split('/').filter(Boolean);
  for (const route of routes) {
    if (route.method !== method || route.segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let okMatch = true;
    for (let i = 0; i < parts.length; i++) {
      const seg = route.segments[i]!;
      if (seg.startsWith(':')) {
        if (!ID_RE.test(parts[i]!)) { okMatch = false; break; }
        params[seg.slice(1)] = parts[i]!;
      } else if (seg !== parts[i]) { okMatch = false; break; }
    }
    if (okMatch) return { route, params };
  }
  return null;
}

/** 검사 순서: 인증(401) → 권한(403) → (핸들러 안에서) 입력 검증(400) → 소유자/존재(404). */
export function authorize(access: Access, ctx: Ctx): void {
  if (access === 'public') return;
  if (!ctx.user) throw unauthorized();
  if (access === 'admin' && ctx.user.role !== 'admin') throw forbidden();
}
