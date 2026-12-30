import { type Game, type S, t, done } from "../core.ts";
import { levels } from "./levels.ts";
import { step, parseRoom, hint, type Room } from "./paths.ts";
import { boardArt } from "./illustrations.ts";
export type Position = S & Room & { pushes: number };
export const solved = (s: Room) => s.goals.every((i) => s.board.indexOf(i) > 0);
export const sokoban: Game = {
  solo: true,
  title: ["推箱子", "Sokoban"],
  rules: [
    "帮小熊猫把每个木箱推到红色靶心上。一次只能推一个箱子，不能拉。箱子上的绿色对勾表示已经归位。",
    "Help the red panda push each crate onto a red target. Push one crate at a time. You can’t pull. A green check marks a delivered crate.",
  ],
  init(_, n) {
    return { ...parseRoom(levels[n]), pushes: 0 };
  },
  moves(s) {
    return [1, s.w, -1, -s.w]
      .map((x) => s.board[0] + x)
      .filter((j) => step(s as Position, j))
      .map(String);
  },
  bot(s) {
    return String(hint(s as Position) ?? "");
  },
  apply(s, m) {
    const next = step(s as Position, +m);
    if (!next) throw Error("Blocked tile");
    if (s.board.includes(+m)) s.pushes++;
    s.board = next;
    if (solved(s as Position)) s.over = done;
  },
  render(s) {
    return boardArt(s as Position);
  },
};
export const chapters = () => [
  t("青苔小院", "Mossy Courtyard"),
  t("溪边石径", "Brookside Path"),
  t("枫叶山庄", "Maple Lodge"),
  t("紫藤花园", "Wisteria Garden"),
  t("星光森林", "Starlit Woods"),
];
