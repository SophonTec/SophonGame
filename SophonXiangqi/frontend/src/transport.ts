/** Student mode exchanges intents with the same-origin parent, never account credentials. */
export const embedded = document.documentElement.dataset.authMode === "student";
type Pending = {
  resolve: (response: Response) => void;
  reject: (error: Error) => void;
  cleanup: () => void;
};
const pending = new Map<string, Pending>();
let ready: Promise<void> | undefined;
let markReady: (() => void) | undefined;
if (embedded) {
  window.addEventListener("message", (event) => {
    if (
      event.origin !== window.location.origin ||
      event.source !== window.parent ||
      !event.data ||
      typeof event.data !== "object"
    )
      return;
    if (event.data.type === "sophon-xiangqi:ready") {
      markReady?.();
      return;
    }
    if (
      event.data.type !== "sophon-xiangqi:response" ||
      typeof event.data.id !== "string"
    )
      return;
    const item = pending.get(event.data.id);
    if (!item) return;
    pending.delete(event.data.id);
    item.cleanup();
    const status = Number(event.data.status);
    if (!Number.isInteger(status) || status < 200 || status > 599) {
      item.reject(new Error("中国象棋连接未完成，请重试。"));
      return;
    }
    const headers = new Headers({ "Content-Type": "application/json" });
    if (typeof event.data.retryAfter === "string")
      headers.set("Retry-After", event.data.retryAfter);
    item.resolve(
      new Response(JSON.stringify(event.data.data), { status, headers }),
    );
  });
}
function connect() {
  if (!ready)
    ready = new Promise<void>((resolve, reject) => {
      const id = crypto.randomUUID();
      const ping = () =>
        window.parent.postMessage(
          { type: "sophon-xiangqi:ready", id },
          window.location.origin,
        );
      const interval = setInterval(ping, 100);
      const timeout = setTimeout(() => {
        clearInterval(interval);
        ready = undefined;
        reject(new Error("请从学生主页重新打开中国象棋。"));
      }, 10000);
      markReady = () => {
        clearInterval(interval);
        clearTimeout(timeout);
        resolve();
      };
      ping();
    });
  return ready;
}
export async function apiFetch(
  url: string,
  init: RequestInit,
): Promise<Response> {
  if (!embedded) return fetch(url, init);
  await connect();
  const id = crypto.randomUUID(),
    signal = init.signal;
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
  return new Promise<Response>((resolve, reject) => {
    const cancel = () => {
      pending.delete(id);
      cleanup();
      window.parent.postMessage(
        { type: "sophon-xiangqi:cancel", id },
        window.location.origin,
      );
      reject(new DOMException("Cancelled", "AbortError"));
    };
    const timer = setTimeout(cancel, 36000);
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    };
    pending.set(id, { resolve, reject, cleanup });
    signal?.addEventListener("abort", cancel, { once: true });
    window.parent.postMessage(
      {
        type: "sophon-xiangqi:request",
        id,
        path: url.replace(/^\/api\/v1/, ""),
        method: init.method || "GET",
        body: init.body,
        key: new Headers(init.headers).get("Idempotency-Key"),
      },
      window.location.origin,
    );
  });
}
export function observeFrameHeight() {
  if (!embedded) return () => {};
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() =>
      window.parent.postMessage(
        {
          type: "sophon-xiangqi:height",
          height:
            Math.ceil(
              document.getElementById("root")!.getBoundingClientRect().height,
            ) + 2,
        },
        window.location.origin,
      ),
    );
  });
  observer.observe(document.getElementById("root")!);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
