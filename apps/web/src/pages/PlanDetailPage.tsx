import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/endpoints';
import { E, T } from '../lib/copy';
import { dDay, householdLabel, housingLabel, regionName } from '../lib/format';
import { useLoad, usePageTitle } from '../lib/hooks';
import { todayKstNow } from '../lib/moveInput';
import { fetchMorePolicies, fetchPolicyPreview } from '../lib/policies';
import { fromPlanTask } from '../lib/taskVm';
import type { PlanDetail, PoliciesBlock, TaskStatus } from '../lib/types';
import { Alert, Button, Dialog, LoadingBlock, Skeleton } from '../components/ui';
import { ErrorState } from '../components/states';
import { ProgressBar } from '../components/ProgressBar';
import { ResultView } from '../components/ResultView';
import { TaskDetail } from '../components/TaskDetail';
import { UpdateBanner } from '../components/UpdateBanner';
import { useToast } from '../components/Toast';

export function PlanDetailPage() {
  const { id = '', key } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const today = useMemo(() => todayKstNow(), []);

  const state = useLoad((s) => api.getPlan(id, s), [id]);
  const [plan, setPlan] = useState<PlanDetail | null>(null);
  useEffect(() => {
    if (state.data) setPlan(state.data);
  }, [state.data]);
  usePageTitle(plan?.title ?? '내 계획');

  // 정책 후보·지역 정착 정보는 저장된 입력으로 compare 를 다시 호출해 가져온다(체크리스트와 독립된 영역 상태).
  const extra = useLoad(async (s) => (plan ? api.compare(plan.input, s) : null), [plan?.id, plan?.updatedAt]);
  const [policyOverride, setPolicyOverride] = useState<PoliciesBlock | null>(null);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => setPolicyOverride(null), [extra.data]);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (state.status === 'error' && !plan) return <ErrorState error={state.error} onRetry={() => state.reload()} />;
  if (!plan) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-10 w-1/2" />
        <LoadingBlock label="계획을 불러오는 중" lines={5} />
      </div>
    );
  }

  const tasks = plan.tasks.map(fromPlanTask);
  const selected = key ? tasks.find((t) => t.key === key) : undefined;
  const base = `/plans/${plan.id}`;

  const mutate = async (taskId: string, patch: { status?: TaskStatus; memo?: string | null }): Promise<boolean> => {
    try {
      const r = await api.patchTask(plan.id, taskId, patch);
      setPlan((p) => (p ? { ...p, tasks: p.tasks.map((t) => (t.id === taskId ? r.task : t)), progress: r.progress } : p));
      return true;
    } catch {
      return false;
    }
  };

  const retryPolicies = async () => {
    setRetrying(true);
    try {
      setPolicyOverride(await fetchPolicyPreview(plan.input));
    } finally {
      setRetrying(false);
    }
  };

  const onDelete = async () => {
    setDeleting(true);
    try {
      await api.deletePlan(plan.id);
      toast.show('success', '계획을 삭제했어요.');
      nav('/plans');
    } catch {
      setDeleteOpen(false);
      toast.show('error', '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setDeleting(false);
    }
  };

  const policyBlock: PoliciesBlock | null =
    policyOverride ?? extra.data?.policies ?? (extra.status === 'error' ? { status: 'unavailable', items: [], fetchedAt: null, stale: false } : null);

  const header = (
    <section aria-label="계획 요약" className="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">{plan.title ?? '이사 계획'}</h1>
          <p className="text-slate-800">
            {plan.input.moveDate} ({dDay(plan.input.moveDate, today)}) · {regionName(plan.input.before.regionCode)} → {regionName(plan.input.after.regionCode)} ·{' '}
            {householdLabel(plan.input.after.householdType)} · {housingLabel(plan.input.after.housingType)}
          </p>
        </div>
      </div>
      <ProgressBar progress={plan.progress} showNote />
    </section>
  );

  return (
    <>
      <ResultView
        header={header}
        notices={
          <div className="space-y-3">
            <UpdateBanner onRefresh={(silent) => { state.reload(silent); extra.reload(silent); }} />
            {state.status === 'error' && <Alert kind="error" role="alert">{E.NET}</Alert>}
          </div>
        }
        summary={plan.summary}
        today={today}
        tasks={tasks}
        basePath={base}
        selectedKey={key}
        detail={
          selected ? (
            <TaskDetail
              task={selected}
              backTo={base}
              onGuestAction={() => undefined}
              controls={{
                onStatus: (s) => mutate(selected.taskId!, { status: s }),
                onMemo: (m) => mutate(selected.taskId!, { memo: m }),
              }}
            />
          ) : (
            <Alert kind="warn" role="status">이 업무를 찾을 수 없어요. <Link to={base} className="font-semibold underline">계획으로 돌아가기</Link></Alert>
          )
        }
        policies={{
          loading: policyBlock === null, block: policyBlock, retrying, onRetry: () => void retryPolicies(),
          loadMore: (offset) => fetchMorePolicies(plan.input, offset),
        }}
        regionInfo={extra.data ? extra.data.regionInfo : undefined}
      />

      <section aria-labelledby="h-manage" className="mt-10 rounded-lg border border-slate-300 bg-white p-4">
        <h2 id="h-manage" className="mb-2 text-lg font-bold">계획 관리</h2>
        <Button variant="danger" onClick={() => setDeleteOpen(true)}>계획 삭제</Button>
      </section>
      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="계획을 삭제할까요?"
        describedById="delete-desc"
        actions={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>취소</Button>
            <Button variant="danger" busy={deleting} busyLabel="삭제 중…" onClick={() => void onDelete()}>삭제</Button>
          </>
        }
      >
        <p id="delete-desc">{T.DELETE}</p>
      </Dialog>
    </>
  );
}
