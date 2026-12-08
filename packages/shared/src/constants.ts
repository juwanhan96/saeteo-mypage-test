// [임시값] 표시된 것은 API-CONTRACT.md 0절 기준 팀 확정 전 값이다. 한 곳에서만 정의한다.

export const REGIONS = [
  { code: 'R_SEOUL', name: '서울' },
  { code: 'R_BUSAN', name: '부산' },
  { code: 'R_DAEGU', name: '대구' },
  { code: 'R_INCHEON', name: '인천' },
  { code: 'R_GWANGJU', name: '광주' },
  { code: 'R_DAEJEON', name: '대전' },
  { code: 'R_ULSAN', name: '울산' },
  { code: 'R_SEJONG', name: '세종' },
  { code: 'R_GYEONGGI', name: '경기' },
  { code: 'R_GANGWON', name: '강원' },
  { code: 'R_CHUNGBUK', name: '충북' },
  { code: 'R_CHUNGNAM', name: '충남' },
  { code: 'R_JEONBUK', name: '전북' },
  { code: 'R_JEONNAM', name: '전남' },
  { code: 'R_GYEONGBUK', name: '경북' },
  { code: 'R_GYEONGNAM', name: '경남' },
  { code: 'R_JEJU', name: '제주' },
] as const; // 시/도 단위 17개. 코드 체계는 계약상 [미결정] — 임시 목록

export const HOUSEHOLD_TYPES = [
  { code: 'single', label: '1인 가구' },
  { code: 'couple', label: '부부·커플' },
  { code: 'with_children', label: '자녀 동반' },
  { code: 'roommates', label: '룸메이트·동거' },
  { code: 'other', label: '기타' },
] as const;

export const HOUSING_TYPES = [
  { code: 'jeonse', label: '전세' },
  { code: 'monthly_rent', label: '월세' },
  { code: 'owned', label: '자가' },
  { code: 'dormitory', label: '기숙사' },
  { code: 'family_home', label: '부모·가족 집' },
  { code: 'other', label: '기타' },
] as const;

export const REGION_CODES = REGIONS.map((r) => r.code) as [string, ...string[]];
export const HOUSEHOLD_CODES = HOUSEHOLD_TYPES.map((r) => r.code) as [string, ...string[]];
export const HOUSING_CODES = HOUSING_TYPES.map((r) => r.code) as [string, ...string[]];

export const LIMITS = {
  contactMessageMax: 1000,
  moveDateMaxDaysAhead: 730, // [임시값]
  farPastDays: 365, // [임시값]
  age: { min: 15, max: 120 }, // [임시값]
  planTitle: { min: 1, max: 40 },
  memoMax: 500, // [임시값]
  bodyMaxBytes: 64 * 1024, // [임시값]
  /** 결과 화면(compare)에 처음 담는 정책 후보 수 [임시값]. 시안 2.1절 '최대 5개 + 더 보기'. */
  policyPreview: 5,
  /** [정책 더 보기] 한 번에 더 불러오는 수 [임시값]. GET /api/policies limit 상한(50) 이하. */
  policyMorePage: 10,
} as const;

export const PASSWORD = { min: 8, max: 128 } as const; // [임시값]
