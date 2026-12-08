import { addDays } from './date';
import { HOUSEHOLD_CODES, HOUSING_CODES, REGION_CODES } from './constants';
import type { ChecklistItem, CompareInput, Condition, RuleDeadline, RuleForEval, Tri } from './types';

// 규칙 조건 JSON(API-CONTRACT 4절)의 검증·3값 평가. 순수 함수만 둔다(I/O·시간 의존 없음).

export const CONDITION_LIMITS = { maxDepth: 5, maxNodes: 30, maxGroup: 10, maxList: 20 } as const; // [임시값]

const PAIR_FIELDS = [
  'before.regionCode',
  'after.regionCode',
  'before.householdType',
  'after.householdType',
  'before.housingType',
  'after.housingType',
] as const;
const BARE_FIELDS = ['regionCode', 'householdType', 'housingType'] as const;

const ENUM_BY_FIELD: Record<string, readonly string[]> = {
  regionCode: REGION_CODES,
  householdType: HOUSEHOLD_CODES,
  housingType: HOUSING_CODES,
};
const baseName = (field: string) => field.split('.').pop() as string;

const VALUE_OPS = ['eq', 'neq'] as const;
const LIST_OPS = ['in', 'not_in'] as const;
const CMP_OPS = ['gt', 'gte', 'lt', 'lte'] as const;
const CHANGE_OPS = ['changed', 'unchanged'] as const;

export interface ConditionIssue {
  path: string; // 예: "all[1].value"
  message: string;
}

export function validateCondition(cond: unknown): ConditionIssue[] {
  const issues: ConditionIssue[] = [];
  let nodes = 0;
  const err = (path: string, message: string): void => {
    issues.push({ path, message });
  };

  const isObj = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

  function walk(node: unknown, path: string, depth: number): void {
    nodes += 1;
    if (nodes > CONDITION_LIMITS.maxNodes) {
      if (nodes === CONDITION_LIMITS.maxNodes + 1) err(path, `조건 노드는 최대 ${CONDITION_LIMITS.maxNodes}개입니다.`);
      return;
    }
    if (depth > CONDITION_LIMITS.maxDepth) {
      err(path, `조건 깊이는 최대 ${CONDITION_LIMITS.maxDepth}입니다.`);
      return;
    }
    if (!isObj(node)) return err(path, '조건은 객체여야 합니다.');
    const keys = Object.keys(node);
    const groupKeys = keys.filter((k) => k === 'all' || k === 'any' || k === 'not');
    if (groupKeys.length > 0) {
      if (keys.length !== 1) return err(path, '그룹 조건에는 다른 키를 둘 수 없습니다.');
      const k = groupKeys[0]!;
      const child = node[k];
      if (k === 'not') return walk(child, `${path}.not`, depth + 1);
      if (!Array.isArray(child) || child.length < 1 || child.length > CONDITION_LIMITS.maxGroup)
        return err(`${path}.${k}`, `${k}는 1~${CONDITION_LIMITS.maxGroup}개의 배열이어야 합니다.`);
      child.forEach((c, i) => walk(c, `${path}.${k}[${i}]`, depth + 1));
      return;
    }
    // Leaf
    for (const k of keys) if (k !== 'field' && k !== 'op' && k !== 'value') err(`${path}.${k}`, '알 수 없는 키입니다.');
    const { field, op, value } = node as { field?: unknown; op?: unknown; value?: unknown };
    if (typeof field !== 'string') return err(`${path}.field`, 'field가 필요합니다.');
    if (typeof op !== 'string') return err(`${path}.op`, 'op가 필요합니다.');
    const isPair = (PAIR_FIELDS as readonly string[]).includes(field);
    const isBare = (BARE_FIELDS as readonly string[]).includes(field);
    const isAge = field === 'age';
    if (!isPair && !isBare && !isAge) return err(`${path}.field`, '허용되지 않은 field입니다.');

    if ((CHANGE_OPS as readonly string[]).includes(op)) {
      if (!isBare) return err(`${path}.op`, 'changed/unchanged는 regionCode·householdType·housingType에서만 사용합니다.');
      if (value !== undefined) err(`${path}.value`, 'changed/unchanged에는 value가 없어야 합니다.');
      return;
    }
    if (isBare) return err(`${path}.op`, '이 field에는 changed/unchanged만 사용할 수 있습니다.');

    if (isAge) {
      const ok = [...VALUE_OPS, ...CMP_OPS] as readonly string[];
      if (!ok.includes(op)) return err(`${path}.op`, 'age에는 eq/neq/gt/gte/lt/lte만 사용할 수 있습니다.');
      if (typeof value !== 'number' || !Number.isInteger(value)) err(`${path}.value`, 'value는 정수여야 합니다.');
      return;
    }
    // 열거형/문자열 pair 필드
    const allowed = ENUM_BY_FIELD[baseName(field)]!;
    if ((VALUE_OPS as readonly string[]).includes(op)) {
      if (typeof value !== 'string' || !allowed.includes(value)) err(`${path}.value`, '허용된 값이 아닙니다.');
    } else if ((LIST_OPS as readonly string[]).includes(op)) {
      if (!Array.isArray(value) || value.length < 1 || value.length > CONDITION_LIMITS.maxList)
        return err(`${path}.value`, `value는 1~${CONDITION_LIMITS.maxList}개의 배열이어야 합니다.`);
      value.forEach((v, i) => {
        if (typeof v !== 'string' || !allowed.includes(v)) err(`${path}.value[${i}]`, '허용된 값이 아닙니다.');
      });
    } else {
      err(`${path}.op`, '이 field에서 허용되지 않은 op입니다.');
    }
  }

  walk(cond, '', 1);
  return issues;
}

interface Tri3 {
  value: Tri;
  missing: string[];
}

function resolve(input: CompareInput, field: string): string | number | undefined {
  if (field === 'age') return input.age;
  const [side, name] = field.split('.') as ['before' | 'after', 'regionCode' | 'householdType' | 'housingType'];
  return input[side][name];
}

/** 검증을 통과한 조건만 넘길 것. 3값 논리(API-CONTRACT 4.2). */
export function evaluateCondition(cond: Condition, input: CompareInput): Tri3 {
  if ('all' in cond || 'any' in cond) {
    const isAll = 'all' in cond;
    const children = (isAll ? (cond as { all: Condition[] }).all : (cond as { any: Condition[] }).any).map((c) =>
      evaluateCondition(c, input),
    );
    const decisive: Tri = isAll ? 'false' : 'true';
    if (children.some((c) => c.value === decisive)) return { value: decisive, missing: [] };
    const unknowns = children.filter((c) => c.value === 'unknown');
    if (unknowns.length > 0) return { value: 'unknown', missing: unique(unknowns.flatMap((c) => c.missing)) };
    return { value: isAll ? 'true' : 'false', missing: [] };
  }
  if ('not' in cond) {
    const r = evaluateCondition((cond as { not: Condition }).not, input);
    if (r.value === 'unknown') return r;
    return { value: r.value === 'true' ? 'false' : 'true', missing: [] };
  }
  const { field, op, value } = cond as { field: string; op: string; value?: unknown };
  if (op === 'changed' || op === 'unchanged') {
    const changed = input.before[field as (typeof BARE_FIELDS)[number]] !== input.after[field as (typeof BARE_FIELDS)[number]];
    return tri(op === 'changed' ? changed : !changed);
  }
  const actual = resolve(input, field);
  if (actual === undefined) return { value: 'unknown', missing: [field] };
  switch (op) {
    case 'eq':
      return tri(actual === value);
    case 'neq':
      return tri(actual !== value);
    case 'in':
      return tri((value as unknown[]).includes(actual));
    case 'not_in':
      return tri(!(value as unknown[]).includes(actual));
    case 'gt':
      return tri((actual as number) > (value as number));
    case 'gte':
      return tri((actual as number) >= (value as number));
    case 'lt':
      return tri((actual as number) < (value as number));
    case 'lte':
      return tri((actual as number) <= (value as number));
    default:
      return { value: 'unknown', missing: [] }; // 검증을 통과했다면 도달 불가
  }
}

const tri = (b: boolean): Tri3 => ({ value: b ? 'true' : 'false', missing: [] });
const unique = <T>(a: T[]): T[] => [...new Set(a)];

export function computeDeadline(deadline: RuleDeadline, moveDate: string) {
  let dueDate: string | null = null;
  if (deadline.type === 'days_after_move' && deadline.days !== null) dueDate = addDays(moveDate, deadline.days);
  if (deadline.type === 'days_before_move' && deadline.days !== null) dueDate = addDays(moveDate, -deadline.days);
  return { type: deadline.type, days: deadline.days, dueDate, note: deadline.note };
}

/** 규칙 목록 → 체크리스트. 거짓 규칙은 제외, 검증 실패 규칙은 needs_check로 두고 onInvalid(ruleId)만 호출(API-CONTRACT 4.2). */
export function evaluateRules(
  rules: RuleForEval[],
  input: CompareInput,
  today: string,
  onInvalid?: (ruleId: string) => void,
): ChecklistItem[] {
  const out: ChecklistItem[] = [];
  const sorted = [...rules].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  for (const rule of sorted) {
    let state: ChecklistItem['state'];
    let missing: string[] = [];
    if (validateCondition(rule.condition).length > 0) {
      onInvalid?.(rule.id);
      state = 'needs_check';
    } else {
      const r = evaluateCondition(rule.condition as Condition, input);
      if (r.value === 'false') continue;
      state = r.value === 'true' ? 'applicable' : 'needs_check';
      missing = r.missing;
    }
    const deadline = computeDeadline(rule.deadline, input.moveDate);
    out.push({
      ruleId: rule.id,
      category: rule.category,
      overdue: deadline.dueDate !== null && deadline.dueDate < today,
      title: rule.title,
      reason: rule.reason,
      deadline,
      sourceName: rule.sourceName,
      sourceUrl: rule.sourceUrl,
      reviewedAt: rule.reviewedAt,
      state,
      missingFields: missing,
    });
  }
  return out;
}

export function buildSummary(input: CompareInput) {
  const keys = ['regionCode', 'householdType', 'housingType'] as const;
  return {
    moveDate: input.moveDate,
    changes: keys.map((k) => ({
      field: k,
      before: input.before[k],
      after: input.after[k],
      changed: input.before[k] !== input.after[k],
    })),
  };
}

export function buildWarnings(moveDate: string, today: string, farPastDays: number, diff: (a: string, b: string) => number) {
  const warnings: { code: 'past_date' | 'far_past' }[] = [];
  if (moveDate < today) {
    warnings.push({ code: 'past_date' });
    if (diff(moveDate, today) > farPastDays) warnings.push({ code: 'far_past' });
  }
  return warnings;
}
