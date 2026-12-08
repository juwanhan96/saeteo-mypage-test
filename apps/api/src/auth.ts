import type { CurrentUser } from './context';
import type { Db } from './db';
import { randomToken, sha256Hex } from './crypto';
import { cookieValue } from './http';

// 세션 방식: 불투명 랜덤 토큰을 HttpOnly 쿠키로 전달하고, DB에는 SHA-256 해시만 저장한다.
// 선택 근거: (1) 로그아웃·강제 만료가 즉시 가능(DB 행 삭제), (2) role을 요청마다 DB에서 읽어 강등이 즉시 반영(계약 1.6절),
// (3) JWT 서명 비밀키 관리가 필요 없음, (4) DB가 유출돼도 해시라 토큰을 재사용할 수 없음. 쿠키라서 상태 변경 요청에는 Origin 검사로 CSRF를 막는다.
export const SESSION_COOKIE = 'sid';
export const SESSION_TTL_SEC = 14 * 24 * 3600; // [임시값]

export async function loadSessionUser(db: Db, req: Request, nowIso: string): Promise<CurrentUser | null> {
  const token = cookieValue(req, SESSION_COOKIE);
  if (!token || token.length > 128) return null;
  const hash = await sha256Hex(token);
  const row = await db.first<{ id: string; role: 'user' | 'admin'; display_name: string | null }>(
    `SELECT u.id, u.role, u.display_name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
    hash,
    nowIso,
  );
  return row ? { id: row.id, role: row.role, displayName: row.display_name } : null;
}

export async function createSession(db: Db, userId: string, now: Date): Promise<string> {
  const token = randomToken();
  const expires = new Date(now.getTime() + SESSION_TTL_SEC * 1000).toISOString();
  await db.run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    await sha256Hex(token),
    userId,
    now.toISOString(),
    expires,
  );
  // 이 사용자의 만료 세션 정리(별도 배치 작업 없이 테이블이 커지지 않게)
  await db.run('DELETE FROM sessions WHERE user_id = ? AND expires_at <= ?', userId, now.toISOString());
  return token;
}

export async function destroySession(db: Db, req: Request): Promise<void> {
  const token = cookieValue(req, SESSION_COOKIE);
  if (token && token.length <= 128) await db.run('DELETE FROM sessions WHERE token_hash = ?', await sha256Hex(token));
}

export function sessionCookie(token: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure ? '; Secure' : ''}`;
}
export function clearedSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}
