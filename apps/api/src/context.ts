import type { Db } from './db';
import type { Env } from './env';

export interface CurrentUser {
  id: string;
  role: 'user' | 'admin';
  displayName: string | null;
}

export interface Ctx {
  req: Request;
  env: Env;
  db: Db;
  url: URL;
  params: Record<string, string>;
  user: CurrentUser | null;
  requestId: string;
  now: Date;
  /** 응답 뒤 백그라운드 작업 예약(Worker ExecutionContext.waitUntil). 테스트 등에서는 없을 수 있다. */
  waitUntil?: (task: Promise<unknown>) => void;
  /** 응답에 붙일 추가 헤더(Set-Cookie 등)는 핸들러가 Response에 직접 넣는다. */
}
