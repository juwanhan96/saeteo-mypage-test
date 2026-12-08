import { z } from 'zod';
import type { Ctx } from '../context';
import { newId } from '../crypto';
import { ApiError, notFound, ok, parseQuery, parseWith, readJson } from '../http';
import { sendSupportReply } from '../support-mail';

export const supportCreateSchema = z.strictObject({
  category: z.enum(['question', 'error', 'suggestion']),
  targetType: z.enum(['rule', 'policy', 'other']).default('other'),
  targetId: z.string().min(1).max(64).optional(),
  message: z.string().trim().min(1).max(2000),
  replyEmail: z.string().trim().max(254).pipe(z.email()).optional(),
});
export const supportPatchSchema = z.strictObject({
  status: z.enum(['received', 'in_review', 'resolved', 'rejected']),
  reply: z.string().trim().max(3000).nullable(),
  adminNote: z.string().trim().max(500).nullable(),
}).refine(v => !['resolved', 'rejected'].includes(v.status) || !!v.reply, { path: ['reply'], message: '처리 결과를 사용자에게 안내해 주세요.' });
const listSchema = z.strictObject({
  status: z.enum(['received', 'in_review', 'resolved', 'rejected']).optional(),
  category: z.enum(['question', 'error', 'suggestion']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});
interface SupportRow {
  id: string; user_id: string | null; category: string; target_type: string; target_id: string | null;
  message: string; status: string; admin_note: string | null; reply: string | null; replied_at: string | null;
  reply_email: string | null; email_status: string; email_sent_at: string | null; created_at: string; updated_at: string;
}
// 사용자 응답은 명시적인 허용 필드만 반환한다. 내부 메모·처리자·회신 주소는 제외한다.
export function supportView(r: SupportRow, admin = false) {
  const view = { id: r.id, category: r.category, targetType: r.target_type, targetId: r.target_id,
    message: r.message, status: r.status, reply: r.reply, repliedAt: r.replied_at,
    emailRequested: !!r.reply_email, emailStatus: r.email_status, emailSentAt: r.email_sent_at,
    createdAt: r.created_at, updatedAt: r.updated_at };
  return admin ? { ...view, adminNote: r.admin_note, replyEmail: r.reply_email } : view;
}
export async function createSupport(ctx: Ctx) {
  const b = parseWith(supportCreateSchema, await readJson(ctx.req));
  const allowed = await ctx.env.CONTACT_RATE_LIMIT.limit({ key: ctx.user?.id ?? ctx.req.headers.get('cf-connecting-ip') ?? 'unknown' });
  if (!allowed.success) throw new ApiError(429, 'rate_limited', '잠시 후 다시 접수해 주세요.');
  const id = newId('rpt'); const now = ctx.now.toISOString();
  await ctx.db.run(`INSERT INTO error_reports (id,user_id,target_type,target_id,message,status,created_at,updated_at,category,reply_email,email_status)
    VALUES (?,?,?,?,?,'received',?,?,?,?,?)`, id, ctx.user?.id ?? null, b.targetType, b.targetId ?? null, b.message,
    now, now, b.category, b.replyEmail ?? null, b.replyEmail ? 'pending' : 'not_requested');
  return ok({ id, status: 'received' }, undefined, 201);
}
export async function listSupport(ctx: Ctx, admin = false) {
  const q = parseQuery(listSchema, ctx.url);
  const where: string[] = []; const args: string[] = [];
  if (!admin) { where.push('user_id = ?'); args.push(ctx.user!.id); }
  if (q.status) { where.push('status = ?'); args.push(q.status); }
  if (q.category) { where.push('category = ?'); args.push(q.category); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await ctx.db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM error_reports ${clause}`, ...args);
  const rows = await ctx.db.all<SupportRow>(`SELECT * FROM error_reports ${clause} ORDER BY created_at DESC,id LIMIT ? OFFSET ?`, ...args, q.limit, q.offset);
  return ok(rows.map(r => supportView(r, admin)), { total: total?.n ?? 0, limit: q.limit, offset: q.offset });
}
export async function patchSupport(ctx: Ctx) {
  const b = parseWith(supportPatchSchema, await readJson(ctx.req));
  const row = await ctx.db.first<SupportRow>('SELECT * FROM error_reports WHERE id = ?', ctx.params.id!);
  if (!row) throw notFound();
  if (row.email_status === 'sending') throw new ApiError(409, 'conflict', '이메일 발송 중입니다. 잠시 후 다시 저장해 주세요.');
  const now = ctx.now.toISOString(); const changed = row.reply !== b.reply;
  await ctx.db.run(`UPDATE error_reports SET status=?,reply=?,admin_note=?,replied_at=?,handled_by=?,updated_at=?,email_status=? WHERE id=?`,
    b.status, b.reply, b.adminNote, b.reply ? (changed ? now : row.replied_at) : null, ctx.user!.id, now,
    row.reply_email && changed ? 'pending' : row.email_status, row.id);
  return ok(supportView((await ctx.db.first<SupportRow>('SELECT * FROM error_reports WHERE id=?', row.id))!, true));
}
export async function emailSupport(ctx: Ctx) {
  const row = await ctx.db.first<SupportRow>('SELECT * FROM error_reports WHERE id=?', ctx.params.id!);
  if (!row) throw notFound();
  if (!row.reply_email || !row.reply) throw new ApiError(400, 'validation_error', '회신 요청과 저장된 답변이 필요합니다.');
  if (row.email_status === 'sent') return ok(supportView(row, true));
  const lock = await ctx.db.run("UPDATE error_reports SET email_status='sending' WHERE id=? AND email_status IN ('pending','failed')", row.id);
  if (!lock.changes) throw new ApiError(409, 'conflict', '이미 이메일을 발송 중입니다.');
  try {
    await sendSupportReply(ctx.env, row.reply_email, row.id, row.reply);
    await ctx.db.run("UPDATE error_reports SET email_status='sent',email_sent_at=? WHERE id=?", ctx.now.toISOString(), row.id);
  } catch {
    await ctx.db.run("UPDATE error_reports SET email_status='failed' WHERE id=?", row.id);
    throw new ApiError(503, 'upstream_error', '답변은 저장됐지만 이메일은 발송하지 못했습니다. 설정을 확인한 뒤 재시도해 주세요.');
  }
  return ok(supportView((await ctx.db.first<SupportRow>('SELECT * FROM error_reports WHERE id=?', row.id))!, true));
}
