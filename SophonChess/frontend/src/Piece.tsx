import { locale } from "./i18n";
/** Original geometric pieces. No third-party image assets. */
const shapes: Record<string, React.ReactNode> = {
  p: (
    <>
      <circle cx="32" cy="19" r="7" />
      <path d="M27 27h10l2 15H25z" />
    </>
  ),
  r: (
    <>
      <path d="M20 12h6v7h4v-7h4v7h4v-7h6v14l-5 5v12H25V31l-5-5z" />
      <path d="M24 27h16" />
    </>
  ),
  n: (
    <>
      <path d="m20 41 4-12-8 1 3-10 12-8 4-5 3 8c10 7 10 17 9 29H22z" />
      <path d="m29 20 3-1M27 31l9-6" />
    </>
  ),
  b: (
    <>
      <path d="M32 9c-5 6-12 11-10 18l6 7-4 10h16l-4-10 6-7c2-7-5-12-10-18Z" />
      <path d="m35 17-6 9" />
    </>
  ),
  q: (
    <>
      <path d="m18 20 8 8 6-15 6 15 8-8-6 23H24z" />
      <circle cx="17" cy="17" r="3" />
      <circle cx="32" cy="10" r="3" />
      <circle cx="47" cy="17" r="3" />
    </>
  ),
  k: (
    <>
      <path d="M32 6v13m-6-7h12" />
      <path d="M32 23c-13-13-20 1-13 9l7 11h12l7-11c7-8 0-22-13-9Z" />
    </>
  ),
};
export const pieceName = (p: string) =>
  locale === "en"
    ? `${p === p.toUpperCase() ? "White" : "Black"} ${{ p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" }[p.toLowerCase()] || "piece"}`
    : (p === p.toUpperCase() ? "白" : "黑") +
      ({ p: "兵", r: "车", n: "马", b: "象", q: "后", k: "王" }[
        p.toLowerCase()
      ] || "棋子");
export default function Piece({ piece }: { piece: string }) {
  const white = piece === piece.toUpperCase();
  return (
    <svg
      className={"piece " + (white ? "white-piece" : "black-piece")}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <g
        fill={white ? "#fffaf0" : "#263d37"}
        stroke={white ? "#33473e" : "#e9e7da"}
        strokeWidth="1.9"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {shapes[piece.toLowerCase()]}
        <path d="M24 43h16l4 7H20zM19 50h26v5H19z" />
      </g>
    </svg>
  );
}
