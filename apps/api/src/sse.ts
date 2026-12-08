// SSE 허브 (FR-D3). 주의: 이 허브는 isolate 메모리에 있어 **같은 isolate에 붙은 연결에만** 이벤트가 전달된다.
// 여러 인스턴스 간 전달(예: Durable Objects)은 계약 7절 [검증 필요] 항목이며 도입하지 않았다. 재연결 시 클라이언트가 재조회한다.
const enc = new TextEncoder();
const subscribers = new Set<ReadableStreamDefaultController<Uint8Array>>();
const KEEPALIVE_MS = 25_000; // [임시값]

export function broadcast(event: 'rules_updated' | 'policies_updated', data: Record<string, unknown>): void {
  const chunk = enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  for (const c of subscribers) {
    try {
      c.enqueue(chunk);
    } catch {
      subscribers.delete(c);
    }
  }
}

export function sseResponse(signal: AbortSignal): Response {
  let ctrl: ReadableStreamDefaultController<Uint8Array>;
  let timer: ReturnType<typeof setInterval> | undefined;
  const cleanup = () => {
    if (timer) clearInterval(timer);
    subscribers.delete(ctrl);
  };
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      subscribers.add(c);
      c.enqueue(enc.encode(': connected\n\n'));
      timer = setInterval(() => {
        try {
          c.enqueue(enc.encode(': keep-alive\n\n'));
        } catch {
          cleanup();
        }
      }, KEEPALIVE_MS);
      signal.addEventListener('abort', cleanup);
    },
    cancel: cleanup,
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' },
  });
}
