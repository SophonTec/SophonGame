import { apiFetch, embedded } from "./transport";
export type Game = {
  id: string;
  revision: number;
  variant: string;
  fen: string;
  squares: (string | null)[];
  turn: "w" | "b";
  human_color: "w" | "b";
  difficulty: string;
  handicap?: string;
  moves: string[];
  notation: string[];
  legal_moves: string[];
  last_move: string | null;
  in_check: boolean;
  check_square: string | null;
  finished: boolean;
  outcome: { result: string; reason: string; label: string } | null;
  claim_draw: boolean;
  claim_moves: string[];
};
export const storage = {
  get(key: string) {
    try {
      return localStorage.getItem("sophon-xiangqi:" + key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem("sophon-xiangqi:" + key, value);
    } catch {
      /* In-memory sessions remain usable. */
    }
  },
};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter = 0,
  ) {
    super(message);
  }
}
let token = embedded ? "" : storage.get("token") || "";
let session: Promise<void> | undefined;
let retryAt = 0;
async function request<T>(url: string, init: RequestInit): Promise<T> {
  if (init.method === "POST" && Date.now() < retryAt) {
    const remaining = Math.ceil((retryAt - Date.now()) / 1000);
    throw new ApiError(`请稍候 ${remaining} 秒再试。`, 429, remaining);
  }
  try {
    const response = await apiFetch(url, init);
    const data = await response.json();
    if (!response.ok) {
      const retry = Math.max(
        0,
        Number(response.headers.get("Retry-After")) || 0,
      );
      if (retry) retryAt = Math.max(retryAt, Date.now() + retry * 1000);
      throw new ApiError(
        typeof data.error?.message === "string"
          ? data.error.message
          : "操作未完成，请稍后重试。",
        response.status,
        retry,
      );
    }
    return data as T;
  } catch (error) {
    if (
      error instanceof ApiError ||
      (error instanceof DOMException && error.name === "AbortError")
    )
      throw error;
    throw new ApiError("连接暂时未完成，请检查网络后重试。", 503, 1);
  }
}
export async function ensureSession() {
  if (!session)
    session = (async () => {
      if (token) return;
      const data = await request<{ token?: string }>("/api/v1/sessions", {
        method: "POST",
      });
      if (!embedded) {
        token = data.token || "";
        storage.set("token", token);
      }
    })().catch((error) => {
      session = undefined;
      throw error;
    });
  return session;
}
export async function api<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
  key?: string,
): Promise<T> {
  await ensureSession();
  try {
    return await request<T>("/api/v1" + path, {
      method: body === undefined ? "GET" : "POST",
      signal,
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json",
        ...(body ? { "Idempotency-Key": key || crypto.randomUUID() } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && !embedded) {
      token = "";
      storage.set("token", "");
      session = undefined;
    }
    throw error;
  }
}
