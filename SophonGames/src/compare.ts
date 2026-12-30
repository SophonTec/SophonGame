export type Estimate = { move: string; wins: number; draws: number; n: number };
export function simulate<T>(
  moves: string[],
  sample: () => T,
  trial: (world: T, move: string) => number | undefined,
  limit = 32,
  ms = 4600,
) {
  const rows: Estimate[] = moves.map((move) => ({
    move,
    wins: 0,
    draws: 0,
    n: 0,
  }));
  const start = performance.now();
  for (
    let i = 0;
    i < limit && (i === 0 || performance.now() - start < ms);
    i++
  ) {
    const world = sample();
    for (const r of rows) {
      const result = trial(structuredClone(world), r.move);
      if (result === undefined) continue;
      r.n++;
      r.wins += +(result === 1);
      r.draws += +(result === 0.5);
    }
  }
  return rows.sort(
    (a, b) =>
      (b.wins + 0.5 * b.draws) / (b.n || 1) -
      (a.wins + 0.5 * a.draws) / (a.n || 1),
  );
}
export function comparison(
  rows: Estimate[],
  name: (move: string) => string,
  en: boolean,
) {
  const t = (a: string, b: string) => (en ? b : a);
  const rate = (x: number, n: number) => Math.round((100 * x) / n) + "%";
  return (
    `<div class="odds-head">${t("候选走法", "Options")}<span>${t("模拟胜率 · 和棋", "Sim. win · Draw")}</span></div>` +
    rows
      .map(
        ({ move, wins, draws, n }, i) =>
          `<button type="button" data-option="${i}"><b>${name(move)}</b><span>${n ? rate(wins, n) + " · " + rate(draws, n) : "—"}<small>${n} ${t("局", "runs")}${n < 12 ? t(" · 样本少", " · Low sample") : ""}</small></span></button>`,
      )
      .join("") +
    `<small>${t("每项独立模拟双方后续走法，按胜加半和排序。样本有限，不代表实际胜率。点击预览。", "Each option is simulated separately and sorted by wins plus half draws. Small samples, not a forecast. Tap to preview.")}</small>`
  );
}
export class Advisor {
  rows: Estimate[] = [];
  status: "idle" | "pending" | "ready" | "failed" = "idle";
  private worker?: Worker;
  private timeout = 0;
  clear() {
    this.worker?.terminate();
    clearTimeout(this.timeout);
    this.rows = [];
    this.status = "idle";
  }
  run(worker: Worker, payload: unknown, ready: () => void) {
    this.clear();
    this.status = "pending";
    this.worker = worker;
    const finish = (rows: Estimate[]) => {
      if (this.worker !== worker || this.status !== "pending") return;
      worker.terminate();
      clearTimeout(this.timeout);
      this.status = rows.length ? "ready" : "failed";
      this.rows = rows;
      ready();
    };
    worker.onmessage = (e) => finish(e.data);
    worker.onerror = () => finish([]);
    this.timeout = window.setTimeout(() => finish([]), 12500);
    worker.postMessage(payload);
  }
  html(name: (m: string) => string, en: boolean) {
    if (this.status === "idle") return "";
    const message =
      this.status === "pending"
        ? en
          ? "Simulating alternatives…"
          : "正在模拟候选走法…"
        : en
          ? "Try again to compare moves."
          : "暂时无法比较，请重试。";
    return (
      '<div class="odds" aria-live="polite">' +
      (this.rows.length ? comparison(this.rows, name, en) : message) +
      "</div>"
    );
  }
}
