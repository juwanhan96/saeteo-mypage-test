import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, type Kind } from './ui';

interface ToastItem { id: number; kind: Kind; message: string }
interface ToastApi { show: (kind: Kind, message: string) => void }

const Ctx = createContext<ToastApi | null>(null);
const AUTO_DISMISS_MS = 5000; // DESIGN 3.7: 4~6초. 오류 토스트는 사용자가 닫을 때까지 유지.

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const show = useCallback((kind: Kind, message: string) => {
    const id = ++seq.current;
    setItems((xs) => [...xs, { id, kind, message }]);
  }, []);
  const api = useMemo(() => ({ show }), [show]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4" aria-label="알림" role="region">
        {items.map((t) => (
          <ToastView key={t.id} item={t} onDismiss={dismiss} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

function ToastView({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  useEffect(() => {
    if (item.kind === 'error') return;
    const t = setTimeout(() => onDismiss(item.id), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [item, onDismiss]);
  return (
    <div className="pointer-events-auto w-full max-w-md rounded-md bg-white shadow-lg">
      <Alert kind={item.kind} role={item.kind === 'error' ? 'alert' : 'status'} noPrefix={item.kind !== 'error'}>
        <div className="flex items-start justify-between gap-3">
          <span>{item.message}</span>
          {item.kind === 'error' && (
            <Button variant="secondary" className="min-h-9 px-2 py-1 text-sm" onClick={() => onDismiss(item.id)}>
              닫기
            </Button>
          )}
        </div>
      </Alert>
    </div>
  );
}

export function useToast(): ToastApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('ToastProvider 가 필요해요');
  return c;
}
