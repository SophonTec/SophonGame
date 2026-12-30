import {accountURL,watchAccount} from "./ladder"
import "./room.css"
import {Rating, assist} from './Rating'
import LanguageSwitch from "./LanguageSwitch";
import { t, useLocale } from "./i18n";
import { handicaps, handicapLabel, komiLabel, openingLabel, previewBoard } from "./handicap";
import { observeFrameHeight } from "./transport";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ApiError,
  embedded,
  levels,
  mutate,
  operation,
  request,
  session,
  storage,
  type Color,
  type Difficulty,
  type Game,
  type Operation,
} from "./api";
import { Board } from "./Board";
import { currentPage, openPage, pageHref, type Page } from "./navigation";
const Learn = lazy(() => import("./Learn"));
const Review = lazy(() => import("./Review"));
const route = currentPage();
function levelName(difficulty: Difficulty = "challenge") {
  return t(levels.find((level) => level.id === difficulty)?.name ?? "");
}

export function App() {
  const language = useLocale();
  useEffect(()=>{if(!embedded)return watchAccount()},[])
  useEffect(observeFrameHeight, []);
  useEffect(() => {
    document.title = `${{ play: t("AI 对弈"), learn: t("学习围棋"), games: t("我的棋局"), review: t("棋局复盘") }[route.page]} · Sophon Go`;
    document.documentElement.lang = language === "en" ? "en" : "zh-CN";
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = t("Sophon Go 十九路 AI 对弈。与 AI 下棋、保存棋谱、赛后复盘，也可进入独立课程学习围棋。");
  }, [language]);
  const tab = route.page;
  const [game, setGame] = useState<Game | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [size, setSize] = useState(19);
  const [color, setColor] = useState<Color>("B");
  const [difficulty, setDifficulty] = useState<Difficulty>("challenge");
  const [handicap, setHandicap] = useState(0);
  const [komi, setKomi] = useState("7.5");
  const komiValue = Number(komi);
  const validKomi = komi.trim() !== "" && Number.isFinite(komiValue) && Math.abs(komiValue) <= 50 && Number.isInteger(komiValue * 2);
  const [coordinates, setCoordinates] = useState(true);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [failed, setFailed] = useState<Operation | null>(null);
  const [confirm, setConfirm] = useState<"resign" | "new" | "pass" | null>(
    null,
  );
  const [importNote] = useState(() =>
    route.gameId ? storage.get(`sophon-go-import-${route.gameId}`) || "" : "",
  );
  const dialogRef = useRef<HTMLElement | null>(null);
  const [scope, setScope] = useState("device");
  const control = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const busyRef = useRef(false);
  const active = useRef<Game | null>(null);
  const scopeRef = useRef("device");
  const accept = useCallback((value: Game) => {
    active.current = value;
    setGame(value);
    storage.set(`sophon-go-active-${scopeRef.current}`, value.id);
    if (value.board_size === 19)
      storage.set(`sophon-go-active19-${scopeRef.current}`, value.id);
  }, []);
  useEffect(() => {
    if (!confirm) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setConfirm(null);
      }
      if (event.key !== "Tab") return;
      const buttons =
        dialogRef.current?.querySelectorAll<HTMLButtonElement>("button");
      if (!buttons?.length) return;
      const first = buttons[0],
        last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [confirm]);
  function stop() {
    generation.current++;
    control.current?.abort();
    control.current = null;
    busyRef.current = false;
    setBusy(false);
    setFailed(null);
    setMessage("");
  }
  const execute = useCallback(
    async (op: Operation, thinking = false) => {
      if (busyRef.current) return;
      const stamp = ++generation.current;
      const controller = new AbortController();
      control.current = controller;
      busyRef.current = true;
      setBusy(true);
      setError("");
      setFailed(null);
      setMessage(thinking ? "对手正在思考…" : "正在保存…");
      try {
        const value = await mutate<Game>(op, controller.signal, setMessage);
        if (stamp === generation.current) {
          if(op.path.endsWith("/takeback"))assist(value.id)
          // Bind the URL to the saved game so a language switch can reload it.
          if (op.path === "/games") openPage("play", value.id);
          else accept(value);
        }
      } catch (err) {
        if (stamp !== generation.current || controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : "操作暂时未完成，请重试。",
        );
        setFailed(op);
        if (err instanceof ApiError && err.status === 409 && active.current) {
          const value = await request<Game>(
            `/games/${active.current.id}`,
            {},
            controller.signal,
          ).catch(() => null);
          if (value && stamp === generation.current) accept(value);
          setFailed(null);
        }
      } finally {
        if (stamp === generation.current) {
          busyRef.current = false;
          setBusy(false);
          setMessage("");
        }
      }
    },
    [accept],
  );
  const load = useCallback(
    async (id: string) => {
      const stamp = ++generation.current;
      control.current?.abort();
      const controller = new AbortController();
      control.current = controller;
      busyRef.current = true;
      setBusy(true);
      setError("");
      setFailed(null);
      try {
        const value = await request<Game>(
          `/games/${id}`,
          {},
          controller.signal,
        );
        if (stamp === generation.current) accept(value);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "读取棋局失败。");
          active.current = null;
          setGame(null);
        }
      } finally {
        if (stamp === generation.current) {
          busyRef.current = false;
          setBusy(false);
        }
      }
    },
    [accept],
  );
  useEffect(() => {
    let alive = true;
    session()
      .then((identity) => {
        if (!alive) return;
        scopeRef.current = identity.scope;
        setScope(identity.scope);
        try {
          const setup = JSON.parse(storage.get(`sophon-go-setup-${identity.scope}`) || "null");
          if (setup && [9, 13, 19].includes(setup.board_size) &&
              ["B", "W"].includes(setup.human_color) && levels.some(level => level.id === setup.difficulty) &&
              handicaps.includes(setup.handicap) && (!setup.handicap || setup.human_color === "B") &&
              typeof setup.komi === "number" && Math.abs(setup.komi) <= 50 && Number.isInteger(setup.komi * 2)) {
            setSize(setup.board_size); setColor(setup.human_color); setDifficulty(setup.difficulty);
            setHandicap(setup.handicap); setKomi(String(setup.komi));
          }
        } catch { /* Ignore invalid local preferences; saved games remain server-authoritative. */ }
        const saved =
          route.gameId ||
          (tab === "play"
            ? storage.get(`sophon-go-active19-${identity.scope}`)
            : null);
        if (saved) void load(saved);
        if (tab === "games") void listing();
      })
      .catch((err) => {
        if (alive) setError(err.message);
      });
    return () => {
      alive = false;
      control.current?.abort();
    };
  }, [load]);
  useEffect(() => {
    if (
      tab === "play" &&
      game?.status === "playing" &&
      game.current_player !== game.human_color &&
      !busyRef.current &&
      !error
    ) {
      void execute(
        operation(`/games/${game.id}/ai-move`, {
          expected_revision: game.revision,
        }),
        true,
      );
    }
  }, [game, tab, error, execute]);
  useEffect(() => {
    const refresh = () => {
      if (
        document.visibilityState === "visible" &&
        active.current &&
        !busyRef.current &&
        tab === "play"
      )
        void load(active.current.id);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [tab, load]);
  async function listing(append = false) {
    setError("");
    try {
      const result = await request<{
        games: Game[];
        next_cursor: number | null;
      }>(`/games?limit=20${append && cursor ? `&before=${cursor}` : ""}`);
      setGames((previous) =>
        append ? [...previous, ...result.games] : result.games,
      );
      setCursor(result.next_cursor);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  function navigate(next: Page, id?: string) {
    stop();
    openPage(next, id || (next === "review" ? game?.id : undefined));
  }
  const play = useCallback(
    (move: string) => {
      const value = active.current;
      if (
        value?.status === "playing" &&
        value.current_player === value.human_color
      ) {
        void execute(
          operation(`/games/${value.id}/moves`, {
            expected_revision: value.revision,
            move,
          }),
        );
      }
    },
    [execute],
  );
  function action(name: string) {
    if (!game) return;
    setConfirm(null);
    void execute(
      operation(`/games/${game.id}/${name}`, {
        expected_revision: game.revision,
      }),
    );
  }
  function reset() {
    stop();
    if (game) {
      const setup = { board_size: game.board_size, human_color: game.human_color,
        difficulty: game.difficulty || "challenge", handicap: game.handicap || 0, komi: game.komi };
      storage.set(`sophon-go-setup-${scope}`, JSON.stringify(setup));
      setSize(setup.board_size); setColor(setup.human_color); setDifficulty(setup.difficulty);
      setHandicap(setup.handicap); setKomi(String(setup.komi));
    }
    setGame(null);
    active.current = null;
    setError("");
    setConfirm(null);
    storage.remove(`sophon-go-active-${scope}`);
    storage.remove(`sophon-go-active19-${scope}`);
    if (tab !== "play" || route.gameId) openPage("play");
  }
  const boardSize = game?.board_size || size;

  type Candidate={move:string;winrate_black:number}
  const [advice,setAdvice]=useState<{key:string;rows:Candidate[];selected?:string}>()
  const turnKey=game?.id+":"+game?.revision
  const tips=advice?.key===turnKey?advice:undefined
  async function hint(){
    if(!game||busyRef.current)return
    const controller=new AbortController()
    control.current=controller
    busyRef.current=true
    setBusy(true)
    setError("")
    setMessage("对手正在思考…")
    try{
      const {candidates}=await mutate<{candidates:Candidate[]}>(
        operation(`/games/${game.id}/analysis`,{expected_revision:game.revision,turn:game.move_number,depth:"quick"}),
        controller.signal,setMessage)
      if(controller.signal.aborted||active.current!==game)return
      const rows=candidates.filter(c=>Number.isFinite(c.winrate_black)&&c.winrate_black>=0&&c.winrate_black<=1).slice(0,3)
      if(!rows.length)throw Error()
      assist(game.id)
      setAdvice({key:turnKey,rows})
    }catch{
      if(!controller.signal.aborted)setError(language==="en"?"Try hints again in a moment.":"暂时无法获取提示，请稍后再试。")
    }finally{
      if(!controller.signal.aborted){busyRef.current=false;setBusy(false);setMessage("")}
    }
  }
  const finished = game?.status === "finished";
  const resultLabel =
    game?.result?.winner === "draw"
      ? t("这盘棋和棋")
      : game?.result?.winner === game?.human_color
        ? t("你赢得了这盘棋")
        : t("这盘棋，对手胜出");
  return (
    <div className={`app ${embedded ? "embedded" : ""}`}>
      <header className={embedded ? "topbar" : "topbar standalone"}>
        <a
          className="brand"
          href={pageHref("play")}
          onClick={(e) => {
            e.preventDefault();
            navigate("play");
          }}
          aria-label={t("Sophon Go 围棋首页")}
        >
          <span className="brand-stones" aria-hidden="true" />
          <span>
            Sophon <b>Go</b>
          </span>
        </a>
        <nav aria-label={t("围棋导航")}>
          {(["play", "learn", "games"] as const).map((item, i) => (
            <a
              key={item}
              href={pageHref(item)}
              aria-current={
                tab === item || (tab === "review" && item === "games")
                  ? "page"
                  : undefined
              }
              className={
                tab === item || (tab === "review" && item === "games")
                  ? "selected"
                  : ""
              }
              onClick={(event) => {
                if (
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                event.preventDefault();
                navigate(item);
              }}
            >
              {[t("AI 对弈"), t("学习围棋"), t("我的棋局")][i]}
            </a>
          ))}
          {!embedded && (
            <a className="lobby-link" href={`https://boardgame.sophontex.com/?lang=${language}`}>
              {language === "en" ? "← Game Room" : "← 游戏大厅"}
            </a>
          )}
        </nav>
        <div className="header-actions">
          {embedded && <span className="mode-label">
            {t("我的围棋")}
          </span>}
          {!embedded && <><a className="room-join" href={accountURL("go",language==="en")} target="_blank" rel="noopener noreferrer"><span>{language==="en"?"Sign up":"注册 / 登录"}</span><span>{language==="en"?"Account":"我的账户"}</span></a><LanguageSwitch /></>}
        </div>
      </header>
      <main>
        {tab === "play" && (
          <>
            <div className="page-heading">
              <div>
                <span className="eyebrow">{t("SOPHON GO · AI 对弈")}</span>
                <h1>{t("{0}路对弈", boardSize)}</h1>
              </div>
              <button
                className="text-button"
                onClick={() =>
                  game && !finished ? setConfirm("new") : reset()
                }
              >
                {t("重新开局")}
                <span aria-hidden="true">＋</span>
              </button>
            </div>
            <div className="play-layout">
              <section className="board-section" aria-label={t("对弈棋盘")}>
                <div className="board-caption">
                  <span>
                    {boardSize} × {boardSize}
                    <span className="separator">/</span>
                    {t("中国数子法")}
                  </span>
                  <span>{(game?.handicap ?? handicap) ? t("白先") : t("黑先")} · {komiLabel(game?.komi ?? (validKomi ? komiValue : 0))}</span>
                </div>
                <p className="handicap-summary">{handicapLabel(game?.handicap ?? handicap)}</p>
                <div className={`board-viewport ${zoom ? "zoomed" : ""}`}>
                  <Board
                    board={
                      game?.board ||
                      previewBoard(size, handicap)
                    }
                    color={game?.human_color || color}
                    last={game?.last_move?.[1]}
                    disabled={
                      !game ||
                      busy ||
                      finished ||
                      game.current_player !== game.human_color
                    }
                    recommendations={tips?.rows.map(c=>c.move)}
                    highlights={tips?.selected?[tips.selected]:[]}
                    onPlay={play}
                    coordinates={coordinates}
                  />
                </div>
                <div className="board-footer">
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={coordinates}
                      onChange={(e) => setCoordinates(e.target.checked)}
                    />
                    {t("显示坐标")}
                  </label>
                  <button
                    className="text-button zoom-toggle"
                    onClick={() => setZoom(!zoom)}
                  >
                    {zoom ? t("适应屏幕") : t("放大棋盘")}
                  </button>
                  <span className="keyboard-note">
                    {t("方向键移动 · 回车落子")}
                  </span>
                </div>
              </section>
              <aside className="play-panel">
 <Rating game={game} english={language==="en"} />
                {!game ? (
                  <>
                    <h2>{t("对局设置")}</h2>
                    <p className="muted">{t("与 AI 对弈，赛后回看每一步。")}</p>
                    <fieldset>
                      <legend>{t("棋盘")}</legend>
                      <div className="segmented">
                        {[19, 13, 9].map((value) => (
                          <button
                            key={value}
                            aria-pressed={size === value}
                            onClick={() => setSize(value)}
                          >
                            {t("{0} 路", value)}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset>
                      <legend>{t("你执哪一方")}</legend>
                      <div className="color-options">
                        {(["B", "W"] as const).map((value) => (
                          <button
                            key={value}
                            aria-pressed={color === value}
                            disabled={handicap > 0 && value === "W"}
                            onClick={() => setColor(value)}
                          >
                            <i
                              className={`mini-stone ${value === "B" ? "black" : "white"}`}
                            />
                            <span>
                              {value === "B" ? (handicap ? t("执黑 · 预置让子") : t("执黑先行")) : t("执白后行")}
                            </span>
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset>
                      <legend>{t("选择对手")}</legend>
                      <div className="difficulty-options">
                        {levels.map((level) => (
                          <button
                            key={level.id}
                            aria-pressed={difficulty === level.id}
                            onClick={() => setDifficulty(level.id)}
                          >
                            <span>
                              <strong>{t(level.name)}</strong>
                              <small>{t(level.note)}</small>
                            </span>
                            <i className="radio-mark" />
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset className="handicap-control">
                      <legend>{t("让棋程度")}</legend>
                      <select aria-label={t("让棋程度")} value={handicap} disabled={busy} onChange={e => {
                        const count = Number(e.target.value);
                        setHandicap(count); setKomi(count ? "0.5" : "7.5");
                        if (count) setColor("B");
                      }}>
                        {handicaps.map(count => <option value={count} key={count}>{handicapLabel(count)}</option>)}
                      </select>
                      <p className="muted">{handicap ? t("让子棋由你执黑，预先摆子后 AI 执白先下。") : t("只改变开局优势，AI 棋力保持不变。")}</p>
                      <label htmlFor="komi">{t("白方受贴（目）")}</label>
                      <input id="komi" type="number" min="-50" max="50" step="0.5" value={komi} disabled={busy} aria-invalid={!validKomi} aria-describedby="komi-help" onChange={e => setKomi(e.target.value)} />
                      <p className="muted" id="komi-help">{t("正数补偿白方，负数补偿黑方；以 0.5 目为单位。")}</p>
                      {!validKomi && <p role="alert">{t("请输入 -50 至 50 之间的数值，以 0.5 目为单位。")}</p>}
                    </fieldset>
                    <button
                      className="primary full"
                      disabled={busy || !validKomi}
                      onClick={() =>
                        execute(
                          operation("/games", {
                            human_color: color,
                            board_size: size,
                            difficulty,
                            komi: komiValue,
                            handicap,
                          }),
                        )
                      }
                    >
                      {busy ? t("正在开局…") : t("开始下棋")}
                    </button>
                  </>
                ) : (
                  <>
                    <div className="turn-card" aria-live="polite">
                      <div className="turn-symbol">
                        <i
                          className={`mini-stone ${game.current_player === "B" ? "black" : "white"}`}
                        />
                        {busy && <span className="thinking-ring" />}
                      </div>
                      <span className="eyebrow">
                        {finished
                          ? t("对局结束")
                          : t("第 {0} 手", game.move_number + 1)}
                      </span>
                      <h2>
                        {finished
                          ? resultLabel
                          : busy
                            ? t(message) || t("正在准备…")
                            : game.current_player === game.human_color
                              ? t("轮到你落子")
                              : t("等待对手落子")}
                      </h2>
                      <p>
                        {finished
                          ? game.result?.method === "resignation"
                            ? t("认输结束")
                            : game.result?.method === "imported"
                              ? t("棋谱记录的结果")
                              : t(
                                  "按盘面数子，相差 {0} 目",
                                  game.result?.margin,
                                )
                          : game.last_move
                            ? t(
                                "{0}方{1}",
                                game.last_move[0] === "B" ? t("黑") : t("白"),
                                game.last_move[1] === "pass"
                                  ? t("停了一手")
                                  : t("刚落在 {0}", game.last_move[1]),
                              )
                            : t("从一个交叉点开始。")}
                      </p>
                    </div>
                    <div className="players">
                      {[
                        game.human_color,
                        game.human_color === "B" ? "W" : "B",
                      ].map((value, i) => (
                        <div key={value}>
                          <i
                            className={`mini-stone ${value === "B" ? "black" : "white"}`}
                          />
                          <span>
                            {i === 0
                              ? t("你")
                              : t(
                                  "{0}对手",
                                  levelName(game.difficulty),
                                )}
                            <small>
                              {value === "B" ? t("黑棋") : t("白棋")}
                            </small>
                          </span>
                          <strong>
                            {game.captures[value as Color]}
                            <small>{t("提子")}</small>
                          </strong>
                        </div>
                      ))}
                    </div>
                    {finished ? (
                      <>
                        <button
                          className="primary full"
                          onClick={() => navigate("review")}
                        >
                          {t("复盘这盘棋")}
                        </button>
                        <button className="secondary full" onClick={reset}>
                          {t("再下一盘")}
                        </button>
                      </>
                    ) : (
                      <>
                        {game.current_player===game.human_color&&
                        <div className="move-advice" aria-live="polite">
                         {tips?<><small className="engine-odds">{language==="en"?"Your estimated win rate · Tap to preview":"你的预估胜率 · 点选预览"}</small>
                         {tips.rows.map((c,i)=><button key={c.move} type="button" aria-pressed={tips.selected===c.move}
                           onClick={()=>setAdvice({...tips,selected:c.move})}>
                           {i+1}. {c.move.toLowerCase()==="pass"?t("停一手"):c.move} {((game.human_color==="B"?c.winrate_black:1-c.winrate_black)*100).toFixed(1)}%
                         </button>)}</>:<button type="button" className="secondary full" disabled={busy} onClick={()=>void hint()}>{language==="en"?"Hint · Compare moves":"提示 · 比较走法"}</button>}
                        </div>}
                        <button
                          className="primary full"
                          disabled={
                            busy || game.current_player !== game.human_color
                          }
                          onClick={() => setConfirm("pass")}
                        >
                          {t("停一手")}
                        </button>
                        <div className="action-row">
                          <button
                            className="secondary"
                            disabled={busy || game.move_number === 0}
                            onClick={() => action("takeback")}
                          >
                            {t("悔棋")}
                          </button>
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() => setConfirm("resign")}
                          >
                            {t("认输")}
                          </button>
                        </div>
                        {busy && (
                          <button
                            className="text-button full"
                            onClick={() => {
                              stop();
                              setError("已暂停等待，棋局已保留。");
                            }}
                          >
                            {t("暂停等待")}
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}
                {error && (
                  <div className="notice" role="alert">
                    <p>{t(error)}</p>
                    <div className="action-row">
                      <button
                        onClick={() =>
                          failed
                            ? execute(failed, failed.path.endsWith("ai-move"))
                            : game
                              ? setError("")
                              : session()
                                  .then(() => setError(""))
                                  .catch((e) => setError(e.message))
                        }
                      >
                        {t("重试")}
                      </button>
                      {game && (
                        <button onClick={() => load(game.id)}>
                          {t("重新载入")}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <details className="rules">
                  <summary>{t("对局规则")}</summary>
                  <p>
                    {openingLabel(game ?? { handicap, komi: validKomi ? komiValue : 0 })}
                    {" · "}{t("采用中国数子法。请先提净死子，再连续停手结束。悔棋会退回到你上一次落子前。")}
                  </p>
                </details>
              </aside>
            </div>
          </>
        )}
        {tab === "learn" && (
          <Suspense fallback={<p role="status">{t("正在打开课程…")}</p>}>
            <Learn />
          </Suspense>
        )}
        {tab === "review" && !game && (
          <p role={error ? "alert" : "status"} className="notice">
            {t(error || "正在读取棋局…")}
            {error && (
              <a
                href={pageHref("games")}
                onClick={(event) => {
                  event.preventDefault();
                  navigate("games");
                }}
              >
                {" "}
                {t("返回我的棋局")}
              </a>
            )}
          </p>
        )}
        {tab === "review" && game && (
          <Suspense fallback={<p role="status">{t("正在打开棋谱…")}</p>}>
            <Review game={game} importNote={importNote} />
          </Suspense>
        )}
        {tab === "games" && (
          <section className="games-page">
            <div className="page-heading">
              <div>
                <span className="eyebrow">{t("每一步，都值得回看")}</span>
                <h1>{t("我的棋局")}</h1>
              </div>
              <button className="primary" onClick={reset}>
                {t("新开一盘")}
              </button>
            </div>
            <div className="import-row">
              <label className="secondary file-label">
                {t("导入 SGF 棋谱")}
                <input
                  type="file"
                  accept=".sgf"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 60000) {
                      setError(
                        "棋谱文件过大，请选择 60 KB 以内的 SGF 文件。",
                      );
                      return;
                    }
                    try {
                      const controller = new AbortController();
                      const value = await mutate<
                        Game & { import_note: string }
                      >(
                        operation("/games/import", { sgf: await file.text() }),
                        controller.signal,
                        () => {},
                      );
                      accept(value);
                      storage.set(
                        `sophon-go-import-${value.id}`,
                        value.import_note,
                      );
                      navigate("review", value.id);
                    } catch (err) {
                      setError((err as Error).message);
                    }
                    e.target.value = "";
                  }}
                />
              </label>
              <p className="muted">
                {embedded
                  ? t("对局会保存到当前学生的学习记录。")
                  : t("此浏览器的会话有效期为 30 天。请导出重要棋谱。")}
              </p>
            </div>
            {error && (
              <p role="alert" className="notice">
                {t(error)}
              </p>
            )}
            {games.length === 0 ? (
              <div className="empty-state">
                <div className="brand-stones" />
                <h2>{t("从第一盘开始")}</h2>
                <p>{t("下过的棋会在这里等你回来。")}</p>
                <button className="primary" onClick={reset}>
                  {t("开始下棋")}
                </button>
              </div>
            ) : (
              <div className="game-list">
                {games.map((item, i) => (
                  <article key={item.id}>
                    <span className="game-board-symbol" aria-hidden="true" />
                    <div>
                      <h2>
                        {t("{0} 路", item.board_size)} ·{" "}
                        {levelName(item.difficulty)}
                      </h2>
                      <p>
                        {item.status === "finished" ? t("已结束") : t("进行中")}
                        <span className="separator">·</span>
                        {item.move_number} {t("手")}
                        <span className="separator">·</span>
                        {t("你执{0}", item.human_color === "B" ? t("黑") : t("白"))}
                      </p>
                      <p className="handicap-summary">{openingLabel(item)}</p>
                    </div>
                    <button
                      className="secondary"
                      aria-label={t("复盘第 {0} 盘", i + 1)}
                      onClick={() => navigate("review", item.id)}
                    >
                      {t("复盘")}
                    </button>
                    {item.status === "playing" && (
                      <button
                        className="primary"
                        onClick={() => navigate("play", item.id)}
                      >
                        {t("继续下棋")}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
            {cursor && (
              <button className="secondary" onClick={() => listing(true)}>
                {t("加载更多棋局")}
              </button>
            )}
          </section>
        )}
      </main>
      {confirm && (
        <div className="dialog-backdrop">
          <section
            ref={dialogRef}
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dialog-title"
          >
            <h2 id="dialog-title">
              {confirm === "resign"
                ? t("结束这盘棋？")
                : confirm === "new"
                  ? t("重新开始一盘？")
                  : t("这一步先停手？")}
            </h2>
            <p>
              {confirm === "resign"
                ? t("认输后仍可以回看每一步，找到新的下法。")
                : confirm === "new"
                  ? t("当前棋局会保留在「我的棋局」中。")
                  : t("双方连续停手就会按盘面数子。请确认死子已经提净。")}
            </p>
            <div className="action-row">
              <button
                autoFocus
                className="secondary"
                onClick={() => setConfirm(null)}
              >
                {t("继续考虑")}
              </button>
              <button
                className="primary"
                onClick={() => (confirm === "new" ? reset() : action(confirm))}
              >
                {confirm === "resign"
                  ? t("确认认输")
                  : confirm === "new"
                    ? t("新开一盘")
                    : t("确认停手")}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
