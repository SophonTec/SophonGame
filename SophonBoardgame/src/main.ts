import { roomKey, inStudent, requestRoom } from "./ladder";
import { setupAccount } from "./account";
import { setup } from "./standings";
const key = "sophon-board-locale";
const url = new URL(location.href);
const cards = [...document.querySelectorAll<HTMLAnchorElement>(".card")];
const labels = [...document.querySelectorAll<HTMLElement>("[data-en]")].map(
  (element) => ({ element, zh: element.textContent!, en: element.dataset.en! }),
);
const languages = [
  ...document.querySelectorAll<HTMLButtonElement>("[data-lang]"),
];
const defaultTitle = document.title;

type Lang = "zh" | "en";
function language(): Lang {
  const lang = url.searchParams.get("lang");
  if (lang === "zh" || lang === "en") return lang;
  try {
    const saved = localStorage.getItem(roomKey(key));
    if (saved === "zh" || saved === "en") return saved;
  } catch {
    /* Storage is optional. */
  }
  return "zh";
}

const subtitles = cards.map((card) => {
  const subtitle = card.querySelector<HTMLElement>(".subtitle")!;
  return {
    subtitle,
    zh: card.querySelector("h2")!.textContent!,
    en: subtitle.textContent!,
  };
});
function render(lang: Lang) {
  document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  document.title =
    lang === "en" ? "Game Room · Sophon Board Games" : defaultTitle;
  for (const label of labels) label.element.textContent = label[lang];
  for (const { subtitle, zh, en } of subtitles) {
    subtitle.textContent = lang === "en" ? zh : en;
    subtitle.lang = lang === "en" ? "zh-CN" : "en";
  }
  for (const button of languages)
    button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
  for (const card of cards) {
    const target = new URL(card.href);
    target.searchParams.set("lang", lang);
    card.href = target.toString();
  }
}
for (const button of languages) {
  button.addEventListener("click", () => {
    const lang = button.dataset.lang === "en" ? "en" : "zh";
    render(lang);
    url.searchParams.set("lang", lang);
    history.replaceState(null, "", url);
    try {
      localStorage.setItem(roomKey(key), lang);
    } catch {
      /* Direct links still select a language. */
    }
  });
}
function stored(name: string): string[] {
  try {
    const items = JSON.parse(
      localStorage.getItem(roomKey("room-" + name)) || "[]",
    );
    if (Array.isArray(items)) return items;
  } catch {}
  return [];
}
function store(name: string, x: string[]) {
  try {
    localStorage.setItem(roomKey("room-" + name), JSON.stringify(x));
  } catch {}
}
let fav = stored("favorites"),
  recent = stored("recent"),
  view = "all";
const controls = [
  ...document.querySelectorAll<HTMLButtonElement>("[data-view]"),
];
const items = cards.map((card) => {
  const id = card.hostname.split(".")[0],
    slot = card.parentElement!,
    star = document.createElement("button");
  slot.className = "slot";
  slot.append(star);
  star.className = "star";
  star.onclick = () => {
    fav = fav.includes(id) ? fav.filter((x) => x !== id) : [id, ...fav];
    store("favorites", fav);
    filter();
  };
  card.addEventListener("click", () => {
    recent = [id, ...recent.filter((x) => x !== id)].slice(0, 12);
    store("recent", recent);
  });
  return { id, slot, star, card };
});
const random = document.querySelector<HTMLButtonElement>("#random")!;
function filter() {
  document
    .querySelector(".games")!
    .classList.toggle("filtered", view !== "all");
  controls.forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.view === view)),
  );
  for (const { id, slot, star, card } of items) {
    const on = fav.includes(id);
    star.textContent = on ? "★" : "☆";
    star.setAttribute("aria-pressed", String(on));
    star.setAttribute(
      "aria-label",
      (document.documentElement.lang === "en" ? "Favorite " : "收藏 ") +
        card.querySelector("h2")!.textContent,
    );
    slot.hidden = !(
      view === "all" ||
      view === (card.dataset.group || "board") ||
      (view === "recent" && recent.includes(id)) ||
      (view === "fav" && on)
    );
    slot.style.order = String(view === "recent" ? recent.indexOf(id) : 0);
  }
  random.disabled = !items.some((x) => !x.slot.hidden);
  document.querySelector<HTMLElement>("#empty")!.hidden = !random.disabled;
}
random.onclick = () => {
  const a = items.filter((x) => !x.slot.hidden);
  a[Math.floor(Math.random() * a.length)]?.card.click();
};
controls.forEach(
  (b) =>
    (b.onclick = () => {
      view = b.dataset.view!;
      filter();
    }),
);
languages.forEach((b) => b.addEventListener("click", filter));
window.addEventListener("pageshow", filter);
render(language());
filter();
for (const x of [".locale", "#filter", "#random"])
  document.querySelector<HTMLElement>(x)!.hidden = false;
setup();

if (!inStudent) setupAccount();
else {
  void requestRoom<Record<string, number>>("boardgame")
    .then((ratings) => {
      for (const { card, id } of items) {
        if (!Number.isInteger(ratings[id])) continue;
        const badge = document.createElement("span");
        badge.className = "student-elo";
        badge.textContent = "Elo " + ratings[id];
        card.append(badge);
      }
    })
    .catch(() => {});
}
