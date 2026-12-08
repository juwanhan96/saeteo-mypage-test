import { usePageTitle } from '../lib/hooks';
import { ButtonLink } from '../components/ui';
import { Panel } from '../components/states';

export function NotFoundPage() {
  usePageTitle('페이지를 찾을 수 없어요');
  return (
    <Panel title="페이지를 찾을 수 없어요">
      <p>주소가 바뀌었거나 없는 페이지예요. 홈에서 다시 시작해 주세요.</p>
      <div className="mt-4"><ButtonLink variant="primary" to="/">홈으로 가기</ButtonLink></div>
    </Panel>
  );
}
