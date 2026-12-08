import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { E, F } from '../lib/copy';
import { usePageTitle } from '../lib/hooks';
import { FIELD_LABEL } from '../lib/format';
import {
  FIELD_ORDER, fieldDomId, loadDraft, saveDraft, todayKstNow, validateDraft,
  type Draft, type FieldKey,
} from '../lib/moveInput';
import { HOUSEHOLD_TYPES, HOUSING_TYPES, LIMITS, REGIONS, diffDays } from '../lib/shared';
import { Alert, Button, Field, inputClass } from '../components/ui';
import { Icon } from '../components/Icon';

type Errors = Partial<Record<FieldKey, string>>;

const REGION_NAMES = REGIONS.map((r) => r.name).join(', ');

export function StartPage() {
  usePageTitle('이사 조건 입력');
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [draft, setDraft] = useState<Draft>(() => loadDraft());
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);
  const today = useMemo(() => todayKstNow(), []);

  // 입력값은 새로고침해도 남도록 브라우저에 임시 보관한다(DESIGN S2).
  useEffect(() => saveDraft(draft), [draft]);

  // '입력하고 다시 보기'로 들어오면 해당 필드로 포커스를 옮긴다.
  const focusParam = params.get('focus');
  useEffect(() => {
    if (!focusParam) return;
    const key = focusParam as FieldKey;
    if (FIELD_ORDER.includes(key)) document.getElementById(fieldDomId(key))?.focus();
  }, [focusParam]);

  const set = (k: keyof Draft) => (v: string) => {
    setDraft((d) => ({ ...d, [k]: v }));
  };

  const errorKeys = FIELD_ORDER.filter((k) => errors[k]);

  // 제출 후에는 입력할 때마다 다시 검증해 해결된 오류를 지운다.
  useEffect(() => {
    if (submitted) setErrors(validateDraft(draft, today));
  }, [draft, submitted, today]);

  const focusFirst = (errs: Errors) => {
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (first) document.getElementById(fieldDomId(first))?.focus();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const errs = validateDraft(draft, today);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      // 첫 오류 항목으로 포커스 이동(오류 요약은 role=alert 로 함께 읽힌다)
      setTimeout(() => focusFirst(errs), 0);
      return;
    }
    // 서버 재검증(미지원 지역 등)은 결과 화면의 조회 단계에서 수행하고, 오류가 있으면 조건 수정으로 돌아온다.
    nav('/result');
  };

  const past = draft.moveDate && /^\d{4}-\d{2}-\d{2}$/.test(draft.moveDate) && !errors.moveDate && draft.moveDate < today;
  const farPast = past && diffDays(draft.moveDate, today) > LIMITS.farPastDays;
  const sameRegion = draft.beforeRegion && draft.beforeRegion === draft.afterRegion;

  const regionSelect = (key: 'before.regionCode' | 'after.regionCode', value: string, onChange: (v: string) => void, label: string) => (
    <Field id={fieldDomId(key)} label={label} required error={errors[key]}
      hint={<>현재 지원 지역: {REGION_NAMES}</>}>
      {(p) => (
        <select {...p} className={inputClass(!!errors[key])} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">선택해 주세요</option>
          {REGIONS.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
        </select>
      )}
    </Field>
  );
  const selectField = (key: FieldKey, label: string, value: string, onChange: (v: string) => void, options: readonly { code: string; label: string }[]) => (
    <Field id={fieldDomId(key)} label={label} required error={errors[key]}>
      {(p) => (
        <select {...p} className={inputClass(!!errors[key])} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">선택해 주세요</option>
          {options.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-extrabold">이사 조건 입력</h1>
      <p className="mt-1 text-slate-700">1개 화면, 약 1분이면 끝나요. 로그인 없이 결과를 볼 수 있어요.</p>

      <form onSubmit={onSubmit} noValidate className="mt-5 space-y-6">
        <div role={errorKeys.length ? 'alert' : undefined}>
          {errorKeys.length > 0 && (
            <Alert kind="error" title={E.SUMMARY(errorKeys.length)}>
              <ul className="mt-1 list-disc pl-5">
                {errorKeys.map((k) => (
                  <li key={k}>
                    <a
                      href={`#${fieldDomId(k)}`}
                      className="font-semibold underline"
                      onClick={(ev) => {
                        ev.preventDefault();
                        document.getElementById(fieldDomId(k))?.focus();
                      }}
                    >
                      {FIELD_LABEL[k]}: {errors[k]}
                    </a>
                  </li>
                ))}
              </ul>
            </Alert>
          )}
        </div>

        <section className="rounded-lg border border-slate-300 bg-white p-4">
          <Field id={fieldDomId('moveDate')} label="이사일" required error={errors.moveDate}
            hint="달력에서 고르거나 2026-12-31 형식으로 직접 입력할 수 있어요.">
            {(p) => (
              <input {...p} type="date" className={`${inputClass(!!errors.moveDate)} md:max-w-xs`} value={draft.moveDate}
                onChange={(e) => set('moveDate')(e.target.value)} />
            )}
          </Field>
          {past && (
            <Alert kind="warn" role="status" className="mt-3">
              {F.F7}
              {farPast && <> 1년 넘게 지난 날짜예요. 날짜가 맞는지 한 번 더 확인해 주세요.</>}
            </Alert>
          )}
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <fieldset className="space-y-4 rounded-lg border border-slate-300 bg-white p-4">
            <legend className="px-1 text-lg font-bold">지금 (이전)</legend>
            {regionSelect('before.regionCode', draft.beforeRegion, set('beforeRegion'), '이전 지역')}
            {selectField('before.householdType', '이전 가구 구성', draft.beforeHousehold, set('beforeHousehold'), HOUSEHOLD_TYPES)}
            {selectField('before.housingType', '이전 주거 형태', draft.beforeHousing, set('beforeHousing'), HOUSING_TYPES)}
          </fieldset>
          <fieldset className="space-y-4 rounded-lg border border-slate-300 bg-white p-4">
            <legend className="px-1 text-lg font-bold">이사 후 (이후)</legend>
            {regionSelect('after.regionCode', draft.afterRegion, set('afterRegion'), '이후 지역')}
            {selectField('after.householdType', '이후 가구 구성', draft.afterHousehold, set('afterHousehold'), HOUSEHOLD_TYPES)}
            {selectField('after.housingType', '이후 주거 형태', draft.afterHousing, set('afterHousing'), HOUSING_TYPES)}
          </fieldset>
        </div>

        {sameRegion && (
          <Alert kind="info" role="status" noPrefix>같은 지역으로 이사해요. 지역이 바뀌는 업무는 표시되지 않을 수 있어요.</Alert>
        )}

        <section className="rounded-lg border border-slate-300 bg-white p-4">
          <Field id={fieldDomId('age')} label="나이" optional error={errors.age}
            hint="입력하면 나이 조건이 있는 업무·정책을 더 정확히 안내해요. 입력하지 않아도 결과를 볼 수 있어요.">
            {(p) => (
              <input {...p} type="text" inputMode="numeric" autoComplete="off" maxLength={3} className={`${inputClass(!!errors.age)} md:max-w-[10rem]`}
                value={draft.age} onChange={(e) => set('age')(e.target.value)} />
            )}
          </Field>
        </section>

        <div>
          <Button type="submit" variant="primary" block>
            결과 보기 <Icon name="back" className="h-4 w-4 rotate-180" />
          </Button>
          <p className="mt-3 text-sm text-slate-700">{F.F2}</p>
        </div>
      </form>
    </div>
  );
}
