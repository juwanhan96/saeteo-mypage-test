import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// ---------- Button ----------
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-blue-700 text-white hover:bg-blue-800 dark:hover:bg-[#365bbb] disabled:bg-slate-400 dark:disabled:hover:bg-slate-400',
  secondary: 'bg-white text-slate-900 border border-slate-400 hover:bg-slate-100 disabled:text-slate-500',
  danger: 'bg-white text-red-800 border border-red-700 hover:bg-red-50 disabled:text-slate-500 disabled:border-slate-400',
  ghost: 'bg-transparent text-blue-800 hover:bg-blue-50 underline-offset-2 hover:underline',
};
const BASE = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2 text-base font-semibold';

export const buttonClass = (variant: Variant = 'secondary', block = false) => cx(BASE, VARIANT[variant], block && 'w-full md:w-auto');

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** 진행 중: 버튼 안에 '…' 텍스트를 보여 주고 중복 클릭을 막는다. */
  busy?: boolean;
  busyLabel?: string;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', busy, busyLabel = '저장 중…', block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(buttonClass(variant, block), className)}
      {...rest}
    >
      {busy ? busyLabel : children}
    </button>
  );
});

export function ButtonLink({ variant = 'secondary', block, className, ...rest }: LinkProps & { variant?: Variant; block?: boolean }) {
  return <Link className={cx(buttonClass(variant, block), className)} {...rest} />;
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cx('inline-flex items-center gap-1 font-semibold text-blue-800 underline underline-offset-2 hover:text-blue-900', className)}
    >
      {children}
      <span className="text-sm font-normal">(새 탭)</span>
      <Icon name="external" className="h-4 w-4" />
    </a>
  );
}

// ---------- Alert / Badge ----------
export type Kind = 'info' | 'success' | 'warn' | 'error';
const ALERT: Record<Kind, { box: string; icon: IconName; prefix: string }> = {
  info: { box: 'border-blue-300 bg-blue-50 text-blue-950', icon: 'info', prefix: '' },
  success: { box: 'border-green-400 bg-green-50 text-green-950', icon: 'check', prefix: '' },
  warn: { box: 'border-amber-400 bg-amber-50 text-amber-950', icon: 'warn', prefix: '확인해 주세요. ' },
  error: { box: 'border-red-400 bg-red-50 text-red-950', icon: 'error', prefix: '문제가 있어요. ' },
};

export function Alert({
  kind = 'info', children, role, className, noPrefix, title,
}: { kind?: Kind; children: ReactNode; role?: 'alert' | 'status' | undefined; className?: string; noPrefix?: boolean; title?: string }) {
  const a = ALERT[kind];
  return (
    <div role={role} className={cx('flex gap-3 rounded-md border-l-4 border p-3 text-base', a.box, className)}>
      <Icon name={a.icon} className="mt-0.5 h-5 w-5" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-bold">{title}</p>}
        <div>
          {!noPrefix && a.prefix && <span className="font-bold">{a.prefix}</span>}
          {children}
        </div>
      </div>
    </div>
  );
}

const BADGE: Record<string, string> = {
  neutral: 'border-slate-500 bg-slate-100 text-slate-900',
  blue: 'border-blue-600 bg-blue-50 text-blue-900',
  green: 'border-green-700 bg-green-50 text-green-900',
  amber: 'border-amber-600 bg-amber-50 text-amber-950',
  red: 'border-red-700 bg-red-50 text-red-900',
};
/** 상태 배지: 항상 아이콘 + 텍스트. 색은 보조. */
export function Badge({ tone = 'neutral', icon, children }: { tone?: keyof typeof BADGE; icon?: IconName; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-sm font-semibold', BADGE[tone])}>
      {icon && <Icon name={icon} className="h-4 w-4" />}
      {children}
    </span>
  );
}

// ---------- Skeleton / Loading ----------
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden="true" />;
}

/** 로딩 영역: aria-busy + 숨김 텍스트(DESIGN 3.1) */
export function LoadingBlock({ label = '불러오는 중', lines = 3, className }: { label?: string; lines?: number; className?: string }) {
  return (
    <div aria-busy="true" role="status" className={cx('space-y-3', className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i === 0 ? 'h-6 w-1/2' : 'h-4 w-full'} />
      ))}
    </div>
  );
}

// ---------- Form field ----------
interface FieldRenderProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': boolean | undefined;
}

export function Field({
  id, label, required, optional, hint, error, children, className,
}: {
  id: string; label: ReactNode; required?: boolean; optional?: boolean; hint?: ReactNode; error?: string | null | undefined;
  children: (p: FieldRenderProps) => ReactNode; className?: string;
}) {
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : null, error ? errId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-semibold text-slate-900">
        {label}
        {required && <span className="ml-1 text-sm font-normal text-slate-700">(필수)</span>}
        {optional && <span className="ml-1 text-sm font-normal text-slate-700">(선택)</span>}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p id={hintId} className="mt-1 text-sm text-slate-700">{hint}</p>}
      {error && (
        <p id={errId} className="mt-1 flex items-start gap-1 text-sm font-semibold text-red-800">
          <Icon name="error" className="mt-0.5 h-4 w-4" />
          <span>
            <span className="sr-only">문제가 있어요. </span>
            {error}
          </span>
        </p>
      )}
    </div>
  );
}

export const inputClass = (invalid?: boolean) =>
  cx(
    'block min-h-11 w-full rounded-md border bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-500',
    invalid ? 'border-2 border-red-700' : 'border-slate-500',
  );

// ---------- Dialog ----------
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** 열리면 포커스 이동, 탭이 안에서만 순환, Esc 로 닫기, 닫으면 호출한 요소로 복귀(DESIGN 5.1). */
export function Dialog({
  open, onClose, title, children, actions, describedById,
}: { open: boolean; onClose: () => void; title: string; children: ReactNode; actions: ReactNode; describedById?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const returnTo = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement as HTMLElement | null;
    const root = ref.current;
    const first = root?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? root)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const firstEl = items[0]!;
      const lastEl = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      } else if (!root.contains(document.activeElement)) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      returnTo.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-4 sm:items-center dark:bg-black/70">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedById}
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-5 shadow-xl"
      >
        <h2 id={titleId} className="mb-2 text-lg font-bold">{title}</h2>
        <div className="mb-4">{children}</div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{actions}</div>
      </div>
    </div>
  );
}
