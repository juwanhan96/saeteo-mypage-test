import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { E, MEMO_NOTICE } from '../lib/copy';
import { formatDeadline } from '../lib/format';
import { LIMITS } from '../lib/shared';
import { STATUS_LABEL, type TaskVM } from '../lib/taskVm';
import type { TaskStatus } from '../lib/types';
import { Icon } from './Icon';
import { OfficialLink, SourceLine, STATUS_VIEW } from './TaskParts';
import { ReportDialog } from './ReportDialog';
import { Alert, Badge, Button, cx, inputClass } from './ui';
import { useAuth } from '../lib/auth';

export interface PlanControls {
  onStatus: (s: TaskStatus) => Promise<boolean>;
  onMemo: (memo: string | null) => Promise<boolean>;
}

/**
 * 업무 상세(S4): 표시 이유, 기한, 공식 링크, 출처·검토일, 상태·메모, 오류 신고.
 * controls 가 없으면 저장 전 결과다. 로그인 상태에 따라 로그인 또는 계획 저장을 안내한다.
 */
export function TaskDetail({ task, backTo, controls, onGuestAction, inputFixTo, onSavePlan, savingPlan }: {
  task: TaskVM; backTo: string; controls?: PlanControls | undefined; onGuestAction: () => void; inputFixTo?: string | undefined;
  onSavePlan?: () => void; savingPlan?: boolean;
}) {
  const auth = useAuth();
  const [memo, setMemo] = useState(task.memo ?? '');
  const [busy, setBusy] = useState<'status' | 'memo' | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    setMemo(task.memo ?? '');
    setSaveError(false);
  }, [task.key, task.memo]);

  const changeStatus = async (s: TaskStatus) => {
    if (!controls) return onGuestAction();
    setBusy('status');
    setSaveError(false);
    const ok = await controls.onStatus(s);
    setSaveError(!ok);
    setBusy(null);
  };
  const saveMemo = async () => {
    if (!controls) return onGuestAction();
    setBusy('memo');
    setSaveError(false);
    const ok = await controls.onMemo(memo.trim() === '' ? null : memo);
    setSaveError(!ok);
    setBusy(null);
  };

  const current: TaskStatus = task.status ?? 'todo';
  const memoDirty = (task.memo ?? '') !== memo;

  return (
    <section aria-labelledby="task-title" className="rounded-lg border border-slate-300 bg-white p-4">
      <Link to={backTo} className="mb-3 inline-flex min-h-11 items-center gap-1 font-semibold text-blue-800 underline underline-offset-2">
        <Icon name="back" className="h-4 w-4" />결과로
      </Link>
      <div className="mb-1 flex flex-wrap gap-2">
        {task.overdue && <Badge tone="red" icon="clock">기한 경과</Badge>}
        {task.needsCheck && <Badge tone="amber" icon="question">추가 확인</Badge>}
        {task.ruleUpdated && <Badge tone="blue" icon="info">규칙 갱신됨</Badge>}
        {task.ruleInactive && <Badge tone="neutral" icon="ban">운영 종료된 항목</Badge>}
      </div>
      <h2 id="task-title" className="text-xl font-bold">{task.title}</h2>

      <dl className="mt-3 space-y-3">
        <div>
          <dt className="font-bold">표시 이유</dt>
          <dd>{task.reason}</dd>
        </div>
        {task.needsCheck && (
          <div>
            <dt className="font-bold">추가 확인이 필요해요</dt>
            <dd>
              {task.missingFields.length > 0
                ? '입력하신 조건만으로는 해당 여부를 알 수 없어요. 아래 항목을 입력하면 더 정확히 알려 드릴 수 있어요.'
                : '저장된 조건만으로는 해당 여부를 알 수 없어요. 공식 링크에서 확인해 주세요.'}
              {inputFixTo && task.missingFields.length > 0 && (
                <span className="mt-2 block">
                  <Link
                    to={`${inputFixTo}?focus=${encodeURIComponent(task.missingFields[0]!)}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline underline-offset-2"
                  >
                    입력하고 다시 보기
                  </Link>
                </span>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt className="font-bold">확인된 기한</dt>
          <dd>{formatDeadline(task.deadline)}</dd>
        </div>
        <div>
          <dt className="font-bold">공식 링크</dt>
          <dd><OfficialLink url={task.sourceUrl} /></dd>
        </div>
        <div>
          <dt className="font-bold">출처·검토일</dt>
          <dd><SourceLine name={task.sourceName} reviewedAt={task.reviewedAt} /></dd>
        </div>
      </dl>

      <hr className="my-4 border-slate-300" />

      <fieldset disabled={busy === 'status'} className="min-w-0">
        <legend className="mb-2 font-bold">진행 상태</legend>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => {
            const v = STATUS_VIEW[s];
            const checked = current === s;
            return (
              <label
                key={s}
                className={cx(
                  'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blue-700',
                  checked ? 'border-2 border-blue-700 bg-blue-50 text-blue-950' : 'border-slate-400 bg-white text-slate-900',
                )}
              >
                <input
                  type="radio"
                  name={`status-${task.key}`}
                  value={s}
                  checked={checked}
                  disabled={!controls}
                  onChange={() => void changeStatus(s)}
                  className="sr-only"
                />
                <Icon name={checked ? 'check' : v.icon} className="h-4 w-4" />
                {STATUS_LABEL[s]}
                {checked && <span className="sr-only"> (선택됨)</span>}
              </label>
            );
          })}
        </div>
      </fieldset>
      {!controls && (
        <div className="mt-2 space-y-2">
          {auth.user ? (
            <>
              <p className="text-sm text-slate-700">먼저 내 계획에 저장해 주세요. 저장한 계획에서 상태와 메모를 관리할 수 있어요.</p>
              {onSavePlan && <Button variant="primary" busy={savingPlan} onClick={onSavePlan}>내 계획에 저장</Button>}
            </>
          ) : auth.status === 'loading' ? (
            <p className="text-sm text-slate-700">로그인 상태를 확인하고 있어요.</p>
          ) : auth.status === 'error' ? (
            <>
              <p className="text-sm text-slate-700">로그인 상태를 확인하지 못했어요.</p>
              <Button onClick={() => void auth.refresh()}>다시 확인</Button>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-700">로그인 후 계획을 저장하면 상태와 메모를 관리할 수 있어요.</p>
              <Button onClick={onGuestAction}>로그인</Button>
            </>
          )}
        </div>
      )}

      <div className="mt-4">
        <label htmlFor="task-memo" className="mb-1 block font-bold">메모</label>
        <textarea
          id="task-memo"
          rows={4}
          maxLength={LIMITS.memoMax}
          aria-describedby="task-memo-hint"
          className={inputClass()}
          value={memo}
          disabled={!controls}
          onChange={(e) => setMemo(e.target.value)}
        />
        <p id="task-memo-hint" className="mt-1 text-sm text-slate-700">
          {memo.length}/{LIMITS.memoMax}자 · {MEMO_NOTICE}
        </p>
        <div className="mt-2">
          <Button variant="secondary" busy={busy === 'memo'} disabled={!controls || !memoDirty} onClick={() => void saveMemo()}>메모 저장</Button>
        </div>
      </div>
      {saveError && <Alert kind="error" role="alert" className="mt-3">{E.SAVE}</Alert>}

      <div className="mt-6 border-t border-slate-200 pt-3">
        <p className="mb-1 text-sm">이 정보에 오류가 있나요?</p>
        <Button variant="ghost" onClick={() => setReportOpen(true)}>정보 오류 신고</Button>
      </div>
      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} ruleId={task.ruleId} />
    </section>
  );
}
