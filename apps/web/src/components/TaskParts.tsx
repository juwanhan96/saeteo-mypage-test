import { Link } from 'react-router-dom';
import { F } from '../lib/copy';
import { formatDeadline, isSafeHttpsUrl } from '../lib/format';
import { STATUS_LABEL, type TaskVM } from '../lib/taskVm';
import type { TaskStatus } from '../lib/types';
import { Badge, ExternalLink, cx } from './ui';
import type { IconName } from './Icon';

export const STATUS_VIEW: Record<TaskStatus, { tone: 'neutral' | 'green' | 'amber'; icon: IconName }> = {
  todo: { tone: 'neutral', icon: 'circle' },
  done: { tone: 'green', icon: 'check' },
  hold: { tone: 'amber', icon: 'pause' },
  not_applicable: { tone: 'neutral', icon: 'ban' },
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  const v = STATUS_VIEW[status];
  return <Badge tone={v.tone} icon={v.icon}>{STATUS_LABEL[status]}</Badge>;
}

/** 출처·검토일 한 줄(F5) + 링크 */
export function SourceLine({ name, reviewedAt }: { name: string; reviewedAt: string }) {
  return <p className="text-sm text-slate-700">{F.F5(name, reviewedAt)}</p>;
}

export function TaskCard({ task, to, selected }: { task: TaskVM; to: string; selected: boolean }) {
  return (
    <li
      className={cx(
        'relative rounded-lg border bg-white p-4 hover:bg-slate-50',
        selected ? 'border-2 border-blue-700' : 'border-slate-300',
      )}
    >
      <div className="mb-1 flex flex-wrap items-center gap-2">
        {task.overdue && <Badge tone="red" icon="clock">기한 경과</Badge>}
        {task.needsCheck && <Badge tone="amber" icon="question">추가 확인</Badge>}
        {task.status && <StatusBadge status={task.status} />}
        {task.ruleUpdated && <Badge tone="blue" icon="info">규칙 갱신됨</Badge>}
        {task.ruleInactive && <Badge tone="neutral" icon="ban">운영 종료된 항목</Badge>}
      </div>
      <h3 className="text-lg font-bold">
        <Link to={to} aria-current={selected ? 'true' : undefined} className="text-slate-900 after:absolute after:inset-0 after:content-[''] hover:underline">
          {task.title}
        </Link>
      </h3>
      <p className="text-slate-800">{task.reason}</p>
      <p className="mt-1 text-sm text-slate-700">기한: {formatDeadline(task.deadline)}</p>
    </li>
  );
}

/** 공식 링크: https 만 링크로 렌더링한다. */
export function OfficialLink({ url, label = '공식 기관 사이트에서 확인' }: { url: string; label?: string }) {
  if (!isSafeHttpsUrl(url)) return <p className="text-sm text-slate-700">공식 링크를 표시할 수 없어요.</p>;
  return <ExternalLink href={url}>{label}</ExternalLink>;
}
