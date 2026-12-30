"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { useUiI18n } from "@sophontex/ui/i18n";
import { uiLocaleHref } from "@sophontex/ui/ui-locale";
import { platformApiPath } from "@/lib/platform/platform-api-endpoints";
import type { StoredStudentSession } from "../student-session-storage";
import { requestStudentPlatformJson, studentPlatformHeaders } from "../student-platform-client";
import { boardgameEntry, nativeBoards } from "./catalog";

export type RoomProfile = { namespace: string; ratings: Record<string, number> };
export function roomRequest<T>(session: StoredStudentSession, game: string, signal: AbortSignal, body?: unknown) {
  return requestStudentPlatformJson<T>(platformApiPath("studentBoardgame"), {
    method: "POST", cache: "no-store", signal,
    headers: studentPlatformHeaders(session, { "Content-Type": "application/json" }),
    body: JSON.stringify({ game, body }),
  });
}

// Only the current child window can read its standings or report its own matches.
// The lobby can manage anonymous leaderboard membership, but can't submit matches.
export function useBoardgameBridge(frame: RefObject<HTMLIFrameElement | null>, session: StoredStudentSession, slug: string, profile?: RoomProfile) {
  const router = useRouter();
  const { locale } = useUiI18n();
  const current = useRef(session);
  useEffect(() => { current.current = session; }, [session]);
  useEffect(() => {
    const origin = nativeBoards.includes(slug) ? location.origin : `https://${slug}.sophontex.com`;
    const controller = new AbortController();
    async function receive(event: MessageEvent) {
      const child = frame.current?.contentWindow;
      if (!child || child !== event.source || event.origin !== origin) return;
      const data = event.data;
      if (data?.type === "room:open") {
        const entry = boardgameEntry(data.slug);
        if (!entry) return;
        const ladder = entry.id === "boardgame" && boardgameEntry(data.ladder) ? "?ladder=" + data.ladder : "";
        const language = data.lang === "en" || data.lang === "zh" ? data.lang : locale;
        router.push(uiLocaleHref(entry.href + ladder, language));
        return;
      }
      if (data?.type !== "room:request" || typeof data.id !== "string" || data.id.length > 64) return;
      const { id, game, body } = data;
      if (!boardgameEntry(game)) return;
      if (slug === "boardgame" ? body !== undefined && typeof body?.listed !== "boolean"
        : game !== slug || body?.listed !== undefined) return;
      const value = game === "boardgame" ? profile?.ratings :
        await roomRequest(current.current, game, controller.signal, body).catch(() => null);
      if (!controller.signal.aborted && child === frame.current?.contentWindow) {
        child.postMessage({ type: "room:response", id, value }, origin);
      }
    }
    window.addEventListener("message", receive);
    return () => {
      controller.abort();
      window.removeEventListener("message", receive);
    };
  }, [frame, slug, profile, router, locale]);
}
