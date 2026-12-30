"use client";

import { useEffect, useRef, useState } from "react";
import { useUiI18n } from "@sophontex/ui/i18n";
import { useStudentShellContext } from "../StudentShellClient";
import { boardgameEntry } from "./catalog";
import { roomRequest, useBoardgameBridge, type RoomProfile } from "./bridge";

export function BoardgameWorkspace({ slug, ladder }: { slug: string; ladder?: string }) {
  const { selectedSession: { session } } = useStudentShellContext();
  return <Room key={[session.householdId, session.studentId, session.deviceId, slug, ladder].join(":")} slug={slug} ladder={ladder} />;
}

function Room({ slug, ladder }: { slug: string; ladder?: string }) {
  const { selectedSession } = useStudentShellContext();
  const { locale, ui } = useUiI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, retry] = useState(0);
  const [profile, setProfile] = useState<RoomProfile | null>();
  const session = useRef(selectedSession);
  useEffect(() => { session.current = selectedSession; }, [selectedSession]);
  useBoardgameBridge(frame, selectedSession, slug, profile ?? undefined);
  useEffect(() => {
    const controller = new AbortController();
    setProfile(undefined);
    roomRequest<RoomProfile>(session.current, "boardgame", controller.signal)
      .then((result) => { if (!controller.signal.aborted) setProfile(result); })
      .catch(() => { if (!controller.signal.aborted) setProfile(null); });
    return () => controller.abort();
  }, [attempt]);

  if (profile === null) return (
    <div role="alert">
      <p>{locale === "en" ? "Couldn’t load your games. Check your connection and student access." : "暂时无法加载桌游，请检查网络及学生授权。"}</p>
      <button type="button" onClick={() => retry(attempt + 1)}>{ui("重试")}</button>
    </div>
  );
  if (!profile) return <p role="status">{locale === "en" ? "Loading games…" : "正在加载桌游…"}</p>;
  const params = new URLSearchParams({ lang: locale });
  if (location.hostname === "sophontex.com") params.set("host", "apex");
  if (ladder) params.set("ladder", ladder);
  return <iframe
    ref={frame}
    name={`room-${profile.namespace}`}
    title={ui(boardgameEntry(slug)!.label)}
    sandbox="allow-scripts allow-same-origin allow-downloads"
    referrerPolicy="no-referrer"
    src={`https://${slug}.sophontex.com/student?${params}`}
    style={{ width: "100%", height: "calc(100dvh - 80px)", minHeight: 480, display: "block", border: 0 }}
  />;
}
