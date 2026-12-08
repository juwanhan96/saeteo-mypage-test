import {
  HOUSEHOLD_TYPES, HOUSING_TYPES, LIMITS, REGIONS, buildSummary, buildWarnings, compareInputSchema, diffDays,
  evaluateRules, policiesQuery, todayKst,
} from '@saeteo/shared';
import type { Ctx } from '../context';
import { ok, parseQuery, parseWith, readJson, upstreamError } from '../http';
import { getPolicies } from '../policies/service';
import { getAdapter } from '../policies';
import { loadActiveRules, toRuleForEval } from '../rules-repo';

/** 정책 수집을 응답 뒤로 미룰 수 있으면 미룬다(전체 수집은 요청 제한 시간 안에 끝나지 않음). */
const schedulerOf = (ctx: Ctx) => (ctx.waitUntil ? { schedule: ctx.waitUntil } : {});

export function options(): Response {
  return ok({
    regions: REGIONS,
    householdTypes: HOUSEHOLD_TYPES,
    housingTypes: HOUSING_TYPES,
  });
}

export async function compare(ctx: Ctx): Promise<Response> {
  const today = todayKst(ctx.now);
  const input = parseWith(compareInputSchema(today), await readJson(ctx.req));

  const rules = await loadActiveRules(ctx.db);
  const checklist = evaluateRules(rules.map(toRuleForEval), input, today, (id) =>
    console.warn(JSON.stringify({ level: 'warn', msg: 'invalid_rule_condition', ruleId: id, requestId: ctx.requestId })),
  );

  // 정책 영역만 저하: 어떤 실패든 compare는 200을 유지한다(PRD §3 신뢰성).
  // 후보가 수백 건이라 상위 LIMITS.policyPreview건과 전체 건수(total)만 담는다. 나머지는 GET /api/policies(offset)로 더 불러온다.
  let policies: { status: 'ok' | 'empty' | 'unavailable'; fetchedAt: string | null; stale: boolean; total: number; items: unknown[] };
  try {
    const p = await getPolicies(ctx.db, getAdapter(ctx.env), { regionCode: input.after.regionCode, ...(input.age !== undefined ? { age: input.age } : {}) }, ctx.now, schedulerOf(ctx));
    policies = { status: p.status, fetchedAt: p.fetchedAt, stale: p.stale, total: p.items.length, items: p.items.slice(0, LIMITS.policyPreview) };
  } catch (e) {
    console.error(JSON.stringify({ level: 'error', msg: 'policies_failed', requestId: ctx.requestId, name: e instanceof Error ? e.name : 'unknown' }));
    policies = { status: 'unavailable', fetchedAt: null, stale: false, total: 0, items: [] };
  }

  const info = await ctx.db.first<{ title: string; body: string; source_name: string; source_url: string; reviewed_at: string }>(
    'SELECT title, body, source_name, source_url, reviewed_at FROM region_infos WHERE region_code = ?',
    input.after.regionCode,
  );

  return ok(
    {
      summary: buildSummary(input),
      warnings: buildWarnings(input.moveDate, today, LIMITS.farPastDays, diffDays),
      checklist,
      policies,
      regionInfo: info
        ? { title: info.title, body: info.body, sourceName: info.source_name, sourceUrl: info.source_url, reviewedAt: info.reviewed_at }
        : null,
    },
    { ruleCount: rules.length },
  );
}

export async function policiesList(ctx: Ctx): Promise<Response> {
  const q = parseQuery(policiesQuery, ctx.url);
  const outcome = await getPolicies(ctx.db, getAdapter(ctx.env), { regionCode: q.regionCode, age: q.age, q: q.q }, ctx.now, schedulerOf(ctx));
  if (outcome.status === 'unavailable') throw upstreamError(); // 쓸 수 있는 캐시가 전혀 없을 때만
  const page = outcome.items.slice(q.offset, q.offset + q.limit);
  return ok(page, { total: outcome.items.length, limit: q.limit, offset: q.offset, fetchedAt: outcome.fetchedAt, stale: outcome.stale });
}
