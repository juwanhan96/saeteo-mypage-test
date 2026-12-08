import type { FieldError } from './shared';
import { HOUSEHOLD_TYPES, HOUSING_TYPES, LIMITS, REGIONS, addDays, isValidDateString, todayKst } from './shared';
import { E } from './copy';
import { loadJson, saveJson } from './hooks';
import type { PlanInput } from './types';

/** 입력 화면의 값(문자열). 민감정보 필드는 없다. */
export interface Draft {
  moveDate: string;
  beforeRegion: string;
  beforeHousehold: string;
  beforeHousing: string;
  afterRegion: string;
  afterHousehold: string;
  afterHousing: string;
  age: string;
}

export const EMPTY_DRAFT: Draft = {
  moveDate: '', beforeRegion: '', beforeHousehold: '', beforeHousing: '',
  afterRegion: '', afterHousehold: '', afterHousing: '', age: '',
};

const KEY = 'saeteo.moveDraft.v1';

export const loadDraft = (): Draft => ({ ...EMPTY_DRAFT, ...(loadJson<Partial<Draft>>(KEY) ?? {}) });
export const saveDraft = (d: Draft): void => saveJson(KEY, d);

export const draftFromInput = (i: PlanInput): Draft => ({
  moveDate: i.moveDate,
  beforeRegion: i.before.regionCode, beforeHousehold: i.before.householdType, beforeHousing: i.before.housingType,
  afterRegion: i.after.regionCode, afterHousehold: i.after.householdType, afterHousing: i.after.housingType,
  age: i.age !== undefined ? String(i.age) : '',
});

/** 오류 키는 API 의 필드 경로와 같다(예: 'before.regionCode'). 이 순서가 폼의 시각 순서이며 오류 요약·포커스 이동 순서다. */
export const FIELD_ORDER = [
  'moveDate', 'before.regionCode', 'before.householdType', 'before.housingType',
  'after.regionCode', 'after.householdType', 'after.housingType', 'age',
] as const;
export type FieldKey = (typeof FIELD_ORDER)[number];
export const fieldDomId = (key: string) => `f-${key.replace(/\./g, '-')}`;

export const todayKstNow = () => todayKst(new Date());

export function validateDraft(d: Draft, today: string): Partial<Record<FieldKey, string>> {
  const err: Partial<Record<FieldKey, string>> = {};
  if (!d.moveDate) err.moveDate = E.DATE_REQ;
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(d.moveDate) || !isValidDateString(d.moveDate)) err.moveDate = E.DATE_FORMAT;
  else if (d.moveDate > addDays(today, LIMITS.moveDateMaxDaysAhead)) err.moveDate = E.DATE_FAR(`오늘부터 ${LIMITS.moveDateMaxDaysAhead}일(약 2년)`);

  const region = (v: string, key: FieldKey, req: string) => {
    if (!v) err[key] = req;
    else if (!REGIONS.some((r) => r.code === v)) err[key] = E.REGION('선택한 지역');
  };
  region(d.beforeRegion, 'before.regionCode', E.FROM_REQ);
  region(d.afterRegion, 'after.regionCode', E.TO_REQ);
  if (!HOUSEHOLD_TYPES.some((h) => h.code === d.beforeHousehold)) err['before.householdType'] = E.HOUSEHOLD_REQ('이전');
  if (!HOUSING_TYPES.some((h) => h.code === d.beforeHousing)) err['before.housingType'] = E.HOUSING_REQ('이전');
  if (!HOUSEHOLD_TYPES.some((h) => h.code === d.afterHousehold)) err['after.householdType'] = E.HOUSEHOLD_REQ('이후');
  if (!HOUSING_TYPES.some((h) => h.code === d.afterHousing)) err['after.housingType'] = E.HOUSING_REQ('이후');

  if (d.age.trim() !== '') {
    const n = Number(d.age);
    if (!/^\d{1,3}$/.test(d.age.trim()) || n < LIMITS.age.min || n > LIMITS.age.max) err.age = E.AGE_FORMAT(LIMITS.age.min, LIMITS.age.max);
  }
  return err;
}

/** validateDraft 를 통과한 값만 넘길 것. */
export function draftToInput(d: Draft): PlanInput {
  const age = d.age.trim() === '' ? undefined : Number(d.age);
  return {
    moveDate: d.moveDate,
    before: { regionCode: d.beforeRegion, householdType: d.beforeHousehold, housingType: d.beforeHousing },
    after: { regionCode: d.afterRegion, householdType: d.afterHousehold, housingType: d.afterHousing },
    ...(age !== undefined ? { age } : {}),
  };
}

/** 서버 validation_error(fields[]) → DESIGN 4.2 문구. 알 수 없는 필드는 일반 문구. */
export function serverFieldErrors(fields: FieldError[]): Partial<Record<FieldKey, string>> {
  const out: Partial<Record<FieldKey, string>> = {};
  for (const f of fields) {
    const key = f.field as FieldKey;
    if (!FIELD_ORDER.includes(key) || out[key]) continue;
    switch (key) {
      case 'moveDate':
        out[key] = f.code === 'required' ? E.DATE_REQ
          : f.code === 'out_of_range' ? E.DATE_FAR(`오늘부터 ${LIMITS.moveDateMaxDaysAhead}일(약 2년)`) : E.DATE_FORMAT;
        break;
      case 'before.regionCode':
        out[key] = f.code === 'unsupported_region' ? E.REGION('선택한 이전 지역') : E.FROM_REQ;
        break;
      case 'after.regionCode':
        out[key] = f.code === 'unsupported_region' ? E.REGION('선택한 이후 지역') : E.TO_REQ;
        break;
      case 'before.householdType': out[key] = E.HOUSEHOLD_REQ('이전'); break;
      case 'after.householdType': out[key] = E.HOUSEHOLD_REQ('이후'); break;
      case 'before.housingType': out[key] = E.HOUSING_REQ('이전'); break;
      case 'after.housingType': out[key] = E.HOUSING_REQ('이후'); break;
      case 'age': out[key] = E.AGE_FORMAT(LIMITS.age.min, LIMITS.age.max); break;
    }
  }
  return out;
}
