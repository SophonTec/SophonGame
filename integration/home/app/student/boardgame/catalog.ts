import { boardgameCatalog } from "../student-module-navigation";

export const nativeBoards = ["go", "chess", "xiangqi"];

export function boardgameEntry(id: unknown) {
  return boardgameCatalog.find((item) => item.id === id);
}
