import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiRequestError } from '../../lib/api';
import { E } from '../../lib/copy';
import { api } from '../../lib/endpoints';
import { useLoad } from '../../lib/hooks';
import { todayKst } from '../../lib/shared';
import type { Rule } from '../../lib/types';
import { Alert, Badge, Button, Field, LoadingBlock, cx, inputClass } from '../../components/ui';
import { EmptyState, ErrorState } from '../../components/states';
import { Icon } from '../../components/Icon';
import { useToast } from '../../components/Toast';

interface Form {
  id: string;
  title: string;
  reason: string;
  category: Rule['category'];
  conditionText: string;
  deadlineType: Rule['deadline']['type'];
  deadlineDays: string;
  deadlineNote: string;
  sourceName: string;
  sourceUrl: string;
  isActive: boolean;
  sortOrder: string;
}
type Errors = Partial<Record<keyof Form, string>>;

const NEW_FORM: Form = {
  id: 'rule_', title: '', reason: '', category: 'task', conditionText: '{\n  "field": "regionCode",\n  "op": "changed"\n}',
  deadlineType: 'none', deadlineDays: '', deadlineNote: '', sourceName: '', sourceUrl: 'https://', isActive: true, sortOrder: '0',
};
const formFromRule = (r: Rule): Form => ({
  id: r.id, title: r.title, reason: r.reason, category: r.category, conditionText: JSON.stringify(r.condition, null, 2),
  deadlineType: r.deadline.type, deadlineDays: r.deadline.days === null ? '' : String(r.deadline.days), deadlineNote: r.deadline.note ?? '',
  sourceName: r.sourceName, sourceUrl: r.sourceUrl, isActive: r.isActive, sortOrder: String(r.sortOrder),
});

function validate(f: Form, creating: boolean): { errors: Errors; body?: Omit<Rule, 'reviewedAt' | 'version' | 'updatedAt' | 'updatedBy'> } {
  const errors: Errors = {};
  if (creating && !/^rule_[a-z0-9_]{1,40}$/.test(f.id)) errors.id = "'rule_'로 시작하는 영문 소문자·숫자·밑줄 ID를 입력해 주세요.";
  if (!f.title.trim() || f.title.trim().length > 60) errors.title = '업무명은 1~60자로 입력해 주세요.';
  if (!f.reason.trim() || f.reason.trim().length > 300) errors.reason = '표시 이유는 1~300자로 입력해 주세요.';
  let condition: unknown;
  try {
    condition = JSON.parse(f.conditionText);
  } catch {
    errors.conditionText = '조건이 올바른 JSON 형식이 아니에요. 괄호와 따옴표를 확인해 주세요.';
  }
  const needsDays = f.deadlineType === 'days_after_move' || f.deadlineType === 'days_before_move';
  const days = f.deadlineDays.trim() === '' ? null : Number(f.deadlineDays);
  if (needsDays && (days === null || !Number.isInteger(days) || days < 0 || days > 3650)) errors.deadlineDays = '일수를 0~3650 사이의 정수로 입력해 주세요.';
  if (f.deadlineNote.length > 200) errors.deadlineNote = '기한 메모는 200자 이하로 입력해 주세요.';
  if (!f.sourceName.trim() || f.sourceName.trim().length > 60) errors.sourceName = '출처 기관명을 1~60자로 입력해 주세요.';
  if (!/^https:\/\/[^\s]+$/.test(f.sourceUrl) || f.sourceUrl.length > 500) errors.sourceUrl = 'https:// 로 시작하는 출처 URL을 입력해 주세요. 출처 URL은 비워 둘 수 없어요.';
  const order = Number(f.sortOrder);
  if (f.sortOrder.trim() === '' || !Number.isInteger(order)) errors.sortOrder = '정렬 순서는 정수로 입력해 주세요.';
  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    body: {
      id: f.id, title: f.title.trim(), reason: f.reason.trim(), category: f.category, condition,
      deadline: { type: f.deadlineType, days: needsDays ? days : null, note: f.deadlineNote.trim() === '' ? null : f.deadlineNote.trim() },
      sourceName: f.sourceName.trim(), sourceUrl: f.sourceUrl, isActive: f.isActive, sortOrder: order,
    },
  };
}

/** 서버 fields[].field → 폼 필드 */
function serverErrors(e: unknown): Errors {
  const out: Errors = {};
  if (!(e instanceof ApiRequestError)) return out;
  for (const f of e.fields) {
    const head = f.field.split(/[.[]/)[0] ?? '';
    const key: keyof Form | null =
      head === 'condition' ? 'conditionText' : head === 'deadline' ? (f.field.endsWith('note') ? 'deadlineNote' : f.field.endsWith('days') ? 'deadlineDays' : 'deadlineType')
      : (['id', 'title', 'reason', 'category', 'sourceName', 'sourceUrl', 'isActive', 'sortOrder'] as const).find((k) => k === head) ?? null;
    if (key && !out[key]) out[key] = f.message;
  }
  return out;
}

/** S10 규칙·출처 관리. 저장하면 검토일은 서버가 오늘(KST)로 갱신한다. */
export function AdminRules() {
  const state = useLoad((s) => api.adminRules(s), []);
  const [params] = useSearchParams();
  const [rules, setRules] = useState<Rule[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!state.data) return;
    setRules(state.data.data);
    const want = params.get('select');
    if (want && state.data.data.some((r) => r.id === want)) setSelId(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? rules.filter((r) => r.title.toLowerCase().includes(t) || r.id.toLowerCase().includes(t)) : rules;
  }, [rules, q]);
  const sel = rules.find((r) => r.id === selId) ?? null;
  const editing = creating || sel !== null;

  if (state.status === 'error' && !state.data) return <ErrorState error={state.error} onRetry={() => state.reload()} />;
  if (!state.data) return <LoadingBlock label="규칙 목록을 불러오는 중" lines={5} />;

  return (
    <section aria-labelledby="h-rules" className="space-y-4">
      {/* 제목 줄은 목록 열과 같은 너비로 맞춰 '새 규칙'이 목록 바로 위 오른쪽에 오게 한다. */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="h-rules" className="text-xl font-bold">규칙·출처 ({rules.length}개)</h2>
          <Button variant="primary" onClick={() => { setCreating(true); setSelId(null); }}>새 규칙</Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={cx('space-y-3', editing && 'hidden md:block')}>
          <Field id="rule-q" label="검색" hint="업무명 또는 ID">
            {(p) => <input {...p} type="search" className={inputClass()} value={q} onChange={(e) => setQ(e.target.value)} />}
          </Field>
          {filtered.length === 0 ? (
            <EmptyState message="조건에 맞는 규칙이 없어요." />
          ) : (
            <ul className="space-y-2">
              {filtered.map((r) => (
                <li key={r.id}>
                  <button type="button" aria-pressed={r.id === selId} onClick={() => { setSelId(r.id); setCreating(false); }}
                    className={cx('w-full rounded-md border px-3 py-2 text-left', r.id === selId ? 'border-2 border-blue-700 bg-blue-50' : 'border-slate-400 bg-white')}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{r.title}</span>
                      {!r.isActive && <Badge tone="neutral" icon="ban">비활성</Badge>}
                      {r.category === 'benefit_recheck' && <Badge tone="blue" icon="info">혜택 재확인</Badge>}
                    </span>
                    <span className="block text-sm text-slate-700">{r.id} · 검토일 {r.reviewedAt} · v{r.version}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {editing ? (
          <RuleEditor
            key={creating ? '__new__' : sel!.id}
            rule={creating ? null : sel}
            onClose={() => { setSelId(null); setCreating(false); }}
            onSaved={(r, wasNew) => {
              setRules((xs) => (wasNew ? [...xs, r].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)) : xs.map((x) => (x.id === r.id ? r : x))));
              setCreating(false);
              setSelId(r.id);
            }}
          />
        ) : (
          <div className="hidden rounded-lg border border-dashed border-slate-400 p-6 text-slate-700 md:block">왼쪽 목록에서 규칙을 고르면 여기서 수정할 수 있어요.</div>
        )}
      </div>
    </section>
  );
}

function RuleEditor({ rule, onClose, onSaved }: { rule: Rule | null; onClose: () => void; onSaved: (r: Rule, wasNew: boolean) => void }) {
  const toast = useToast();
  const creating = rule === null;
  const [f, setF] = useState<Form>(() => (rule ? formFromRule(rule) : NEW_FORM));
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const today = todayKst(new Date());
  const needsDays = f.deadlineType === 'days_after_move' || f.deadlineType === 'days_before_move';

  const save = async () => {
    setSaveError(null);
    const v = validate(f, creating);
    setErrors(v.errors);
    if (!v.body) {
      const first = (Object.keys(v.errors) as (keyof Form)[])[0];
      if (first) document.getElementById(`rf-${first}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      let saved: Rule;
      if (creating) saved = await api.adminCreateRule(v.body);
      else {
        const { id: _id, ...rest } = v.body;
        saved = await api.adminUpdateRule(rule.id, rest);
      }
      toast.show('success', '규칙을 저장했어요.'); // 갱신 알림 전송 여부는 UI 가 보장할 수 없어 언급하지 않는다(DESIGN S10)
      onSaved(saved, creating);
    } catch (e) {
      const se = serverErrors(e);
      if (Object.keys(se).length > 0) setErrors(se);
      else setSaveError(e instanceof ApiRequestError && e.code === 'forbidden' ? E.ADMIN : E.SAVE);
    } finally {
      setBusy(false);
    }
  };

  const ID = (k: keyof Form) => `rf-${k}`;
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate className="space-y-4 rounded-lg border-2 border-slate-700 bg-white p-4" aria-label={creating ? '새 규칙' : `규칙 수정: ${rule.title}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold">{creating ? '새 규칙' : '규칙 수정'}</h3>
        <Button variant="secondary" onClick={onClose}><Icon name="back" className="h-4 w-4" />목록</Button>
      </div>
      {Object.keys(errors).length > 0 && <Alert kind="error" role="alert">입력을 확인해 주세요. 항목별 안내가 아래에 있어요.</Alert>}

      {creating && (
        <Field id={ID('id')} label="ID" required error={errors.id} hint="저장 후에는 바꿀 수 없어요. 예: rule_address_change">
          {(p) => <input {...p} className={inputClass(!!errors.id)} value={f.id} onChange={(e) => set('id', e.target.value)} maxLength={45} />}
        </Field>
      )}
      <Field id={ID('title')} label="업무명" required error={errors.title}>
        {(p) => <input {...p} className={inputClass(!!errors.title)} value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={60} />}
      </Field>
      <Field id={ID('reason')} label="표시 이유" required error={errors.reason} hint={`${f.reason.length}/300자`}>
        {(p) => <textarea {...p} rows={3} className={inputClass(!!errors.reason)} value={f.reason} onChange={(e) => set('reason', e.target.value)} maxLength={300} />}
      </Field>
      <Field id={ID('category')} label="종류" required error={errors.category}>
        {(p) => (
          <select {...p} className={inputClass()} value={f.category} onChange={(e) => set('category', e.target.value as Rule['category'])}>
            <option value="task">할 일</option>
            <option value="benefit_recheck">기존 혜택 재확인</option>
          </select>
        )}
      </Field>
      <Field id={ID('conditionText')} label="조건 (JSON)" required error={errors.conditionText}
        hint="서버가 문법을 검사해요. 필드·연산 목록은 API-CONTRACT 4절을 참고하세요.">
        {(p) => <textarea {...p} rows={7} spellCheck={false} className={`${inputClass(!!errors.conditionText)} font-mono text-sm`} value={f.conditionText} onChange={(e) => set('conditionText', e.target.value)} />}
      </Field>

      <fieldset className="space-y-3 rounded-md border border-slate-300 p-3">
        <legend className="px-1 font-semibold">기한</legend>
        <Field id={ID('deadlineType')} label="기한 종류" error={errors.deadlineType}>
          {(p) => (
            <select {...p} className={inputClass()} value={f.deadlineType} onChange={(e) => set('deadlineType', e.target.value as Rule['deadline']['type'])}>
              <option value="none">기한 없음(확인되지 않음)</option>
              <option value="days_after_move">이사 후 N일</option>
              <option value="days_before_move">이사 N일 전</option>
              <option value="fixed_text">문구로 안내</option>
            </select>
          )}
        </Field>
        {needsDays && (
          <Field id={ID('deadlineDays')} label="일수" required error={errors.deadlineDays}>
            {(p) => <input {...p} inputMode="numeric" className={inputClass(!!errors.deadlineDays)} value={f.deadlineDays} onChange={(e) => set('deadlineDays', e.target.value)} />}
          </Field>
        )}
        <Field id={ID('deadlineNote')} label="기한 메모" optional error={errors.deadlineNote} hint="공식 출처로 확인되지 않은 기한은 적지 마세요.">
          {(p) => <input {...p} className={inputClass(!!errors.deadlineNote)} value={f.deadlineNote} onChange={(e) => set('deadlineNote', e.target.value)} maxLength={200} />}
        </Field>
      </fieldset>

      <Field id={ID('sourceName')} label="출처 기관명" required error={errors.sourceName}>
        {(p) => <input {...p} className={inputClass(!!errors.sourceName)} value={f.sourceName} onChange={(e) => set('sourceName', e.target.value)} maxLength={60} />}
      </Field>
      <Field id={ID('sourceUrl')} label="출처 URL" required error={errors.sourceUrl} hint="https:// 로 시작해야 하고 비워 둘 수 없어요.">
        {(p) => <input {...p} type="url" inputMode="url" className={inputClass(!!errors.sourceUrl)} value={f.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} maxLength={500} />}
      </Field>
      <Field id={ID('sortOrder')} label="정렬 순서" required error={errors.sortOrder} hint="작은 값이 먼저 보여요.">
        {(p) => <input {...p} inputMode="numeric" className={`${inputClass(!!errors.sortOrder)} sm:max-w-[10rem]`} value={f.sortOrder} onChange={(e) => set('sortOrder', e.target.value)} />}
      </Field>
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        <input id={ID('isActive')} type="checkbox" className="h-5 w-5" checked={f.isActive} onChange={(e) => set('isActive', e.target.checked)} />
        사용자 화면에 표시(활성)
      </label>

      <p className="rounded-md bg-slate-100 p-3">
        <strong>검토일</strong>: {rule ? `현재 ${rule.reviewedAt} · ` : ''}저장하면 오늘({today})로 갱신돼요.
      </p>
      {saveError && <Alert kind="error" role="alert">{saveError}</Alert>}
      <Button type="submit" variant="primary" busy={busy} busyLabel="저장 중…">저장</Button>
    </form>
  );
}
