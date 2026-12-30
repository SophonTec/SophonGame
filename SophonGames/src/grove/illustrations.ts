import { range, t } from "../core.ts";
import type { Room } from "./paths.ts";

// Original vector tiles. The art grid is 100 units per square, with the
// fronts of the raised blocks extending down to the tile baseline.
const ramp = (id: string, a: string, b: string) =>
  `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const shape = (id: string, parts: string) => `<g id="${id}">${parts}</g>`;
const use = (id: string, x = 0, y = 0, s = 1, r = 0) =>
  `<use href="#${id}" transform="translate(${x} ${y}) rotate(${r}) scale(${s})"/>`;
const circle = (x: number, y: number, r: number, c: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  c: string,
) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
function crate(gold: boolean) {
  const line = gold ? "#725523" : "#813f1b",
    panel = gold ? "#3eab82" : "#b55c23",
    trim = gold ? "#fff6ae" : "#ffdc89";
  return shape(
    gold ? "stored" : "crate",
    `<ellipse cx="52" cy="89" rx="45" ry="10" fill="#653019" opacity=".26"/>
 ${rect(6, 9, 89, 84, 9, line)}${rect(9, 7, 83, 82, 7, gold ? "#177266" : "#b66731")}
 ${rect(5, -1, 89, 85, 8, line)}${rect(8, 2, 83, 79, 6, "url(#timber)")}
 ${rect(16, 10, 67, 64, 3, line)}${rect(19, 13, 61, 58, 1, panel)}
 <path d="M21 16H79V20H21zM21 34H79V37H21zM21 52H79V55H21z" fill="${line}" opacity=".7"/>
 <path d="M23 22q13 -4 31 1t21 1M24 48q14 -6 25 -2t26 -1M22 63q10 -6 30 -2t23 0" fill="none" stroke="${trim}" opacity=".5" stroke-width="2"/>
 ${
   gold
     ? `<circle cx="49" cy="42" r="26" fill="#096250"/><circle cx="49" cy="40" r="24" fill="#109267" stroke="#acffa9" stroke-width="3"/><path d="M36 41l9 9 18-20" fill="none" stroke="#fffce2" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`
     : [1, -1]
         .map(
           (sign) => `<g transform="translate(49 42) rotate(${sign * 43})">
 ${rect(-8, -45, 17, 90, 2, line)}${rect(-6, -44, 12, 86, 2, "url(#timber)")}
 <path d="M-4-42V39M0-22Q3-10 1 2" stroke="#ffdc82" stroke-width="2" fill="none"/></g>`,
         )
         .join("")
 }
 <path d="M11 11Q11 5 16 5H85M11 16V69" fill="none" stroke="${trim}" stroke-width="3" stroke-linecap="round"/>
 <path d="M20 85H78" stroke="#f6a74c" stroke-width="3"/>
 ${[13, 86].flatMap((x) => [8, 75].map((y) => circle(x, y, 3.1, line) + circle(x - 0.4, y - 1, 1.5, "#ffdf9b"))).join("")}`,
  );
}
const panda = shape(
  "panda",
  `
 <ellipse cx="50" cy="88" rx="39" ry="9" fill="#814720" opacity=".32"/>
 <g stroke="#522e29" stroke-width="3.2" stroke-linejoin="round">
 <path d="M34 81C8 93-5 58 8 49c13-6 9 16 30 13" fill="#ed742c"/>
 <path d="M17 54Q7 55 4 63M25 61Q16 64 12 78" fill="none" stroke="#713a32" stroke-width="7"/>
 <ellipse cx="37" cy="84" rx="12" ry="8" fill="#493233"/><ellipse cx="68" cy="84" rx="12" ry="8" fill="#493233"/>
 <path d="M29 54Q16 67 21 76T35 72L73 72Q90 83 86 68L77 53Z" fill="#713d2b"/>
 <path d="M32 53L30 77Q49 86 74 78L73 50Z" fill="#2284a0"/>
 <path d="M29 50Q47 38 78 52L75 62 55 72 30 61Z" fill="#ffb427"/>
 <path d="M23 28Q10 16 16 2Q27-2 40 13M62 12Q75-3 87 3Q96 16 82 29" fill="#663831" stroke="#fff3cb" stroke-width="5"/>
 <path d="M15 33C18 16 32 8 52 8S84 17 88 33L94 44 88 45 89 51Q77 64 52 64T13 52L15 46 9 45Z" fill="url(#fox)"/>
 </g>
 <path d="M17 37Q28 23 42 42L52 46 62 42Q75 23 87 37L85 46 89 49Q74 61 52 60T16 50L19 45Z" fill="#fff6d9"/>
 <path d="M23 34Q30 14 42 22L33 28ZM62 22Q74 14 81 34L71 28Z" fill="#fff4d0"/>
 ${[32, 72].map((x) => `<ellipse cx="${x}" cy="39" rx="9" ry="11" fill="#84452f"/><ellipse cx="${x}" cy="39" rx="5.8" ry="7.5" fill="#2c2526"/>${circle(x - 1.5, 36, 2.3, "white")}<ellipse cx="${x + (x < 51 ? -6 : 6)}" cy="49" rx="5.5" ry="2.7" fill="#ff9d76"/>`).join("")}
 <ellipse cx="52" cy="49" rx="14" ry="10" fill="#fff8df"/>
 <path d="M46 44Q52 41 58 44Q58 48 52 49Q46 48 46 44" fill="#332824"/>
 <path d="M45 50Q48 55 52 50Q56 55 59 50" fill="none" stroke="#422f29" stroke-width="2" stroke-linecap="round"/>
 <path d="M37 13Q48 9 56 13" stroke="#ffc375" stroke-width="4" fill="none" stroke-linecap="round"/>
 ${circle(37, 71, 3, "#ffd258")}${circle(67, 71, 3, "#ffd258")}`,
);
const palettes = [
  ["#b8cd98", "#86ad68", "#577d69", "#34554c", "#bada4e", "#62973c", "#faf2ad"],
  ["#bad2d7", "#7ea6b4", "#547893", "#324d69", "#7fd7b3", "#2c887d", "#ffe8c9"],
  ["#ffca88", "#dc9457", "#ac6747", "#744739", "#edac33", "#c7632b", "#fff4b9"],
  ["#cbbfde", "#9b91bc", "#695986", "#513e69", "#e08fb6", "#95598f", "#fff2c3"],
  ["#91b4d8", "#7184a5", "#4f577d", "#3c365b", "#7db4c1", "#436889", "#ffe887"],
];
export function definitions(ch: number) {
  const [light, mid, side, line, leaf, green, petal] = palettes[ch];
  return `<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs>
 ${ramp("timber", "#ffcf69", "#e8842c")}${ramp("fox", "#ffad42", "#d9551d")}
 ${ramp("stone", light, mid)}${ramp("grass", leaf, green)}${ramp("sand", "#ffe6b2", "#ecc386")}
 ${crate(false)}${crate(true)}${panda}
 ${shape("target", `${circle(50, 52, 32, "#b67748")}${circle(50, 49, 31, "#fff5ca")}${circle(50, 49, 26, "#e45435")}${circle(50, 49, 18, "#fff6d6")}${circle(50, 49, 10, "#f36039")}<path d="M32 33Q44 22 59 26" stroke="#ffb37d" stroke-width="3" fill="none" stroke-linecap="round"/>`)}
 ${shape("leaf", `<path d="M0 0Q-20 -13 -6 -36Q16 -27 0 0" fill="url(#grass)" stroke="${green}" stroke-width="1.8"/><path d="M0 -3L-5 -26" stroke="${light}" stroke-width="2" opacity=".75"/>`)}
 ${shape("sprig", use("leaf", 0, 0, 0.68, -57) + use("leaf", 0, 0, 1, 6) + use("leaf", 1, 0, 0.87, 63))}
 ${shape(
   "flower",
   range(5)
     .map(
       (i) =>
         `<ellipse cy="-7" rx="5" ry="7" fill="${petal}" transform="rotate(${i * 72})"/>`,
     )
     .join("") + circle(0, 0, 5, "#ff9226"),
 )}
 ${shape(
   "bush",
   `<path d="M-42 13Q-64-12-35-20Q-29-54-2-38Q30-55 37-18Q66-3 41 18Q18 43-4 33Q-29 41-42 13" fill="${green}"/>
 ${[
   [-25, 1],
   [-10, -20],
   [14, -17],
   [29, 6],
   [1, 13],
 ]
   .map(
     ([x, y]) => circle(x, y, 23, "url(#grass)") + use("sprig", x, y + 6, 0.5),
   )
   .join("")}`,
 )}
 ${shape("shroom", `<path d="M-7-16Q-18 6 0 5Q13 5 6-16" fill="#fff4c8" stroke="#79482d" stroke-width="2"/><path d="M-22-15Q-5-51 18-22Q29-9 4-9Q-27-7-22-15" fill="#e6502c" stroke="#9c4724" stroke-width="2"/>${circle(-7, -23, 5, "#fff4cd")}${circle(10, -19, 3, "#fff4cd")}`)}
 ${shape(
   "stoneWall",
   `${rect(0, 0, 100, 100, 11, line)}${rect(3, 3, 94, 94, 9, side)}
 <path d="M11 83H89M25 86V96M79 86V95" fill="none" stroke="${line}" stroke-width="3" opacity=".45"/>
 ${rect(0, -5, 100, 89, 13, line)}${rect(3, -3, 94, 82, 11, "url(#stone)")}
 <path d="M6 53V11Q6 1 16 1H82Q91 1 92 10" fill="none" stroke="#ffffdf" stroke-width="5" stroke-linecap="round" opacity=".5"/>
 <path d="M10 71Q14 76 23 75H82Q94 75 94 63" fill="none" stroke="${side}" opacity=".48" stroke-width="5"/>
 <path d="M11 29L16 23 29 24 27 29ZM70 62L72 55 79 52 87 56 86 62Z" fill="${side}" opacity=".32"/>`,
 )}
 </defs></svg>`;
}

export const sprite = (name: string) =>
  `<svg aria-hidden="true" viewBox="0 -5 100 107">${use(name)}</svg>`;
export function landscape() {
  const trees = (y: number, color: string, scale: number) =>
    range(43)
      .map((i) => {
        const x = i * 36 - 37,
          h = Math.round(scale * (60 + 65 * Math.sin(i * 111) ** 2)),
          base =
            y + Math.round(40 * Math.cos(x * 0.009)) + 65 * Math.sin(i / 13);
        return `<path d="M${x} ${base - h}l${-h * 0.22} ${h * 0.43}h${h * 0.08}l${-h * 0.21} ${h * 0.36}h${h * 0.12}l${-h * 0.19} ${h * 0.35}h${h * 0.84}l${-h * 0.19} ${-h * 0.35}h${h * 0.12}l${-h * 0.21} ${-h * 0.36}h${h * 0.08}Z" fill="${color}" stroke="${color}" stroke-width="7" stroke-linejoin="round"/>`;
      })
      .join("");
  const cloud = (x: number, y: number, s: number) =>
    `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0q1-22 35-21q21-53 68-13q29-13 47 14q39-5 45 20Z" fill="#fffef0" opacity=".74"/>`;
  return `<svg class="hills" viewBox="0 0 1440 880" preserveAspectRatio="none" aria-hidden="true">
 ${ramp("sky", "#abdfda", "#fff5bf")}${rect(0, 0, 1440, 880, 0, "url(#sky)")}
 ${circle(1174, 148, 90, "#fffacf55")}${circle(1174, 148, 63, "#fff9cb")}
 ${cloud(114, 133, 1.1)}${cloud(435, 88, 0.68)}${cloud(1020, 190, 1.26)}${cloud(1295, 116, 0.75)}${cloud(-40, 257, 0.95)}
 <path d="M0 349Q105 206 288 338T686 350T1033 341T1440 270V880H0" fill="#a5d2ac"/>
 <path d="M0 283Q206 385 466 392T910 379T1440 349V880H0" fill="#84bfa2"/>
 ${trees(455, "#75b89b", 1.25)}
 <path d="M0 416Q255 504 650 440T1440 425V880H0" fill="#75b89b"/>
 ${trees(572, "#4d9d85", 1.65)}
 <path d="M0 527Q315 651 765 535T1440 528V880H0" fill="#4d9d85"/>
 <path d="M0 539Q410 657 955 610T1440 541V880H0" fill="#98c774"/>
 <path d="M0 611Q420 519 860 706T1440 650V880H0" fill="#74b36e"/>
 ${range(85)
   .map((i) => {
     const x = (i * 113) % 1460,
       y = 680 + Math.round((Math.sin(i * 76.31) + 1) * 96);
     return `<g transform="translate(${x} ${y}) scale(${0.5 + (i % 7) * 0.16})"><path d="M0 0l-7-9 9 5 8-11-3 15" fill="#589e65"/>${i % 5 === 0 ? circle(-8, -12, 4, "#ffe698") : ""}</g>`;
   })
   .join("")}
 ${[0, 1440]
   .map(
     (
       x,
       k,
     ) => `<g transform="translate(${x} 0) scale(${k ? -1 : 1} 1)"><g class="corner">
 <path d="M0 710Q21 638 71 677T144 732Q210 716 209 785Q292 753 300 841Q364 819 391 880H0" fill="#38876a"/>
 <path d="M0 721Q78 674 100 773Q134 734 167 793Q219 785 231 851Q260 829 289 880H0" fill="#246d5a"/>
 ${use("sprig", 85, 785, 2.25, 16)}${use("sprig", 162, 862, 1.5, 54)}${use("flower", 37, 795, 1.1)}${use("flower", 63, 820, 0.68)}${use("sprig", 255, 869, 1.8, 18)}
 </g></g>`,
   )
   .join("")}
 </svg>`;
}

export function boardArt(room: Room) {
  const { w, floor } = room,
    h = floor.length / w,
    width = w * 100,
    height = h * 100;
  let tiles = "",
    edges = "";
  for (let i = 0; i < floor.length; i++) {
    const x = (i % w) * 100,
      y = Math.floor(i / w) * 100,
      border = x === 0 || y === 0 || x === width - 100 || y === height - 100;
    const k = (i * 13 + Math.floor(i / w) * 7) % 17;
    if (floor[i] === "#") {
      tiles += use("stoneWall", x, y);
      if (k % 5 === 0)
        tiles += `<path d="M${x + 46} ${y - 1}l-7 15 8 5-5 16" fill="none" stroke="#455044" stroke-width="3" opacity=".35"/>`;
      if (border) {
        const top = y === 0,
          bottom = y === height - 100;
        const cx = x + (x === 0 ? 7 : x === width - 100 ? 93 : 50),
          cy = y + (top ? 1 : bottom ? 93 : 48);
        if (k % 3 !== 1 && (!bottom || k % 2 === 0))
          edges += use("bush", cx, cy, 0.65 + (k % 4) * 0.1);
        else edges += use("sprig", cx, cy + 12, 1.14, k - 34);
        if (k % 3 === 2)
          edges +=
            use("flower", cx + 14, cy - 7, 0.86) +
            use("flower", cx - 12, cy + 4, 0.6);
        if (k % 4 === 0)
          edges +=
            use("shroom", cx + 13, cy + 20, 1.12, 14) +
            use("shroom", cx - 12, cy + 24, 0.72, -16);
        if (k % 2 === 0) tiles += use("sprig", x + 60, y + 58, 0.8, 41);
      } else tiles += use("sprig", x + 22, y + 20, 0.59, 3);
    } else {
      tiles +=
        rect(x + 0.8, y + 0.8, 98.4, 98.4, 8, "url(#sand)") +
        `<path d="M${x + 4} ${y + 12}q0-8 9-8h75" stroke="#fff3cc" stroke-width="5" fill="none" opacity=".7"/>`;
      if (floor[i - w] === "#") tiles += rect(x, y, 100, 16, 6, "#573b2929");
      if (floor[i - 1] === "#") tiles += rect(x, y, 9, 100, 5, "#573b291c");
      tiles +=
        circle(x + 12 + k * 3, y + 78 - k, 3, "#d6a76688") +
        circle(x + 19 + k * 3, y + 76 - k, 2, "#d6a76688") +
        rect(x + 63 - k, y + 24 + k, 17, 3, 2, "#fff5c664");
      if (floor[i] === ".") tiles += use("target", x, y);
    }
  }
  const cells = Array.from(floor, (v, i) =>
    v === "#"
      ? ""
      : `<button type="button" data-tile="${i}" aria-label="${t("移动到", "Move to")} ${String.fromCharCode(65 + (i % w))}${1 + Math.floor(i / w)}" style="grid-area:${Math.floor(i / w) + 1}/${1 + (i % w)}"></button>`,
  ).join("");
  return `<div class="yard" style="--w:${w};--h:${h}">
 <svg class="tiles" aria-hidden="true" viewBox="0 0 ${width} ${height}">
 ${rect(-12, 3, width + 24, height + 32, 32, "#295341")}${rect(-12, -12, width + 24, height + 32, 32, "#568145")}${rect(-3, -3, width + 6, height + 6, 12, "#bd905d")}${tiles}${edges}
 </svg>
 <div class="actors">${room.board.map((i, j) => `<div class="actor ${j ? "chest" : "worker"}" style="transform:translate(${(i % w) * 100}%,${Math.floor(i / w) * 100}%)">${j ? sprite("crate") + sprite("stored") : sprite("panda")}</div>`).join("")}</div>
 <div class="places">${cells}</div></div>`;
}
