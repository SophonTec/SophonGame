import {
  at,
  rank,
  sideOf,
  type Finish,
  type Entry,
  type Level,
  type Mode,
  type Side,
} from "./game.ts";
export let en = false;
export const t = (zh: string, english: string) => (en ? english : zh);
export function language(value: boolean) {
  en = value;
  document.documentElement.lang = en ? "en" : "zh-CN";
  document.title = t("智子军棋 · AI 对战", "Sophon Army Chess · Junqi");
}
export const piece = (r: number, full = false) =>
  en
    ? (full
        ? [
            "",
            "Engineer",
            "Platoon leader",
            "Company commander",
            "Battalion commander",
            "Regiment commander",
            "Brigadier",
            "Division commander",
            "General",
            "Marshal",
            "Bomb",
            "Mine",
            "Flag",
            "Hidden piece",
            "Face down",
          ]
        : [
            "",
            "Eng",
            "Plt",
            "Coy",
            "Bn",
            "Reg",
            "Bde",
            "Div",
            "Gen",
            "Mar",
            "Bomb",
            "Mine",
            "Flag",
            "Hidden",
            "Flip",
          ])[rank(r)]
    : [
        "",
        "工兵",
        "排长",
        "连长",
        "营长",
        "团长",
        "旅长",
        "师长",
        "军长",
        "司令",
        "炸弹",
        "地雷",
        "军旗",
        "暗子",
        "未翻开",
      ][rank(r)];
export const army = (side: Side) =>
  side === 1 ? t("红方", "Red") : t("蓝方", "Blue");
export const modeName = (m: Mode) =>
  ({
    hidden: t("经典暗棋", "Hidden"),
    open: t("明棋对战", "Open"),
    flip: t("翻翻棋", "Flip"),
  })[m];
export const difficulty = (l: Level) =>
  ({
    easy: t("入门", "Easy"),
    normal: t("标准", "Normal"),
    hard: t("进阶", "Hard"),
  })[l];
export const modeDesc = (m: Mode) =>
  ({
    hidden: t(
      "布阵后隐藏敌方军衔。根据交战结果推断暗子，司令阵亡后该方亮旗。",
      "Enemy ranks stay secret. Infer them from combat. Losing a marshal reveals that side’s flag.",
    ),
    open: t(
      "开战后双方棋子全部亮明，布阵时看不到对手的军衔。",
      "Both armies become visible once you start. Ranks are hidden during deployment.",
    ),
    flip: t(
      "你执红，AI 执蓝。50 枚棋子随机盖放，每回合翻一枚或走一枚己方明子。不能攻击暗子，棋子可走出大本营。",
      "You play red. Each turn flip one of 50 shuffled pieces or move a revealed ally. Face-down pieces block attacks. Units may leave headquarters.",
    ),
  })[m];
export const ending = (reason: Finish) =>
  ({
    flag: t("军旗被夺", "Flag captured"),
    blocked: t("无棋可走", "No legal moves"),
    repeat: t("同一局面出现三次", "Threefold repetition"),
    quiet: t("连续 80 步未翻子或交战", "80 moves without a flip or battle"),
    resign: t("红方认输", "Red resigned"),
  })[reason];
export function describe(e: Entry, mode: Mode) {
  const label = (v: number) =>
    mode === "hidden" && v < 0 ? t("暗子", "Hidden") : piece(v);
  if (e.from === e.to)
    return (
      at(e.to) +
      " · " +
      t("翻出", "Revealed ") +
      army(sideOf(e.piece)) +
      " " +
      piece(e.piece)
    );
  const action = at(e.from) + " → " + at(e.to);
  const result = !e.target
    ? ""
    : !e.result
      ? t("同归于尽", "Both lost")
      : e.result === e.piece
        ? t("胜", "Wins")
        : t("负", "Loses");
  return [
    label(e.piece),
    action,
    e.target ? label(e.target) : "",
    result,
    ...(mode === "hidden"
      ? e.reveal.map((s) => army(s) + t("亮旗", " flag revealed"))
      : []),
  ]
    .filter(Boolean)
    .join(" ");
}
export function instructions(mode: Mode) {
  return [
    [modeName(mode), modeDesc(mode)],
    [
      t("胜负", "Objective"),
      t(
        "你执红先走。夺取对方军旗，或使对方无棋可走即获胜。相同局面第三次出现，或连续 80 步未翻子或交战，判为和棋。",
        "You play red and move first. Capture the enemy flag or leave the opponent with no move. Threefold repetition or 80 moves without a flip or battle ends in a draw.",
      ),
    ],
    ...(mode === "flip"
      ? []
      : [
          [
            t("布阵", "Deployment"),
            t(
              "点击两枚红棋交换位置。军旗只能放在带金边标记的大本营，地雷只能放在最后两排，炸弹不能放在最前排。棋子进入大本营后不能离开。",
              "Select two red pieces to swap. Your flag must be in one of the gold-marked headquarters, mines in the back two rows and bombs off the front row. Pieces cannot leave headquarters.",
            ),
          ],
        ]),
    [
      t("行军", "Movement"),
      t(
        "公路沿线走一步。铁路上可沿直线走任意距离，工兵还可以沿铁路转弯。不可越子。山界只有三条通道。圆形行营可沿斜线进出，营内棋子受到保护，不能被攻击。",
        "Move one road segment or any open distance straight along a railway. Engineers can turn on rails. No jumping. Three crossings link the armies. Round camps have diagonal paths and protect occupants from attack.",
      ),
    ],
    [
      t("交战", "Combat"),
      t(
        "军衔数字越大越强，同级相遇同归于尽。炸弹与任何棋子同归于尽。工兵能排雷，其他军衔触雷阵亡。地雷和军旗不能移动。任意可移动棋子都能夺旗。",
        "Higher numbers win. Equal ranks remove both pieces. Bombs destroy both pieces in any encounter. Engineers clear mines. Other ranks perish on mines. Mines and flags never move. Any movable piece can take a flag.",
      ),
    ],
    [
      t("练习", "Practice"),
      t(
        "提示按当前可见信息计算。悔棋会回到你上一步之前。对局自动保存在当前浏览器。",
        "Hints use visible information. Undo returns to the position before your last turn. This browser saves your game automatically.",
      ),
    ],
  ];
}
