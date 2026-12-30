import { t } from "./i18n";
const names: Record<string, string> = {
  none: "正常开局",
  pawn: "AI 让一兵",
  knight: "AI 让一马",
  rook: "AI 让一车",
  queen: "AI 让一后",
};
export const handicaps = Object.keys(names);
export const handicapLabel = (value = "none") => t(names[value] ?? names.none);
export function previewSquares(
  squares: (string | null)[],
  human: string,
  handicap: string,
) {
  const board = [...squares];
  const files: Record<string, number[]> = {
    none: [],
    pawn: [5],
    knight: [1],
    rook: [0],
    queen: [3],
  };
  const rank =
    handicap === "pawn" ? (human === "w" ? 1 : 6) : human === "w" ? 0 : 7;
  for (const file of files[handicap] ?? []) board[rank * 8 + file] = null;
  return board;
}
