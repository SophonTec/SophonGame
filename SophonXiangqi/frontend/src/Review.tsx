import { t } from "./i18n";
import { handicapLabel } from "./handicap";
import { useEffect, useState } from "react";
import { api, ApiError, type Game } from "./api";
import Board from "./Board";
import { notationLabel } from "./Piece";
import { openPage } from "./navigation";
export type Candidate = {
  move: string;
  label: string;
  line: string[];
  note: string;
};
type Finding = {
  turn: number;
  played: string;
  played_label: string;
  category: string;
  title: string;
  advice: string;
  candidates: Candidate[];
};
type Job = {
  id: string;
  status: string;
  completed: number;
  total: number;
  findings: Finding[];
};
const active = (status: string) =>
  ["queued", "running", "waiting"].includes(status);
const labels: Record<string, string> = {
  queued: "等待分析",
  running: "正在回看",
  waiting: "稍后继续",
  completed: "复盘完成",
  cancelled: "已停止复盘",
  stale: "棋局已更新",
  failed: "本次复盘未完成",
};
export default function Review({ gameId }: { gameId: string }) {
  const [game, setGame] = useState<Game | null>(null),
    [position, setPosition] = useState<Game | null>(null),
    [turn, setTurn] = useState(0),
    [job, setJob] = useState<Job | null>(null),
    [error, setError] = useState(""),
    [starting, setStarting] = useState(false),
    [candidate, setCandidate] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<Game>("/games/" + gameId, undefined, controller.signal),
      api<Job | null>(`/games/${gameId}/review`, undefined, controller.signal),
    ])
      .then(([game, existing]) => {
        setGame(game);
        setJob(existing);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "棋谱未能打开。");
      });
    return () => controller.abort();
  }, [gameId]);
  useEffect(() => {
    if (!game) return;
    const controller = new AbortController();
    api<Game>(
      `/games/${gameId}/replay?turn=${turn}`,
      undefined,
      controller.signal,
    )
      .then((value) => {
        setPosition(value);
        setCandidate("");
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : "这一步未能打开。");
      });
    return () => controller.abort();
  }, [gameId, game, turn]);
  useEffect(() => {
    if (!job || !active(job.status)) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const poll = async () => {
      let delay = 1500;
      try {
        const result = await api<Job>(
          "/reviews/" + job.id,
          undefined,
          controller.signal,
        );
        if (alive) {
          setJob(result);
          if (!active(result.status)) return;
        }
      } catch (e) {
        if (controller.signal.aborted) return;
        delay =
          e instanceof ApiError ? Math.max(3000, e.retryAfter * 1000) : 4000;
        if (alive)
          setError("复盘仍会在后台保存。连接恢复后将继续显示进度。");
      }
      if (alive) timer = setTimeout(poll, delay);
    };
    timer = setTimeout(poll, 800);
    return () => {
      alive = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [job?.id, job?.status]);
  async function start() {
    if (!game || starting) return;
    setStarting(true);
    setError("");
    try {
      const latest =
        job?.status === "stale" ? await api<Game>("/games/" + gameId) : game;
      if (latest !== game) {
        setGame(latest);
        setTurn(0);
      }
      setJob(
        await api<Job>(`/games/${gameId}/review`, {
          expected_revision: latest.revision,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "复盘暂时未能开始。");
    } finally {
      setStarting(false);
    }
  }
  const finding = job?.findings.find((item) => item.turn === turn + 1);
  return (
    <section className="review-page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">{t("回看一局，多想一步。")}</div>
          <h1>{t("回到那一步，再想一次。")}</h1>
          {game && (
            <p className="handicap-summary">{handicapLabel(game.handicap)}</p>
          )}
        </div>
        <button onClick={() => openPage("play", gameId)}>
          {t("回到对局 ↗")}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {t(error)}
        </p>
      )}
      {game && position ? (
        <div className="review-layout">
          <section>
            <Board
              game={position}
              flipped={game.human_color === "b"}
              disabled
              onMove={() => {}}
              candidate={candidate}
            />
            <div className="replay-controls">
              <button
                disabled={turn === 0}
                onClick={() => setTurn(0)}
                aria-label={t("回到开局")}
              >
                ↤
              </button>
              <button
                disabled={turn === 0}
                onClick={() => setTurn((v) => v - 1)}
                aria-label={t("上一步")}
              >
                ←
              </button>
              <span>
                {turn} / {game.moves.length} {t("步")}
              </span>
              <button
                disabled={turn === game.moves.length}
                onClick={() => setTurn((v) => v + 1)}
                aria-label={t("下一步")}
              >
                →
              </button>
              <button
                disabled={turn === game.moves.length}
                onClick={() => setTurn(game.moves.length)}
                aria-label={t("到最新局面")}
              >
                ↦
              </button>
            </div>
            <input
              className="replay-range"
              type="range"
              aria-label={t("选择棋谱步数")}
              min="0"
              max={game.moves.length}
              value={turn}
              onChange={(e) => setTurn(Number(e.target.value))}
            />
          </section>
          <aside>
            <section className="review-summary">
              <span className="panel-label">{t("回看你的着法")}</span>
              <h2>
                {job ? t(labels[job.status]) : t("从棋谱中，发现一个新想法。")}
              </h2>
              <p>
                {t(
                  "复盘最多均匀选取 12 次你的着法，比较落子前后的局面。这是有限搜索下的抽样建议，不是整盘棋的完整判定。",
                )}
              </p>
              {job && (
                <>
                  <progress max={job.total} value={job.completed} />
                  <small>
                    {job.completed} / {job.total} {t("个位置已保存")}
                  </small>
                </>
              )}
              {(!job || !active(job.status)) && (
                <button
                  className="primary"
                  disabled={starting || game.moves.length === 0}
                  onClick={() => void start()}
                >
                  {starting
                    ? t("正在提交…")
                    : job?.status === "completed"
                      ? t("查看已保存的分析")
                      : t("开始复盘")}{" "}
                  ↗
                </button>
              )}
              {job && active(job.status) && (
                <button
                  onClick={async () => {
                    try {
                      setJob(await api<Job>(`/reviews/${job.id}/cancel`, {}));
                    } catch (e) {
                      setError(
                        e instanceof Error
                          ? e.message
                          : "暂时无法停止，请重试。",
                      );
                    }
                  }}
                >
                  {t("停止后台复盘")}
                </button>
              )}
              {job?.status === "stale" && (
                <p>{t("这盘棋有了新着法，请重新打开棋谱后再开始复盘。")}</p>
              )}
            </section>
            {finding && (
              <section className="finding-card">
                <span className="eyebrow">
                  {t("第{0}步", finding.turn)} ·{" "}
                  {notationLabel(finding.played_label)}
                </span>
                <h3>{t(finding.title)}</h3>
                <p>{t(finding.advice)}</p>
                {finding.candidates.map((item) => (
                  <button
                    className="candidate"
                    key={item.move}
                    onClick={() => setCandidate(item.move)}
                  >
                    <strong>{notationLabel(item.label)}</strong>
                    <span>{t(item.note)}</span>
                    <small>
                      {t("参考变化：")}{" "}
                      {item.line.join(" → ")}
                    </small>
                  </button>
                ))}
              </section>
            )}
            {!!job?.findings.length && (
              <section className="finding-list">
                <h3>{t("选择一个位置")}</h3>
                {[...job.findings]
                  .sort(
                    (a, b) =>
                      (a.category === "compare" ? 0 : 1) -
                        (b.category === "compare" ? 0 : 1) || a.turn - b.turn,
                  )
                  .map((item) => (
                    <button
                      className={
                        turn === item.turn - 1 ? "selected-finding" : ""
                      }
                      key={item.turn}
                      onClick={() => setTurn(item.turn - 1)}
                    >
                      <span>
                        {t("第{0}步", item.turn)}
                      </span>
                      <strong>{notationLabel(item.played_label)}</strong>
                      <small>{t(item.title)}</small>
                      <b>↗</b>
                    </button>
                  ))}
              </section>
            )}
          </aside>
        </div>
      ) : (
        <p role="status">{t("正在打开棋谱…")}</p>
      )}
    </section>
  );
}
