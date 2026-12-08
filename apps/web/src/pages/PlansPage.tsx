import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/endpoints';
import { EMPTY } from '../lib/copy';
import { regionName } from '../lib/format';
import { useLoad, usePageTitle } from '../lib/hooks';
import { todayKstNow } from '../lib/moveInput';
import type { PlanListItem } from '../lib/types';
import { Icon } from '../components/Icon';
import { Badge, ButtonLink, LoadingBlock } from '../components/ui';
import { EmptyState, ErrorState } from '../components/states';
import { ProgressBar } from '../components/ProgressBar';

/** 이사일 가까운 순: 앞으로 올 이사일(가까운 순) → 지난 이사일(최근 순) */
function sortPlans(list: PlanListItem[], today: string): PlanListItem[] {
  const upcoming = list.filter((p) => p.moveDate >= today).sort((a, b) => (a.moveDate < b.moveDate ? -1 : a.moveDate > b.moveDate ? 1 : 0));
  const past = list.filter((p) => p.moveDate < today).sort((a, b) => (a.moveDate < b.moveDate ? 1 : a.moveDate > b.moveDate ? -1 : 0));
  return [...upcoming, ...past];
}

export function PlansPage() {
  usePageTitle('내 계획');
  const state = useLoad((s) => api.listPlans(s), []);
  const today = useMemo(() => todayKstNow(), []);

  if (state.status === 'error' && !state.data) return <ErrorState error={state.error} onRetry={() => state.reload()} />;
  if (!state.data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold">내 계획</h1>
        <LoadingBlock label="내 계획을 불러오는 중" lines={4} />
      </div>
    );
  }
  const plans = sortPlans(state.data.data, today);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">내 계획</h1>
        {plans.length > 0 && (
          <ButtonLink to="/start" variant="primary" className="min-w-30 shrink-0">
            <Icon name="plus" className="h-4 w-4" />
            새 계획
          </ButtonLink>
        )}
      </div>
      {plans.length === 0 ? (
        <EmptyState message={EMPTY.PLANS} action={<ButtonLink to="/start" variant="primary">이사 준비 시작하기</ButtonLink>} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {plans.map((p) => (
            <li key={p.id} className="relative rounded-lg border border-slate-300 bg-white p-4 hover:bg-slate-50">
              <div className="mb-1 flex flex-wrap gap-2">
                {p.moveDate < today && <Badge tone="neutral" icon="clock">이사일 지남</Badge>}
              </div>
              <h2 className="text-lg font-bold">
                <Link to={`/plans/${p.id}`} className="text-slate-900 after:absolute after:inset-0 after:content-[''] hover:underline">
                  {p.title ?? '이사 계획'}
                </Link>
              </h2>
              <p className="mb-3 text-slate-800">이사일 {p.moveDate} · 이사 후 지역 {regionName(p.afterRegionCode)}</p>
              <ProgressBar progress={p.progress} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
