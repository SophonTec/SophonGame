import { useSyncExternalStore } from "react";
import messages from "./messages.en.json";

export type Locale = "zh" | "en";
export function resolveLocale(
  search: string,
  cookie: string,
  saved: string | null = null,
): Locale {
  const requested = new URLSearchParams(search).get("lang");
  if (requested === "zh" || requested === "en") return requested;
  if (saved === "zh" || saved === "en") return saved;
  const stored = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("sophontex-home-locale="))
    ?.split("=")[1];
  return stored === "en" ? "en" : "zh";
}
const preference = "sophon-board-locale";
function initialLocale(): Locale {
  if (typeof document === "undefined") return "zh";
  let saved = null;
  let cookie = "";
  try {
    if (document.documentElement.dataset.authMode !== "student")
      saved = localStorage.getItem(preference);
    cookie = document.cookie;
  } catch {
    // Private browsing may block storage. Explicit language links still work.
  }
  return resolveLocale(location.search, cookie, saved);
}

export let locale = initialLocale();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function useLocale() {
  return useSyncExternalStore(subscribe, () => locale);
}
export function setLocale(next: Locale) {
  const url = new URL(location.href);
  url.searchParams.set("lang", next);
  history.replaceState(history.state, "", url);
  try {
    localStorage.setItem(preference, next);
  } catch {
    // The URL preserves this choice even without persistent storage.
  }
  locale = next;
  listeners.forEach((listener) => listener());
}
const english: Record<string, string> = messages;
/** Authored interface copy. Reviewed curriculum translations live in lesson-i18n. */
export function t(
  source: string,
  ...values: (string | number | undefined)[]
): string {
  const invalidMove = /^棋谱第 (\d+) 手无法落子。(.*)$/.exec(source);
  if (locale === "en" && invalidMove)
    return (
      t("棋谱第 {0} 手无法落子。", invalidMove[1]) + " " + t(invalidMove[2])
    );
  const translated =
    locale === "en"
      ? (english[source] ?? english[source.trim()] ?? source)
      : source;
  return translated.replace(/\{(\d+)\}/g, (token, index: string) =>
    Number(index) < values.length ? String(values[Number(index)] ?? "") : token,
  );
}
export function localeHref(path: string): string {
  const url = new URL(path, location.origin);
  url.searchParams.set("lang", locale);
  return url.origin === location.origin
    ? url.pathname + url.search + url.hash
    : url.href;
}
