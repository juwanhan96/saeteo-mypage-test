// 온통청년 청년정책 API 어댑터 (PolicyAdapter 구현, API-CONTRACT 6.1절).
//
// 명세 출처: 비공식 자료(github.com/sjungwon03/data-go-youth-policy-mcp docs/api-reference.md).
//   공식 제공목록(youthcenter.go.kr/cmnFooter/openapiIntro/oaiDoc)은 예전 주소(/opi/youthPlcyList.do, openApiVlak)만 예시로 보여 서로 다르다.
//   2026-12-07 발급 키로 실제 호출해 주소·구조·필드 이름을 확인했다(아래 YC 주석).
// [미검증] 남은 것: 연령제한여부(Y/N)의 공식 의미(값이 나이와 일관되지 않아 쓰지 않음), 빈 zipCd의 의미, pageSize 최대값, 호출 한도.
//
// 보안: 인증키는 요청 URL에만 들어가므로 URL·응답 원문을 로그나 오류에 담지 않는다(API-CONTRACT 6.2절). 오류는 분류값만 돌려준다.
import { todayKst } from '@saeteo/shared';
import type { AdapterErrorKind, AdapterResult, PolicyAdapter, PolicyCandidate, PolicyQuery } from './adapter';
import { regionsFromZipCodes } from './regionCodes';

// 2026-12-07 실제 호출로 확인함: 주소, 키 파라미터, 응답 구조(resultCode·resultMessage·result.pagging.totCount·result.youthPolicyList),
// 필드 이름(plcyNo·plcyNm·sprtTrgt*·zipCd·aplyUrlAddr·refUrlAddr1/2 등), 전체 4,000건, 3건 요청 약 0.5초.
export const YC = {
  url: 'https://www.youthcenter.go.kr/go/ythip/getPlcy',
  keyParam: 'apiKeyNm',
  /** 한 번에 요청할 건수. 공식 최대값 미확인이라 [임시값]. */
  pageSize: 100,
  /** 무한 반복 방지용 최대 페이지 수 [임시값]. pageSize × maxPages 가 전체(약 3,981건, 2026-12-07)보다 커야 한다. */
  maxPages: 60,
} as const;

export const YOUTHCENTER_SOURCE_KEY = 'youthcenter';
export const YOUTHCENTER_SOURCE_NAME = '온통청년';

type Fetch = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;

const fail = (kind: AdapterErrorKind, retryable: boolean): AdapterResult => ({ ok: false, error: { kind, retryable } });

/**
 * 응답 문자열에 HTML 엔티티가 섞여 온다(2026-12-07 실제 응답: 링크의 '&'가 '&amp;'로 옴).
 * 그대로 쓰면 링크 쿼리가 깨지므로 자주 쓰이는 엔티티만 풀어 준다. '&amp;'는 마지막에 풀어 이중 해석을 막는다.
 */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', bull: '•',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', times: '×',
};

export function decodeEntities(s: string): string {
  // 2026-12-07 실제 화면에서 '&middot;'가 그대로 보여 숫자형(&#39; &#x27;)과 자주 쓰는 이름형까지 푼다.
  // '&amp;'는 마지막에 한 번만 풀어 '&amp;lt;' 같은 값을 '<'로 이중 해석하지 않는다.
  const codePoint = (n: number) => (Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null);
  return s
    .replace(/&#(\d+);/g, (m, d: string) => codePoint(Number(d)) ?? m)
    .replace(/&#x([0-9a-f]+);/gi, (m, h: string) => codePoint(parseInt(h, 16)) ?? m)
    .replace(/&([a-z]+);/gi, (m, name: string) => (name.toLowerCase() === 'amp' ? m : NAMED_ENTITIES[name.toLowerCase()] ?? m))
    .replace(/&amp;/gi, '&');
}

const str = (v: unknown): string => (typeof v === 'string' ? decodeEntities(v).trim() : typeof v === 'number' ? String(v) : '');
const isHttps = (u: string) => /^https:\/\/[^\s]+$/.test(u);

/** 나이 값: 양의 정수만 인정하고 그 외(0, 빈 값, 숫자 아님)는 '조건 없음'(null). */
function age(v: unknown): number | null {
  const n = Number(str(v));
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 신청기간 구분: 마감. 근거(2026-12-07 실제 100건): 이 코드 9건 중 제목에 '(접수 마감)'이 붙은 정책이 있음. 비공식 문서의 '마감'과 일치. */
const APPLY_PERIOD_CLOSED = '0057003';

/**
 * 신청이 끝난 정책인지. 마감 코드이거나, 신청기간(aplyYmd, 예: "20260119 ~ 20260209")의 마지막 날짜가 오늘(KST)보다 이전이면 끝난 것으로 본다.
 * 날짜를 읽을 수 없으면(상시 등 빈 값) 끝나지 않은 것으로 둔다.
 * 한계: 수집 시점 기준이라, 캐시(24시간) 동안 그 사이 마감된 정책이 최대 하루 더 보일 수 있다.
 */
export function isApplicationClosed(r: Record<string, unknown>, today: string): boolean {
  if (str(r.aplyPrdSeCd) === APPLY_PERIOD_CLOSED) return true;
  // 제목에 괄호로 '(접수마감)', '(추가모집 접수마감)'처럼 적은 정책: 코드·날짜에는 반영되지 않은 경우가 있었다(2026-12-07 실제 수집 2건).
  // '[예산소진 시 조기마감]'처럼 조건을 설명하는 문구는 마감이 아니므로 괄호 안이 '…접수 마감'으로 끝날 때만 본다.
  if (/\((?:[^()]*\s)?접수\s*마감\)/.test(str(r.plcyNm))) return true;
  const dates = str(r.aplyYmd).match(/\b\d{8}\b/g);
  if (!dates) return false;
  const end = dates.reduce((a, b) => (b > a ? b : a));
  return end < today.replace(/-/g, '');
}

/**
 * 정책 1건 → PolicyCandidate. 쓸 수 없는 항목은 null(호출부에서 제외 건수로 센다).
 * - 연령: 연령제한여부(sprtTrgtAgeLmtYn)는 쓰지 않고, 최소·최대 나이가 양수이면 그 값을 쓴다.
 *   근거(2026-12-07 실제 100건 집계): 'N'인데 나이 양수 35건, 'Y'인데 0~0 28건으로 플래그가 나이 값과 일관되지 않다.
 *   0·빈 값은 조건 없음(null) → 화면에 '확인 필요'.
 * - 기관: 주관기관명(sprvsnInstCdNm)은 '자치행정과'처럼 부서명만 오는 경우가 많아
 *   등록 최상위기관(rgtrHghrkInstCdNm) → 상위기관(rgtrUpInstCdNm) → 주관기관 순으로 고른다(같은 집계 근거).
 * - 지역: zipCd가 비어 있으면 지역 제한 없음(null)으로 본다. [미검증: 빈 값의 의미]
 *   코드가 있는데 하나도 변환되지 않으면 제외한다.
 * - 신청 링크: 신청URL → 참고URL1 → 참고URL2 순서로 https 주소를 고른다. 없으면 제외(https만 링크로 쓴다).
 */
export function toCandidate(raw: unknown, today: string = todayKst(new Date())): PolicyCandidate | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const externalId = str(r.plcyNo);
  const title = str(r.plcyNm);
  if (!externalId || !title) return null;
  if (isApplicationClosed(r, today)) return null;

  const regions = regionsFromZipCodes(str(r.zipCd));
  if (regions === 'unknown') return null;

  const applyUrl = [r.aplyUrlAddr, r.refUrlAddr1, r.refUrlAddr2].map(str).find(isHttps);
  if (!applyUrl) return null;

  return {
    externalId,
    title,
    summary: str(r.plcyExplnCn) || str(r.plcySprtCn) || null,
    agency: str(r.rgtrHghrkInstCdNm) || str(r.rgtrUpInstCdNm) || str(r.sprvsnInstCdNm) || str(r.operInstCdNm) || null,
    regionCodes: regions === 'none' ? null : regions,
    ageMin: age(r.sprtTrgtMinAge),
    ageMax: age(r.sprtTrgtMaxAge),
    applyUrl,
  };
}

/** 응답 1페이지 해석. 구조가 다르면 null(invalid_response). */
export function parsePage(body: unknown): { list: unknown[]; total: number | null } | null {
  if (!body || typeof body !== 'object') return null;
  const result = (body as { result?: unknown }).result;
  if (!result || typeof result !== 'object') return null;
  const list = (result as { youthPolicyList?: unknown }).youthPolicyList;
  if (!Array.isArray(list)) return null;
  const tot = Number((result as { pagging?: { totCount?: unknown } }).pagging?.totCount); // 'pagging' 철자는 원문 그대로 [미검증]
  return { list, total: Number.isFinite(tot) && tot >= 0 ? tot : null };
}

function httpErrorKind(status: number): AdapterResult {
  if (status === 401 || status === 403) return fail('auth_failed', false);
  if (status === 429) return fail('rate_limited', true);
  return fail('http_error', status >= 500);
}

export function createYouthCenterAdapter(apiKey: string, fetchFn: Fetch = (i, init) => fetch(i, init)): PolicyAdapter {
  return {
    sourceKey: YOUTHCENTER_SOURCE_KEY,
    sourceName: YOUTHCENTER_SOURCE_NAME,
    // 지역·키워드 조건은 보내지 않는다: 서비스가 전체 목록을 캐시하고 서버에서 거른다(API-CONTRACT 6.3절).
    async search(query: PolicyQuery, opts): Promise<AdapterResult> {
      const out: PolicyCandidate[] = [];
      let dropped = 0;
      let seen = 0;
      let total: number | null = null;

      for (let page = 1; page <= YC.maxPages; page++) {
        if (out.length >= query.limit) break;
        if (total !== null && seen >= total) break;

        const url = new URL(YC.url);
        url.searchParams.set(YC.keyParam, apiKey);
        url.searchParams.set('pageNum', String(page));
        url.searchParams.set('pageSize', String(YC.pageSize));
        url.searchParams.set('pageType', '1');
        url.searchParams.set('rtnType', 'json');

        let res: Response;
        try {
          res = await fetchFn(url.toString(), opts.signal ? { signal: opts.signal } : {});
        } catch {
          return opts.signal?.aborted ? fail('timeout', true) : fail('network', true);
        }
        if (!res.ok) return httpErrorKind(res.status);

        let body: unknown;
        try {
          body = await res.json();
        } catch {
          return fail('invalid_response', false);
        }
        const parsed = parsePage(body);
        if (!parsed) return fail('invalid_response', false);
        if (parsed.total !== null) total = parsed.total;
        if (parsed.list.length === 0) break;

        seen += parsed.list.length;
        const today = todayKst(new Date());
        for (const raw of parsed.list) {
          const c = toCandidate(raw, today);
          if (c) out.push(c);
          else dropped++;
        }
      }

      return { ok: true, items: out.slice(0, query.limit), fetchedAt: new Date().toISOString(), droppedCount: dropped };
    },
  };
}
