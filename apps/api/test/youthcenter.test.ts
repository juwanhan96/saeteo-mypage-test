import { describe, expect, it } from 'vitest';
import { stubPolicyAdapter } from '../src/policies/adapter';
import { getAdapter } from '../src/policies';
import { regionsFromSigunguCode, regionsFromZipCodes } from '../src/policies/regionCodes';
import { createYouthCenterAdapter, decodeEntities, isApplicationClosed, parsePage, toCandidate, YC } from '../src/policies/youthcenter';

// 실제 응답 형식은 미검증이라, 비공식 자료의 구조(result.youthPolicyList, result.pagging.totCount)를 흉내 낸다.
const KEY = 'test-key-not-real';
const policy = (n: number, over: Record<string, unknown> = {}) => ({
  plcyNo: `P${n}`, plcyNm: `정책 ${n}`, plcyExplnCn: '설명', sprvsnInstCdNm: '기관',
  zipCd: '26110', sprtTrgtAgeLmtYn: 'Y', sprtTrgtMinAge: '19', sprtTrgtMaxAge: '34',
  aplyUrlAddr: `https://example.com/${n}`, ...over,
});
const page = (list: unknown[], totCount: number) => ({ resultCode: 200, result: { pagging: { totCount }, youthPolicyList: list } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('지역 코드 변환', () => {
  it('5자리 시군구코드 앞 2자리로 시·도를 찾는다', () => {
    expect(regionsFromSigunguCode('11110')).toEqual(['R_SEOUL']);
    expect(regionsFromSigunguCode('26110')).toEqual(['R_BUSAN']);
    expect(regionsFromSigunguCode('51110')).toEqual(['R_GANGWON']);
    expect(regionsFromSigunguCode('42110')).toEqual(['R_GANGWON']);
    expect(regionsFromSigunguCode('44180')).toEqual(['R_CHUNGNAM']);
  });
  it('전남광주통합특별시(12)는 광주·전남 모두로 본다', () => {
    expect(regionsFromSigunguCode('12330')).toEqual(['R_GWANGJU', 'R_JEONNAM']);
    expect(regionsFromZipCodes('12110,12330,12710')).toEqual(['R_GWANGJU', 'R_JEONNAM']);
  });
  it('형식이 다르거나 표에 없는 코드는 빈 배열', () => {
    expect(regionsFromSigunguCode('1111')).toEqual([]);
    expect(regionsFromSigunguCode('abcde')).toEqual([]);
    expect(regionsFromSigunguCode('99110')).toEqual([]);
  });
  it('목록: 중복 제거, 빈 값은 none, 하나도 변환 안 되면 unknown', () => {
    expect(regionsFromZipCodes('11110, 11140,26110')).toEqual(['R_SEOUL', 'R_BUSAN']);
    expect(regionsFromZipCodes('')).toBe('none');
    expect(regionsFromZipCodes(' , ')).toBe('none');
    expect(regionsFromZipCodes('99110,00000')).toBe('unknown');
    expect(regionsFromZipCodes('99110,26110')).toEqual(['R_BUSAN']);
  });
});

describe('온통청년 응답 → 정책 후보 변환', () => {
  it('정상 항목을 변환한다', () => {
    expect(toCandidate(policy(1))).toEqual({
      externalId: 'P1', title: '정책 1', summary: '설명', agency: '기관',
      regionCodes: ['R_BUSAN'], ageMin: 19, ageMax: 34, applyUrl: 'https://example.com/1',
    });
  });
  it('연령제한여부와 관계없이 양수 나이 값을 쓴다(실제 데이터에서 플래그가 나이와 일관되지 않음)', () => {
    const n = toCandidate(policy(1, { sprtTrgtAgeLmtYn: 'N', sprtTrgtMinAge: '19', sprtTrgtMaxAge: '39' }));
    expect([n?.ageMin, n?.ageMax]).toEqual([19, 39]);
    const y0 = toCandidate(policy(1, { sprtTrgtAgeLmtYn: 'Y', sprtTrgtMinAge: '0', sprtTrgtMaxAge: '0' }));
    expect([y0?.ageMin, y0?.ageMax]).toEqual([null, null]);
  });
  it('나이 0·빈 값은 조건 없음, 한쪽만 있으면 그쪽만', () => {
    const c = toCandidate(policy(1, { sprtTrgtMinAge: '0', sprtTrgtMaxAge: '' }));
    expect([c?.ageMin, c?.ageMax]).toEqual([null, null]);
    const maxOnly = toCandidate(policy(1, { sprtTrgtMinAge: '0', sprtTrgtMaxAge: '39' }));
    expect([maxOnly?.ageMin, maxOnly?.ageMax]).toEqual([null, 39]);
  });
  it('기관은 등록 최상위 → 상위 → 주관 순(부서명만 있는 주관기관 대신 시·도 이름)', () => {
    expect(toCandidate(policy(1, { sprvsnInstCdNm: '자치행정과', rgtrUpInstCdNm: '대구광역시', rgtrHghrkInstCdNm: '대구광역시' }))?.agency).toBe('대구광역시');
    expect(toCandidate(policy(1, { sprvsnInstCdNm: '자치행정과', rgtrUpInstCdNm: '', rgtrHghrkInstCdNm: '' }))?.agency).toBe('자치행정과');
  });
  it('지역 코드가 비면 지역 제한 없음(null), 변환 불가 코드만 있으면 제외', () => {
    expect(toCandidate(policy(1, { zipCd: '' }))?.regionCodes).toBeNull();
    expect(toCandidate(policy(1, { zipCd: '99110' }))).toBeNull();
  });
  it('신청 링크는 https만, 신청URL이 없으면 참고URL을 쓴다', () => {
    expect(toCandidate(policy(1, { aplyUrlAddr: 'http://x.kr', refUrlAddr1: 'https://ref.kr' }))?.applyUrl).toBe('https://ref.kr');
    expect(toCandidate(policy(1, { aplyUrlAddr: 'javascript:alert(1)', refUrlAddr1: '', refUrlAddr2: '' }))).toBeNull();
  });
  it('링크·제목의 HTML 엔티티를 푼다(실제 응답에서 &amp; 확인)', () => {
    const c = toCandidate(policy(1, { aplyUrlAddr: '', refUrlAddr1: 'https://a.kr/v?x=1&amp;y=2', plcyNm: '주거 &amp; 금융' }));
    expect(c?.applyUrl).toBe('https://a.kr/v?x=1&y=2');
    expect(c?.title).toBe('주거 & 금융');
    expect(decodeEntities('&amp;lt;')).toBe('&lt;'); // 이중 해석하지 않음
    expect(decodeEntities('자격증&middot;어학 &#39;절세&#x27; &nbsp;끝')).toBe("자격증·어학 '절세'  끝");
    expect(decodeEntities('&unknown; &#0;')).toBe('&unknown; &#0;'); // 모르는 엔티티·잘못된 코드는 그대로
  });
  it('신청이 끝난 정책은 제외한다(마감 코드, 또는 신청 종료일이 오늘 이전)', () => {
    const today = '2026-12-07';
    expect(toCandidate(policy(1, { aplyPrdSeCd: '0057003' }), today)).toBeNull();
    expect(toCandidate(policy(1, { plcyNm: '(동구) 청년 컬처페이 지원사업 (접수마감)' }), today)).toBeNull();
    expect(toCandidate(policy(1, { plcyNm: '컬처페이 (추가모집 접수 마감)' }), today)).toBeNull();
    expect(toCandidate(policy(1, { plcyNm: '청년 면접수당 [예산소진 시 조기마감]' }), today)).not.toBeNull();
    expect(toCandidate(policy(1, { aplyPrdSeCd: '0057001', aplyYmd: '20260119 ~ 20260209' }), today)).toBeNull();
    expect(toCandidate(policy(1, { aplyPrdSeCd: '0057001', aplyYmd: '20260701 ~ 20261207' }), today)).not.toBeNull(); // 오늘 마감은 포함
    expect(toCandidate(policy(1, { aplyPrdSeCd: '0057001', aplyYmd: '20260701 ~ 20261231' }), today)).not.toBeNull();
    expect(toCandidate(policy(1, { aplyPrdSeCd: '0057002', aplyYmd: '' }), today)).not.toBeNull(); // 상시
    expect(isApplicationClosed({ aplyYmd: '기간 미정' }, today)).toBe(false); // 날짜를 못 읽으면 남긴다
  });
  it('ID나 이름이 없으면 제외, 요약은 설명 → 지원내용 순', () => {
    expect(toCandidate(policy(1, { plcyNo: '' }))).toBeNull();
    expect(toCandidate(null)).toBeNull();
    expect(toCandidate(policy(1, { plcyExplnCn: '', plcySprtCn: '지원내용' }))?.summary).toBe('지원내용');
  });
  it('응답 구조가 다르면 parsePage는 null', () => {
    expect(parsePage({ result: { youthPolicyList: 'x' } })).toBeNull();
    expect(parsePage({ resultCode: 500 })).toBeNull();
    expect(parsePage(page([], 0))).toEqual({ list: [], total: 0 });
  });
});

describe('온통청년 어댑터(가짜 fetch)', () => {
  it('여러 페이지를 끝까지 받고, 쓸 수 없는 항목은 제외 건수로 센다', async () => {
    const total = YC.pageSize * 2 + 5;
    const all = Array.from({ length: total }, (_, i) => policy(i, i === 3 ? { aplyUrlAddr: '' } : {}));
    const urls: string[] = [];
    const a = createYouthCenterAdapter(KEY, async (u) => {
      urls.push(u);
      const p = Number(new URL(u).searchParams.get('pageNum'));
      return json(page(all.slice((p - 1) * YC.pageSize, p * YC.pageSize), total));
    });
    const r = await a.search({ limit: 5000, offset: 0 }, { timeoutMs: 1000 });
    expect(r.ok && r.items.length).toBe(total - 1);
    expect(r.ok && r.droppedCount).toBe(1);
    expect(urls).toHaveLength(3);
    const q = new URL(urls[0]!).searchParams;
    expect(q.get(YC.keyParam)).toBe(KEY);
    expect(q.get('rtnType')).toBe('json');
    expect(q.has('zipCd')).toBe(false); // 지역 조건은 보내지 않는다
  });

  it('limit에 도달하면 더 요청하지 않는다', async () => {
    let calls = 0;
    const a = createYouthCenterAdapter(KEY, async () => {
      calls++;
      return json(page(Array.from({ length: YC.pageSize }, (_, i) => policy(calls * 1000 + i)), 100000));
    });
    const r = await a.search({ limit: 150, offset: 0 }, { timeoutMs: 1000 });
    expect(r.ok && r.items.length).toBe(150);
    expect(calls).toBe(2);
  });

  it('빈 페이지가 오면 멈춘다(총 건수가 없어도 무한 반복하지 않음)', async () => {
    let calls = 0;
    const a = createYouthCenterAdapter(KEY, async () => {
      calls++;
      return json({ result: { youthPolicyList: calls === 1 ? [policy(1)] : [] } });
    });
    const r = await a.search({ limit: 5000, offset: 0 }, { timeoutMs: 1000 });
    expect(r.ok && r.items.length).toBe(1);
    expect(calls).toBe(2);
  });

  it.each([
    [401, 'auth_failed', false],
    [403, 'auth_failed', false],
    [429, 'rate_limited', true],
    [500, 'http_error', true],
    [404, 'http_error', false],
  ])('HTTP %i → %s', async (status, kind, retryable) => {
    const a = createYouthCenterAdapter(KEY, async () => json({}, status));
    expect(await a.search({ limit: 10, offset: 0 }, { timeoutMs: 1000 })).toEqual({ ok: false, error: { kind, retryable } });
  });

  it('JSON이 아니거나 구조가 다르면 invalid_response', async () => {
    const notJson = createYouthCenterAdapter(KEY, async () => new Response('<html>', { status: 200 }));
    expect(await notJson.search({ limit: 10, offset: 0 }, { timeoutMs: 1000 })).toEqual({ ok: false, error: { kind: 'invalid_response', retryable: false } });
    const wrong = createYouthCenterAdapter(KEY, async () => json({ resultCode: 401, resultMessage: '인증 실패' }));
    expect(await wrong.search({ limit: 10, offset: 0 }, { timeoutMs: 1000 })).toEqual({ ok: false, error: { kind: 'invalid_response', retryable: false } });
  });

  it('중단(타임아웃)과 네트워크 오류를 구분하고, 오류에 인증키를 담지 않는다', async () => {
    const ctl = new AbortController();
    ctl.abort();
    const a = createYouthCenterAdapter(KEY, async () => { throw new Error(`failed ${YC.url}?${YC.keyParam}=${KEY}`); });
    const timeout = await a.search({ limit: 10, offset: 0 }, { timeoutMs: 1000, signal: ctl.signal });
    expect(timeout).toEqual({ ok: false, error: { kind: 'timeout', retryable: true } });
    const network = await a.search({ limit: 10, offset: 0 }, { timeoutMs: 1000 });
    expect(network).toEqual({ ok: false, error: { kind: 'network', retryable: true } });
    expect(JSON.stringify([timeout, network])).not.toContain(KEY);
  });
});

describe('어댑터 선택(getAdapter)', () => {
  it('키가 없거나 공백이면 스텁, 있으면 온통청년', () => {
    expect(getAdapter({})).toBe(stubPolicyAdapter);
    expect(getAdapter({ POLICY_API_KEY: '  ' })).toBe(stubPolicyAdapter);
    expect(getAdapter({ POLICY_API_KEY: KEY }).sourceName).toBe('온통청년');
  });
});
