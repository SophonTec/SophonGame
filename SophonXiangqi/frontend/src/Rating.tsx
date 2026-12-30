import { useState, useEffect, useRef } from "react";
import type { Game } from "./api";
import { ladder, fresh, type Match, type Result } from "./ladder";
import "./rating.css";

const league = ladder("xiangqi", () => document.documentElement.lang === "en");
const local = new Map<string, Match>();
function load(id: string) {
  const key = "rank:" + id;
  try {
    const match = JSON.parse(localStorage.getItem(key) || "null");
    if (typeof match?.nonce === "string") return match as Match;
  } catch {}
  return local.get(key) ?? fresh();
}
function save(id: string, m: Match) {
  local.set("rank:" + id, m);
  try {
    localStorage.setItem("rank:" + id, JSON.stringify(m));
  } catch {}
}
export function assist(id: string) {
  const m = load(id);
  m.assisted = true;
  save(id, m);
  league.paint(m);
}
export function Rating({
  game,
  english,
}: {
  game?: Game | null;
  english: boolean;
}) {
  const [label, setLabel] = useState("Elo …");
  const active = useRef("");
  useEffect(() => {
    void league.refresh();
  }, []);
  useEffect(() => {
    const id = game?.id;
    const show = () => {
      const match = id ? load(id) : undefined;
      if (id && match && active.current === id) {
        league.track(match);
        save(id, match);
      }
      setLabel(league.text(match));
    };
    league.subscribe(show);
    if (game && id) {
      const m = load(id);
      const result = score(game);
      if (handicap(game)) m.assisted = true;
      if (result === undefined) active.current = id;
      else if (active.current === id) {
        active.current = "";
        league.finish(m, result, game.difficulty ?? "practice");
      }
      save(id, m);
    }
    show();
    return () => league.subscribe(() => {});
  }, [game, english]);
  return (
    <div className="practice-rating">
      <a href={league.link()} title={league.notice()}>
        {label}
      </a>
      <small>
        {english
          ? "Hints, undo and handicap games are unrated."
          : "提示、悔棋或让棋对局不计分。"}
      </small>
    </div>
  );
}

function handicap(g: Game) {
  return !!g.handicap && g.handicap !== "none";
}
function score(g: Game): Result | undefined {
  if (!g.finished || !g.outcome) return;
  const value = g.outcome.result;
  if (value === "1/2-1/2") return 0.5;
  if (value === "1-0" || value === "0-1")
    return (value === "1-0") === (g.human_color === "w") ? 1 : 0;
}
