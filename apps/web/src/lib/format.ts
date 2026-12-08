import { HOUSEHOLD_TYPES, HOUSING_TYPES, REGIONS, diffDays } from './shared';

const find = (list: readonly { code: string }[], code: string) => list.find((x) => x.code === code);

export const regionName = (code: string): string => REGIONS.find((r) => r.code === code)?.name ?? '알 수 없음';
export const householdLabel = (code: string): string => HOUSEHOLD_TYPES.find((r) => r.code === code)?.label ?? '알 수 없음';
export const housingLabel = (code: string): string => HOUSING_TYPES.find((r) => r.code === code)?.label ?? '알 수 없음';
export const isKnownCode = (list: readonly { code: string }[], code: string) => find(list, code) !== undefined;

/** D-n / D-day / D+n */
export function dDay(moveDate: string, today: string): string {
  const d = diffDays(today, moveDate);
  if (d === 0) return 'D-day';
  return d > 0 ? `D-${d}` : `D+${-d}`;
}

export function formatDeadline(d: { type: string; days: number | null; dueDate: string | null; note: string | null }): string {
  switch (d.type) {
    case 'days_after_move':
      return `이사 후 ${d.days}일${d.dueDate ? ` (${d.dueDate})` : ''}`;
    case 'days_before_move':
      return `이사 ${d.days}일 전${d.dueDate ? ` (${d.dueDate})` : ''}`;
    case 'fixed_text':
      return d.note ?? '기한 확인 필요';
    default:
      return d.note ?? '기한 확인 필요';
  }
}

/** 출처 URL 은 https 만 링크로 렌더링한다(javascript: 등 차단, API-CONTRACT 1.7). */
export const isSafeHttpsUrl = (u: string): boolean => /^https:\/\/[^\s]+$/.test(u);

export const FIELD_LABEL: Record<string, string> = {
  moveDate: '이사일',
  age: '나이',
  regionCode: '지역',
  householdType: '가구 구성',
  housingType: '주거 형태',
  'before.regionCode': '이전 지역',
  'before.householdType': '이전 가구 구성',
  'before.housingType': '이전 주거 형태',
  'after.regionCode': '이후 지역',
  'after.householdType': '이후 가구 구성',
  'after.housingType': '이후 주거 형태',
};

export const formatDateTime = (iso: string | null): string => {
  if (!iso) return '없음';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '없음';
  return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(d);
};

/** ISO 시각 → 한국 날짜 'YYYY-MM-DD'(검토일 표기와 같은 형식). UTC로 자르면 하루가 어긋날 수 있어 KST로 변환한다. */
export const formatDateKst = (iso: string | null): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};
