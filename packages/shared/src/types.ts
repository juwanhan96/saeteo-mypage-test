export type Tri = 'true' | 'false' | 'unknown';

export interface Conditions3 {
  regionCode: string;
  householdType: string;
  housingType: string;
}

export interface CompareInput {
  moveDate: string;
  before: Conditions3;
  after: Conditions3;
  age?: number | undefined;
}

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { field: string; op: string; value?: unknown };

export type DeadlineType = 'none' | 'days_after_move' | 'days_before_move' | 'fixed_text';
export interface RuleDeadline {
  type: DeadlineType;
  days: number | null;
  note: string | null;
}
export type RuleCategory = 'task' | 'benefit_recheck';

/** 평가에 필요한 규칙 필드(저장소 행 → 엔진 입력). condition은 아직 검증 전 unknown. */
export interface RuleForEval {
  id: string;
  title: string;
  reason: string;
  category: RuleCategory;
  condition: unknown;
  deadline: RuleDeadline;
  sourceName: string;
  sourceUrl: string;
  reviewedAt: string;
  sortOrder: number;
}

export interface ChecklistItem {
  ruleId: string;
  category: RuleCategory;
  overdue: boolean;
  title: string;
  reason: string;
  deadline: { type: DeadlineType; days: number | null; dueDate: string | null; note: string | null };
  sourceName: string;
  sourceUrl: string;
  reviewedAt: string;
  state: 'applicable' | 'needs_check';
  missingFields: string[];
}

export type FieldErrorCode =
  | 'required'
  | 'invalid_type'
  | 'invalid_format'
  | 'out_of_range'
  | 'too_long'
  | 'unsupported_region'
  | 'unknown_field'
  | 'invalid_enum'
  | 'invalid_condition';

export interface FieldError {
  field: string;
  code: FieldErrorCode;
  message: string;
}

export type ErrorCode =
  | 'conflict'
  | 'validation_error'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'upstream_error'
  | 'internal_error';

export interface ApiErrorBody {
  error: { code: ErrorCode; message: string; fields?: FieldError[]; retryable: boolean; requestId: string };
}
export interface ApiSuccessBody<T, M = undefined> {
  data: T;
  meta?: M;
}
