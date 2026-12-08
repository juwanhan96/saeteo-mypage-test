import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom';
import './index.css';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './components/Toast';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { StartPage } from './pages/StartPage';
import { ResultPage } from './pages/ResultPage';
import { PlansPage } from './pages/PlansPage';
import { PlanDetailPage } from './pages/PlanDetailPage';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminRules } from './pages/admin/AdminRules';
import { AdminReports } from './pages/admin/AdminReports';
import { AdminPolicies } from './pages/admin/AdminPolicies';
import { AboutPage } from './pages/AboutPage';
import { DashboardPage, MyPageLayout } from './pages/MyPage';
import { SupportPage } from './pages/SupportPage';

// 업무 상세(S4)는 결과/계획 화면의 하위 경로(tasks/:key)다. 상세 패널은 부모 페이지가 직접 그리므로 자식 라우트는 경로 매칭용이다.
const router = createBrowserRouter([
  {
    element: (
      <ToastProvider>
        <AuthProvider>
          <Layout />
        </AuthProvider>
      </ToastProvider>
    ),
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '/mypage', element: <MyPageLayout />, children: [
        { index: true, element: <DashboardPage /> },
        { path: 'plans', element: <PlansPage /> },
        { path: 'policies', element: <DashboardPage policiesOnly /> },
        { path: 'support', element: <SupportPage /> },
      ] },
      { path: '/start', element: <StartPage /> },
      { path: '/result', element: <ResultPage />, children: [{ path: 'tasks/:key', element: null }] },
      { path: '/plans', element: <Navigate to="/mypage/plans" replace /> },
      { path: '/plans/:id', element: <PlanDetailPage />, children: [{ path: 'tasks/:key', element: null }] },
      { path: '/login', element: <LoginPage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <Navigate to="/admin/rules" replace /> },
          { path: 'rules', element: <AdminRules /> },
          { path: 'reports', element: <AdminReports /> },
          { path: 'policies', element: <AdminPolicies /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
