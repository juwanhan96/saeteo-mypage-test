import { loginSchema, signupSchema } from '@saeteo/shared';
import { clearedSessionCookie, createSession, destroySession, sessionCookie } from '../auth';
import type { Ctx } from '../context';
import { hashPassword, newId, verifyPassword } from '../crypto';
import { isUniqueViolation } from '../db';
import { ApiError, json, noContent, ok, parseWith, readJson, validationError } from '../http';

const isSecure = (ctx: Ctx) => ctx.url.protocol === 'https:';
const userView = (u: { id: string; displayName: string | null; role: string }) => ({
  id: u.id,
  displayName: u.displayName ?? '사용자',
  isAdmin: u.role === 'admin',
});

export async function signup(ctx: Ctx): Promise<Response> {
  const body = parseWith(signupSchema, await readJson(ctx.req));
  const dup = await ctx.db.first('SELECT 1 FROM users WHERE email = ?', body.email);
  const dupError = () =>
    validationError([{ field: 'email', code: 'invalid_format', message: '사용할 수 없는 이메일입니다.' }]);
  if (dup) throw dupError();

  const id = newId('usr');
  const passwordHash = await hashPassword(body.password);
  try {
    await ctx.db.run(
      `INSERT INTO users (id, provider, provider_user_id, email, password_hash, display_name, role, created_at)
       VALUES (?, 'password', NULL, ?, ?, ?, 'user', ?)`,
      id, body.email, passwordHash, body.displayName ?? null, ctx.now.toISOString(),
    );
  } catch (e) {
    if (isUniqueViolation(e)) throw dupError(); // 동시 가입 경합
    throw e;
  }
  const token = await createSession(ctx.db, id, ctx.now);
  return json({ data: { user: userView({ id, displayName: body.displayName ?? null, role: 'user' }) } }, 201, {
    'set-cookie': sessionCookie(token, isSecure(ctx)),
  });
}

// 존재하지 않는 계정에도 같은 시간의 해시 연산을 수행해 응답 시간으로 계정 존재 여부가 드러나지 않게 한다.
let dummyHash: Promise<string> | undefined;

export async function login(ctx: Ctx): Promise<Response> {
  const body = parseWith(loginSchema, await readJson(ctx.req));
  const fail = () => new ApiError(401, 'unauthorized', '이메일 또는 비밀번호가 올바르지 않습니다.');
  const row = await ctx.db.first<{ id: string; password_hash: string | null; display_name: string | null; role: string }>(
    "SELECT id, password_hash, display_name, role FROM users WHERE email = ? AND provider = 'password'",
    body.email,
  );
  if (!row?.password_hash) {
    dummyHash ??= hashPassword('dummy-password-for-timing');
    await verifyPassword(body.password, await dummyHash);
    throw fail();
  }
  if (!(await verifyPassword(body.password, row.password_hash))) throw fail();
  const token = await createSession(ctx.db, row.id, ctx.now);
  return json({ data: { user: userView({ id: row.id, displayName: row.display_name, role: row.role }) } }, 200, {
    'set-cookie': sessionCookie(token, isSecure(ctx)),
  });
}

export async function logout(ctx: Ctx): Promise<Response> {
  await destroySession(ctx.db, ctx.req); // 이미 로그아웃 상태여도 204(멱등)
  return noContent({ 'set-cookie': clearedSessionCookie(isSecure(ctx)) });
}

export function me(ctx: Ctx): Response {
  return ok({ user: ctx.user ? userView(ctx.user) : null });
}
