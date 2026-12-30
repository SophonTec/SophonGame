import { notFound, redirect } from "next/navigation";
import { BoardgameWorkspace } from "../BoardgameWorkspace";
import { boardgameEntry, nativeBoards } from "../catalog";

export const metadata = { title: "桌游 · Board games · SophonTex", robots: { index: false, follow: false } };

export default async function Page({ params, searchParams }: {
  params: Promise<{ game?: string[] }>;
  searchParams: Promise<{ ladder?: string }>;
}) {
  const { game } = await params;
  const entry = boardgameEntry(game?.[0] ?? "boardgame");
  if (!entry || (game && (game.length !== 1 || entry.id === "boardgame"))) notFound();
  if (nativeBoards.includes(entry.id)) redirect(entry.href);
  const ladder = entry.id === "boardgame" ? boardgameEntry((await searchParams).ladder)?.id : undefined;
  return <BoardgameWorkspace slug={entry.id} ladder={ladder} />;
}
