import { apiFetch, embedded } from "./transport";
export { embedded } from "./transport";
export type Color = "B" | "W";
export type Difficulty = "beginner" | "practice" | "challenge";
export type Game = {
  id: string;
  revision: number;
  board_size: number;
  board: string[];
  human_color: Color;
  current_player: Color;
  difficulty?: Difficulty;
  status: "playing" | "finished";
  move_number: number;
  last_move: [Color, string] | null;
  captures: Record<Color, number>;
  komi: number;
  handicap?: number;
  result: {
    winner: Color | "draw";
    method: string;
    margin?: number;
    black_area?: number;
    white_area?: number;
  } | null;
};
export const levels: { id: Difficulty; name: string; note: string }[] = [
  { id: "beginner", name: "启蒙", note: "熟悉落子与提子" },
  { id: "practice", name: "练习", note: "业余高手陪练" },
  { id: "challenge", name: "挑战", note: "与强手认真对弈" },
];
const base = document.documentElement.dataset.apiBase || "/api";
const storageKey = "sophon-go-session-v1";
let sessionPromise: Promise<{ token: string; scope: string }> | undefined;
export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
    public retryAfter = 0,
    public code = "",
  ) {
    super(message);
  }
}
export const storage = {
  get(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Session works in memory. */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* Storage can be disabled. */
    }
  },
};
export function session() {
  if (!sessionPromise)
    sessionPromise = (async () => {
      if (!embedded) {
        try {
          const saved = JSON.parse(storage.get(storageKey) || "null");
          if (saved?.token && saved.expires_at > Date.now() / 1000)
            return { token: saved.token, scope: "device" };
        } catch {
          storage.remove(storageKey);
        }
      }
      const response = await apiFetch(`${base}/sessions`, {
        method: "POST",
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok)
        throw new ApiError(
          "暂时无法开启围棋，请稍后重试。",
          response.status,
        );
      const data = await response.json();
      if (!embedded) storage.set(storageKey, JSON.stringify(data));
      return { token: data.token || "", scope: data.scope || "device" };
    })().catch((error) => {
      sessionPromise = undefined;
      throw error instanceof ApiError
        ? error
        : new ApiError("暂时无法开启围棋，请稍后重试。");
    });
  return sessionPromise;
}
export async function request<T>(
  path: string,
  init: RequestInit = {},
  signal?: AbortSignal,
): Promise<T> {
  const identity = await session();
  const controller = AbortSignal.any([
    AbortSignal.timeout(35000),
    ...(signal ? [signal] : []),
  ]);
  let response: Response;
  try {
    response = await apiFetch(`${base}${path}`, {
      ...init,
      credentials: "same-origin",
      signal: controller,
      headers: {
        "Content-Type": "application/json",
        ...(identity.token
          ? { Authorization: `Bearer ${identity.token}` }
          : {}),
        ...init.headers,
      },
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError("连接暂时中断，棋局会保留。请重试或重新载入。");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401 && !embedded) {
      storage.remove(storageKey);
      sessionPromise = undefined;
    }
    throw new ApiError(
      data.error?.message || data.detail || "操作暂时未完成，请稍后重试。",
      response.status,
      Number(response.headers.get("Retry-After") || 0),
      data.error?.code,
    );
  }
  return response.json();
}
export type Operation = { path: string; body: object; key: string };
export const operation = (path: string, body: object): Operation => ({
  path,
  body,
  key: crypto.randomUUID(),
});
export async function mutate<T>(
  op: Operation,
  signal: AbortSignal,
  waiting: (message: string) => void,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request<T>(
        op.path,
        {
          method: "POST",
          headers: { "Idempotency-Key": op.key },
          body: JSON.stringify(op.body),
        },
        signal,
      );
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        ![429, 503].includes(error.status) ||
        attempt >= 2
      )
        throw error;
      const delay =
        Math.max(error.retryAfter, 2 ** (attempt + 1)) * 1000 +
        Math.random() * 500;
      waiting("对手正在忙，稍候会自动重试…");
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted)
          return reject(new DOMException("Cancelled", "AbortError"));
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException("Cancelled", "AbortError"));
        };
        const timer = setTimeout(() => {
          signal.removeEventListener("abort", onAbort);
          resolve();
        }, delay);
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
  }
}
