import { t } from "./i18n";
export const handicaps = [0, 2, 4, 6, 9];
export const handicapLabel = (count = 0) => count ? t("AI 让 {0} 子", count) : t("正常开局");
export const komiLabel = (komi: number) => komi > 0 ? t("白方受贴 {0} 目", komi) : komi < 0 ? t("黑方受贴 {0} 目", -komi) : t("不贴目");
export const openingLabel = (game: { handicap?: number; komi: number }) => `${handicapLabel(game.handicap)} · ${komiLabel(game.komi)}`;
export function previewBoard(size: number, count: number): string[] {
  const low = size === 9 ? 2 : 3, high = size - 1 - low, mid = Math.floor(size / 2);
  const points = [[high, low], [low, high], [high, high], [low, low], [low, mid], [high, mid], [mid, low], [mid, high], [mid, mid]];
  const board = Array.from({ length: size }, () => Array<string>(size).fill("."));
  for (const [x, y] of points.slice(0, count)) board[y][x] = "B";
  return board.map(row => row.join(""));
}
