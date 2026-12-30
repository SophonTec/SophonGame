import { btn, range, shuffle, t } from "./core.ts";
export const suit = (c: number) => Math.floor((c % 54) / 13);
export const rank = (c: number) =>
  c % 54 >= 52 ? (c % 54) - 39 : (c % 54) % 13;
export const faces = "23456789TJQKA";
export const suits = "♣♦♥♠";
export const face = (r: number) => (r === 8 ? "10" : faces[r]);
export const deck = (n = 52) => shuffle(range(n));
export function card(c: number, id: string | number = "none", extra = "") {
  const r = rank(c),
    s = suit(c);
  const red = s === 1 || s === 2 || r === 14;
  const name =
    r > 12
      ? r === 14
        ? t("大王", "Joker+")
        : t("小王", "Joker")
      : face(r) + suits[s];
  return btn(
    id,
    r > 12
      ? "<b>★</b><small>" + name + "</small>"
      : "<b>" + face(r) + "</b>" + suits[s],
    "card " + (red ? "red " : "") + extra,
    name,
  );
}
export const hand = (
  a: number[],
  key: (c: number, i: number) => string | number = () => "none",
  style: (c: number) => string = () => "",
) =>
  '<div class="hand">' +
  a.map((c, i) => card(c, key(c, i), style(c))).join("") +
  "</div>";
export const remove = (a: number[], take: number[]) =>
  a.filter((c) => !take.includes(c));
