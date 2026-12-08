import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiRequestError, fieldMap } from '../lib/api';
import { api } from '../lib/endpoints';
import { useAuth } from '../lib/auth';
import { E, F, T } from '../lib/copy';
import { dDay, householdLabel, housingLabel, regionName } from '../lib/format';
import { useLoad, usePageTitle } from '../lib/hooks';
import { FIELD_ORDER, draftToInput, loadDraft, serverFieldErrors, todayKstNow, validateDraft } from '../lib/moveInput';
import { errorKind } from '../lib/messages';
import { fromChecklist } from '../lib/taskVm';
import type { PlanInput, PoliciesBlock } from '../lib/types';
import { FIELD_LABEL } from '../lib/format';
import { LIMITS } from '../lib/shared';
import { fetchMorePolicies, fetchPolicyPreview } from '../lib/policies';
import { Alert, Button, ButtonLink, LoadingBlock, Skeleton } from '../components/ui';
import { ErrorState, Panel } from '../components/states';
import { LoginPrompt } from '../components/LoginPrompt';
import { ResultView } from '../components/ResultView';
import { TaskDetail } from '../components/TaskDetail';
import { UpdateBanner } from '../components/UpdateBanner';
import { useToast } from '../components/Toast';

export function ResultPage() {
  // 입력은 브라우저에 임시 보관된 값에서 읽는다. 없거나 올바르지 않으면 입력 화면으로 보낸다.
  const input = useMemo(() => {
    const draft = loadDraft();
    return Object.keys(validateDraft(draft, todayKstNow())).length === 0 ? draftToInput(draft) : null;
  }, []);
  if (!input) return <Navigate to="/start" replace />;
  return <ResultInner input={input} />;
}

function ResultInner({ input }: { input: PlanInput }) {
  usePageTitle('맞춤 결과');
  const { key } = useParams();
  const nav = useNavigate();
  const auth = useAuth();
  const toast = useToast();
  const today = useMemo(() => todayKstNow(), []);

  const state = useLoad((signal) => api.compare(input, signal), [input]);
  const [policyOverride, setPolicyOverride] = useState<PoliciesBlock | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [slow, setSlow] = useState(false);
  const idemKey = useRef(crypto.randomUUID());

  useEffect(() => setPolicyOverride(null), [state.data]);

  // 3초 넘으면 '조금 더 걸리고 있어요'(DESIGN 3.1)
  useEffect(() => {
    if (state.status !== 'loading') {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, [state.status]);

  const data = state.data;
  const tasks = useMemo(() => (data ? data.checklist.map(fromChecklist) : []), [data]);

  const onSave = async () => {
    if (!auth.user) return setLoginOpen(true);
    setSaving(true);
    try {
      const plan = await api.createPlan(input, idemKey.current);
      toast.show('success', T.SAVED);
      nav(`/plans/${plan.id}`);
    } catch (e) {
      if (errorKind(e) === 'auth') {
        void auth.refresh();
        setLoginOpen(true);
      } else {
        toast.show('error', E.SAVE_PLAN);
      }
    } finally {
      setSaving(false);
    }
  };

  const retryPolicies = async () => {
    setRetrying(true);
    try {
      setPolicyOverride(await fetchPolicyPreview(input));
    } finally {
      setRetrying(false);
    }
  };

  // ----- 화면 단위 상태 -----
  if (state.status === 'error' && !data) {
    if (state.error instanceof ApiRequestError && state.error.code === 'validation_error') {
      const errs = serverFieldErrors(Object.values(fieldMap(state.error)));
      return (
        <Panel title="입력 조건을 확인해 주세요" role="alert">
          <ul className="list-disc pl-5">
            {FIELD_ORDER.filter((k) => errs[k]).map((k) => <li key={k}>{FIELD_LABEL[k]}: {errs[k]}</li>)}
          </ul>
          <div className="mt-4"><ButtonLink to="/start" variant="primary">조건 수정</ButtonLink></div>
        </Panel>
      );
    }
    return <ErrorState error={state.error} onRetry={() => state.reload()} />;
  }
  if (!data) {
    return (
      <div aria-busy="true" className="space-y-5">
        <p role="status" className="text-lg font-bold">맞춤 결과를 만들고 있어요{slow && <span className="block text-base font-normal">조금 더 걸리고 있어요.</span>}</p>
        <Skeleton className="h-40 w-full" />
        <div className="grid gap-5 md:grid-cols-3">
          <div className="space-y-3 md:col-span-2"><LoadingBlock label="체크리스트를 불러오는 중" lines={5} /></div>
          <div><LoadingBlock label="정책 후보를 불러오는 중" lines={4} /></div>
        </div>
      </div>
    );
  }

  const selected = key ? tasks.find((t) => t.key === key) : undefined;
  const pastWarn = data.warnings.find((w) => w.code === 'past_date');
  const farPast = data.warnings.some((w) => w.code === 'far_past');

  const header = (
    <section aria-label="입력 조건" className="flex flex-col gap-3 rounded-lg border border-slate-300 bg-white p-4 md:flex-row md:items-center md:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold">맞춤 결과</h1>
        <p className="text-slate-800">
          {input.moveDate} ({dDay(input.moveDate, today)}) · {regionName(input.before.regionCode)} → {regionName(input.after.regionCode)} ·{' '}
          {householdLabel(input.after.householdType)} · {housingLabel(input.after.housingType)}
        </p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <ButtonLink to="/start" variant="secondary" block>조건 수정</ButtonLink>
        <Button variant="primary" block busy={saving} onClick={() => void onSave()}>계획 저장</Button>
      </div>
    </section>
  );

  const notices = (
    <div className="space-y-3">
      <UpdateBanner onRefresh={(silent) => state.reload(silent)} />
      <Alert kind="info" noPrefix>{F.F8}</Alert>
      {pastWarn && (
        <Alert kind="warn" role="status">
          {F.F7}
          {farPast && ` 1년 넘게 지난 날짜예요. 날짜가 맞는지 한 번 더 확인해 주세요. (기준: ${LIMITS.farPastDays}일)`}
        </Alert>
      )}
      {state.status === 'error' && <Alert kind="error" role="alert">{E.NET}</Alert>}
    </div>
  );

  return (
    <>
      <ResultView
        header={header}
        notices={notices}
        summary={data.summary}
        today={today}
        tasks={tasks}
        basePath="/result"
        selectedKey={key}
        detail={
          selected ? (
            <TaskDetail task={selected} backTo="/result" onGuestAction={() => setLoginOpen(true)} inputFixTo="/start"
              onSavePlan={() => void onSave()} savingPlan={saving} />
          ) : (
            <Alert kind="warn" role="status">
              이 업무를 찾을 수 없어요. 조건이 바뀌었을 수 있어요. <Link to="/result" className="font-semibold underline">결과로 돌아가기</Link>
            </Alert>
          )
        }
        policies={{
          loading: false, block: policyOverride ?? data.policies, retrying, onRetry: () => void retryPolicies(),
          loadMore: (offset) => fetchMorePolicies(input, offset),
        }}
        regionInfo={data.regionInfo}
      />
      <LoginPrompt open={loginOpen} onClose={() => setLoginOpen(false)} from={key ? `/result/tasks/${key}` : '/result'} />
    </>
  );
}
