import { locale } from "./i18n";
const names: Record<string, string> = {
  K: "帅",
  A: "仕",
  B: "相",
  N: "马",
  R: "车",
  C: "炮",
  P: "兵",
  k: "将",
  a: "士",
  b: "象",
  n: "马",
  r: "车",
  c: "炮",
  p: "卒",
};
export const pieceName = (piece: string) =>
  locale === "en"
    ? `${piece === piece.toUpperCase() ? "Red" : "Black"} ${{ k: "general", a: "advisor", b: "elephant", n: "horse", r: "rook", c: "cannon", p: "pawn" }[piece.toLowerCase()] || "piece"}`
    : (piece === piece.toUpperCase() ? "红" : "黑") + (names[piece] || "棋子");
export function notationLabel(source: string): string {
  if (locale !== "en") return source;
  const match =
    /^([红黑])([帅将仕士相象马车炮兵卒]) ([a-i][0-9]→[a-i][0-9])$/.exec(source);
  if (!match) return source;
  const symbols: Record<string, string> = {
    帅: "k",
    将: "k",
    仕: "a",
    士: "a",
    相: "b",
    象: "b",
    马: "n",
    车: "r",
    炮: "c",
    兵: "p",
    卒: "p",
  };
  const piece = symbols[match[2]];
  return `${pieceName(match[1] === "红" ? piece.toUpperCase() : piece)} ${match[3]}`;
}
export default function Piece({ piece }: { piece: string }) {
  const red = piece === piece.toUpperCase(),
    color = red ? "#a24230" : "#33443c";
  return (
    <svg
      className={"piece " + (red ? "red-piece" : "black-piece")}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="32"
        r="28"
        fill="#f8edd5"
        stroke="#b79866"
        strokeWidth="1.5"
      />
      <circle
        cx="32"
        cy="32"
        r="24"
        fill="none"
        stroke={color}
        strokeWidth="1"
        opacity=".7"
      />
      <text
        x="32"
        y="33"
        dominantBaseline="central"
        textAnchor="middle"
        fill={color}
        fontFamily="Noto Serif CJK SC, Songti SC, serif"
        fontSize="33"
        fontWeight="600"
      >
        {names[piece]}
      </text>
    </svg>
  );
}
