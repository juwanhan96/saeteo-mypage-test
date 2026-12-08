import type { Env } from '../env';
import { stubPolicyAdapter, type PolicyAdapter } from './adapter';
import { createYouthCenterAdapter } from './youthcenter';

/**
 * 인증키(POLICY_API_KEY)가 있으면 온통청년 어댑터, 없으면 항상 실패하는 스텁을 쓴다.
 * 키가 없는 팀원도 지금처럼 개발할 수 있다. 키는 env(.dev.vars / Worker Secret)에서만 읽는다.
 */
export function getAdapter(env: Pick<Env, 'POLICY_API_KEY'>): PolicyAdapter {
  const key = env.POLICY_API_KEY?.trim();
  return key ? createYouthCenterAdapter(key) : stubPolicyAdapter;
}
