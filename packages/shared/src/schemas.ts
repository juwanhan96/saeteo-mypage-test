import { z } from 'zod';
import { addDays, isValidDateString } from './date';
import {
  HOUSEHOLD_CODES,
  HOUSING_CODES,
  LIMITS,
  PASSWORD,
  REGION_CODES,
} from './constants';
import { validateCondition } from './conditions';
import type { FieldError, FieldErrorCode } from './types';

// 요청 본문/쿼리 검증 스키마 (API-CONTRACT 1.1, 2절). 모든 객체는 strict(정의되지 않은 필드 거부 = mass assignment 방지).

const code = (c: FieldErrorCode, message: string) => ({ message, params: { fieldCode: c } });

function bad(ctx: z.RefinementCtx, c: FieldErrorCode, message: string, path?: (string | number)[]) {
  ctx.addIssue({ code: 'custom', message, params: { fieldCode: c }, ...(path ? { path } : {}) });
}

const oneOf = (values: readonly string[], c: FieldErrorCode, message: string) =>
  z.string().superRefine((v, ctx) => {
    if (!values.includes(v)) bad(ctx, c, message);
  });

const regionCode = oneOf(REGION_CODES, 'unsupported_region', '지원하지 않는 지역입니다.');
const householdType = oneOf(HOUSEHOLD_CODES, 'invalid_enum', '허용되지 않은 값입니다.');
const housingType = oneOf(HOUSING_CODES, 'invalid_enum', '허용되지 않은 값입니다.');

const conditions3 = z.strictObject({ regionCode, householdType, housingType });

export function compareInputSchema(today: string) {
  return z.strictObject({
    moveDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, code('invalid_format', 'YYYY-MM-DD 형식이어야 합니다.'))
      .superRefine((v, ctx) => {
        if (!isValidDateString(v)) return bad(ctx, 'invalid_format', '존재하지 않는 날짜입니다.');
        // 과거는 거부하지 않는다(팀 결정: 경고 후 허용). 상한만 검사.
        if (v > addDays(today, LIMITS.moveDateMaxDaysAhead))
          bad(ctx, 'out_of_range', `이사일은 오늘부터 ${LIMITS.moveDateMaxDaysAhead}일 이내여야 합니다.`);
      }),
    before: conditions3,
    after: conditions3,
    age: z.number().int().min(LIMITS.age.min).max(LIMITS.age.max).optional(),
  });
}

export function createPlanSchema(today: string) {
  return z.strictObject({
    title: z.string().trim().min(LIMITS.planTitle.min).max(LIMITS.planTitle.max).optional(),
    input: compareInputSchema(today),
  });
}

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, code('invalid_format', '이메일 형식이 올바르지 않습니다.'));
const password = z.string().min(PASSWORD.min).max(PASSWORD.max);

export const signupSchema = z.strictObject({
  email,
  password,
  displayName: z.string().trim().min(1).max(30).optional(),
});
// 로그인은 형식 힌트를 주지 않도록 느슨하게 검사(계정 존재/정책 노출 방지)
export const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().min(1).max(254),
  password: z.string().min(1).max(PASSWORD.max),
});

export const taskPatchSchema = z
  .strictObject({
    status: z.enum(['todo', 'done', 'hold', 'not_applicable']).optional(),
    memo: z.string().max(LIMITS.memoMax).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.status === undefined && v.memo === undefined) bad(ctx, 'required', 'status 또는 memo 중 하나는 필요합니다.');
  });

export const reportCreateSchema = z.strictObject({
  targetType: z.enum(['rule', 'policy', 'other']),
  targetId: z.string().min(1).max(40).optional(),
  message: z.string().trim().min(1).max(1000),
});

export const contactCreateSchema = z.strictObject({
  message: z.string().trim().min(1).max(LIMITS.contactMessageMax),
  replyEmail: z.string().trim().max(254).pipe(z.email()).optional(),
});

export const reportPatchSchema = z
  .strictObject({
    status: z.enum(['received', 'in_review', 'resolved', 'rejected']).optional(),
    adminNote: z.string().max(500).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.status === undefined && v.adminNote === undefined) bad(ctx, 'required', 'status 또는 adminNote 중 하나는 필요합니다.');
  });

const ruleFields = {
  title: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(1).max(300),
  category: z.enum(['task', 'benefit_recheck']),
  condition: z.unknown().superRefine((v, ctx) => {
    for (const issue of validateCondition(v)) bad(ctx, 'invalid_condition', issue.message, pathSegments(issue.path));
  }),
  deadline: z
    .strictObject({
      type: z.enum(['none', 'days_after_move', 'days_before_move', 'fixed_text']),
      days: z.number().int().min(0).max(3650).nullable(),
      note: z.string().max(200).nullable(),
    })
    .superRefine((v, ctx) => {
      const needs = v.type === 'days_after_move' || v.type === 'days_before_move';
      if (needs && v.days === null) bad(ctx, 'required', 'days가 필요합니다.', ['days']);
      if (!needs && v.days !== null) bad(ctx, 'invalid_format', 'days는 null이어야 합니다.', ['days']);
    }),
  sourceName: z.string().trim().min(1).max(60),
  sourceUrl: z.string().max(500).regex(/^https:\/\/[^\s]+$/, code('invalid_format', 'https:// URL이어야 합니다.')),
  isActive: z.boolean(),
  sortOrder: z.number().int(),
};

export const ruleUpdateSchema = z.strictObject(ruleFields);
export const ruleCreateSchema = z.strictObject({
  id: z.string().regex(/^rule_[a-z0-9_]{1,40}$/, code('invalid_format', 'rule_로 시작하는 소문자/숫자/밑줄 ID여야 합니다.')),
  ...ruleFields,
});

function pathSegments(p: string): (string | number)[] {
  const out: (string | number)[] = [];
  for (const m of p.matchAll(/\.([A-Za-z]+)|\[(\d+)\]/g)) out.push(m[1] !== undefined ? m[1] : Number(m[2]));
  return out;
}

// --- 쿼리 ---
const intStr = (min: number, max: number) =>
  z
    .string()
    .regex(/^\d{1,9}$/, code('invalid_format', '정수여야 합니다.'))
    .transform(Number)
    .pipe(z.number().min(min).max(max));

const pageFields = (maxLimit: number, defLimit: number) => ({
  limit: intStr(1, maxLimit).default(defLimit),
  offset: intStr(0, 1_000_000).default(0),
});

export const plansListQuery = z.strictObject(pageFields(50, 20));
export const policiesQuery = z.strictObject({
  regionCode: regionCode.optional(),
  age: intStr(LIMITS.age.min, LIMITS.age.max).optional(),
  q: z.string().max(50).optional(),
  ...pageFields(50, 20),
});
export const adminRulesQuery = z.strictObject({
  includeInactive: z.enum(['true', 'false']).default('true'),
  ...pageFields(100, 50),
});
export const adminReportsQuery = z.strictObject({
  status: z.enum(['received', 'in_review', 'resolved', 'rejected']).optional(),
  ...pageFields(100, 50),
});

// --- 오류 매핑 ---
const DEFAULT_MESSAGE: Record<FieldErrorCode, string> = {
  required: '필수 항목입니다.',
  invalid_type: '값의 형식이 올바르지 않습니다.',
  invalid_format: '형식이 올바르지 않습니다.',
  out_of_range: '허용 범위를 벗어났습니다.',
  too_long: '허용 길이를 초과했습니다.',
  unsupported_region: '지원하지 않는 지역입니다.',
  unknown_field: '허용되지 않은 필드입니다.',
  invalid_enum: '허용되지 않은 값입니다.',
  invalid_condition: '조건 형식이 올바르지 않습니다.',
};

function pathToField(path: PropertyKey[]): string {
  let s = '';
  for (const seg of path) s += typeof seg === 'number' ? `[${seg}]` : s ? `.${String(seg)}` : String(seg);
  return s || '(body)';
}

function valueAt(input: unknown, path: PropertyKey[]): unknown {
  let cur: unknown = input;
  for (const seg of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<PropertyKey, unknown>)[seg];
  }
  return cur;
}

/** zod 오류 → API-CONTRACT 1.2 fields[]. 모든 오류를 한 번에 반환. */
export function toFieldErrors(error: z.ZodError, input: unknown): FieldError[] {
  const out: FieldError[] = [];
  for (const issue of error.issues) {
    const path = issue.path;
    if (issue.code === 'unrecognized_keys') {
      for (const key of issue.keys)
        out.push({ field: pathToField([...path, key]), code: 'unknown_field', message: DEFAULT_MESSAGE.unknown_field });
      continue;
    }
    let c: FieldErrorCode;
    const raw = valueAt(input, path);
    switch (issue.code) {
      case 'invalid_type':
        c = raw === undefined ? 'required' : 'invalid_type';
        break;
      case 'too_big':
        c = issue.origin === 'string' ? 'too_long' : 'out_of_range';
        break;
      case 'too_small':
        c = issue.origin === 'string' && raw === '' ? 'required' : 'out_of_range';
        break;
      case 'invalid_value':
        c = 'invalid_enum';
        break;
      case 'invalid_format':
        c = 'invalid_format';
        break;
      case 'custom':
        c = ((issue as { params?: { fieldCode?: FieldErrorCode } }).params?.fieldCode ?? 'invalid_format') as FieldErrorCode;
        break;
      default:
        c = 'invalid_format';
    }
    const message = issue.code === 'custom' ? issue.message : DEFAULT_MESSAGE[c];
    out.push({ field: pathToField(path), code: c, message });
  }
  return out;
}
