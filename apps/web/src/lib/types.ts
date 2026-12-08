// API 응답 DTO (API-CONTRACT.md 2절). 요청/검증 타입·상수는 @saeteo/shared 를 재사용한다.
import type { ChecklistItem } from './shared';

export interface User {
  id: string;
  displayName: string;
  isAdmin: boolean;
}

export type TaskStatus = 'todo' | 'done' | 'hold' | 'not_applicable';
export type ReportStatus = 'received' | 'in_review' | 'resolved' | 'rejected';

export interface Progress {
  total: number;
  done: number;
  hold: number;
  notApplicable: number;
  percent: number;
}

export interface SummaryChange {
  field: 'regionCode' | 'householdType' | 'housingType';
  before: string;
  after: string;
  changed: boolean;
}
export interface Summary {
  moveDate: string;
  changes: SummaryChange[];
}

export interface PolicyItem {
  id: string;
  title: string;
  summary: string | null;
  agency: string | null;
  applyUrl: string;
  sourceName: string;
  collectedAt: string;
  matchBasis: { region: 'match' | 'unknown'; age: 'match' | 'unknown' };
}
export interface PoliciesBlock {
  status: 'ok' | 'empty' | 'unavailable';
  fetchedAt: string | null;
  stale: boolean;
  /** 조건에 맞는 전체 후보 수. items는 그중 앞부분(미리보기)만 담는다. 없으면 items 길이로 본다. */
  total?: number;
  items: PolicyItem[];
}
export interface RegionInfo {
  title: string;
  body: string;
  sourceName: string;
  sourceUrl: string;
  reviewedAt: string;
}

export interface CompareResponse {
  summary: Summary;
  warnings: { code: 'past_date' | 'far_past' }[];
  checklist: ChecklistItem[];
  policies: PoliciesBlock;
  regionInfo: RegionInfo | null;
}

export interface PlanTask {
  id: string;
  ruleId: string;
  category: 'task' | 'benefit_recheck';
  title: string;
  reason: string;
  deadline: { type: string; days: number | null; dueDate: string | null; note: string | null };
  overdue: boolean;
  sourceName: string;
  sourceUrl: string;
  reviewedAt: string;
  checkState: 'applicable' | 'needs_check';
  status: TaskStatus;
  memo: string | null;
  ruleUpdated: boolean;
  ruleInactive: boolean;
  updatedAt: string;
}

export interface PlanInput {
  moveDate: string;
  before: { regionCode: string; householdType: string; housingType: string };
  after: { regionCode: string; householdType: string; housingType: string };
  age?: number;
}

export interface PlanDetail {
  id: string;
  title: string | null;
  input: PlanInput;
  summary: Summary;
  tasks: PlanTask[];
  progress: Progress;
  createdAt: string;
  updatedAt: string;
}

export interface PlanListItem {
  id: string;
  title: string | null;
  moveDate: string;
  afterRegionCode: string;
  progress: Progress;
  createdAt: string;
  updatedAt: string;
}

export interface Rule {
  id: string;
  title: string;
  reason: string;
  category: 'task' | 'benefit_recheck';
  condition: unknown;
  deadline: { type: 'none' | 'days_after_move' | 'days_before_move' | 'fixed_text'; days: number | null; note: string | null };
  sourceName: string;
  sourceUrl: string;
  reviewedAt: string;
  isActive: boolean;
  sortOrder: number;
  version: number;
  updatedAt: string;
  updatedBy: string | null;
}

export interface Report {
  id: string;
  targetType: 'rule' | 'policy' | 'other';
  targetId: string | null;
  message: string;
  status: ReportStatus;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PolicySourceStatus {
  sourceKey: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastStatus: 'ok' | 'failed' | 'never';
  lastErrorKind: string | null;
  cachedItemCount: number;
  cacheExpiresAt: string | null;
}

export interface PageMeta {
  total: number;
  limit: number;
  offset: number;
}

export type SupportCategory = 'question' | 'error' | 'suggestion';
export interface SupportItem {
  id: string; category: SupportCategory; targetType: 'rule' | 'policy' | 'other'; targetId: string | null;
  message: string; status: ReportStatus; reply: string | null; repliedAt: string | null;
  emailRequested: boolean; emailStatus: 'not_requested' | 'pending' | 'sending' | 'sent' | 'failed'; emailSentAt: string | null;
  createdAt: string; updatedAt: string; adminNote?: string | null; replyEmail?: string | null;
}
