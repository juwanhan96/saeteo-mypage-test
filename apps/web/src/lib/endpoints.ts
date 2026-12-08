import { request } from './api';
import type {
  CompareResponse, PageMeta, PlanDetail, PlanInput, PlanListItem, PlanTask, PolicyItem, PolicySourceStatus, Progress,
  Report, ReportStatus, Rule, User, SupportCategory, SupportItem,
} from './types';

type Sig = AbortSignal | undefined;

export const api = {
  createSupport: (body: { category: SupportCategory; message: string; targetType?: 'rule' | 'policy' | 'other'; targetId?: string; replyEmail?: string }) =>
    request<{ id: string }>('POST', '/api/support', { body }).then(r => r.data),
  support: (q: { offset?: number; status?: string; category?: string }, signal?: Sig, admin = false) =>
    request<SupportItem[], PageMeta>('GET', admin ? '/api/admin/support' : '/api/support', { query: { limit: 20, ...q }, signal }),
  updateSupport: (id: string, body: { status: ReportStatus; reply: string | null; adminNote: string | null }) =>
    request<SupportItem>('PATCH', `/api/admin/support/${id}`, { body }).then(r => r.data),
  emailSupport: (id: string) => request<SupportItem>('POST', `/api/admin/support/${id}/email`).then(r => r.data),
  me: (signal?: Sig) => request<{ user: User | null }>('GET', '/api/me', { signal }).then((r) => r.data.user),
  login: (email: string, password: string) =>
    request<{ user: User }>('POST', '/api/auth/login', { body: { email, password } }).then((r) => r.data.user),
  signup: (email: string, password: string, displayName?: string) =>
    request<{ user: User }>('POST', '/api/auth/signup', {
      body: { email, password, ...(displayName ? { displayName } : {}) },
    }).then((r) => r.data.user),
  logout: () => request<void>('POST', '/api/auth/logout'),

  compare: (input: PlanInput, signal?: Sig) =>
    request<CompareResponse>('POST', '/api/compare', { body: input, signal }).then((r) => r.data),
  policies: (q: { regionCode?: string; age?: number; limit?: number; offset?: number }, signal?: Sig) =>
    request<PolicyItem[], { total: number; limit: number; offset: number; fetchedAt: string | null; stale: boolean }>('GET', '/api/policies', { query: q, signal }),

  createPlan: (input: PlanInput, idempotencyKey: string) =>
    request<PlanDetail>('POST', '/api/plans', { body: { input }, headers: { 'Idempotency-Key': idempotencyKey } }).then((r) => r.data),
  listPlans: (signal?: Sig) =>
    request<PlanListItem[], PageMeta>('GET', '/api/plans', { query: { limit: 50 }, signal }),
  getPlan: (id: string, signal?: Sig) => request<PlanDetail>('GET', `/api/plans/${id}`, { signal }).then((r) => r.data),
  deletePlan: (id: string) => request<void>('DELETE', `/api/plans/${id}`),
  patchTask: (planId: string, taskId: string, patch: { status?: string; memo?: string | null }) =>
    request<{ task: PlanTask; progress: Progress }>('PATCH', `/api/plans/${planId}/tasks/${taskId}`, { body: patch }).then((r) => r.data),

  createReport: (body: { targetType: 'rule' | 'policy' | 'other'; targetId?: string; message: string }) =>
    request<{ id: string; status: ReportStatus }>('POST', '/api/reports', { body }).then((r) => r.data),
  createContact: (body: { message: string; replyEmail?: string }) =>
    request<{ status: 'accepted' | 'preview' }>('POST', '/api/contact', { body }).then((r) => r.data),

  adminRules: (signal?: Sig) =>
    request<Rule[], PageMeta>('GET', '/api/admin/rules', { query: { includeInactive: 'true', limit: 100 }, signal }),
  adminUpdateRule: (id: string, body: Omit<Rule, 'id' | 'reviewedAt' | 'version' | 'updatedAt' | 'updatedBy'>) =>
    request<Rule>('PUT', `/api/admin/rules/${id}`, { body }).then((r) => r.data),
  adminCreateRule: (body: Omit<Rule, 'reviewedAt' | 'version' | 'updatedAt' | 'updatedBy'>) =>
    request<Rule>('POST', '/api/admin/rules', { body }).then((r) => r.data),
  adminReports: (status: ReportStatus | '', signal?: Sig) =>
    request<Report[], PageMeta>('GET', '/api/admin/reports', { query: { limit: 100, ...(status ? { status } : {}) }, signal }),
  adminPatchReport: (id: string, patch: { status?: ReportStatus; adminNote?: string | null }) =>
    request<Report>('PATCH', `/api/admin/reports/${id}`, { body: patch }).then((r) => r.data),
  adminPolicyStatus: (signal?: Sig) =>
    request<{ sources: PolicySourceStatus[] }>('GET', '/api/admin/policy-status', { signal }).then((r) => r.data),
};
