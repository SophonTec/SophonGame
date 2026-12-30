import { t } from "./i18n";
import { openingLabel } from "./handicap";
import { useEffect, useRef, useState } from "react";
import { Board } from "./Board";
import { mutate, operation, request, type Game } from "./api";
type Analysis = {
  turn: number;
  score_black: number;
  loss: number | null;
  advice: string;
  candidates: {
    move: string;
    score_black: number;
    winrate_black: number;
    line: string[];
  }[];
};
export default function Review({
  game,
  importNote,
}: {
  game: Game;
  importNote?: string;
}) {
  const [turn, setTurn] = useState(0);
  const [view, setView] = useState<Game | null>(null);
  const [moves, setMoves] = useState<[string, string][]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [depth, setDepth] = useState<"quick" | "deep">("quick");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [mistakes, setMistakes] = useState<Analysis[]>([]);
  const [checked, setChecked] = useState(0);
  const control = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, Analysis>());
  useEffect(() => {
    const controller = new AbortController();
    request<{ moves: [string, string][] }>(
      `/games/${game.id}/history`,
      {},
      controller.signal,
    )
      .then((data) => setMoves(data.moves))
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => {
      controller.abort();
      control.current?.abort();
    };
  }, [game.id]);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setAnalysis(cache.current.get(`${depth}:${turn}`) || null);
    request<Game>(
      `/games/${game.id}/replay?turn=${turn}`,
      {},
      controller.signal,
    )
      .then(setView)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [game.id, turn, depth]);
  async function evaluate(at: number, signal: AbortSignal) {
    const cached = cache.current.get(`${depth}:${at}`);
    if (cached) return cached;
    const result = await mutate<Analysis>(
      operation(`/games/${game.id}/analysis`, {
        expected_revision: game.revision,
        turn: at,
        depth,
      }),
      signal,
      setMessage,
    );
    cache.current.set(`${depth}:${at}`, result);
    return result;
  }
  async function analyze(scan = false) {
    if (busy) return;
    const controller = new AbortController();
    control.current = controller;
    setBusy(true);
    setError("");
    try {
      if (scan) {
        for (let at = checked; at <= game.move_number; at++) {
          setMessage("正在检查第 {0} / {1} 手…");
          const result = await evaluate(at, controller.signal);
          if (controller.signal.aborted) return;
          if ((result.loss || 0) >= 2)
            setMistakes((previous) => [
              ...previous.filter((item) => item.turn !== at),
              result,
            ]);
          setChecked(at + 1);
        }
        setMessage("全局检查完成");
      } else {
        setMessage("正在比较候选落点…");
        setAnalysis(await evaluate(turn, controller.signal));
        setMessage("");
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    try {
      const result = await request<{ sgf: string; filename: string }>(
        `/games/${game.id}/sgf`,
      );
      const url = URL.createObjectURL(
        new Blob([result.sgf], { type: "application/x-go-sgf;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = result.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{t("把一盘棋，重新想一遍")}</span>
          <h1>{t("复盘棋局")}</h1>
          <p className="handicap-summary">{openingLabel(game)}</p>
        </div>
        <button className="secondary" onClick={download}>
          {t("导出 SGF")}
        </button>
      </div>
      {importNote && (
        <p className="notice" role="status">
          {t(importNote)}
        </p>
      )}
      <div className="review-layout">
        <div>
          {view && (
            <Board
              board={view.board}
              color={view.current_player}
              last={view.last_move?.[1]}
              disabled
              coordinates
              onPlay={() => {}}
              recommendations={analysis?.candidates.map((item) => item.move)}
            />
          )}
          <div className="replay-controls">
            <input
              type="range"
              min="0"
              max={game.move_number}
              value={turn}
              disabled={busy}
              aria-label={t("复盘手数")}
              onChange={(e) => setTurn(Number(e.target.value))}
            />
            <button disabled={busy || turn === 0} onClick={() => setTurn(0)}>
              {t("开局")}
            </button>
            <button
              disabled={busy || turn === 0}
              onClick={() => setTurn(turn - 1)}
            >
              {t("上一手")}
            </button>
            <button
              disabled={busy || turn === game.move_number}
              onClick={() => setTurn(turn + 1)}
            >
              {t("下一手")}
            </button>
            <button
              disabled={busy || turn === game.move_number}
              onClick={() => setTurn(game.move_number)}
            >
              {t("终局")}
            </button>
            <span>
              {turn} / {game.move_number} {t("手")}
            </span>
          </div>
          <div className="move-history" aria-label={t("棋谱着手")}>
            {moves.map(([color, move], i) => (
              <button
                key={i}
                className={turn === i + 1 ? "current" : ""}
                disabled={busy}
                onClick={() => setTurn(i + 1)}
              >
                {i + 1} · {color === "B" ? t("黑") : t("白")}{" "}
                {move === "pass" ? t("停手") : move}
              </button>
            ))}
          </div>
        </div>
        <aside className="review-panel">
          <h2>{t("这一手，还能怎样下")}</h2>
          <p className="muted">
            {t("先观察气与连接，再比较候选点。目差估计帮助你比较棋步的得失。")}
          </p>
          <div className="segmented">
            <button
              aria-pressed={depth === "quick"}
              disabled={busy}
              onClick={() => {
                setDepth("quick");
                setChecked(0);
                setMistakes([]);
              }}
            >
              {t("快速复盘")}
            </button>
            <button
              aria-pressed={depth === "deep"}
              disabled={busy}
              onClick={() => {
                setDepth("deep");
                setChecked(0);
                setMistakes([]);
              }}
            >
              {t("深入研习")}
            </button>
          </div>
          <button
            className="primary full"
            style={{ marginTop: 20 }}
            disabled={busy || !view}
            onClick={() => analyze()}
          >
            {busy ? t(message, checked, game.move_number) : t("分析当前局面")}
          </button>
          {analysis && (
            <>
              <div className="score-label">
                {t("{0}方约领先 {1} 目", analysis.score_black >= 0 ? t("黑") : t("白"), Math.abs(analysis.score_black).toFixed(1))}
              </div>
              <ol className="analysis-list">
                {analysis.candidates.map((item, i) => (
                  <li key={item.move}>
                    <span>
                      {i + 1}. {item.move === "pass" ? t("停一手") : item.move}
                    </span>
                    <small>
                      {t("黑方胜率约 {0}%", (item.winrate_black * 100).toFixed(0))}
                    </small>
                  </li>
                ))}
              </ol>
              {analysis.loss !== null && (
                <p className="muted">
                  {t("刚才一手的估计损失 {0} 目", analysis.loss.toFixed(1))}
                </p>
              )}
              <p className="feedback">{t(analysis.advice)}</p>
            </>
          )}
          <button
            className="secondary full"
            disabled={busy || checked > game.move_number}
            onClick={() => analyze(true)}
          >
            {checked > game.move_number
              ? t("全局检查已完成")
              : checked
                ? t("继续检查（{0}/{1}）", checked - 1, game.move_number)
                : t("寻找关键失误")}
          </button>
          {busy && (
            <button
              className="text-button"
              onClick={() => {
                control.current?.abort();
                setMessage("检查已暂停，可继续。");
              }}
            >
              {t("暂停分析")}
            </button>
          )}
          {mistakes.length > 0 && (
            <div>
              <h2>{t("值得再想一想")}</h2>
              <ol className="analysis-list">
                {mistakes.map((item) => (
                  <li key={item.turn}>
                    <button disabled={busy} onClick={() => setTurn(item.turn)}>
                      {t("第 {0} 手", item.turn)}
                    </button>
                    <small>
                      {t("约损失 {0} 目", item.loss ?? 0)}
                    </small>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {error && (
            <div className="notice" role="alert">
              {t(error)}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
