import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../lib/api';
import { T } from '../lib/copy';
import { Alert, Button } from './ui';

/**
 * 갱신 알림(FR-D3). SSE 로 'rules_updated' 를 받으면 띠 배너만 띄우고, 자동으로 화면을 바꾸지 않는다.
 * 사용자가 [변경 내용 확인]을 누르면 onRefresh 로 재조회(처리 상태·메모는 서버 값이 유지된다).
 * 이벤트는 저장되지 않으므로 재연결 때는 조용히 한 번 재조회한다(API-CONTRACT 2.9).
 */
export function UpdateBanner({ onRefresh }: { onRefresh: (silent?: boolean) => void }) {
  const [pending, setPending] = useState(false);
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(`${API_BASE}/api/events`);
    let opened = false;
    es.addEventListener('open', () => {
      if (opened) refreshRef.current(true); // 재연결
      opened = true;
    });
    es.addEventListener('rules_updated', () => setPending(true));
    return () => es.close();
  }, []);

  if (!pending) return null;
  return (
    <div className="mb-4">
      <Alert kind="info" role="status" noPrefix>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span>{T.UPDATE}</span>
          <Button
            variant="primary"
            onClick={() => {
              setPending(false);
              onRefresh();
            }}
          >
            변경 내용 확인
          </Button>
        </div>
      </Alert>
    </div>
  );
}
