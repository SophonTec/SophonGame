import { t, useLocale } from "./i18n";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import type { Color } from "./api";
export const axis = "ABCDEFGHJKLMNOPQRST";
export const coord = (point: number, size: number) =>
  `${axis[point % size]}${size - Math.floor(point / size)}`;
type Props = {
  board: string[];
  color: Color;
  last?: string;
  disabled?: boolean;
  coordinates: boolean;
  onPlay: (move: string) => void;
  highlights?: string[];
  recommendations?: string[];
};
export const Board = memo(function Board({
  board,
  color,
  last,
  disabled,
  coordinates,
  onPlay,
  highlights = [],
  recommendations = [],
}: Props) {
  useLocale(); // Refresh accessible labels even when the board is memoized.
  const size = board.length;
  const [focus, setFocus] = useState(Math.floor((size * size) / 2));
  const [ghosts, setGhosts] = useState<{ point: number; color: string }[]>([]);
  useEffect(
    () => setFocus((value) => Math.min(value, size * size - 1)),
    [size],
  );
  const previous = useRef(board);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const removed =
      board.length === previous.current.length
        ? previous.current.flatMap((row, y) =>
            [...row].flatMap((stone, x) =>
              stone !== "." && board[y][x] === "."
                ? [{ point: y * size + x, color: stone }]
                : [],
            ),
          )
        : [];
    previous.current = board;
    setGhosts(removed);
    const timer = setTimeout(() => setGhosts([]), 400);
    return () => clearTimeout(timer);
  }, [board, size]);
  function keyboard(event: KeyboardEvent, point: number) {
    const shifts: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -size,
      ArrowDown: size,
    };
    if (!(event.key in shifts)) return;
    event.preventDefault();
    const next = Math.max(
      0,
      Math.min(size * size - 1, point + shifts[event.key]),
    );
    setFocus(next);
    buttons.current[next]?.focus();
  }
  const placement = (point: number): CSSProperties => ({
    left: `${((point % size) * 100) / (size - 1)}%`,
    top: `${(Math.floor(point / size) * 100) / (size - 1)}%`,
  });
  const stars = size === 9 ? [2, 6] : size === 13 ? [3, 9] : [3, 9, 15];
  return (
    <div className="board" style={{ "--size": size } as CSSProperties}>
      <div
        className="board-grid"
        role="group"
        aria-label={t("{0} 路棋盘，方向键移动，回车落子", size)}
      >
        {Array.from({ length: size }, (_, i) => (
          <div key={i} aria-hidden="true">
            <i
              className="line horizontal"
              style={{ top: `${(i * 100) / (size - 1)}%` }}
            />
            <i
              className="line vertical"
              style={{ left: `${(i * 100) / (size - 1)}%` }}
            />
            {coordinates && (
              <>
                <span
                  className="coordinate x"
                  style={{ left: `${(i * 100) / (size - 1)}%` }}
                >
                  {axis[i]}
                </span>
                <span
                  className="coordinate y"
                  style={{ top: `${(i * 100) / (size - 1)}%` }}
                >
                  {size - i}
                </span>
              </>
            )}
          </div>
        ))}
        {[
          ...new Set([
            ...stars.flatMap((y) => stars.map((x) => y * size + x)),
            Math.floor((size * size) / 2),
          ]),
        ].map((point) => (
          <i
            key={point}
            className="star"
            style={placement(point)}
            aria-hidden="true"
          />
        ))}
        {board.flatMap((row, y) =>
          [...row].map((stone, x) => {
            const point = y * size + x,
              move = coord(point, size),
              suggestion = recommendations.indexOf(move);
            return (
              <button
                key={point}
                type="button"
                ref={(element) => {
                  buttons.current[point] = element;
                }}
                className={`intersection ${stone === "." ? `empty preview-${color}` : ""} ${highlights.includes(move) ? "highlight" : ""}`}
                style={placement(point)}
                tabIndex={point === focus ? 0 : -1}
                aria-disabled={disabled || stone !== "."}
                aria-label={`${move} ${stone === "." ? t("空位") : stone === "B" ? t("黑子") : t("白子")}${move === last ? t("，最后一手") : ""}`}
                data-point={move}
                onFocus={() => setFocus(point)}
                onKeyDown={(e) => keyboard(e, point)}
                onClick={() => {
                  if (!disabled && stone === ".") onPlay(move);
                }}
              >
                {stone !== "." && (
                  <span
                    className={`stone ${stone === "B" ? "black" : "white"}`}
                  >
                    {last === move && <i className="last-mark" />}
                  </span>
                )}
                {suggestion >= 0 && stone === "." && (
                  <span className="recommendation">{suggestion + 1}</span>
                )}
              </button>
            );
          }),
        )}
        {ghosts.map(({ point, color: stoneColor }) => (
          <span
            key={point}
            aria-hidden="true"
            className="captured"
            style={placement(point)}
          >
            <i className={`stone ${stoneColor === "B" ? "black" : "white"}`} />
          </span>
        ))}
      </div>
    </div>
  );
});
