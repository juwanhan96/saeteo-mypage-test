import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { usePageTitle } from '../../lib/hooks';
import { AdminOnly, ErrorState } from '../../components/states';
import { Badge, LoadingBlock, cx } from '../../components/ui';
import { ApiRequestError } from '../../lib/api';

const tab = ({ isActive }: { isActive: boolean }) =>
  cx('flex min-h-11 items-center justify-center rounded-md border px-3 py-2 text-center',
    isActive ? 'border-2 border-slate-900 bg-slate-900 font-extrabold text-white dark:bg-slate-100 dark:text-slate-900' : 'border-slate-500 bg-white font-semibold');

/** 관리자 화면 공통 틀. 권한 없는 사용자에게는 화면을 보여 주지 않고 권한 오류 화면을 보여 준다(DESIGN S10). 실제 권한 검사는 서버가 한다. */
export function AdminLayout() {
  usePageTitle('관리자');
  const { user, status } = useAuth();
  if (status === 'loading') return <LoadingBlock label="권한을 확인하는 중" lines={2} />;
  if (!user) return <ErrorState error={new ApiRequestError('unauthorized', 401)} />;
  if (!user.isAdmin) return <AdminOnly />;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-extrabold">관리자</h1>
        <Badge tone="neutral" icon="info">관리자 전용 화면</Badge>
      </div>
      <nav aria-label="관리자 메뉴">
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <li><NavLink to="/admin/rules" className={tab}>규칙·출처</NavLink></li>
          <li><NavLink to="/admin/reports" className={tab}>문의 및 오류신고</NavLink></li>
          <li><NavLink to="/admin/policies" className={tab}>정책 수집 상태</NavLink></li>
        </ul>
      </nav>
      <Outlet />
    </div>
  );
}
