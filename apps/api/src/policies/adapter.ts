// 공공 API 어댑터 인터페이스 (API-CONTRACT 6.1절). 연동할 실제 API는 후보 미정이므로 이름·URL·필드를 정하지 않았다.
export interface PolicyQuery {
  regionCode?: string;
  age?: number;
  keyword?: string;
  limit: number;
  offset: number;
}

export type AdapterErrorKind =
  | 'timeout'
  | 'network'
  | 'http_error'
  | 'rate_limited'
  | 'auth_failed'
  | 'invalid_response'
  | 'unavailable';

export interface PolicyCandidate {
  externalId: string;
  title: string;
  summary: string | null;
  agency: string | null;
  regionCodes: string[] | null;
  ageMin: number | null;
  ageMax: number | null;
  applyUrl: string;
}

export type AdapterResult =
  | { ok: true; items: PolicyCandidate[]; fetchedAt: string; droppedCount: number }
  | { ok: false; error: { kind: AdapterErrorKind; retryable: boolean } };

export interface PolicyAdapter {
  readonly sourceKey: string;
  readonly sourceName: string;
  search(query: PolicyQuery, opts: { timeoutMs: number; signal?: AbortSignal }): Promise<AdapterResult>;
}

/** 스텁: 항상 실패를 반환한다. 실제 API가 확정되면 이 파일 옆에 어댑터를 추가하고 getAdapter에서 교체한다. */
export const stubPolicyAdapter: PolicyAdapter = {
  sourceKey: 'policy_main',
  sourceName: '(미정)',
  async search() {
    return { ok: false, error: { kind: 'unavailable', retryable: false } };
  },
};
