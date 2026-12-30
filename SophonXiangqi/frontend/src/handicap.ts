import { t } from "./i18n";
const names: Record<string, string> = {
  none: "正常开局",
  horse: "AI 让一马",
  two_horses: "AI 让双马",
  rook: "AI 让一车",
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
    horse: [1],
    two_horses: [1, 7],
    rook: [0],
  };
  for (const file of files[handicap] ?? [])
    board[(human === "w" ? 0 : 9) * 9 + file] = null;
  return board;
}
