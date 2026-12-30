const red = "#b53028",
  blue = "#133451",
  green = "#00694d";
const digit = "一二三四五六七八九";
const pos = [
  [],
  [[30, 41]],
  [
    [30, 24],
    [30, 57],
  ],
  [
    [15, 19],
    [30, 41],
    [45, 63],
  ],
  [
    [16, 25],
    [44, 25],
    [16, 56],
    [44, 56],
  ],
  [
    [15, 19],
    [45, 19],
    [30, 41],
    [15, 63],
    [45, 63],
  ],
  [
    [16, 17],
    [44, 17],
    [16, 41],
    [44, 41],
    [16, 65],
    [44, 65],
  ],
  [
    [14, 16],
    [30, 25],
    [46, 34],
    [17, 47],
    [43, 47],
    [17, 67],
    [43, 67],
  ],
  [15, 32, 50, 67].flatMap((y) => [
    [17, y],
    [43, y],
  ]),
  [18, 41, 64].flatMap((y) => [
    [12, y],
    [30, y],
    [48, y],
  ]),
];
function pip(x: number, y: number, r: number, c: string) {
  return `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${c}"/><circle r="${r * 0.68}" fill="none" stroke="#fff8db" stroke-width="${r * 0.1}"/><circle r="${r * 0.37}" fill="#fff3d4"/><circle r="${r * 0.19}" fill="${c}"/></g>`;
}
function stick(x: number, y: number, c: string, h = 18) {
  return `<g transform="translate(${x} ${y}) scale(1 ${h / 20})" fill="${c}"><rect x="-3.7" y="-10" width="7.4" height="20" rx="3"/><path d="M-5-8H5M-5 0H5M-5 8H5" stroke="${c}" stroke-width="3"/><path d="M-1-6v4m0 4v4" stroke="#fff4cb" opacity=".7" stroke-width="1.4"/></g>`;
}
const bird = `<path d="M14 73L32 40Q46 36 50 19C56 54 33 59 14 73" fill="${green}"/><path d="M19 30Q7 17 19 14Q33 9 32 29Q42 48 12 65L23 45Q27 39 19 30" fill="${blue}"/><path d="M13 20l-10 5 12 1M14 15Q16 6 27 8L32 15" fill="${red}"/><circle cx="21" cy="20" r="2" fill="white"/><path d="M23 36Q43 40 51 16Q50 48 25 51Z" fill="${green}" stroke="#fff4cd" stroke-width="2"/><path stroke="${red}" stroke-width="3" d="M34 55l4 9h9M32 16l6 4"/>`;
function face(t: number) {
  const n = (t % 9) + 1;
  const text = (s: string, y: number, size: number, c: string) =>
    `<text x="30" y="${y}" font-size="${size}" fill="${c}" text-anchor="middle">${s}</text>`;
  if (t < 9) return text(digit[t], 36, 36, blue) + text("萬", 73, 40, red);
  if (t === 9) return pip(30, 41, 24, green) + pip(30, 41, 13, red);
  if (t === 18) return bird;
  if (t < 27) {
    if (t === 25)
      return [0, 1]
        .map((row) =>
          [0, 1, 2, 3]
            .map(
              (i) =>
                `<g transform="translate(${11 + i * 12} ${25 + row * 31}) rotate(${(row ? 1 : -1) * (i % 2 ? 18 : -18)})">${stick(0, 0, i === 0 || i === 3 ? green : blue, 27)}</g>`,
            )
            .join(""),
        )
        .join("");
    const points =
      t >= 18 && n === 3
        ? [
            [30, 23],
            [16, 57],
            [44, 57],
          ]
        : t >= 18 && n === 7
          ? [[30, 14], ...pos[9].slice(3)]
          : pos[n];
    return points
      .map(([x, y], i) => {
        const c =
          t >= 18
            ? (n === 7 && i === 0) ||
              (n === 5 && i === 2) ||
              (n === 9 && i % 3 === 1)
              ? red
              : (n === 6 && i < 2) || (n === 9 && i % 3 === 0)
                ? blue
                : green
            : n === 2
              ? blue
              : n === 3
                ? [green, red, blue][i]
                : n === 4
                  ? i === 0 || i === 3
                    ? blue
                    : green
                  : n === 5
                    ? i === 2
                      ? red
                      : i === 0 || i === 4
                        ? green
                        : blue
                    : n === 6
                      ? i < 2
                        ? green
                        : red
                      : n === 7
                        ? i < 3
                          ? green
                          : red
                        : n === 9
                          ? [green, red, blue][Math.floor(i / 3)]
                          : blue;
        return t < 18
          ? pip(x, y, [0, 0, 13, 10.8, 11.8, 10.6, 10.8, 8.5, 7.9, 8.2][n], c)
          : stick(x, y, c, n <= 4 ? 25 : n === 7 && i === 0 ? 14 : 18);
      })
      .join("");
  }
  if (t === 33)
    return '<rect x="11" y="13" width="38" height="56" rx="2" stroke="#173f73" fill="none" stroke-width="5"/><rect x="16" y="18" width="28" height="46" fill="none" stroke="#173f73"/>';
  return text(
    "東南西北中發"[t - 27],
    58,
    48,
    t === 31 ? red : t === 32 ? green : blue,
  );
}
export function art() {
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Array.from({ length: 34 }, (_, i) => `<symbol id="t${i}" viewBox="0 0 60 82">${face(i)}</symbol>`).join("")}</defs></svg>`;
}
export function tile(t: number, cls = "") {
  const code =
    t < 27 ? String((t % 9) + 1) : ["E", "S", "W", "N", "R", "G", "W"][t - 27];
  return `<span class="tile ${cls} ${t < 0 ? "back" : ""}" aria-hidden="true">${t < 0 ? "" : `<svg viewBox="0 0 60 82"><use href="#t${t}"/></svg><i>${code}</i>`}</span>`;
}
export function portrait(i: number) {
  const dark = "#263335";
  const animal = [
    "",
    `<path d="M19 48Q4 6 18 11L42 26Q50 22 58 26L83 10Q96 5 81 49L91 67Q72 89 50 91Q24 89 9 67Z" fill="#df713e"/>
 <path d="M21 40L17 19L35 32M80 40L84 19L66 32" fill="#743635"/>
 <path d="M5 58Q18 42 50 71Q78 42 95 58L71 87Q52 104 19 85Z" fill="#fff2d5"/>
 <path d="M33 32l9 6M67 32l-9 6" stroke="#fff4dc" stroke-width="4" stroke-linecap="round"/>`,
    `<g fill="${dark}"><circle cx="21" cy="29" r="17"/><circle cx="79" cy="29" r="17"/></g><ellipse cx="50" cy="57" rx="42" ry="39" fill="#fff6e2"/>
 <g fill="${dark}"><ellipse cx="31" cy="52" rx="12" ry="16" transform="rotate(26 31 52)"/><ellipse cx="69" cy="52" rx="12" ry="16" transform="rotate(-26 69 52)"/></g>
 <path d="M52 74L84 57Q78 76 52 74M68 67Q74 42 88 41Q84 60 68 67" fill="#659968"/>`,
    `<path d="M28 47Q4 -3 23 -1Q40 -4 45 39L56 40Q64 -1 80 2Q93 7 72 49" fill="#f6ebdf"/><path d="M34 43Q13 1 24 8Q31 11 40 41M61 39Q73 2 77 10Q81 15 67 43" fill="#ce8c7c"/><ellipse cx="50" cy="64" rx="39" ry="33" fill="#fff2df"/>`,
  ][i];
  return `<svg aria-hidden="true" viewBox="0 0 100 100" class="portrait" style="background:${["", "#eeb875", "#a6bfa2", "#ad9baf"][i]}"><path d="M0 89L50 62L100 89V110H0Z" fill="${dark}"/>${animal}
 <g fill="${dark}"><ellipse cx="33" cy="51" rx="4" ry="5"/><ellipse cx="67" cy="51" rx="4" ry="5"/><path d="M43 64Q50 61 57 64Q50 75 43 64"/></g>
 <g fill="#fff"><circle cx="34" cy="49" r="2"/><circle cx="68" cy="49" r="2"/></g>
 <path d="M50 69Q47 77 40 73M50 69Q54 77 60 73" fill="none" stroke="${dark}" stroke-width="2"/>
 <g fill="#ec8b73" opacity=".65"><ellipse cx="23" cy="64" rx="6" ry="3"/><ellipse cx="77" cy="64" rx="6" ry="3"/></g></svg>`;
}
const paths = {
  sound: "M3 9v6h4l5 4V5L7 9H3m13-1q4 4 0 8m3-11q7 7 0 14",
  mute: "M3 9v6h4l5 4V5L7 9H3m13 1 6 6m0-6-6 6",
  rules: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2",
  hint: "M8 16c0-3-3-3-3-7a7 7 0 1 1 14 0c0 4-3 4-3 7Zm1 4h6m-4 2h2",
  undo: "M4 10h10a6 6 0 0 1 0 12M9 4l-6 6 6 6",
  plus: "M12 5v14M5 12h14",
  close: "M5 5l14 14M5 19 19 5",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  down: "M6 9l6 6 6-6",
  gear: "M3 6h5m4 0h9M3 18h10m4 0h4M8 3v6h4V3ZM13 15v6h4v-6Z",
  speed: "M3 5l8 7-8 7m10-14 8 7-8 7",
};
export function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" class="icon"><path d="${paths[name]}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
