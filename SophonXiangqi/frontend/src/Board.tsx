import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
import type { Game } from "./api";
import Piece, { pieceName } from "./Piece";
export const squareAt = (i: number) =>
  "abcdefghi"[i % 9] + (9 - Math.floor(i / 9));
function BoardLines() {
  return (
    <svg className="board-lines" viewBox="0 0 900 1000" aria-hidden="true">
      <g stroke="#8c7149" strokeWidth="1.6" fill="none">
        {Array.from({ length: 10 }, (_, r) => (
          <path key={"r" + r} d={`M50 ${50 + r * 100}H850`} />
        ))}
        {Array.from({ length: 9 }, (_, c) => (
          <path
            key={"c" + c}
            d={
              c === 0 || c === 8
                ? `M${50 + c * 100} 50V950`
                : `M${50 + c * 100} 50V450M${50 + c * 100} 550V950`
            }
          />
        ))}
        <path d="m350 50 200 200m0-200-200 200m0 500 200 200m0-200-200 200" />
        {[
          [1, 2],
          [7, 2],
          [1, 7],
          [7, 7],
          ...[0, 2, 4, 6, 8].flatMap((c) => [
            [c, 3],
            [c, 6],
          ]),
        ].map(([c, r], i) => (
          <g key={i} transform={`translate(${50 + c * 100},${50 + r * 100})`}>
            {c > 0 && <path d="M-10-22v12h-12M-10 22V10h-12" />}
            {c < 8 && <path d="M10-22v12h12M10 22V10h12" />}
          </g>
        ))}
      </g>
      <g
        fill="#8b6a43"
        fontFamily="Noto Serif CJK SC, Songti SC, serif"
        fontSize="38"
        textAnchor="middle"
      >
        <text x="260" y="513" letterSpacing="14">
          {t("楚河")}
        </text>
        <text x="645" y="513" letterSpacing="14">
          {t("汉界")}
        </text>
      </g>
    </svg>
  );
}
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
  const [selected, setSelected] = useState<string | null>(null),
    [focus, setFocus] = useState(85);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => setSelected(null), [game.id, game.revision]);
  const destinations = game.legal_moves.filter((m) =>
    m.startsWith(selected || "!"),
  );
  return (
    <div className="board-wrap">
      <div
        className="xiangqi-board"
        role="group"
        aria-label={t("中国象棋棋盘")}
      >
        <BoardLines />
        {Array.from({ length: 90 }, (_, visual) => {
          const i = flipped ? 89 - visual : visual,
            sq = squareAt(i),
            piece = game.squares[i],
            destination = destinations.some((m) => m.slice(2) === sq);
          return (
            <button
              key={sq}
              type="button"
              ref={(el) => {
                refs.current[visual] = el;
              }}
              tabIndex={focus === visual ? 0 : -1}
              data-square={sq}
              data-piece={piece || ""}
              aria-label={`${sq}${piece ? " " + pieceName(piece) : " " + t("空位")}${destination ? " " + t("可走") : ""}`}
              aria-pressed={selected === sq}
              className={[
                "square",
                selected === sq ? "selected" : "",
                destination ? "legal" : "",
                game.last_move?.slice(0, 2) === sq ||
                game.last_move?.slice(2) === sq
                  ? "last"
                  : "",
                game.check_square === sq ? "checked" : "",
                candidate?.slice(2) === sq ? "suggested" : "",
              ].join(" ")}
              onFocus={() => setFocus(visual)}
              onKeyDown={(e) => {
                const shift = {
                  ArrowRight: 1,
                  ArrowLeft: -1,
                  ArrowUp: -9,
                  ArrowDown: 9,
                }[e.key];
                if (shift !== undefined) {
                  e.preventDefault();
                  const next = Math.max(0, Math.min(89, visual + shift));
                  setFocus(next);
                  refs.current[next]?.focus();
                }
                if (e.key === "Escape") setSelected(null);
              }}
              onClick={() => {
                if (disabled || game.finished) return;
                const choice = destinations.find((m) => m.slice(2) === sq);
                if (choice) {
                  setSelected(null);
                  onMove(choice);
                } else
                  setSelected(
                    game.legal_moves.some((m) => m.startsWith(sq)) ? sq : null,
                  );
              }}
            >
              {visual % 9 === 0 && <span className="rank">{sq[1]}</span>}
              {visual >= 81 && <span className="file">{sq[0]}</span>}
              {piece && <Piece piece={piece} />}
              {destination && (
                <span className={piece ? "capture-ring" : "move-dot"} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
