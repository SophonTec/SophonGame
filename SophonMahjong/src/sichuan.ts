import type { Game } from "./game.ts";
import { suit } from "./scoring.ts";
import { sorted, without, shanten } from "./hand.ts";
export function bySuit(hand: number[]) {
  return [0, 1, 2].map((i) => hand.filter((t) => suit(t) === i));
}
export function exchangePick(hand: number[]) {
  const short = bySuit(hand)
    .filter((a) => a.length >= 3)
    .sort((a, b) => a.length - b.length)[0];
  let pick: number[] = [],
    best = Infinity;
  for (let i = 0; i < short.length; i++)
    for (let j = i + 1; j < short.length; j++)
      for (let k = j + 1; k < short.length; k++) {
        const send = [short[i], short[j], short[k]];
        const val = shanten(without(hand, send));
        if (val < best) {
          pick = send;
          best = val;
        }
      }
  return pick;
}
export function missingPick(hand: number[]) {
  return [0, 1, 2].sort(
    (a, b) => bySuit(hand)[a].length - bySuit(hand)[b].length,
  )[0];
}
export function exchange(g: Game, give: number[]) {
  if (
    g.phase !== "exchange" ||
    give.length !== 3 ||
    give.some((t) => suit(t) !== suit(give[0]))
  )
    throw new Error("Invalid exchange");
  const offered = g.seats.map((s, i) =>
    i === 0 ? give : exchangePick(s.hand),
  );
  const next = g.seats.map((s, i) =>
    sorted(
      without(s.hand, offered[i]).concat(offered[(i + 4 - g.direction) % 4]),
    ),
  );
  g.seats.forEach((s, i) => (s.hand = next[i]));
  g.incoming = offered[4 - g.direction];
  g.phase = "missing";
}
export function setMissing(g: Game, choice: number) {
  if (g.phase !== "missing" || ![0, 1, 2].includes(choice))
    throw new Error("Invalid suit");
  g.seats.forEach(
    (s, i) => (s.missing = i === 0 ? choice : missingPick(s.hand)),
  );
  g.phase = "play";
}
