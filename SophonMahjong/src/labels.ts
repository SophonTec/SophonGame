import type { Rule } from "./scoring.ts";
import type { Event } from "./game.ts";
import type { Level } from "./hand.ts";
import { MCR_FAN_CATALOG } from "miaoda-game-mcr-mahjong-analysis-core";
export let en = false;
export const L = (z: string, e: string) => (en ? e : z);
export function language(english: boolean) {
  en = english;
  document.documentElement.lang = en ? "en" : "zh-CN";
  document.title = L(
    "智子麻将 · 四人 AI 对局",
    "Sophon Mahjong · Play against AI",
  );
}
export const modes: Rule[] = ["classic", "sichuan", "riichi", "mcr"];
export const modesText = (r: Rule) =>
  ({
    classic: L("休闲麻将", "Classic"),
    sichuan: L("四川血战", "Sichuan"),
    riichi: L("日本立直", "Riichi"),
    mcr: L("国标麻将", "Chinese Official"),
  })[r];
export const levels: Level[] = ["easy", "normal", "hard"];
export const difficulty = (d: Level) =>
  ({
    easy: L("入门", "Easy"),
    normal: L("标准", "Normal"),
    hard: L("进阶", "Hard"),
  })[d];
export const wind = (i: number) => L("东南西北"[i], "ESWN"[i]);
export const name = (i: number) =>
  L(["你", "小狐", "阿竹", "月兔"][i], ["You", "Fox", "Panda", "Bunny"][i]);
export const suitName = (i: number) =>
  L("万筒条"[i], ["Characters", "Dots", "Bamboo"][i]);
export function label(t: number) {
  if (t < 0) return "";
  if (t < 27)
    return L(
      "一二三四五六七八九"[t % 9] + suitName(Math.floor(t / 9)),
      (t % 9) + 1 + " " + suitName(Math.floor(t / 9)),
    );
  return L(
    "东南西北中发白春夏秋冬梅兰菊竹"[t - 27],
    [
      "East",
      "South",
      "West",
      "North",
      "Red dragon",
      "Green dragon",
      "White dragon",
      "Spring",
      "Summer",
      "Autumn",
      "Winter",
      "Plum",
      "Orchid",
      "Chrysanthemum",
      "Bamboo flower",
    ][t - 27],
  );
}
export const action = (k: Event["kind"]) =>
  ({
    draw: L("摸牌", "Draw"),
    discard: L("打出", "Discard"),
    win: L("胡", "Win"),
    pass: L("过", "Pass"),
    added: L("补杠", "Added kong"),
    concealed: L("暗杠", "Closed kong"),
    pung: L("碰", "Pung"),
    kong: L("杠", "Kong"),
    chow: L("吃", "Chow"),
    reach: L("立直", "Riichi"),
    empty: L("流局", "Exhaustive draw"),
  })[k];
export const summary = (r: Rule) =>
  ({
    classic: L(
      "136 张 · 可吃碰杠，成牌即可胡",
      "136 tiles · Chow, pung and kong. No minimum.",
    ),
    sichuan: L(
      "108 张 · 换三张、定缺、不吃、血战到底",
      "108 tiles · Exchange three, void a suit, play to three wins.",
    ),
    riichi: L(
      "136 张 · 门清立直、振听、宝牌、有役才能和",
      "136 tiles · Riichi, furiten, dora and a yaku requirement.",
    ),
    mcr: L(
      "144 张 · 自动补花，除花牌外 8 番起和",
      "144 tiles · Automatic flowers. 8 points before flowers.",
    ),
  })[r];
export function rules(r: Rule) {
  const basic = L(
    "每次摸一张、打一张。选中一张手牌后，再点一次或按出牌。凑齐四组顺子或刻子，加一对将即可组成基本牌型。也支持七对。",
    "Draw one tile and discard one. Tap a tile, then tap again or press Discard. Make four runs or triplets and a pair. Seven pairs is also a valid shape.",
  );
  const calls = L(
    "顺子为同花色连续三张，刻子为三张相同的牌。只能吃上家，任意一家打出的牌都可碰或明杠。杠后补一张，补杠可被抢胡。胡优先于碰杠，碰杠优先于吃。",
    "A run uses three consecutive numbers in one suit. A triplet uses three identical tiles. Chow only the previous player, pung or kong from anyone. Kongs get a replacement. Added kongs can be robbed. Wins have priority over pung or kong, then chow.",
  );
  const details = {
    classic: [
      L(
        "不带花牌，不限番。七对中四张相同牌算两对，也可胡十三幺。多人可胡时按出牌者下家起顺序截胡。",
        "No flowers or minimum score. A quad can count as two pairs. Thirteen orphans is allowed. The first eligible winner in turn order takes a discard.",
      ),
      L(
        "自摸每家付 1 分，点炮由出牌人付 1 分。牌墙摸完仍无人胡则流局。",
        "Each opponent pays 1 point for self-draw. For a discard win, only the discarder pays 1. The hand ends in a draw if nobody wins.",
      ),
    ],
    sichuan: [
      L(
        "只用万、筒、条。选三张同花色的牌，四人按同一个随机方向交换。再选一门定缺，有缺门牌必须先打完。不可吃，也不可碰杠定缺花色。胡优先于碰杠，补杠可抢胡。",
        "Use three numbered suits only. Trade three tiles of one suit in a shared random direction. Choose a suit to void and discard those tiles first. No chows or melds in that suit. Wins take priority and added kongs may be robbed.",
      ),
      L(
        "可以一炮多响。胡牌者退出，剩余玩家继续，直到三家胡牌或牌墙摸完。你胡牌后可观看或快进。",
        "Multiple players can win the same discard. Winners leave play. Continue until three win or the wall runs out. You can watch or fast-forward after winning.",
      ),
      L(
        "本桌以 1 分起，每番翻倍，4 番封顶。碰碰胡、根、杠上花、杠上炮、抢杠各 1 番，七对、清一色各 2 番。自摸由在场各家付分，点炮由出牌者付分。直杠收出牌者 2 分，暗杠每家 2 分，补杠每家 1 分。流局时花猪赔其他未胡且已缺门者各 16 分，未听赔听牌者最高可胡分，花猪和未听退杠分。",
        "House scoring starts at 1, doubling up to 16. All triplets, a root, a kong draw, a post-kong discard win and robbing a kong add one fan each. Seven pairs and a flush add two each. Remaining opponents pay for self-draw, otherwise the discarder pays. Direct kong earns 2 from the discarder. Closed or added kongs earn 2 or 1 per opponent. At a draw, players still holding the void suit pay 16 to each compliant active player. Non-ready players pay ready hands their best potential value. Non-ready or invalid hands return kong income.",
      ),
    ],
    riichi: [
      calls,
      L(
        "东一局单局练习，每人 25000 点，无赤宝牌。留 14 张王牌，展示宝牌指示牌。至少一役，宝牌不能单独成役。门清听牌且余牌不少于 4 张时，选亮起的候选牌后按立直，支付 1000 点。立直后只能摸切或和牌。",
        "Single East 1 hand, 25,000 points each. No red fives. Fourteen dead-wall tiles. Dora indicators are shown. Dora alone cannot meet the one-yaku minimum. Closed and ready with 4+ live tiles left? Select a marked discard and press Riichi for 1,000 points. After that, win or discard the draw.",
      ),
      L(
        "自己打过的牌中有任何一张是当前听牌，即振听，只能自摸。放过荣和则至下次摸牌前振听，立直后放过则本局振听。采用头跳、食断、杠宝牌和里宝牌。不设途中流局、连庄、立直后暗杠或流局满贯。荒牌按听牌分配 3000 点。",
        "If any wait is in your own discards, you may only self-draw. Passing ron causes furiten until your next draw, or permanently after riichi. Head-bump, open tanyao, kan dora and ura dora apply. No abortive draws, repeat dealer, post-riichi kan or nagashi mangan. Exhaustive draws split a 3,000-point pool between ready and unready players.",
      ),
    ],
    mcr: [
      calls,
      L(
        "东风圈单局，含 8 张花牌，摸花自动补牌。国标牌型须先凑满 8 番，花牌不计入起和门槛。支持七对、十三幺、全不靠、组合龙等特殊牌型。",
        "Single East-round hand with eight automatically replaced flowers. Reach at least 8 points without flowers. Includes seven pairs, thirteen orphans, honors and knitted tiles, and knitted straights.",
      ),
      L(
        "每家付 8 分底分。自摸时各家另付番数，点和时出牌者另付番数。多人可和按顺序截和。",
        "Each opponent pays 8 base points. Add the fan total to each payment on self-draw, or only to the discarder’s payment on a discard win. Closest winner takes priority.",
      ),
    ],
  };
  return [
    basic,
    ...(r === "classic" ? [calls] : []),
    ...details[r],
    L(
      "单局练习，分数只在本桌使用。提示按基础牌型的向听、进张和牌河估算，不保证满足役种或起和番数。",
      "Practice points apply to this hand only. Hints estimate shape, useful draws and discard risk. Check yaku and minimum points separately.",
    ),
  ];
}
const mcrNames =
  "Big four winds|Big three dragons|All green|Nine gates|Four kongs|Seven shifted pairs|Thirteen orphans|All terminals|Little four winds|Little three dragons|All honors|Four concealed pungs|Pure terminal chows|Quadruple chow|Four pure shifted pungs|Four pure shifted chows|Three kongs|All terminals and honors|Seven pairs|Greater honors and knitted tiles|All even pungs|Full flush|Pure triple chow|Pure shifted pungs|Upper tiles|Middle tiles|Lower tiles|Pure straight|Three-suited terminal chows|Pure shifted chows|All fives|Triple pung|Three concealed pungs|Lesser honors and knitted tiles|Knitted straight|Upper four|Lower four|Big three winds|Mixed straight|Reversible tiles|Mixed triple chow|Mixed shifted pungs|Chicken hand|Last tile draw|Last tile claim|Out with replacement|Robbing the kong|Two concealed kongs|All pungs|Half flush|Mixed shifted chows|All types|Melded hand|Two dragon pungs|Outside hand|Fully concealed hand|Two melded kongs|Last tile|Dragon pung|Prevalent wind|Seat wind|Concealed hand|All chows|Tile hog|Double pung|Two concealed pungs|Concealed kong|All simples|Pure double chow|Mixed double chow|Short straight|Two terminal chows|Terminal or honor pung|Melded kong|One voided suit|No honors|Edge wait|Closed wait|Single wait|Self-drawn|Flowers".split(
    "|",
  );
const terms: Record<string, string> = Object.fromEntries(
  MCR_FAN_CATALOG.map((f, i) => [f.name, mcrNames[i]]),
);
Object.assign(terms, {
  四组一对: "Four groups and a pair",
  平胡: "Basic hand",
  碰碰胡: "All triplets",
  根: "Root",
  抢杠胡: "Robbing the kong",
  杠上花: "Kong draw",
  杠上炮: "Kong discard",
  立直: "Riichi",
  ダブル立直: "Double riichi",
  一発: "Ippatsu",
  海底摸月: "Last draw",
  河底撈魚: "Last discard",
  嶺上開花: "Rinshan",
  槍槓: "Chankan",
  天和: "Heavenly hand",
  地和: "Earthly hand",
  門前清自摸和: "Closed self-draw",
  平和: "Pinfu",
  断幺九: "Tanyao",
  一盃口: "Iipeikou",
  三色同順: "Sanshoku doujun",
  一気通貫: "Pure straight",
  混全帯幺九: "Chanta",
  七対子: "Seven pairs",
  対々和: "All triplets",
  三槓子: "Three kongs",
  三色同刻: "Triple pung",
  混老頭: "All terminals and honors",
  純全帯幺九: "Junchan",
  二盃口: "Ryanpeikou",
  国士無双十三面: "Thirteen-sided orphans",
  国士無双: "Thirteen orphans",
  四暗刻単騎: "Four concealed triplets, single wait",
  大四喜: "Big four winds",
  小四喜: "Little four winds",
  緑一色: "All green",
  清老頭: "All terminals",
  四槓子: "Four kongs",
  純正九蓮宝燈: "Pure nine gates",
  九蓮宝燈: "Nine gates",
  ドラ: "Dora",
  裏ドラ: "Ura dora",
  赤ドラ: "Red dora",
});
export function term(s: string, r: Rule) {
  if (!en) {
    const chinese: Record<string, string> = {
      ダブル立直: "双立直",
      一発: "一发",
      ドラ: "宝牌",
      裏ドラ: "里宝牌",
      赤ドラ: "赤宝牌",
      七対子: "七对子",
      門前清自摸和: "门前清自摸和",
      対々和: "对对和",
      槍槓: "抢杠",
      嶺上開花: "岭上开花",
      国士無双: "国士无双",
      国士無双十三面: "国士无双十三面",
    };
    return chinese[s] ?? s;
  }
  if (s === "平和" && r === "mcr") return "All chows";
  if (s.includes(" "))
    return (
      (s.startsWith("場")
        ? "Round wind"
        : s.startsWith("自")
          ? "Seat wind"
          : "Dragon") +
      " · " +
      (["East", "South", "West", "North", "Red", "Green", "White"][
        "東南西北中發白".indexOf(s.at(-1)!)
      ] || "")
    );
  return terms[s] ?? s;
}
