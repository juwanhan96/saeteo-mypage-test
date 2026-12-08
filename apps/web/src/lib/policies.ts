// 정책 후보 불러오기(결과 화면·내 계획 상세 공용). 조회 기준은 이사 '후' 지역과 나이(API-CONTRACT 2.5절).
import { api } from './endpoints';
import { LIMITS } from './shared';
import type { PlanInput, PoliciesBlock, PolicyItem } from './types';

const queryOf = (input: PlanInput) => ({
  regionCode: input.after.regionCode,
  ...(input.age !== undefined ? { age: input.age } : {}),
});

/** [다시 불러오기]: compare와 같은 개수(미리보기)와 전체 건수로 블록을 만든다. 실패하면 unavailable. */
export async function fetchPolicyPreview(input: PlanInput): Promise<PoliciesBlock> {
  try {
    const r = await api.policies({ ...queryOf(input), limit: LIMITS.policyPreview, offset: 0 });
    return {
      status: r.data.length > 0 ? 'ok' : 'empty',
      items: r.data,
      total: r.meta?.total ?? r.data.length,
      fetchedAt: r.meta?.fetchedAt ?? null,
      stale: r.meta?.stale ?? false,
    };
  } catch {
    return { status: 'unavailable', items: [], fetchedAt: null, stale: false };
  }
}

/** [정책 더 보기]: offset부터 한 묶음. 실패는 호출부(PolicyArea)가 안내한다. */
export const fetchMorePolicies = (input: PlanInput, offset: number): Promise<PolicyItem[]> =>
  api.policies({ ...queryOf(input), limit: LIMITS.policyMorePage, offset }).then((r) => r.data);
