// 법정시군구코드(5자리) → 우리 서비스 지역 코드(시·도 17개) 변환.
//
// [미검증] 시·도 앞 2자리 값은 공식 코드표로 아직 확인하지 못했다(2026-12-07).
//   - 확인함: 서울특별시 = 11 (행정표준코드관리시스템 법정동코드목록 첫 행 "1100000000 서울특별시").
//   - 실제 응답으로 확인함: 전남광주통합특별시 = 12, 충남(보령시) = 44.
//   - 나머지는 공식 표를 받지 못해 미확인. 강원·전북은 특별자치도 출범으로 코드가 바뀌었을 수 있어 옛 코드와 새 코드를 함께 둔다.
//   - 같은 시스템의 시·도 목록에 "전남광주통합특별시"가 보인다. 광주·전남 코드가 바뀌었을 수 있으니 확인 전까지 아래 값을 신뢰하지 않는다.
//   확인 방법: data.go.kr '국토교통부_법정동코드'(15123287) CSV 또는 code.go.kr '법정동 코드 전체자료'에서 시·도 행(앞 2자리, 폐지여부)을 대조한다.
//
// 이 표에 없는 앞자리는 '알 수 없음'으로 처리하고, 알 수 없는 코드만 가진 정책은 어댑터가 제외한다.
// 엉뚱한 지역 정책이 '지역 일치'로 보이는 것보다 빠지는 쪽이 안전하기 때문이다(시안 3.3절).
const SIDO_PREFIX_TO_REGIONS: Readonly<Record<string, readonly string[]>> = {
  '11': ['R_SEOUL'],
  // 전남광주통합특별시: 2026-12-07 온통청년 실제 응답에서 확인(주관기관명 '전남광주통합특별시', zipCd 12xxx, 광산구 정책 12330).
  // 우리 서비스는 광주·전남을 따로 두므로 두 지역 모두에 '지역 일치'로 보여 준다(팀 결정 2026-12-07).
  // 옛 광주(29)·전남(46) 코드는 통합 전 정책이 남아 있을 수 있어 그대로 둔다.
  '12': ['R_GWANGJU', 'R_JEONNAM'],
  '26': ['R_BUSAN'], // [미검증]
  '27': ['R_DAEGU'], // [미검증]
  '28': ['R_INCHEON'], // [미검증]
  '29': ['R_GWANGJU'], // [미검증] 통합 전 광주
  '30': ['R_DAEJEON'], // [미검증]
  '31': ['R_ULSAN'], // [미검증]
  '36': ['R_SEJONG'], // [미검증]
  '41': ['R_GYEONGGI'], // [미검증]
  '42': ['R_GANGWON'], // [미검증] 옛 강원도
  '51': ['R_GANGWON'], // [미검증] 강원특별자치도
  '43': ['R_CHUNGBUK'], // [미검증]
  '44': ['R_CHUNGNAM'], // 실제 응답에서 보령시 정책 zipCd 44180 확인(2026-12-07)
  '45': ['R_JEONBUK'], // [미검증] 옛 전라북도
  '52': ['R_JEONBUK'], // [미검증] 전북특별자치도
  '46': ['R_JEONNAM'], // [미검증] 통합 전 전남
  '47': ['R_GYEONGBUK'], // [미검증]
  '48': ['R_GYEONGNAM'], // [미검증]
  '50': ['R_JEJU'], // [미검증]
};

/** 5자리 법정시군구코드 1개 → 지역 코드 목록(전남광주는 2개). 형식이 다르거나 표에 없으면 빈 배열. */
export function regionsFromSigunguCode(code: string): readonly string[] {
  const c = code.trim();
  if (!/^\d{5}$/.test(c)) return [];
  return SIDO_PREFIX_TO_REGIONS[c.slice(0, 2)] ?? [];
}

/**
 * 쉼표로 구분된 법정시군구코드 목록 → 지역 코드 목록(중복 제거).
 * - 빈 값: 'none'(지역 정보 없음)
 * - 하나도 변환되지 않음: 'unknown'
 */
export function regionsFromZipCodes(raw: string): string[] | 'none' | 'unknown' {
  const codes = raw.split(',').map((s) => s.trim()).filter((s) => s.length > 0);
  if (codes.length === 0) return 'none';
  const regions = new Set<string>();
  for (const c of codes) for (const r of regionsFromSigunguCode(c)) regions.add(r);
  return regions.size > 0 ? [...regions] : 'unknown';
}
