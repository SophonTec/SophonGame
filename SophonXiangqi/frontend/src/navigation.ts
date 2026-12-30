import { localeHref } from "./i18n";
import { embedded } from "./transport";

export type Page = "play" | "learn" | "games" | "review";
export function currentPage(): { page: Page; gameId?: string } {
  const path = embedded ? location.hash.slice(1) || "/" : location.pathname;
  if (path === "/learn") return { page: "learn" };
  if (path === "/games") return { page: "games" };
  const game = /^\/(play|review)\/([a-f0-9]{32})$/.exec(path);
  return game ? { page: game[1] as Page, gameId: game[2] } : { page: "play" };
}

export function pagePath(page: Page, gameId?: string) {
  if (page === "review" || (page === "play" && gameId))
    return `/${page}/${gameId}`;
  return page === "play" ? "/" : `/${page}`;
}

export function pageHref(page: Page, gameId?: string) {
  const path = pagePath(page, gameId);
  return localeHref(
    embedded ? `/student/xiangqi${path === "/" ? "" : path}` : path,
  );
}

export function openPage(page: Page, gameId?: string) {
  const path = pagePath(page, gameId);
  if (!embedded) {
    location.assign(localeHref(path));
    return;
  }
  const id = crypto.randomUUID();
  // Older student shells can still open each page during an independent rollout.
  const fallback = window.setTimeout(() => {
    window.removeEventListener("message", acknowledge);
    location.replace(`#${path}`);
    location.reload();
  }, 800);
  function acknowledge(event: MessageEvent) {
    if (
      event.origin === location.origin &&
      event.source === parent &&
      event.data?.type === "sophon-xiangqi:navigated" &&
      event.data.id === id
    ) {
      clearTimeout(fallback);
      window.removeEventListener("message", acknowledge);
    }
  }
  window.addEventListener("message", acknowledge);
  parent.postMessage(
    { type: "sophon-xiangqi:navigate", path, id },
    location.origin,
  );
}
