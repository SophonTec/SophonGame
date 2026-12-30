import {accountURL,watchAccount} from "./ladder"
import "./room.css"
import {Rating, assist} from './Rating'
import LanguageSwitch from "./LanguageSwitch";
import { t, useLocale } from "./i18n";
import { handicaps, handicapLabel, previewSquares } from "./handicap";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, ApiError, storage, type Game } from "./api";
import Board from "./Board";
import Piece from "./Piece";
import { currentPage, openPage, pageHref, type Page } from "./navigation";
import { embedded, observeFrameHeight } from "./transport";

const Learn = lazy(() => import("./Learn"));
const Review = lazy(() => import("./Review"));
const PrivacyControls = lazy(() => import("./PrivacyControls"));
const labels: Record<string, string> = {
  beginner: "入门",
  practice: "练习 · 业余高手",
  challenge: "挑战",
};
const preview: Game = {
  id: "preview",
  revision: 0,
  variant: "chess",
  fen: "",
  squares: "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR"
    .split("")
    .map((c) => (c === "." ? null : c)),
  turn: "w",
  human_color: "w",
  difficulty: "beginner",
  moves: [],
  notation: [],
  legal_moves: [],
  last_move: null,
  in_check: false,
  check_square: null,
  finished: false,
  outcome: null,
  claim_draw: false,
  claim_moves: [],
};
export default function App() {
  const language = useLocale();
  useEffect(()=>{if(!embedded)return watchAccount()},[])
  const route = currentPage();
  const [game, setGame] = useState<Game | null>(null),
    [list, setList] = useState<Game[]>([]),
    [cursor, setCursor] = useState<number | null>(null);
  const [hint, setHint] = useState<{
      advice: string;
      candidates: { move: string; label: string; note: string; wdl?: number[] | null }[];
    } | null>(null),
    [hintBusy, setHintBusy] = useState(false),
    [candidate, setCandidate] = useState("");
  const [error, setError] = useState(""),
    [working, setWorking] = useState(false),
    [thinking, setThinking] = useState(false),
    [loaded, setLoaded] = useState(false);
  const [color, setColor] = useState<"w" | "b">("w"),
    [difficulty, setDifficulty] = useState("beginner"),
    [handicap, setHandicap] = useState("none"),
    [flipped, setFlipped] = useState(false);
  const [sound, setSound] = useState(storage.get("sound") === "true"),
    [contrast, setContrast] = useState(storage.get("contrast") === "true");
  const [claimMove, setClaimMove] = useState(""),
    [confirm, setConfirm] = useState<"resign" | null>(null),
    [retry, setRetry] = useState(0);
  const hintRequest = useRef(0);
  const abort = useRef<AbortController | null>(null),
    audio = useRef<AudioContext | null>(null),
    revision = useRef(-1);
  const remember = useCallback((value: Game) => {
    hintRequest.current++;
    setGame(value);
    setHint(null);
    setCandidate("");
    if (!embedded) storage.set("game", value.id);
  }, []);
  useEffect(observeFrameHeight, []);
  useEffect(() => {
    document.title = t("国际象棋") + " · Sophon Chess";
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = t("在一局国际象棋中练习思考。与电脑对弈，学习规则，回看自己的棋谱。");
  }, [language]);
  useEffect(() => {
    document.documentElement.classList.toggle("high-contrast", contrast);
    storage.set("contrast", String(contrast));
  }, [contrast]);
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    async function load() {
      try {
        if (route.page === "games") {
          const data = await api<{ games: Game[]; next_cursor: number | null }>(
            "/games",
            undefined,
            controller.signal,
          );
          if (alive) {
            setList(data.games);
            setCursor(data.next_cursor);
          }
        } else if (route.page === "play") {
          const id = route.gameId || (!embedded ? storage.get("game") : null);
          if (id) {
            const value = await api<Game>(
              "/games/" + id,
              undefined,
              controller.signal,
            );
            if (alive) {
              remember(value);
              setColor(value.human_color);
              setDifficulty(value.difficulty);
              setHandicap(value.handicap ?? "none");
              setFlipped(value.human_color === "b");
            }
          }
        }
      } catch (e) {
        if (alive && !(e instanceof DOMException)) {
          if (e instanceof ApiError && [401, 404].includes(e.status)) {
            storage.set("game", "");
          } else
            setError(
              e instanceof Error ? e.message : "棋局未能打开，请重试。",
            );
        }
      } finally {
        if (alive) setLoaded(true);
      }
    }
    void load();
    return () => {
      alive = false;
      controller.abort();
    };
  }, [route.page, route.gameId, remember]);
  useEffect(() => {
    if (
      !game ||
      game.finished ||
      game.turn === game.human_color ||
      working ||
      route.page !== "play"
    )
      return;
    const controller = new AbortController();
    abort.current = controller;
    let active = true;
    setThinking(true);
    async function respond() {
      try {
        const result = await api<Game>(
          `/games/${game!.id}/ai-move`,
          { expected_revision: game!.revision },
          controller.signal,
        );
        if (active) {
          remember(result);
          setError("");
        }
      } catch (e) {
        if (active && !(e instanceof DOMException))
          setError(
            e instanceof Error ? e.message : "电脑暂时无法落子，请重试。",
          );
      } finally {
        if (active) setThinking(false);
      }
    }
    void respond();
    return () => {
      active = false;
      controller.abort();
      setThinking(false);
    };
  }, [game?.id, game?.revision, working, retry, route.page, remember]);
  useEffect(() => {
    if (!game) return;
    if (
      revision.current >= 0 &&
      game.revision > revision.current &&
      sound &&
      audio.current
    ) {
      const ctx = audio.current,
        osc = ctx.createOscillator(),
        gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 420;
      gain.gain.setValueAtTime(0.04, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    }
    revision.current = game.revision;
  }, [game?.revision, sound]);
  async function act(action: string, body: object = {}) {
    if (working) return;
    abort.current?.abort();
    setWorking(true);
    setError("");
    try {
      const result = await api<Game>(
        action === "create" ? "/games" : `/games/${game!.id}/${action}`,
        action === "create"
          ? body
          : { expected_revision: game!.revision, ...body },
      );
      if (action === "create") {
        // Keep the saved game selected across language changes and reloads.
        openPage("play", result.id);
      } else { if(action==="undo")assist(result.id); remember(result); }
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作未完成，请重试。");
      if (game)
        try {
          remember(await api<Game>("/games/" + game.id));
        } catch {
          /* Keep the visible game until a successful reload. */
        }
    } finally {
      setWorking(false);
    }
  }
  async function download() {
    if (!game) return;
    try {
      const data = await api<{
        content: string;
        filename: string;
        mime: string;
      }>(`/games/${game.id}/export`);
      const url = URL.createObjectURL(
        new Blob([data.content], { type: data.mime }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = data.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "棋谱未能下载。");
    }
  }
  function nav(page: Page) {
    return (e: React.MouseEvent) => {
      e.preventDefault();
      openPage(page);
    };
  }
  const shown = game || {
      ...preview,
      human_color: color,
      difficulty,
      handicap,
      squares: previewSquares(preview.squares, color, handicap),
    },
    myTurn = game && !game.finished && game.turn === game.human_color;
  const status = game?.outcome
    ? `${t(game.outcome.label)} · ${game.outcome.result}`
    : game?.in_check
      ? t("王被将军了，请先解除将军")
      : thinking
        ? t("电脑正在思考…")
        : myTurn
          ? t("轮到你走棋")
          : game
            ? t("等待电脑落子")
            : t("选择颜色，开始第一局");
  return (
    <div className="app-shell">
      <header className={embedded ? "site-header" : "site-header standalone"}>
        <a href={pageHref("play")} onClick={nav("play")} className="brand">
          <span className="brand-mark">
            S<span>✦</span>
          </span>
          <span>
            SOPHON <b>CHESS</b>
            <small>{t("国际象棋")}</small>
          </span>
        </a>
        <nav aria-label={t("主导航")}>
          <a
            className={route.page === "play" ? "active" : ""}
            href={pageHref("play")}
            onClick={nav("play")}
          >
            {t("对弈")}
          </a>
          <a
            className={route.page === "learn" ? "active" : ""}
            href={pageHref("learn")}
            onClick={nav("learn")}
          >
            {t("学棋")}
          </a>
          <a
            className={route.page === "games" ? "active" : ""}
            href={pageHref("games")}
            onClick={nav("games")}
          >
            {t("我的棋谱")}
          </a>
          {!embedded && (
            <a className="lobby-link" href={`https://boardgame.sophontex.com/?lang=${language}`}>
              {language === "en" ? "← Game Room" : "← 游戏大厅"}
            </a>
          )}
        </nav>
        <div className="header-actions">
          {embedded && <span className="header-note">{t("落子之间，学会思考。")}</span>}
          {!embedded && <><a className="room-join" href={accountURL("chess",language==="en")} target="_blank" rel="noopener noreferrer"><span>{language==="en"?"Sign up":"注册 / 登录"}</span><span>{language==="en"?"Account":"我的账户"}</span></a><LanguageSwitch /></>}
        </div>
      </header>
      <main>
        {route.page === "learn" ? (
          <Suspense fallback={<p role="status">{t("正在打开课程…")}</p>}>
            <Learn />
          </Suspense>
        ) : route.page === "review" && route.gameId ? (
          <Suspense fallback={<p role="status">{t("正在打开复盘…")}</p>}>
            <Review gameId={route.gameId} />
          </Suspense>
        ) : route.page === "games" ? (
          <section className="library">
            <div className="eyebrow">{t("我的对局")}</div>
            <h1>{t("每一局，都值得回看。")}</h1>
            <p>{t("打开棋谱，继续对弈或回顾走过的每一步。")}</p>
            {error && (
              <p role="alert" className="error">
                {t(error)}
              </p>
            )}
            {loaded && list.length === 0 ? (
              <div className="empty-state">
                <Piece piece="N" />
                <h2>{t("你的第一盘棋，从这里开始。")}</h2>
                <button className="primary" onClick={() => openPage("play")}>
                  {t("开始对弈")}
                </button>
              </div>
            ) : (
              <div className="game-list">
                {list.map((item) => (
                  <button
                    className="game-card"
                    key={item.id}
                    onClick={() => openPage("play", item.id)}
                  >
                    <Piece piece={item.human_color === "w" ? "K" : "k"} />
                    <span>
                      <strong>
                        {item.human_color === "w" ? t("执白") : t("执黑")} ·{" "}
                        {t(labels[item.difficulty])}
                      </strong>
                      <small>{handicapLabel(item.handicap)}</small>
                      <small>
                        {Math.ceil(item.moves.length / 2)} {t("回合 ·")}{" "}
                        {t(item.outcome?.label || "进行中")}
                      </small>
                    </span>
                    <span className="arrow">↗</span>
                  </button>
                ))}
              </div>
            )}
            {cursor && (
              <button
                onClick={async () => {
                  try {
                    const data = await api<{
                      games: Game[];
                      next_cursor: number | null;
                    }>(`/games?before=${cursor}`);
                    setList((v) => [...v, ...data.games]);
                    setCursor(data.next_cursor);
                  } catch (e) {
                    setError(
                      e instanceof Error ? e.message : "暂时无法载入。",
                    );
                  }
                }}
              >
                {t("更多棋谱")}
              </button>
            )}
            <Suspense fallback={null}>
              <PrivacyControls
                games={list}
                onDeleted={(id) =>
                  setList((items) => items.filter((item) => item.id !== id))
                }
              />
            </Suspense>
          </section>
        ) : (
          <>
            <div className="page-intro">
              <div>
                <div className="eyebrow">{t("多想一步，走好下一步。")}</div>
                <h1>{t("下一步，交给你。")}</h1>
              </div>
              <span className="intro-tag">
                <i /> {t("与电脑对弈")}
              </span>
            </div>
            <div className="play-layout">
              <section className="board-section" aria-label={t("对弈区")}>
                <div className="player-strip">
                  <span className="avatar">
                    <Piece piece={shown.human_color === "w" ? "k" : "K"} />
                  </span>
                  <div>
                    <strong>{t("Sophon 棋手")}</strong>
                    <small>
                      {t(labels[shown.difficulty])} ·{" "}
                      {shown.human_color === "w" ? t("黑方") : t("白方")}
                    </small>
                  </div>
                  <span className={"turn-tag " + (thinking ? "pulsing" : "")}>
                    {thinking ? t("思考中") : t("电脑")}
                  </span>
                </div>
                <p className="handicap-summary">
                  {handicapLabel(shown.handicap)}
                </p>
                <Board
                  game={shown}
                  candidate={candidate}
                  flipped={flipped}
                  disabled={!myTurn || working}
                  onMove={(move) => void act("moves", { move })}
                />
                <div className="player-strip bottom-player">
                  <span className="avatar learner">
                    <Piece piece={shown.human_color === "w" ? "K" : "k"} />
                  </span>
                  <div>
                    <strong>{t("你")}</strong>
                    <small>
                      {shown.human_color === "w"
                        ? t("白方先行")
                        : t("黑方后行")}{" "}
                      {t("· 不限时")}
                    </small>
                  </div>
                  <span className="turn-tag">
                    {myTurn ? t("轮到你") : t("练习对局")}
                  </span>
                </div>
                <div className="board-tools">
                  <button
                    onClick={() => setFlipped((v) => !v)}
                    aria-label={t("翻转棋盘")}
                  >
                    {t("⇅ 翻转棋盘")}
                  </button>
                  <button
                    aria-pressed={sound}
                    onClick={() => {
                      if (!sound) {
                        audio.current ||= new AudioContext();
                        void audio.current.resume();
                      }
                      setSound((v) => {
                        storage.set("sound", String(!v));
                        return !v;
                      });
                    }}
                  >
                    {sound ? t("♪ 声音开") : t("♪ 声音关")}
                  </button>
                  <button
                    aria-pressed={contrast}
                    onClick={() => setContrast((v) => !v)}
                  >
                    {t("◐ 高对比")}
                  </button>
                </div>
              </section>
              <aside className="side-panel">
                <section className="status-panel">
 <Rating game={game} english={language==="en"} />
                  <div className="panel-label">
                    <span>{t("这一局")}</span>
                    <span>
                      {game
                        ? t("{0} 回合", Math.ceil(game.moves.length / 2))
                        : t("准备开始")}
                    </span>
                  </div>
                  <h2 aria-live="polite">{status}</h2>
                  <p>
                    {game?.finished
                      ? t("可以保存棋谱，也可以开始新的一局。")
                      : game?.in_check
                        ? t("移动王、挡住攻击，或吃掉将军的棋子。")
                        : t(
                            "点击棋子，查看它可以到达的位置。每次落子前，先看看对手的威胁。",
                          )}
                  </p>
                  {error && (
                    <div className="error" role="alert">
                      {t(error)}
                      {game &&
                        game.turn !== game.human_color &&
                        !game.finished && (
                          <button
                            disabled={thinking}
                            onClick={() => {
                              setError("");
                              setRetry((v) => v + 1);
                            }}
                          >
                            {t("重试电脑落子")}
                          </button>
                        )}
                    </div>
                  )}
                  {game && (
                    <div className="action-grid">
                      <button
                        disabled={working || !game.moves.length}
                        onClick={() => void act("undo")}
                      >
                        {t("↶ 悔棋")}
                      </button>
                      <button onClick={() => void download()}>
                        {t("↓ 保存棋谱")}
                      </button>
                    </div>
                  )}
                  {game &&
                    !game.finished &&
                    (game.claim_draw || game.claim_moves.length > 0) && (
                      <div className="draw-controls">
                        {!game.claim_draw && (
                          <label>
                            {t("声明下一步着法")}
                            <select
                              value={claimMove}
                              onChange={(e) => setClaimMove(e.target.value)}
                            >
                              <option value="">{t("选择着法")}</option>
                              {game.claim_moves.map((m) => (
                                <option key={m}>{m}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        <button
                          disabled={
                            working ||
                            !myTurn ||
                            (!game.claim_draw && !claimMove)
                          }
                          onClick={() =>
                            void act(
                              "claim-draw",
                              claimMove ? { move: claimMove } : {},
                            )
                          }
                        >
                          {t("声明和棋")}
                        </button>
                      </div>
                    )}
                  {game && (
                    <div className="analysis-actions">
                      <button
                        disabled={!myTurn || working || hintBusy}
                        onClick={async () => {
                          setHintBusy(true);
                          setError("");
                          const ticket = hintRequest.current;
                          try {
                            const result = await api<{
                              advice: string;
                              candidates: {
                                move: string;
                                label: string;
                                note: string; wdl?: number[] | null;
                              }[];
                            }>(`/games/${game.id}/hint`, {
                              expected_revision: game.revision,
                            });
                            if (ticket === hintRequest.current) {
                              assist(game.id); setHint(result);
                              setCandidate(result.candidates[0]?.move || "");
                            }
                          } catch (e) {
                            if (ticket === hintRequest.current)
                              setError(
                                e instanceof Error
                                  ? e.message
                                  : "提示暂时未能打开。",
                              );
                          } finally {
                            setHintBusy(false);
                          }
                        }}
                      >
                        {hintBusy ? t("正在寻找…") : t("给我一个提示")}
                      </button>
                      <button
                        disabled={!game.moves.length}
                        onClick={() => openPage("review", game.id)}
                      >
                        {t("回看棋谱 ↗")}
                      </button>
                    </div>
                  )}
                  {hint && (
                    <div className="hint-card">
                      <p>{t(hint.advice)}</p>
                      {hint.candidates.map((item) => (
                        <button
                          className="candidate"
                          key={item.move}
                          onClick={() => setCandidate(item.move)}
                        >
                          <strong>{item.label}</strong>
                          <span>{t(item.note)}</span>
                          {item.wdl && <small className="engine-odds">
                            {language==="en"?"Engine estimate · Win / Draw / Loss ":"引擎估算 · 胜 / 和 / 负 "}
                            {item.wdl.map(v=>v/10+"%").join(" / ")}
                          </small>}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
                <section className="setup-panel">
                  <div className="panel-label">{t("开始一盘新棋")}</div>
                  <div
                    className="color-options"
                    role="group"
                    aria-label={t("选择执子")}
                  >
                    <button
                      className={color === "w" ? "chosen" : ""}
                      aria-pressed={color === "w"}
                      onClick={() => setColor("w")}
                    >
                      <Piece piece="K" />
                      {t("执白 · 先行")}
                    </button>
                    <button
                      className={color === "b" ? "chosen" : ""}
                      aria-pressed={color === "b"}
                      onClick={() => setColor("b")}
                    >
                      <Piece piece="k" />
                      {t("执黑 · 后行")}
                    </button>
                  </div>
                  <label className="level-label" htmlFor="difficulty">
                    {t("对手难度")}
                  </label>
                  <select
                    id="difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value)}
                  >
                    {Object.entries(labels).map(([id, label]) => (
                      <option value={id} key={id}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                  <label className="level-label" htmlFor="handicap">
                    {t("让棋程度")}
                  </label>
                  <select
                    id="handicap"
                    value={handicap}
                    disabled={working}
                    onChange={(e) => setHandicap(e.target.value)}
                  >
                    {handicaps.map((id) => (
                      <option value={id} key={id}>
                        {handicapLabel(id)}
                      </option>
                    ))}
                  </select>
                  <p className="save-note">
                    {t("只改变开局优势，AI 棋力保持不变。")}
                  </p>
                  <button
                    className="primary start-button"
                    disabled={working || !loaded}
                    onClick={() =>
                      void act("create", {
                        human_color: color,
                        difficulty,
                        handicap,
                      })
                    }
                  >
                    {working
                      ? t("正在保存…")
                      : game
                        ? t("开启新对局")
                        : t("开始对弈")}
                    <span>↗</span>
                  </button>
                  <small className="save-note">
                    {game
                      ? t("当前棋局会保留在「我的棋谱」中。")
                      : embedded
                        ? t("棋谱将保存在你的学生账户中。")
                        : t("棋谱保存在本浏览器的会话中，有效期 30 天。")}
                  </small>
                </section>
                <section className="moves-panel">
                  <div className="panel-label">
                    <span>{t("着法记录")}</span>
                    <span>
                      {game?.moves.length || 0} {t("步")}
                    </span>
                  </div>
                  {!game?.moves.length ? (
                    <div className="no-moves">
                      {t("棋盘已就绪，故事由你开始。")}
                    </div>
                  ) : (
                    <div className="moves-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>{t("回合")}</th>
                            <th>{t("白方")}</th>
                            <th>{t("黑方")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Array.from(
                            { length: Math.ceil(game.notation.length / 2) },
                            (_, i) => (
                              <tr key={i}>
                                <td>{i + 1}.</td>
                                <td>{game.notation[i * 2]}</td>
                                <td>{game.notation[i * 2 + 1] || "—"}</td>
                              </tr>
                            ),
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {game && !game.finished && (
                    <button
                      className="resign text-button"
                      onClick={() => setConfirm("resign")}
                    >
                      {t("结束本局 · 认输")}
                    </button>
                  )}
                </section>
              </aside>
            </div>
          </>
        )}
      </main>
      <footer>
        <span>SOPHON CHESS</span>
        <span>{t("认真下一步，也享受每一步。")}</span>
        {embedded ? (
          <span>{t("棋谱保存至当前学生账户")}</span>
        ) : (
          <a
            href="https://www.sophontex.com/student/chess"
            target="_blank"
            rel="noreferrer"
          >
            {t("在学生账户中保存成长 ↗")}
          </a>
        )}
      </footer>
      {confirm && (
        <div className="modal-backdrop">
          <div
            className="confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("确认认输")}
          >
            <h2>{t("结束这盘棋？")}</h2>
            <p>{t("棋谱会保留，之后仍可以回看。")}</p>
            <div className="action-grid">
              <button onClick={() => setConfirm(null)}>{t("继续对弈")}</button>
              <button
                className="primary"
                onClick={() => {
                  setConfirm(null);
                  void act("resign");
                }}
              >
                {t("确认认输")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
