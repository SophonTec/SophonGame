import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
import type { Game } from "./api";
import Piece, { pieceName } from "./Piece";
const files = "abcdefgh";
export const squareAt = (i: number) => files[i % 8] + (8 - Math.floor(i / 8));
export default function Board({
  game,
  flipped,
  disabled,
  onMove,
  candidate,
}: {
  game: Game;
  flipped: boolean;
  disabled: boolean;
  onMove: (move: string) => void;
  candidate?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<string[]>([]);
  const [focus, setFocus] = useState(52);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    setSelected(null);
    setPromotion([]);
  }, [game.id, game.revision]);
  const destinations = game.legal_moves.filter((m) =>
    m.startsWith(selected || "!"),
  );
  const order = Array.from({ length: 64 }, (_, i) => (flipped ? 63 - i : i));
  function select(i: number) {
    if (disabled || game.finished) return;
    const sq = squareAt(i),
      choices = destinations.filter((m) => m.slice(2, 4) === sq);
    if (choices.length > 1) {
      setPromotion(choices);
      return;
    }
    if (choices.length === 1) {
      setSelected(null);
      onMove(choices[0]);
      return;
    }
    setSelected(game.legal_moves.some((m) => m.startsWith(sq)) ? sq : null);
  }
  return (
    <div className="board-wrap">
      <div className="chess-board" role="group" aria-label={t("国际象棋棋盘")}>
        {order.map((i, visual) => {
          const sq = squareAt(i),
            piece = game.squares[i],
            destination = destinations.some((m) => m.slice(2, 4) === sq);
          return (
            <button
              type="button"
              key={sq}
              ref={(el) => {
                refs.current[visual] = el;
              }}
              tabIndex={focus === visual ? 0 : -1}
              aria-label={`${sq}${piece ? " " + pieceName(piece) : " " + t("空格")}${destination ? " " + t("可走") : ""}`}
              aria-pressed={selected === sq}
              data-square={sq}
              data-piece={piece || ""}
              className={[
                "square",
                ((i % 8) + Math.floor(i / 8)) % 2 ? "dark" : "light",
                selected === sq ? "selected" : "",
                destination ? "legal" : "",
                game.last_move?.slice(0, 2) === sq ||
                game.last_move?.slice(2, 4) === sq
                  ? "last"
                  : "",
                game.check_square === sq ? "checked" : "",
                candidate?.slice(2, 4) === sq ? "suggested" : "",
              ].join(" ")}
              onFocus={() => setFocus(visual)}
              onClick={() => select(i)}
              onKeyDown={(e) => {
                const shift = {
                  ArrowRight: 1,
                  ArrowLeft: -1,
                  ArrowUp: -8,
                  ArrowDown: 8,
                }[e.key];
                if (shift !== undefined) {
                  e.preventDefault();
                  const next = Math.max(0, Math.min(63, visual + shift));
                  setFocus(next);
                  refs.current[next]?.focus();
                }
                if (e.key === "Escape") setSelected(null);
              }}
            >
              {visual % 8 === 0 && <span className="rank">{sq[1]}</span>}
              {visual >= 56 && <span className="file">{sq[0]}</span>}
              {piece && <Piece piece={piece} />}
              {destination && (
                <span className={piece ? "capture-ring" : "move-dot"} />
              )}
            </button>
          );
        })}
      </div>
      {promotion.length > 0 && (
        <div
          className="promotion"
          role="dialog"
          aria-modal="true"
          aria-label={t("选择升变棋子")}
        >
          <p>{t("兵到达底线了，选择升变棋子")}</p>
          <div className="promotion-choices">
            {promotion.map((move) => (
              <button
                key={move}
                onClick={() => {
                  setPromotion([]);
                  onMove(move);
                }}
              >
                <Piece
                  piece={game.turn === "w" ? move[4].toUpperCase() : move[4]}
                />
                <span>{pieceName(move[4]).replace(/^(?:White |Black |白|黑)/, "")}</span>
              </button>
            ))}
          </div>
          <button className="text-button" onClick={() => setPromotion([])}>
            {t("取消")}
          </button>
        </div>
      )}
    </div>
  );
}
