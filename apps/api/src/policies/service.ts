import type { Db } from '../db';
import { newId } from '../crypto';
import { broadcast } from '../sse';
import type { AdapterErrorKind, AdapterResult, PolicyAdapter, PolicyCandidate } from './adapter';

// 캐시 우선 조회 → 어댑터 → 만료 캐시 대체 → 불가 (API-CONTRACT 6.3절).
export const POLICY_TTL_MS = 24 * 3600 * 1000; // [임시값]
export const POLICY_TIMEOUT_MS = 2000; // [임시값]
/** 외부에서 받아 캐시할 최대 건수 [임시값]. 온통청년 전체 정책이 약 3,981건(2026-12-07 통합검색 화면 기준)이라 그보다 크게 둔다. */
export const POLICY_FETCH_LIMIT = 5000;

export interface PolicyFilter {
  regionCode?: string | undefined;
  age?: number | undefined;
  q?: string | undefined;
}

export interface PolicyItem {
  id: string;
  title: string;
  summary: string | null;
  agency: string | null;
  applyUrl: string;
  sourceName: string;
  collectedAt: string;
  matchBasis: { region: 'match' | 'unknown'; age: 'match' | 'unknown' };
}

export interface PolicyOutcome {
  status: 'ok' | 'empty' | 'unavailable';
  items: PolicyItem[];
  fetchedAt: string | null;
  stale: boolean;
}

interface PolicyRow {
  id: string;
  external_id: string;
  title: string;
  summary: string | null;
  agency: string | null;
  region_codes: string | null;
  age_min: number | null;
  age_max: number | null;
  apply_url: string;
  source_name: string;
  collected_at: string;
  expires_at: string;
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** 외부 응답은 신뢰 경계: 항목을 다시 검증하고, 통과하지 못한 항목은 버린다(6.2절). */
export function sanitizeCandidates(items: unknown[]): { items: PolicyCandidate[]; dropped: number } {
  const out: PolicyCandidate[] = [];
  let dropped = 0;
  for (const raw of items) {
    const c = raw as Partial<PolicyCandidate> | null;
    if (
      !c || typeof c.externalId !== 'string' || !c.externalId || typeof c.title !== 'string' || !stripTags(c.title) ||
      typeof c.applyUrl !== 'string' || !/^https:\/\/[^\s]+$/.test(c.applyUrl)
    ) {
      dropped++;
      continue;
    }
    out.push({
      externalId: c.externalId.slice(0, 100),
      title: stripTags(c.title).slice(0, 120),
      summary: typeof c.summary === 'string' ? stripTags(c.summary).slice(0, 500) : null,
      agency: typeof c.agency === 'string' ? stripTags(c.agency).slice(0, 100) : null,
      regionCodes: Array.isArray(c.regionCodes) ? c.regionCodes.filter((r): r is string => typeof r === 'string') : null,
      ageMin: Number.isInteger(c.ageMin) ? (c.ageMin as number) : null,
      ageMax: Number.isInteger(c.ageMax) ? (c.ageMax as number) : null,
      applyUrl: c.applyUrl.slice(0, 500),
    });
  }
  return { items: out, dropped };
}

function toItem(row: PolicyRow, f: PolicyFilter): PolicyItem | null {
  const regions: string[] | null = row.region_codes ? (JSON.parse(row.region_codes) as string[]) : null;
  let region: 'match' | 'unknown' = 'unknown';
  if (f.regionCode) {
    if (regions === null) region = 'match'; // 지역 제한 없음
    else if (regions.includes(f.regionCode)) region = 'match';
    else return null;
  }
  let age: 'match' | 'unknown' = 'unknown';
  if (f.age !== undefined && (row.age_min !== null || row.age_max !== null)) {
    if ((row.age_min !== null && f.age < row.age_min) || (row.age_max !== null && f.age > row.age_max)) return null;
    age = 'match';
  }
  if (f.q && !`${row.title} ${row.summary ?? ''}`.toLowerCase().includes(f.q.toLowerCase())) return null;
  return {
    id: row.id, title: row.title, summary: row.summary, agency: row.agency, applyUrl: row.apply_url,
    sourceName: row.source_name, collectedAt: row.collected_at, matchBasis: { region, age },
  };
}

const withTimeout = <T>(p: Promise<T>, ms: number, ctl: AbortController): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      ctl.abort();
      reject(new Error('timeout'));
    }, ms);
    p.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });

async function recordStatus(db: Db, key: string, nowIso: string, ok: boolean, kind: AdapterErrorKind | null): Promise<void> {
  const count = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM policies WHERE source_key = ?', key);
  await db.run(
    `INSERT INTO policy_sync_status (source_key, last_attempt_at, last_success_at, last_status, last_error_kind, cached_item_count)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(source_key) DO UPDATE SET last_attempt_at = excluded.last_attempt_at,
       last_success_at = COALESCE(excluded.last_success_at, policy_sync_status.last_success_at),
       last_status = excluded.last_status, last_error_kind = excluded.last_error_kind, cached_item_count = excluded.cached_item_count`,
    key, nowIso, ok ? nowIso : null, ok ? 'ok' : 'failed', kind, count?.n ?? 0,
  );
}

/** 응답을 보낸 뒤에도 작업을 이어 가게 하는 함수(Worker의 ExecutionContext.waitUntil). */
export type Scheduler = (task: Promise<unknown>) => void;

/** 백그라운드 전체 수집 제한 시간 [임시값]. 온통청년 3건 요청 약 0.5초(2026-12-07), 전체는 100건씩 약 40회. */
export const POLICY_SYNC_TIMEOUT_MS = 60_000;
/** 수집을 시작한 뒤 이 시간 안에는 다시 시작하지 않는다(실패 시 요청마다 외부 호출 방지, 다른 인스턴스의 진행 중 수집 포함) [임시값]. */
export const POLICY_SYNC_COOLDOWN_MS = 5 * 60_000;
/** D1 batch 1회에 넣을 문장 수 [임시값]. D1 batch 한도는 [검증 필요]이라 나눠서 넣는다. */
const UPSERT_CHUNK = 100;

const SELECT = 'SELECT * FROM policies WHERE source_key = ?';
const inFlight = new Map<string, Promise<AdapterResult>>(); // 같은 인스턴스 안 중복 수집 방지

async function markAttempt(db: Db, key: string, nowIso: string): Promise<void> {
  await db.run(
    `INSERT INTO policy_sync_status (source_key, last_attempt_at) VALUES (?, ?)
     ON CONFLICT(source_key) DO UPDATE SET last_attempt_at = excluded.last_attempt_at`,
    key, nowIso,
  );
}

async function shouldStartSync(db: Db, key: string, now: Date): Promise<boolean> {
  if (inFlight.has(key)) return false;
  const s = await db.first<{ last_attempt_at: string | null }>('SELECT last_attempt_at FROM policy_sync_status WHERE source_key = ?', key);
  if (!s?.last_attempt_at) return true;
  return now.getTime() - new Date(s.last_attempt_at).getTime() >= POLICY_SYNC_COOLDOWN_MS;
}

/**
 * 외부 API에서 전체 목록을 받아 캐시에 저장한다.
 * 캐시는 source_key 하나로 공유되므로 외부에는 조건 없이 전체 목록을 요청하고,
 * 지역·연령·키워드 필터는 서버(toItem)에서만 한다. 조건을 붙여 받으면 첫 조회 조건의 결과만
 * 캐시에 남아 다른 지역 조회가 0건이 된다(2026-12-07 검증에서 발견, 계약 6.3절).
 */
export async function refreshPolicies(db: Db, adapter: PolicyAdapter, now: Date, timeoutMs: number): Promise<AdapterResult> {
  const key = adapter.sourceKey;
  const nowIso = now.toISOString();
  const ctl = new AbortController();
  let result: AdapterResult;
  try {
    result = await withTimeout(adapter.search({ limit: POLICY_FETCH_LIMIT, offset: 0 }, { timeoutMs, signal: ctl.signal }), timeoutMs, ctl);
  } catch (e) {
    result = { ok: false, error: { kind: e instanceof Error && e.message === 'timeout' ? 'timeout' : 'network', retryable: true } };
  }

  if (!result.ok) {
    await recordStatus(db, key, nowIso, false, result.error.kind);
    return result;
  }
  const { items } = sanitizeCandidates(result.items);
  const expires = new Date(now.getTime() + POLICY_TTL_MS).toISOString();
  for (let i = 0; i < items.length; i += UPSERT_CHUNK) {
    await db.batch(items.slice(i, i + UPSERT_CHUNK).map((c) => db.stmt(
      `INSERT INTO policies (id, source_key, external_id, title, summary, agency, region_codes, age_min, age_max, apply_url, source_name, collected_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(source_key, external_id) DO UPDATE SET title = excluded.title, summary = excluded.summary, agency = excluded.agency,
         region_codes = excluded.region_codes, age_min = excluded.age_min, age_max = excluded.age_max, apply_url = excluded.apply_url,
         source_name = excluded.source_name, collected_at = excluded.collected_at, expires_at = excluded.expires_at`,
      newId('pol'), key, c.externalId, c.title, c.summary, c.agency, c.regionCodes ? JSON.stringify(c.regionCodes) : null,
      c.ageMin, c.ageMax, c.applyUrl, adapter.sourceName, result.fetchedAt, expires,
    )));
  }
  await recordStatus(db, key, nowIso, true, null);
  broadcast('policies_updated', { fetchedAt: result.fetchedAt });
  return result;
}

/**
 * 정책 조회(계약 6.3절): ① 신선한 캐시 → ② 없으면 수집 → ③ 실패 시 만료 캐시(stale) → ④ 없으면 unavailable.
 * schedule이 있으면 ②를 응답 뒤 백그라운드로 돌리고 지금 있는 캐시(만료 포함)로 바로 답한다.
 * 전체 목록(약 4,000건) 수집은 사용자 요청 안의 제한 시간(POLICY_TIMEOUT_MS) 안에 끝나지 않기 때문이다.
 * schedule이 없으면(테스트 등) 예전처럼 요청 안에서 수집한다.
 */
export async function getPolicies(
  db: Db, adapter: PolicyAdapter, filter: PolicyFilter, now: Date, opts: { schedule?: Scheduler } = {},
): Promise<PolicyOutcome> {
  const nowIso = now.toISOString();
  const key = adapter.sourceKey;

  const fresh = await db.all<PolicyRow>(`${SELECT} AND expires_at > ? ORDER BY title`, key, nowIso);
  if (fresh.length > 0) return outcome(fresh, filter, false);

  if (opts.schedule) {
    if (await shouldStartSync(db, key, now)) {
      await markAttempt(db, key, nowIso);
      const task = refreshPolicies(db, adapter, now, POLICY_SYNC_TIMEOUT_MS)
        .catch((e): AdapterResult => {
          // 원문 메시지에는 외부 URL(인증키 포함)이 섞일 수 있어 이름만 남긴다.
          console.error(JSON.stringify({ level: 'error', msg: 'policy_sync_failed', source: key, name: e instanceof Error ? e.name : 'unknown' }));
          return { ok: false, error: { kind: 'unavailable', retryable: true } };
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, task);
      opts.schedule(task);
    }
    const stale = await db.all<PolicyRow>(`${SELECT} ORDER BY title`, key);
    if (stale.length > 0) return outcome(stale, filter, true);
    return { status: 'unavailable', items: [], fetchedAt: null, stale: false };
  }

  const result = await refreshPolicies(db, adapter, now, POLICY_TIMEOUT_MS);
  if (result.ok) {
    const rows = await db.all<PolicyRow>(`${SELECT} AND expires_at > ? ORDER BY title`, key, nowIso);
    return { ...outcome(rows, filter, false), fetchedAt: result.fetchedAt };
  }
  const stale = await db.all<PolicyRow>(`${SELECT} ORDER BY title`, key);
  if (stale.length > 0) return outcome(stale, filter, true);
  return { status: 'unavailable', items: [], fetchedAt: null, stale: false };
}

/**
 * 대상 지역이 좁은 정책일수록 앞에 둔다: 목적지만 대상 → 몇 개 지역 → 전국(지역 제한 없음 포함).
 * 근거(2026-12-07 실제 수집): 부산 후보 707건 중 555건이 17개 시·도 전체 대상이라, 제목순이면 목적지 정책이 묻힌다.
 * 같은 순위 안에서는 SQL의 제목순을 유지한다(안정 정렬).
 */
const regionSpan = (r: PolicyRow): number => (r.region_codes ? (JSON.parse(r.region_codes) as string[]).length : Number.POSITIVE_INFINITY);

function outcome(rows: PolicyRow[], filter: PolicyFilter, stale: boolean): PolicyOutcome {
  const ranked = rows.map((r) => ({ r, span: regionSpan(r) })).sort((a, b) => a.span - b.span).map((x) => x.r);
  const items = ranked.map((r) => toItem(r, filter)).filter((i): i is PolicyItem => i !== null);
  const fetchedAt = rows.reduce<string | null>((m, r) => (m === null || r.collected_at > m ? r.collected_at : m), null);
  return { status: items.length > 0 ? 'ok' : 'empty', items, fetchedAt, stale };
}
