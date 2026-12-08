import {
  adminReportsQuery, adminRulesQuery, reportCreateSchema, reportPatchSchema, ruleCreateSchema, ruleUpdateSchema, todayKst,
} from '@saeteo/shared';
import type { Ctx } from '../context';
import { newId } from '../crypto';
import { isUniqueViolation } from '../db';
import { getAdapter } from '../policies';
import { notFound, ok, parseQuery, parseWith, readJson, validationError } from '../http';
import { serializeRule, type RuleRow } from '../rules-repo';
import { broadcast } from '../sse';

// 이 파일의 admin* 핸들러는 라우터에서 role = admin 이 확인된 뒤에만 호출된다(401/403 선처리).
// 관리자 API는 규칙·신고·수집 상태만 다루며 사용자 계획·메모·방 데이터는 노출하지 않는다(계약 1.5절 5항).

export async function listRules(ctx: Ctx): Promise<Response> {
  const q = parseQuery(adminRulesQuery, ctx.url);
  const where = q.includeInactive === 'true' ? '' : 'WHERE is_active = 1';
  const total = await ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM rules ${where}`);
  const rows = await ctx.db.all<RuleRow>(`SELECT * FROM rules ${where} ORDER BY sort_order, id LIMIT ? OFFSET ?`, q.limit, q.offset);
  return ok(rows.map(serializeRule), { total: total?.n ?? 0, limit: q.limit, offset: q.offset });
}

export async function updateRule(ctx: Ctx): Promise<Response> {
  const body = parseWith(ruleUpdateSchema, await readJson(ctx.req));
  const id = ctx.params.id!;
  // reviewedAt = 오늘(KST), version + 1, updatedBy/At 은 서버가 정한다(계약 2.7절 10번). 같은 값 저장도 재확인으로 보고 갱신한다.
  const r = await ctx.db.run(
    `UPDATE rules SET title = ?, reason = ?, category = ?, condition_json = ?, deadline_type = ?, deadline_days = ?, deadline_note = ?,
       source_name = ?, source_url = ?, is_active = ?, sort_order = ?, reviewed_at = ?, version = version + 1, updated_by = ?, updated_at = ?
     WHERE id = ?`,
    body.title, body.reason, body.category, JSON.stringify(body.condition), body.deadline.type, body.deadline.days, body.deadline.note,
    body.sourceName, body.sourceUrl, body.isActive ? 1 : 0, body.sortOrder, todayKst(ctx.now), ctx.user!.id, ctx.now.toISOString(), id,
  );
  if (r.changes === 0) throw notFound();
  const row = await ctx.db.first<RuleRow>('SELECT * FROM rules WHERE id = ?', id);
  if (!row) throw notFound();
  broadcast('rules_updated', { ruleIds: [id], at: ctx.now.toISOString() });
  return ok(serializeRule(row));
}

export async function createRule(ctx: Ctx): Promise<Response> {
  const body = parseWith(ruleCreateSchema, await readJson(ctx.req));
  const dup = () => validationError([{ field: 'id', code: 'invalid_format', message: '이미 존재하는 ID입니다.' }]);
  if (await ctx.db.first('SELECT 1 FROM rules WHERE id = ?', body.id)) throw dup();
  try {
    await ctx.db.run(
      `INSERT INTO rules (id, title, reason, category, condition_json, deadline_type, deadline_days, deadline_note, source_name, source_url,
         reviewed_at, is_active, sort_order, version, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      body.id, body.title, body.reason, body.category, JSON.stringify(body.condition), body.deadline.type, body.deadline.days, body.deadline.note,
      body.sourceName, body.sourceUrl, todayKst(ctx.now), body.isActive ? 1 : 0, body.sortOrder, ctx.user!.id, ctx.now.toISOString(),
    );
  } catch (e) {
    if (isUniqueViolation(e)) throw dup();
    throw e;
  }
  const row = await ctx.db.first<RuleRow>('SELECT * FROM rules WHERE id = ?', body.id);
  broadcast('rules_updated', { ruleIds: [body.id], at: ctx.now.toISOString() });
  return ok(serializeRule(row!), undefined, 201);
}

// --- 신고 ---
interface ReportRow {
  id: string; target_type: string; target_id: string | null; message: string; status: string;
  admin_note: string | null; created_at: string; updated_at: string;
}
const reportView = (r: ReportRow) => ({
  id: r.id, targetType: r.target_type, targetId: r.target_id, message: r.message, status: r.status,
  adminNote: r.admin_note, createdAt: r.created_at, updatedAt: r.updated_at, // 신고자 식별 정보는 포함하지 않는다
});

export async function createReport(ctx: Ctx): Promise<Response> {
  const body = parseWith(reportCreateSchema, await readJson(ctx.req));
  const id = newId('rpt');
  const nowIso = ctx.now.toISOString();
  await ctx.db.run(
    `INSERT INTO error_reports (id, user_id, target_type, target_id, message, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'received', ?, ?)`,
    id, ctx.user?.id ?? null, body.targetType, body.targetId ?? null, body.message, nowIso, nowIso,
  ); // message 본문은 로그에 남기지 않는다
  return ok({ id, status: 'received' }, undefined, 201);
}

export async function listReports(ctx: Ctx): Promise<Response> {
  const q = parseQuery(adminReportsQuery, ctx.url);
  const where = q.status ? 'WHERE status = ?' : '';
  const args = q.status ? [q.status] : [];
  const total = await ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM error_reports ${where}`, ...args);
  const rows = await ctx.db.all<ReportRow>(
    `SELECT id, target_type, target_id, message, status, admin_note, created_at, updated_at FROM error_reports ${where}
     ORDER BY created_at DESC, id LIMIT ? OFFSET ?`, ...args, q.limit, q.offset);
  return ok(rows.map(reportView), { total: total?.n ?? 0, limit: q.limit, offset: q.offset });
}

export async function patchReport(ctx: Ctx): Promise<Response> {
  const body = parseWith(reportPatchSchema, await readJson(ctx.req));
  const id = ctx.params.id!;
  const sets: string[] = [];
  const params: (string | number | null)[] = [];
  if (body.status !== undefined) { sets.push('status = ?'); params.push(body.status); }
  if (body.adminNote !== undefined) { sets.push('admin_note = ?'); params.push(body.adminNote); }
  sets.push('handled_by = ?', 'updated_at = ?');
  params.push(ctx.user!.id, ctx.now.toISOString());
  const r = await ctx.db.run(`UPDATE error_reports SET ${sets.join(', ')} WHERE id = ?`, ...params, id);
  if (r.changes === 0) throw notFound();
  const row = await ctx.db.first<ReportRow>(
    'SELECT id, target_type, target_id, message, status, admin_note, created_at, updated_at FROM error_reports WHERE id = ?', id);
  return ok(reportView(row!));
}

export async function policyStatus(ctx: Ctx): Promise<Response> {
  const key = getAdapter(ctx.env).sourceKey;
  const s = await ctx.db.first<{
    last_attempt_at: string | null; last_success_at: string | null; last_status: string; last_error_kind: string | null;
  }>('SELECT last_attempt_at, last_success_at, last_status, last_error_kind FROM policy_sync_status WHERE source_key = ?', key);
  const c = await ctx.db.first<{ n: number; exp: string | null }>(
    'SELECT COUNT(*) AS n, MAX(expires_at) AS exp FROM policies WHERE source_key = ?', key);
  return ok({
    sources: [{
      sourceKey: key,
      lastAttemptAt: s?.last_attempt_at ?? null,
      lastSuccessAt: s?.last_success_at ?? null,
      lastStatus: s?.last_status ?? 'never',
      lastErrorKind: s?.last_error_kind ?? null,
      cachedItemCount: c?.n ?? 0,
      cacheExpiresAt: c?.exp ?? null,
    }],
  });
}
