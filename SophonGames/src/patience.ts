import {
  destination,
  range,
  zeros,
  note,
  btn,
  row,
  done,
  lost,
  best,
  shuffle,
  type Game,
  type S,
  type Catalog,
} from "./core.ts";
import { card, suit, rank, suits } from "./deck.ts";
const r = (c: number) => (rank(c) + 1) % 13;
const red = (c: number) => [1, 2].includes(suit(c));
const mix = (n: number) =>
  shuffle(range(n).map((i) => (i % 52) + Math.floor(i / 52) * 54));
function patience(mode: number): Game {
  const spider = mode === 2,
    free = mode === 1,
    n = spider ? 10 : free ? 8 : 7;
  const order = (x: number, y: number) =>
    r(x) === r(y) + 1 && (spider ? suit(x) === suit(y) : red(x) !== red(y));
  const id = (i: number, j: number) => "s" + i + "_" + j;
  function moves(s: S) {
    const a: string[] = [],
      p: number[][] = s.piles;
    const empty = p.slice(0, n).filter((x) => !x.length).length,
      open = p.slice(n).filter((x) => !x.length).length;
    if (
      !free &&
      (spider ? s.stock.length && !empty : s.stock.length || p[n].length)
    )
      a.push("draw");
    p.forEach((v, i) => {
      for (let j = v.length - 1; j >= s.down[i]; j--) {
        const x = v[j],
          k = id(i, j);
        if (j !== v.length - 1 && (i >= n || !order(x, v[j + 1]))) break;
        if (!spider && j === v.length - 1 && r(x) === s.up[suit(x)])
          a.push(k + ".f" + suit(x));
        for (let l = 0; l < p.length; l++) {
          if (i === l) continue;
          const b = p[l],
            last = b.at(-1);
          if (l >= n) {
            if (free && !b.length && j === v.length - 1) a.push(k + ".d" + l);
            continue;
          }
          if (
            last === undefined
              ? !spider && !free && r(x) !== 12
              : spider
                ? r(last) !== r(x) + 1
                : !order(last, x)
          )
            continue;
          if (free && v.length - j > (open + 1) * 2 ** (empty - +!b.length))
            continue;
          a.push(k + ".d" + l);
        }
      }
    });
    if (!free && !spider)
      for (let i = 0; i < 4; i++)
        if (s.up[i]) {
          const c = i * 13 + ((s.up[i] + 11) % 13);
          p.slice(0, n).forEach((b, l) => {
            if (b.length ? order(b.at(-1)!, c) : r(c) === 12)
              a.push("f" + i + ".d" + l);
          });
        }
    return a;
  }
  const label = (i: number, j: number, dest = false) =>
    dest ? "d" + i : id(i, j);
  function apply(s: S, m: string) {
    const p: number[][] = s.piles;
    if (m === "draw") {
      if (spider) {
        for (const b of p) b.push(s.stock.pop());
      } else if (!s.stock.length) {
        s.stock = p[n].reverse();
        p[n] = [];
      } else
        for (let i = 0; i < s.step && s.stock.length; i++)
          p[n].push(s.stock.pop());
    } else {
      const [x, y] = m.split("."),
        [i, j] = x.slice(1).split("_").map(Number),
        d = +y.slice(1);
      const a =
        x[0] === "f" ? [i * 13 + ((s.up[i]-- + 11) % 13)] : p[i].splice(j);
      if (y[0] === "f") s.up[d]++;
      else p[d].push(...a);
    }
    p.forEach((b, i) => {
      if (
        spider &&
        b.length - s.down[i] >= 13 &&
        r(b.at(-1)!) === 0 &&
        range(12).every((j) => order(b[b.length - 2 - j], b[b.length - 1 - j]))
      ) {
        b.splice(-13);
        s.sets++;
      }
      if (b.length && s.down[i] === b.length) s.down[i]--;
    });
    if (spider ? s.sets === 8 : s.up.every((x: number) => x === 13))
      s.over = done;
    else if (!moves(s).length) s.over = lost;
  }
  const rules = [
    [
      "点牌或顺子首张，再点目标列底部。红黑交替递减，空列只收 K。点左上角翻牌，按花色从 A 到 K 收齐四组。进阶每次翻三张。",
      "Select a card or run then the bottom of a column. Descend in alternate colors. Only kings fill gaps. Draw at top left. Build four suited foundations from ace to king. Hard draws three.",
    ],
    [
      "点牌再点空位、目标列末牌或收牌区。红黑交替递减，利用四个空位和空列搬运顺子。按花色从 A 到 K 收齐四组。",
      "Pick a card then a free cell, column end or foundation. Descend in alternate colors. Spare cells and columns limit run transfers. Build by suit from ace to king.",
    ],
    [
      "选牌后点击目标列末牌。递减连接，只有同花连续牌可成组移动。无空列时可发牌。收齐八组同花 K 到 A。难度对应一、二、四花色。",
      "Tap a card and the last card in another column. Build downward. Only suited runs move together. Fill gaps to deal. Complete eight suited runs from king to ace. Difficulty selects one, two or four suits.",
    ],
  ];
  return {
    solo: true,
    title: [
      ["纸牌接龙", "Klondike"],
      ["空当接龙", "FreeCell"],
      ["蜘蛛纸牌", "Spider Solitaire"],
    ][mode],
    rules: rules[mode],
    init(l) {
      const stock = mix(spider ? 104 : 52).map((c) =>
        spider ? (suit(c) % 2 ** l) * 13 + rank(c) : c,
      );
      const piles = range(n).map((i) =>
        stock.splice(0, spider ? 5 + +(i < 4) : free ? 6 + +(i < 4) : i + 1),
      );
      if (!spider) for (let i = 0; i < (free ? 4 : 1); i++) piles.push([]);
      return {
        stock,
        piles,
        down: piles.map((b) => (free ? 0 : Math.max(b.length - 1, 0))),
        up: zeros(4),
        sets: 0,
        step: l === 2 ? 3 : 1,
      };
    },
    moves,
    apply,
    bot(s, ms) {
      return best(ms, (m) => {
        if (m === "draw") return 0;
        const [x, y] = m.split("."),
          [i, j] = x.slice(1).split("_").map(Number),
          d = +y.slice(1);
        if (x[0] === "f") return -5;
        if (y[0] === "f") return 15;
        if (d >= n) return -1;
        const b = s.piles[d],
          v = s.piles[i];
        return (
          (s.down[i] && s.down[i] === j ? 10 : 0) +
          (i >= n ? 4 : 0) +
          (b.length ? (order(b.at(-1), v[j]) ? 4 : 1) : j ? 2 : -5) -
          (j && order(v[j - 1], v[j]) ? 5 : 0)
        );
      });
    },
    render(s) {
      const p: number[][] = s.piles;
      const dest = (i: number, j: number) => label(i, j, true);
      function show(i: number, j: number) {
        const c = p[i][j];
        return card(c, destination(label(i, j), dest(i, j)));
      }
      const space = (i: number) => btn("d" + i, "◇", "card void");
      const top = free
        ? p.slice(n).map((v, i) => (v.length ? show(i + n, 0) : space(i + n)))
        : [
            btn(
              "draw",
              s.stock.length ? "▧ " + s.stock.length : "↻",
              "card pile",
            ),
          ];
      if (!free && !spider)
        top.push(p[n].length ? show(n, p[n].length - 1) : space(n));
      if (!spider)
        for (let i = 0; i < 4; i++)
          top.push(
            s.up[i]
              ? card(i * 13 + ((s.up[i] + 11) % 13), "f" + i)
              : btn("f" + i, suits[i], "card void"),
          );
      else top.push(note(s.sets + " / 8"));
      return (
        '<div class="patience" style="--n:' +
        n +
        '">' +
        row(...top) +
        '<div class="stacks">' +
        p
          .slice(0, n)
          .map(
            (v, i) =>
              "<div>" +
              (v.length
                ? v
                    .map((_, j) => (j < s.down[i] ? "<i></i>" : show(i, j)))
                    .join("")
                : space(i)) +
              "</div>",
          )
          .join("") +
        "</div></div>"
      );
    },
  };
}
export const patienceGames: Catalog = {
  solitaire: patience(0),
  freecell: patience(1),
  spider: patience(2),
};
