import type { ReactNode } from 'react';
import { E } from '../lib/copy';
import { errorKind, errorMessage } from '../lib/messages';
import { useAuth } from '../lib/auth';
import { Alert, Button, ButtonLink } from './ui';
import { Icon } from './Icon';
import { useLocation } from 'react-router-dom';

/** 화면 단위 오류(DESIGN 3.3, 4.6). 내부 코드·HTTP 상태는 보이지 않고, 항상 재시도를 제공한다. */
export function ErrorState({ error, onRetry, notFoundTo = '/plans', notFoundLabel = '내 계획으로 가기' }: {
  error: unknown; onRetry?: (() => void) | undefined; notFoundTo?: string; notFoundLabel?: string;
}) {
  const kind = errorKind(error);
  const loc = useLocation();
  const auth = useAuth();
  if (kind === 'auth') {
    return (
      <Panel title="로그인이 필요해요">
        <p>{E.AUTH}</p>
        <div className="mt-4">
          <ButtonLink variant="primary" to="/login" state={{ from: loc.pathname + loc.search }} onClick={() => void auth.refresh()}>
            로그인
          </ButtonLink>
        </div>
      </Panel>
    );
  }
  if (kind === 'notfound') {
    return (
      <Panel title="계획을 찾을 수 없어요">
        <p>{E.NOTFOUND}</p>
        <div className="mt-4"><ButtonLink variant="primary" to={notFoundTo}>{notFoundLabel}</ButtonLink></div>
      </Panel>
    );
  }
  if (kind === 'forbidden') return <AdminOnly />;
  return (
    <Panel title="문제가 있어요" role="alert">
      <p>{errorMessage(error)}</p>
      {onRetry && (
        <div className="mt-4">
          <Button variant="primary" onClick={onRetry}><Icon name="refresh" className="h-4 w-4" />다시 시도</Button>
        </div>
      )}
    </Panel>
  );
}

export function AdminOnly() {
  return (
    <Panel title="관리자만 볼 수 있어요">
      <p>{E.ADMIN}</p>
      <div className="mt-4"><ButtonLink variant="primary" to="/">홈으로 가기</ButtonLink></div>
    </Panel>
  );
}

export function Panel({ title, children, role }: { title: string; children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <section role={role} className="mx-auto max-w-xl rounded-lg border border-slate-300 bg-white p-5">
      <h1 className="mb-2 flex items-center gap-2 text-xl font-bold"><Icon name="error" className="h-6 w-6 text-red-800" />{title}</h1>
      {children}
    </section>
  );
}

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-400 bg-white p-5 text-center">
      <p className="mb-3">{message}</p>
      {action}
    </div>
  );
}

export function InlineNotice({ children }: { children: ReactNode }) {
  return <Alert kind="info" noPrefix>{children}</Alert>;
}
