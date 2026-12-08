import {
  REGIONS, buildSummary, computeDeadline, createPlanSchema, evaluateRules, plansListQuery, taskPatchSchema, todayKst,
} from '@saeteo/shared';
import type { CompareInput } from '@saeteo/shared';
import type { Ctx } from '../context';
import { newId } from '../crypto';
import { isUniqueViolation, type Db } from '../db';
import { noContent, notFound, ok, parseQuery, parseWith, readJson, unauthorized, validationError } from '../http';
import { loadActiveRules, toRuleForEval, type RuleRow } from '../rules-repo';

interface PlanRow {
  id: string;
  user_id: string;
  title: string | null;
  move_date: string;
  before_region_code: string;
  before_household_type: string;
  before_housing_type: string;
  after_region_code: string;
  after_household_type: string;
  after_housing_type: string;
  age: number | null;
  created_at: string;
  updated_at: string;
}

interface TaskRow extends RuleRow {
  task_id: string;
  rule_id: string;
  check_state: 'applicable' | 'needs_check';
  status: 'todo' | 'done' | 'hold' | 'not_applicable';
  memo: string | null;
  rule_version_seen: number;
  task_updated_at: string;
}

const TASK_SELECT = `SELECT t.id AS task_id, t.rule_id, t.check_state, t.status, t.memo, t.rule_version_seen, t.updated_at AS task_updated_at,
    r.id, r.title, r.reason, r.category, r.condition_json, r.deadline_type, r.deadline_days, r.deadline_note, r.source_name,
    r.source_url, r.reviewed_at, r.is_active, r.sort_order, r.version, r.updated_by, r.updated_at
  FROM plan_tasks t JOIN rules r ON r.id = t.rule_id`;

export function requireUser(ctx: Ctx) {
  if (!ctx.user) throw unauthorized();
  return ctx.user;
}

function progress(statuses: string[]) {
  const total = statuses.length;
  const count = (s: string) => statuses.filter((x) => x === s).length;
  const done = count('done');
  const notApplicable = count('not_applicable');
  const denom = total - notApplicable;
  return { total, done, hold: count('hold'), notApplicable, percent: denom <= 0 ? 0 : Math.round((done / denom) * 100) };
}

const planInput = (p: PlanRow): CompareInput => ({
  moveDate: p.move_date,
  before: { regionCode: p.before_region_code, householdType: p.before_household_type, housingType: p.before_housing_type },
  after: { regionCode: p.after_region_code, householdType: p.after_household_type, housingType: p.after_housing_type },
  ...(p.age !== null ? { age: p.age } : {}),
});

function taskView(t: TaskRow, moveDate: string, today: string) {
  const deadline = computeDeadline({ type: t.deadline_type, days: t.deadline_days, note: t.deadline_note }, moveDate);
  return {
    id: t.task_id,
    ruleId: t.rule_id,
    category: t.category,
    title: t.title,
    reason: t.reason,
    deadline,
    overdue: deadline.dueDate !== null && deadline.dueDate < today,
    sourceName: t.source_name,
    sourceUrl: t.source_url,
    reviewedAt: t.reviewed_at,
    checkState: t.check_state,
    status: t.status,
    memo: t.memo,
    ruleUpdated: t.version > t.rule_version_seen,
    ruleInactive: t.is_active === 0,
    updatedAt: t.task_updated_at,
  };
}

/** 소유자 조건을 쿼리 자체에 넣어 조회한다(계약 1.5절). 없거나 타인 소유면 null. */
const findOwnedPlan = (db: Db, userId: string, planId: string) =>
  db.first<PlanRow>('SELECT * FROM move_plans WHERE id = ? AND user_id = ?', planId, userId);

async function planDetail(db: Db, plan: PlanRow, today: string) {
  const tasks = await db.all<TaskRow>(`${TASK_SELECT} WHERE t.plan_id = ? ORDER BY r.sort_order, r.id`, plan.id);
  const input = planInput(plan);
  return {
    id: plan.id,
    title: plan.title,
    input,
    summary: buildSummary(input),
    tasks: tasks.map((t) => taskView(t, plan.move_date, today)),
    progress: progress(tasks.map((t) => t.status)),
    createdAt: plan.created_at,
    updatedAt: plan.updated_at,
  };
}

export async function createPlan(ctx: Ctx): Promise<Response> {
  const user = requireUser(ctx);
  const today = todayKst(ctx.now);
  const body = parseWith(createPlanSchema(today), await readJson(ctx.req));

  const idemKey = ctx.req.headers.get('idempotency-key');
  if (idemKey !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(idemKey))
    throw validationError([{ field: 'Idempotency-Key', code: 'invalid_format', message: '1~64자의 영문·숫자·_- 이어야 합니다.' }]);

  const existing = async () => {
    if (idemKey === null) return null;
    const p = await ctx.db.first<PlanRow>('SELECT * FROM move_plans WHERE user_id = ? AND idempotency_key = ?', user.id, idemKey);
    return p ? ok(await planDetail(ctx.db, p, today)) : null; // 재시도: 처음 만든 계획을 200으로
  };
  const replay = await existing();
  if (replay) return replay;

  const input = body.input;
  const rules = await loadActiveRules(ctx.db);
  const checklist = evaluateRules(rules.map(toRuleForEval), input, today);
  const versionOf = new Map(rules.map((r) => [r.id, r.version]));
  const nowIso = ctx.now.toISOString();
  const planId = newId('pln');
  const regionName = REGIONS.find((r) => r.code === input.after.regionCode)?.name ?? '';
  const title = body.title ?? `${regionName} 이사`;

  const stmts = [
    ctx.db.stmt(
      `INSERT INTO move_plans (id, user_id, title, move_date, before_region_code, before_household_type, before_housing_type,
         after_region_code, after_household_type, after_housing_type, age, idempotency_key, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      planId, user.id, title, input.moveDate, input.before.regionCode, input.before.householdType, input.before.housingType,
      input.after.regionCode, input.after.householdType, input.after.housingType, input.age ?? null, idemKey, nowIso, nowIso,
    ),
    ...checklist.map((c) =>
      ctx.db.stmt(
        `INSERT INTO plan_tasks (id, plan_id, rule_id, check_state, status, memo, rule_version_seen, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'todo', NULL, ?, ?, ?)`,
        newId('tsk'), planId, c.ruleId, c.state, versionOf.get(c.ruleId) ?? 1, nowIso, nowIso,
      ),
    ),
  ];
  try {
    await ctx.db.batch(stmts); // 계획 + 업무를 한 트랜잭션으로
  } catch (e) {
    if (isUniqueViolation(e)) {
      const again = await existing(); // 같은 Idempotency-Key의 동시 요청
      if (again) return again;
    }
    throw e;
  }
  const plan = await findOwnedPlan(ctx.db, user.id, planId);
  if (!plan) throw new Error('plan_missing_after_insert');
  return ok(await planDetail(ctx.db, plan, today), undefined, 201);
}

export async function listPlans(ctx: Ctx): Promise<Response> {
  const user = requireUser(ctx);
  const q = parseQuery(plansListQuery, ctx.url);
  const total = await ctx.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM move_plans WHERE user_id = ?', user.id);
  const rows = await ctx.db.all<PlanRow & { n_total: number; n_done: number; n_hold: number; n_na: number }>(
    `SELECT p.*,
       (SELECT COUNT(*) FROM plan_tasks WHERE plan_id = p.id) AS n_total,
       (SELECT COUNT(*) FROM plan_tasks WHERE plan_id = p.id AND status = 'done') AS n_done,
       (SELECT COUNT(*) FROM plan_tasks WHERE plan_id = p.id AND status = 'hold') AS n_hold,
       (SELECT COUNT(*) FROM plan_tasks WHERE plan_id = p.id AND status = 'not_applicable') AS n_na
     FROM move_plans p WHERE p.user_id = ? ORDER BY p.created_at DESC, p.id LIMIT ? OFFSET ?`,
    user.id, q.limit, q.offset,
  );
  const data = rows.map((p) => {
    const denom = p.n_total - p.n_na;
    return {
      id: p.id,
      title: p.title,
      moveDate: p.move_date,
      afterRegionCode: p.after_region_code,
      progress: {
        total: p.n_total, done: p.n_done, hold: p.n_hold, notApplicable: p.n_na,
        percent: denom <= 0 ? 0 : Math.round((p.n_done / denom) * 100),
      },
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  });
  return ok(data, { total: total?.n ?? 0, limit: q.limit, offset: q.offset });
}

export async function getPlan(ctx: Ctx): Promise<Response> {
  const user = requireUser(ctx);
  const plan = await findOwnedPlan(ctx.db, user.id, ctx.params.id!);
  if (!plan) throw notFound();
  return ok(await planDetail(ctx.db, plan, todayKst(ctx.now)));
}

export async function patchTask(ctx: Ctx): Promise<Response> {
  const user = requireUser(ctx);
  const body = parseWith(taskPatchSchema, await readJson(ctx.req));
  const planId = ctx.params.id!;
  const taskId = ctx.params.taskId!;
  const plan = await findOwnedPlan(ctx.db, user.id, planId);
  if (!plan) throw notFound();

  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (body.status !== undefined) { sets.push('status = ?'); params.push(body.status); }
  if (body.memo !== undefined) {
    const memo = body.memo === null || body.memo.trim() === '' ? null : body.memo; // 공백만이면 null
    sets.push('memo = ?');
    params.push(memo);
  }
  sets.push('rule_version_seen = (SELECT version FROM rules WHERE id = plan_tasks.rule_id)', 'updated_at = ?');
  params.push(ctx.now.toISOString());
  // 계획에 속한 업무만(다른 계획의 taskId 우회 차단) — plan_id 조건과 소유자 서브쿼리를 UPDATE 자체에 넣는다.
  const r = await ctx.db.run(
    `UPDATE plan_tasks SET ${sets.join(', ')}
     WHERE id = ? AND plan_id = ? AND plan_id IN (SELECT id FROM move_plans WHERE id = ? AND user_id = ?)`,
    ...params, taskId, planId, planId, user.id,
  );
  if (r.changes === 0) throw notFound();

  const today = todayKst(ctx.now);
  const task = await ctx.db.first<TaskRow>(`${TASK_SELECT} WHERE t.id = ?`, taskId);
  const all = await ctx.db.all<{ status: string }>('SELECT status FROM plan_tasks WHERE plan_id = ?', planId);
  if (!task) throw notFound();
  return ok({ task: taskView(task, plan.move_date, today), progress: progress(all.map((a) => a.status)) });
}

export async function deletePlan(ctx: Ctx): Promise<Response> {
  const user = requireUser(ctx);
  const planId = ctx.params.id!;
  if (!(await findOwnedPlan(ctx.db, user.id, planId))) throw notFound();
  // 외래 키 강제 여부와 무관하게 하위 데이터를 명시적으로 지운다(계약 3절 설계 메모). 한 트랜잭션.
  const room = '(SELECT id FROM rooms WHERE plan_id = ?)';
  await ctx.db.batch([
    ctx.db.stmt(`DELETE FROM room_openings WHERE room_id IN ${room}`, planId),
    ctx.db.stmt(`DELETE FROM furniture_items WHERE room_id IN ${room}`, planId),
    ctx.db.stmt(`DELETE FROM passages WHERE room_id IN ${room}`, planId),
    ctx.db.stmt('DELETE FROM rooms WHERE plan_id = ?', planId),
    ctx.db.stmt('DELETE FROM plan_tasks WHERE plan_id = ?', planId),
    ctx.db.stmt('DELETE FROM move_plans WHERE id = ? AND user_id = ?', planId, user.id),
  ]);
  return noContent();
}
