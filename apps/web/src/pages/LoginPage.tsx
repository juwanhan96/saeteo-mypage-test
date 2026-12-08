import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiRequestError, fieldMap } from '../lib/api';
import { useAuth } from '../lib/auth';
import { F } from '../lib/copy';
import { usePageTitle } from '../lib/hooks';
import { PASSWORD } from '../lib/shared';
import { Alert, Button, Field, inputClass } from '../components/ui';

type Mode = 'login' | 'signup';

/** 로그인 직전 화면으로 되돌아간다(location.state.from). 내부 경로만 허용해 오픈 리다이렉트를 막는다. */
function safeFrom(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login') ? from : '/plans';
}

export function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');
  usePageTitle(mode === 'login' ? '로그인' : '회원 가입');
  const auth = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const from = safeFrom(loc.state);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const errRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (auth.user) nav(from, { replace: true }); // 이미 로그인한 상태
  }, [auth.user, from, nav]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    setFieldErr({});
    const local: Record<string, string> = {};
    if (!email.trim()) local.email = '이메일을 입력해 주세요.';
    if (!password) local.password = '비밀번호를 입력해 주세요.';
    else if (mode === 'signup' && password.length < PASSWORD.min) local.password = `비밀번호는 ${PASSWORD.min}자 이상으로 입력해 주세요.`;
    if (Object.keys(local).length) {
      setFieldErr(local);
      document.getElementById(local.email ? 'email' : 'password')?.focus();
      return;
    }
    setBusy(true);
    try {
      if (mode === 'login') await auth.login(email, password);
      else await auth.signup(email, password, displayName.trim() || undefined);
      nav(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'unauthorized') {
        setFormError('이메일 또는 비밀번호가 올바르지 않아요. 다시 확인해 주세요.');
      } else if (err instanceof ApiRequestError && err.code === 'validation_error') {
        const f = fieldMap(err);
        const next: Record<string, string> = {};
        if (f.email) next.email = mode === 'signup' ? '사용할 수 없는 이메일이에요. 다른 이메일로 시도해 주세요.' : '이메일 형식을 확인해 주세요.';
        if (f.password) next.password = `비밀번호는 ${PASSWORD.min}~${PASSWORD.max}자로 입력해 주세요.`;
        if (f.displayName) next.displayName = '표시 이름은 1~30자로 입력해 주세요.';
        setFieldErr(next);
        if (Object.keys(next).length === 0) setFormError('입력값을 확인해 주세요.');
        else document.getElementById(Object.keys(next)[0]!)?.focus();
      } else {
        setFormError('요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setFormError(null);
    setFieldErr({});
  };

  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-4 text-2xl font-extrabold">{mode === 'login' ? '로그인' : '회원 가입'}</h1>
      {from !== '/plans' && <Alert kind="info" noPrefix className="mb-4">로그인하면 보던 화면으로 돌아와요.</Alert>}
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4 rounded-lg border border-slate-300 bg-white p-5">
        <div ref={errRef} role="alert" aria-live="assertive">
          {formError && <Alert kind="error">{formError}</Alert>}
        </div>
        <Field id="email" label="이메일" required error={fieldErr.email}>
          {(p) => (
            <input {...p} type="email" autoComplete="email" inputMode="email" className={inputClass(!!fieldErr.email)}
              value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          )}
        </Field>
        <Field id="password" label="비밀번호" required error={fieldErr.password}
          hint={mode === 'signup' ? `${PASSWORD.min}자 이상` : undefined}>
          {(p) => (
            <input {...p} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className={inputClass(!!fieldErr.password)} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={PASSWORD.max} />
          )}
        </Field>
        {mode === 'signup' && (
          <Field id="displayName" label="표시 이름" optional error={fieldErr.displayName} hint="화면에 보이는 이름이에요. 실명이 아니어도 돼요.">
            {(p) => (
              <input {...p} type="text" autoComplete="nickname" className={inputClass(!!fieldErr.displayName)}
                value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={30} />
            )}
          </Field>
        )}
        <p className="text-sm text-slate-700">{F.F2}</p>
        <Button type="submit" variant="primary" block busy={busy} busyLabel={mode === 'login' ? '로그인 중…' : '가입 중…'}>
          {mode === 'login' ? '로그인' : '가입하고 시작하기'}
        </Button>
      </form>

      <p className="mt-4 text-center">
        {mode === 'login' ? (
          <>계정이 없나요? <button type="button" className="font-semibold text-blue-800 underline underline-offset-2" onClick={() => switchMode('signup')}>회원 가입</button></>
        ) : (
          <>이미 계정이 있나요? <button type="button" className="font-semibold text-blue-800 underline underline-offset-2" onClick={() => switchMode('login')}>로그인</button></>
        )}
      </p>
      <p className="mt-2 text-center">
        <Link to="/start" className="font-semibold text-blue-800 underline underline-offset-2">로그인 없이 계속하기</Link>
      </p>
    </div>
  );
}
