import { api } from '../../lib/endpoints';
import { formatDateTime } from '../../lib/format';
import { useLoad } from '../../lib/hooks';
import { Alert, Badge, LoadingBlock } from '../../components/ui';
import { ErrorState } from '../../components/states';

const ERROR_KIND_TEXT: Record<string, string> = {
  timeout: '응답 시간이 초과됐어요.',
  network: '네트워크 연결에 실패했어요.',
  http_error: '공공 API가 오류 응답을 보냈어요.',
  rate_limited: '호출 한도를 넘었어요.',
  auth_failed: '인증에 실패했어요.',
  invalid_response: '응답 형식이 올바르지 않았어요.',
  unavailable: '연동된 공공 API가 아직 없거나 사용할 수 없어요.',
};

/** S12 정책 수집 상태. 수동 재수집 API 는 계약에 없어 버튼을 두지 않는다(DESIGN 7절 항목 8: 백엔드 확인 필요). */
export function AdminPolicies() {
  const state = useLoad((s) => api.adminPolicyStatus(s), []);
  if (state.status === 'error' && !state.data) return <ErrorState error={state.error} onRetry={() => state.reload()} />;
  if (!state.data) return <LoadingBlock label="정책 수집 상태를 불러오는 중" lines={4} />;
  return (
    <section aria-labelledby="h-pol" className="space-y-4">
      <h2 id="h-pol" className="text-xl font-bold">정책 수집 상태</h2>
      {state.data.sources.length === 0 && <p>표시할 수집 대상이 없어요.</p>}
      {state.data.sources.map((s) => (
        <div key={s.sourceKey} className="space-y-3 rounded-lg border border-slate-300 bg-white p-4">
          <h3 className="font-bold">수집 대상: {s.sourceKey}</h3>
          <p>
            {s.lastStatus === 'ok' && <Badge tone="green" icon="check">성공</Badge>}
            {s.lastStatus === 'failed' && <Badge tone="red" icon="error">실패</Badge>}
            {s.lastStatus === 'never' && <Badge tone="neutral" icon="clock">수집 기록 없음</Badge>}
          </p>
          <dl className="grid gap-2 sm:grid-cols-2">
            <div><dt className="font-semibold">마지막 시도</dt><dd>{formatDateTime(s.lastAttemptAt)}</dd></div>
            <div><dt className="font-semibold">마지막 성공</dt><dd>{formatDateTime(s.lastSuccessAt)}</dd></div>
            <div><dt className="font-semibold">저장된 건수</dt><dd>{s.cachedItemCount}건</dd></div>
            <div><dt className="font-semibold">캐시 만료</dt><dd>{formatDateTime(s.cacheExpiresAt)}</dd></div>
            {s.lastErrorKind && (
              <div className="sm:col-span-2"><dt className="font-semibold">최근 오류</dt><dd>{ERROR_KIND_TEXT[s.lastErrorKind] ?? '알 수 없는 오류예요.'}</dd></div>
            )}
          </dl>
          {s.lastStatus === 'failed' && (
            <Alert kind="info" noPrefix>사용자 화면에는 정책 영역이 "불러오지 못함"으로 표시됩니다. 체크리스트는 그대로 보여요.</Alert>
          )}
        </div>
      ))}
    </section>
  );
}
