import { cells, edges, col, row, camp, hq } from "./game.ts";
const lines = {
  sound: "M3 9h4l5-4v14l-5-4H3z M16 8q4 4 0 8 M19 5q7 7 0 14",
  mute: "M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  swap: "M3 6h3q2 0 4 3l4 6q2 3 4 3h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3",
  flag: "M5 21V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0",
  start: "M5 12h14m-6-6 6 6-6 6",
  undo: "M4 5v7h7m-7 0q4-8 11-5t4 11q-4 4-10 1",
  hint: "M9 17q0-2-2-4a7 7 0 1 1 10 0q-2 2-2 4z M10 21h4",
  refresh: "M4 4v6h6M4 10a8.5 8.5 0 1 1 2 8",
  close: "M6 6l12 12M6 18 18 6",
  list: "M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
  chevron: "M6 9l6 6 6-6",
  layers: "M3 7l9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5",
  menu: "M4 12h.1M12 12h.1M20 12h.1",
  star: "M12 2l3 6.5 7 .8-5.2 5 1.4 7-6.2-3.4-6.2 3.4 1.4-7L2 9.3l7-.8z",
};
export function icon(key: keyof typeof lines) {
  return (
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (key === "menu" ? 4 : 1.8) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    lines[key] +
    '"/></svg>'
  );
}
export function insignia() {
  return '<svg aria-hidden="true" class="medal" viewBox="0 0 80 40" fill="currentColor"><path d="M40 5l3.7 9 10 1-7.6 6.4 2.4 9.6-8.5-5.1-8.5 5.1 2.4-9.6-7.6-6.4 10-1z"/><path d="m9 12 14 3 3 4-14-3zm5 7 13 3 1 4-11-3zm57-7-14 3-3 4 14-3zm-5 7-13 3-1 4 11-3z"/></svg>';
}
export const x = (i: number) => 74 + col(i) * 113;
export const y = (i: number) => 57 + row(i) * 59 + (i >= 30 ? 33 : 0);
const mountain =
  '<path fill="#e5d8aa" d="M0 28 18 12l5 5L38 0l14 15 7-6 23 19-21-12 4 8-13-6-8-7 4 10-11-12-7 10 1-5-11 11-2-7ZM8 30l10-8-3 6 5-1 5 3zm18-2 10-12 5 7 3 1-4 4-3-6-3 5zM54 23l13 7H54l-5-7z"/>';
function grid() {
  let art = '<svg aria-hidden="true" class="grid" viewBox="0 0 600 796">';
  for (const { i, j, rail } of edges) {
    const line = "M" + x(i) + " " + y(i) + "L" + x(j) + " " + y(j);
    art += rail
      ? '<g stroke="#d3c792"><path d="' +
        line +
        '" stroke-width="10" stroke-dasharray="2.3 5"/><path stroke-width="6" d="' +
        line +
        '"/><path stroke="#334f40" stroke-width="3" d="' +
        line +
        '"/></g>'
      : '<path d="' +
        line +
        '" stroke="#ccd2ac" stroke-width="1.9" opacity=".75"/>';
  }
  for (const i of cells) {
    const symbol = camp(i)
      ? '<circle r="22" stroke-width="2.2"/><circle r="17" stroke-width="1" opacity=".56"/><path d="M-12 8 3-11m-6 0L12 8M0-6v12M-9 7h18" stroke-width="2.2"/>'
      : hq(i)
        ? '<rect x="-39" y="-21" rx="4" width="78" height="42" stroke-width="2.5"/><path d="M-6 12v-24q7-3 14 1v12q-7-4-14-1" stroke-width="2"/>'
        : '<rect x="-29" y="-15" width="58" height="30" rx="6" stroke-width="1.5"/><circle r="3" stroke="none" fill="#c5c6a2"/>';
    art +=
      '<g fill="#395948" stroke="#dfd8b0" transform="translate(' +
      x(i) +
      " " +
      y(i) +
      ')">' +
      symbol +
      "</g>";
    if (!col(i))
      for (const a of [21, 579])
        art +=
          '<text x="' +
          a +
          '" y="' +
          (y(i) + 5) +
          '">' +
          (12 - row(i)) +
          "</text>";
    if (!row(i))
      for (const a of [24, 784])
        art += '<text x="' + x(i) + '" y="' + a + '">' + "ABCDE"[i] + "</text>";
    if (hq(i))
      art +=
        '<path d="M-48 -14v28m96-28v28" transform="translate(' +
        x(i) +
        " " +
        y(i) +
        ')" stroke="#f6d389" stroke-width="3.5"/>';
  }
  for (const a of [187, 413])
    art +=
      '<g transform="translate(' + (a - 41) + ' 382)">' + mountain + "</g>";
  for (const a of [18, 582])
    for (const b of [18, 778])
      art +=
        '<g transform="translate(' +
        a +
        " " +
        b +
        ')"><circle r="5" fill="#bcac7a" stroke="#384134"/><path d="M-3 2l6-4" stroke="#504b36" stroke-width="2"/></g>';
  return art + "</svg>";
}
export const rails = grid();
function landscape() {
  let seed = 17;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const trees = (x: number, y: number, h: number) =>
    '<path transform="translate(' +
    x +
    " " +
    y +
    ") scale(" +
    h / 34 +
    ')" d="M0-34l4 11-2-1 5 10-4-2 6 11-8-2v9h-2v-9l-8 2 6-11-4 2 5-10-2 1z"/>';
  let out =
    '<svg viewBox="0 0 380 162" class="scene" aria-hidden="true" preserveAspectRatio="none"><circle fill="#df9e60" cx="269" cy="73" r="26" opacity=".78"/>';
  const colors = ["#c0c4a6", "#a6b19b", "#7e9885", "#587962", "#315746"];
  for (let n = 0; n < 5; n++) {
    let points = "",
      pines = "";
    for (let i = 0; i <= 380; i += 2) {
      const j = Math.round(
        102 +
          n * 19 -
          i * 0.13 +
          Math.sin(i * 0.038 + n * 4) * 9 +
          Math.sin(i * 0.081 + n) * 4 +
          rnd() * 3,
      );
      points += "L" + i + " " + j;
      if (n > 1 && rnd() > 0.44)
        pines += trees(i, j + 3, Math.round((4 + rnd() * 4) * (n - 1)));
    }
    out +=
      '<g fill="' +
      colors[n] +
      '"><path d="M0 163' +
      points +
      'L380 163Z"/>' +
      pines +
      "</g>";
    if (n === 2)
      out +=
        '<g fill="#314f40"><path d="M303 72h32l-4 5h-24zM300 58l19-10 19 10zM306 59h26v4h-26zm1 4h3v9h-3zm21 0h3v9h-3zm-10 0h2v9h-2z"/><path stroke="#314f40" stroke-width="2.8" fill="none" d="M310 74l-7 41m25-41 7 41m-27-35 24 23m-2-23-24 23M319 50V18"/><path fill="#b44934" d="M320 20c11-6 17 6 32 0l-6 9 5 7c-11 6-18-6-31 0z"/></g>';
  }
  return (
    out +
    '<path d="M203 42q4-2 8 2 2-5 6-5m7-12q4-1 6 2 1-4 5-4m8 17q2-2 5 1 2-4 5-4" stroke="#637561" fill="none" stroke-width="1.4"/></svg>'
  );
}
export const scene = landscape();
