import type { ChecklistItem } from './shared';
import type { PlanTask, TaskStatus } from './types';

/** 비회원 결과(compare)와 저장된 계획(plans/:id)의 업무를 같은 화면 컴포넌트가 그릴 수 있게 맞춘 모양. */
export interface TaskVM {
  key: string; // 라우트 파라미터(/tasks/:key). 결과: ruleId, 계획: taskId
  ruleId: string;
  taskId?: string;
  category: 'task' | 'benefit_recheck';
  title: string;
  reason: string;
  deadline: { type: string; days: number | null; dueDate: string | null; note: string | null };
  overdue: boolean;
  sourceName: string;
  sourceUrl: string;
  reviewedAt: string;
  needsCheck: boolean;
  missingFields: string[];
  status?: TaskStatus;
  memo?: string | null;
  ruleUpdated?: boolean;
  ruleInactive?: boolean;
}

export const fromChecklist = (c: ChecklistItem): TaskVM => ({
  key: c.ruleId, ruleId: c.ruleId, category: c.category, title: c.title, reason: c.reason, deadline: c.deadline, overdue: c.overdue,
  sourceName: c.sourceName, sourceUrl: c.sourceUrl, reviewedAt: c.reviewedAt, needsCheck: c.state === 'needs_check', missingFields: c.missingFields,
});

export const fromPlanTask = (t: PlanTask): TaskVM => ({
  key: t.id, taskId: t.id, ruleId: t.ruleId, category: t.category, title: t.title, reason: t.reason, deadline: t.deadline, overdue: t.overdue,
  sourceName: t.sourceName, sourceUrl: t.sourceUrl, reviewedAt: t.reviewedAt, needsCheck: t.checkState === 'needs_check', missingFields: [],
  status: t.status, memo: t.memo, ruleUpdated: t.ruleUpdated, ruleInactive: t.ruleInactive,
});

/** 기한 임박 순(기한 있는 것 먼저, 같으면 원래 순서 유지). */
export function sortByDeadline(tasks: TaskVM[]): TaskVM[] {
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => {
      const da = a.t.deadline.dueDate;
      const db = b.t.deadline.dueDate;
      if (da && db) return da < db ? -1 : da > db ? 1 : a.i - b.i;
      if (da) return -1;
      if (db) return 1;
      return a.i - b.i;
    })
    .map((x) => x.t);
}

export const STATUS_LABEL: Record<TaskStatus, string> = { todo: '미완료', done: '완료', hold: '보류', not_applicable: '해당 없음' };
