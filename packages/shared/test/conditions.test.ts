import { describe, expect, it } from 'vitest';
import {
  buildSummary, buildWarnings, compareInputSchema, diffDays, evaluateCondition, evaluateRules, todayKst,
  toFieldErrors, validateCondition, addDays,
} from '../src';
import type { CompareInput, Condition, RuleForEval } from '../src';

const input = (over: Partial<CompareInput> = {}): CompareInput => ({
  moveDate: '2027-02-20',
  before: { regionCode: 'R_BUSAN', householdType: 'single', housingType: 'family_home' },
  after: { regionCode: 'R_SEOUL', householdType: 'single', housingType: 'monthly_rent' },
  age: 23,
  ...over,
});
const noAge = (): CompareInput => {
  const i = input();
  delete i.age;
  return i;
};
const ev = (c: Condition, i = input()) => evaluateCondition(c, i);

describe('규칙 조건 평가 (3값 논리)', () => {
  it('changed / unchanged', () => {
    expect(ev({ field: 'regionCode', op: 'changed' }).value).toBe('true');
    expect(ev({ field: 'householdType', op: 'changed' }).value).toBe('false');
    expect(ev({ field: 'householdType', op: 'unchanged' }).value).toBe('true');
  });
  it('eq neq in not_in', () => {
    expect(ev({ field: 'after.regionCode', op: 'eq', value: 'R_SEOUL' }).value).toBe('true');
    expect(ev({ field: 'after.regionCode', op: 'neq', value: 'R_SEOUL' }).value).toBe('false');
    expect(ev({ field: 'after.housingType', op: 'in', value: ['jeonse', 'monthly_rent'] }).value).toBe('true');
    expect(ev({ field: 'after.housingType', op: 'not_in', value: ['jeonse', 'monthly_rent'] }).value).toBe('false');
  });
  it('gt gte lt lte 경계', () => {
    const age = (op: string, value: number) => ev({ field: 'age', op, value }).value;
    expect([age('gt', 23), age('gte', 23), age('lt', 23), age('lte', 23)]).toEqual(['false', 'true', 'false', 'true']);
  });
  it('age 미입력 → unknown + missing', () => {
    expect(evaluateCondition({ field: 'age', op: 'gte', value: 19 }, noAge())).toEqual({ value: 'unknown', missing: ['age'] });
  });
  it('all: false 우선, 다음 unknown, 전부 true', () => {
    const t: Condition = { field: 'regionCode', op: 'changed' };
    const f: Condition = { field: 'householdType', op: 'changed' };
    const u: Condition = { field: 'age', op: 'gte', value: 19 };
    expect(evaluateCondition({ all: [t, u, f] }, noAge()).value).toBe('false');
    expect(evaluateCondition({ all: [t, u] }, noAge())).toEqual({ value: 'unknown', missing: ['age'] });
    expect(evaluateCondition({ all: [t, t] }, noAge()).value).toBe('true');
  });
  it('any: true 우선, 다음 unknown, 전부 false', () => {
    const t: Condition = { field: 'regionCode', op: 'changed' };
    const f: Condition = { field: 'householdType', op: 'changed' };
    const u: Condition = { field: 'age', op: 'gte', value: 19 };
    expect(evaluateCondition({ any: [f, u, t] }, noAge()).value).toBe('true');
    expect(evaluateCondition({ any: [f, u] }, noAge()).value).toBe('unknown');
    expect(evaluateCondition({ any: [f, f] }, noAge()).value).toBe('false');
  });
  it('not: unknown 유지, missing 중복 제거', () => {
    const u: Condition = { field: 'age', op: 'gte', value: 19 };
    expect(evaluateCondition({ not: u }, noAge())).toEqual({ value: 'unknown', missing: ['age'] });
    expect(evaluateCondition({ all: [u, { field: 'age', op: 'lte', value: 39 }] }, noAge()).missing).toEqual(['age']);
    expect(ev({ not: { field: 'regionCode', op: 'changed' } }).value).toBe('false');
  });
  it('계약 4.3 예시 2: 월세 + 연령 19~39', () => {
    const c: Condition = { all: [
      { field: 'after.housingType', op: 'in', value: ['jeonse', 'monthly_rent'] },
      { field: 'age', op: 'gte', value: 19 },
      { field: 'age', op: 'lte', value: 39 },
    ] };
    expect(evaluateCondition(c, noAge())).toEqual({ value: 'unknown', missing: ['age'] });
    expect(evaluateCondition(c, input({ age: 45 })).value).toBe('false');
    expect(evaluateCondition(c, input({ age: 30 })).value).toBe('true');
  });
});

describe('조건 검증 (valid / 상한 / 미지의 field)', () => {
  it('유효한 조건', () => {
    expect(validateCondition({ field: 'regionCode', op: 'changed' })).toEqual([]);
    expect(validateCondition({ any: [{ field: 'age', op: 'gt', value: 1 }, { not: { field: 'regionCode', op: 'unchanged' } }] })).toEqual([]);
  });
  it.each([
    [{ field: 'moveDate', op: 'eq', value: 'x' }, '미지의 field'],
    [{ field: 'regionCode', op: 'eq', value: 'R_SEOUL' }, 'bare field에 eq'],
    [{ field: 'age', op: 'in', value: [1] }, 'age에 in'],
    [{ field: 'age', op: 'gte', value: 1.5 }, '정수 아님'],
    [{ field: 'before.regionCode', op: 'eq', value: 'R_MARS' }, '목록 밖 값'],
    [{ field: 'before.regionCode', op: 'in', value: [] }, '빈 배열'],
    [{ field: 'regionCode', op: 'changed', value: 1 }, 'changed에 value'],
    [{ all: [] }, '빈 all'],
    [{ all: [{ field: 'regionCode', op: 'changed' }], extra: 1 }, '그룹에 추가 키'],
    [{ field: 'age', op: 'gte', value: 1, extra: 1 }, 'leaf 추가 키'],
    [null, 'null'], ['x', '문자열'],
  ])('거부: %j (%s)', (c: unknown, _why: string) => {
    expect(validateCondition(c).length).toBeGreaterThan(0);
  });
  it('깊이 5 허용 / 6 거부', () => {
    const leaf = { field: 'regionCode', op: 'changed' };
    let c: unknown = leaf;
    for (let i = 0; i < 4; i++) c = { not: c }; // depth 5
    expect(validateCondition(c)).toEqual([]);
    expect(validateCondition({ not: c }).length).toBeGreaterThan(0);
  });
  it('노드 30 허용 / 31 거부', () => {
    const leaf = { field: 'regionCode', op: 'changed' };
    const mk = (n: number) => ({ any: Array.from({ length: n }, () => leaf) });
    const twoLevels = (n: number) => ({ all: [mk(10), mk(10), mk(n)] }); // 1+3 groups... 노드 수 = 1 + 3 + 10+10+n
    expect(validateCondition(twoLevels(6))).toEqual([]); // 30
    expect(validateCondition(twoLevels(7)).length).toBeGreaterThan(0); // 31
  });
});

describe('evaluateRules', () => {
  const rule = (over: Partial<RuleForEval>): RuleForEval => ({
    id: 'rule_x', title: 't', reason: 'r', category: 'task', condition: { field: 'regionCode', op: 'changed' },
    deadline: { type: 'none', days: null, note: null }, sourceName: 's', sourceUrl: 'https://x.example', reviewedAt: '2026-01-01', sortOrder: 1, ...over,
  });
  it('거짓 제외, unknown → needs_check, 정렬', () => {
    const rules = [
      rule({ id: 'rule_b', sortOrder: 2, condition: { field: 'age', op: 'gte', value: 19 } }),
      rule({ id: 'rule_a', sortOrder: 1 }),
      rule({ id: 'rule_c', sortOrder: 3, condition: { field: 'householdType', op: 'changed' } }),
    ];
    const out = evaluateRules(rules, noAge(), '2026-12-03');
    expect(out.map((o) => [o.ruleId, o.state, o.missingFields])).toEqual([['rule_a', 'applicable', []], ['rule_b', 'needs_check', ['age']]]);
  });
  it('깨진 조건은 needs_check + onInvalid 호출, 전체는 계속', () => {
    const bad: string[] = [];
    const out = evaluateRules([rule({ id: 'rule_bad', condition: { field: 'zzz', op: 'eq' } }), rule({ id: 'rule_ok' })], input(), '2026-12-03', (id) => bad.push(id));
    expect(bad).toEqual(['rule_bad']);
    expect(out.map((o) => o.state)).toEqual(['needs_check', 'applicable']);
  });
  it('기한 계산·overdue', () => {
    const out = evaluateRules([
      rule({ id: 'rule_a', sortOrder: 1, deadline: { type: 'days_after_move', days: 14, note: null } }),
      rule({ id: 'rule_b', sortOrder: 2, deadline: { type: 'days_before_move', days: 7, note: null } }),
      rule({ id: 'rule_c', sortOrder: 3, deadline: { type: 'fixed_text', days: null, note: '확인 필요' } }),
    ], input(), '2027-02-15');
    expect(out.map((o) => [o.deadline.dueDate, o.overdue])).toEqual([['2027-03-06', false], ['2027-02-13', true], [null, false]]);
  });
});

describe('날짜·입력 검증·경고', () => {
  it('KST 달력일', () => {
    expect(todayKst(new Date('2026-12-03T14:59:59Z'))).toBe('2026-12-03');
    expect(todayKst(new Date('2026-12-03T15:00:00Z'))).toBe('2026-12-04');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(diffDays('2026-12-03', '2027-12-03')).toBe(365);
  });
  const today = '2026-12-03';
  const run = (body: unknown) => {
    const r = compareInputSchema(today).safeParse(body);
    return r.success ? null : toFieldErrors(r.error, body);
  };
  it('정상·과거 허용·상한', () => {
    expect(run(input())).toBeNull();
    expect(run(input({ moveDate: '2020-01-01' }))).toBeNull();
    expect(run(input({ moveDate: addDays(today, 730) }))).toBeNull();
    expect(run(input({ moveDate: addDays(today, 731) }))![0]).toMatchObject({ field: 'moveDate', code: 'out_of_range' });
  });
  it('필수 누락·미지원 지역·형식·알 수 없는 필드를 한 번에', () => {
    const e = run({ moveDate: '2027-02-30', before: { regionCode: 'R_MARS', householdType: 'x' }, after: {}, userId: 'u', age: 14 })!;
    const map = Object.fromEntries(e.map((x) => [x.field, x.code]));
    expect(map).toMatchObject({
      moveDate: 'invalid_format',
      'before.regionCode': 'unsupported_region',
      'before.householdType': 'invalid_enum',
      'before.housingType': 'required',
      'after.regionCode': 'required',
      userId: 'unknown_field',
      age: 'out_of_range',
    });
  });
  it('요약·경고', () => {
    expect(buildSummary(input()).changes.map((c) => c.changed)).toEqual([true, false, true]);
    expect(buildWarnings('2026-12-03', today, 365, diffDays)).toEqual([]);
    expect(buildWarnings('2026-12-02', today, 365, diffDays)).toEqual([{ code: 'past_date' }]);
    expect(buildWarnings('2025-12-03', today, 365, diffDays)).toEqual([{ code: 'past_date' }]); // 정확히 365일
    expect(buildWarnings('2025-12-02', today, 365, diffDays)).toEqual([{ code: 'past_date' }, { code: 'far_past' }]);
  });
});
