import type { ReactElement, SVGProps } from 'react';

export type IconName =
  | 'check' | 'info' | 'warn' | 'error' | 'clock' | 'question' | 'pause' | 'circle' | 'ban' | 'external' | 'menu' | 'close' | 'back' | 'refresh'
  | 'sun' | 'moon' | 'plus';

const PATHS: Record<IconName, ReactElement> = {
  check: <path d="M5 13l4 4L19 7" />,
  info: (<><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>),
  warn: (<><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4.5M12 17.2v.3" /></>),
  error: (<><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></>),
  clock: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  question: (<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1-1.5 2.2M12 17v.3" /></>),
  pause: (<><circle cx="12" cy="12" r="9" /><path d="M10 9v6M14 9v6" /></>),
  circle: <circle cx="12" cy="12" r="8" />,
  ban: (<><circle cx="12" cy="12" r="9" /><path d="M6 6l12 12" /></>),
  external: (<><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5H5V6h5" /></>),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M15 5l-7 7 7 7" />,
  refresh: (<><path d="M20 11a8 8 0 10-2.3 5.7" /><path d="M20 5v6h-6" /></>),
  sun: (<><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>),
  moon: <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
};

/** 장식용 아이콘: 의미는 항상 옆의 텍스트가 전달한다(색·아이콘 단독 표시 금지). */
export function Icon({ name, className = 'h-5 w-5', ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`inline-block shrink-0 ${className}`}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
