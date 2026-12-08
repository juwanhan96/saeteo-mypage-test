import type { RuleCategory, RuleDeadline, RuleForEval } from '@saeteo/shared';
import type { Db } from './db';

export interface RuleRow {
  id: string;
  title: string;
  reason: string;
  category: RuleCategory;
  condition_json: string;
  deadline_type: RuleDeadline['type'];
  deadline_days: number | null;
  deadline_note: string | null;
  source_name: string;
  source_url: string;
  reviewed_at: string;
  is_active: number;
  sort_order: number;
  version: number;
  updated_by: string | null;
  updated_at: string;
}

function parseCondition(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return null; // 깨진 JSON → 엔진이 needs_check로 처리
  }
}

export const toRuleForEval = (r: RuleRow): RuleForEval => ({
  id: r.id,
  title: r.title,
  reason: r.reason,
  category: r.category,
  condition: parseCondition(r.condition_json),
  deadline: { type: r.deadline_type, days: r.deadline_days, note: r.deadline_note },
  sourceName: r.source_name,
  sourceUrl: r.source_url,
  reviewedAt: r.reviewed_at,
  sortOrder: r.sort_order,
});

export const loadActiveRules = (db: Db): Promise<RuleRow[]> =>
  db.all<RuleRow>('SELECT * FROM rules WHERE is_active = 1 ORDER BY sort_order, id');

export const serializeRule = (r: RuleRow) => ({
  id: r.id,
  title: r.title,
  reason: r.reason,
  category: r.category,
  condition: parseCondition(r.condition_json),
  deadline: { type: r.deadline_type, days: r.deadline_days, note: r.deadline_note },
  sourceName: r.source_name,
  sourceUrl: r.source_url,
  reviewedAt: r.reviewed_at,
  isActive: r.is_active === 1,
  sortOrder: r.sort_order,
  version: r.version,
  updatedAt: r.updated_at,
  updatedBy: r.updated_by,
});
