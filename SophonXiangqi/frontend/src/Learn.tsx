import { t } from "./i18n";
import { lessonText } from "./lesson-i18n";
import { useEffect, useState } from "react";
import { api, type Game } from "./api";
import Board from "./Board";

type Lesson = {
  id: string;
  title: string;
  section: string;
  goal: string;
  explanation: string[];
  difficulty: string;
  position: Game;
};
export default function Learn() {
  const [lessons, setLessons] = useState<Lesson[]>([]),
    [selected, setSelected] = useState(""),
    [completed, setCompleted] = useState<string[]>([]);
  const [position, setPosition] = useState<Game | null>(null),
    [feedback, setFeedback] = useState(""),
    [correct, setCorrect] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api<Lesson[]>("/lessons", undefined, controller.signal),
      api<{ completed: string[] }>("/progress", undefined, controller.signal),
    ])
      .then(([items, progress]) => {
        setLessons(items);
        setCompleted(progress.completed);
        setSelected(items[0]?.id || "");
        setPosition(items[0]?.position || null);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(
            e instanceof Error
              ? e.message
              : "课程未能打开，请刷新重试。",
          );
      });
    return () => controller.abort();
  }, []);
  const lesson = lessons.find((item) => item.id === selected);
  function choose(item: Lesson) {
    setSelected(item.id);
    setPosition(item.position);
    setFeedback("");
    setCorrect(false);
    setError("");
  }
  async function attempt(move: string) {
    if (!lesson || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        correct: boolean;
        feedback: string;
        position: Game;
      }>(`/lessons/${lesson.id}/attempts`, { move });
      setPosition(result.position);
      setFeedback(result.feedback);
      setCorrect(result.correct);
      if (result.correct)
        setCompleted((old) => [...new Set([...old, lesson.id])]);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "答案未能保存，请重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="learning-page">
      <div className="page-intro">
        <div>
          <div className="eyebrow">{t("学一个要点，试走一步。")}</div>
          <h1>{t("把规则，变成自己的棋感。")}</h1>
        </div>
        <span className="progress-note">
          {t("已完成 {0} / {1} 课", completed.length, lessons.length)}
        </span>
      </div>
      {error && (
        <p className="error" role="alert">
          {lessonText(error)}
        </p>
      )}
      <div className="learn-layout">
        <aside className="lesson-menu" aria-label={t("课程目录")}>
          {[...new Set(lessons.map((item) => item.section))].map((section) => (
            <div key={section}>
              <h2>{lessonText(section)}</h2>
              {lessons
                .filter((item) => item.section === section)
                .map((item, i) => (
                  <button
                    disabled={busy}
                    className={selected === item.id ? "current" : ""}
                    key={item.id}
                    onClick={() => choose(item)}
                  >
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    {lessonText(item.title)}
                    <b
                      aria-label={
                        completed.includes(item.id) ? t("已完成") : t("未完成")
                      }
                    >
                      {completed.includes(item.id) ? "✓" : "·"}
                    </b>
                  </button>
                ))}
            </div>
          ))}
          <details className="rules-note">
            <summary>{t("练习规则与课程说明")}</summary>
            <p>
              {t(
                "先读要点，再在棋盘上完成题目。正确答案会保存到本次会话或学生账户中。本课程是基础训练，不代表已经掌握所有复杂局面。",
              )}
            </p>
            <p>
              {t(
                "平台练习规则：三次重复时，单方连续长将判负；无长将时，单方连续新建对同一非将帅、非兵卒棋子的可获利吃子威胁，长捉判负。将帅和兵卒也不作为捉子方。可获利指不能被合法回吃，或目标价值高于攻击子（车9、马炮4、士相2）。混合将捉、不同目标与双方长将/长捉按重复和棋。双方各60步无吃子、无兵卒移动自动和棋。困毙判负。此为平台规则，不等同于所有赛事裁判细则。",
              )}
            </p>
          </details>
        </aside>
        {lesson && position ? (
          <div className="lesson-workspace">
            <div className="lesson-copy">
              <span className="eyebrow">
                {lessonText(lesson.section)} / {lessonText(lesson.difficulty)}
              </span>
              <h2>{lessonText(lesson.title)}</h2>
              {lesson.explanation.map((text) => (
                <p key={text}>{lessonText(text)}</p>
              ))}
            </div>
            <div className="lesson-practice">
              <div>
                <Board
                  game={position}
                  flipped={position.human_color === "b"}
                  disabled={busy || correct}
                  onMove={(move) => void attempt(move)}
                />
              </div>
              <aside className="exercise-card">
                <span className="panel-label">{t("轮到你试一试")}</span>
                <h3>{lessonText(lesson.goal)}</h3>
                {feedback && (
                  <div
                    role="status"
                    className={correct ? "feedback correct" : "feedback"}
                  >
                    <strong>
                      {correct ? t("做到了。") : t("再观察一下。")}
                    </strong>
                    <p>{lessonText(feedback)}</p>
                  </div>
                )}
                {correct ? (
                  <>
                    <button
                      className="primary"
                      onClick={() => {
                        const next =
                          lessons[
                            lessons.findIndex((item) => item.id === lesson.id) +
                              1
                          ];
                        if (next) choose(next);
                        else choose(lessons[0]);
                      }}
                    >
                      {lessons.at(-1)?.id === lesson.id
                        ? t("回顾第一课")
                        : t("学习下一课")}{" "}
                      ↗
                    </button>
                    <button
                      className="text-button"
                      onClick={() => choose(lesson)}
                    >
                      {t("再练一次")}
                    </button>
                  </>
                ) : (
                  <p className="exercise-help">
                    {t(
                      "点击棋子，再点击标记的落点。可以用方向键移动焦点、回车选择。",
                    )}
                  </p>
                )}
              </aside>
            </div>
          </div>
        ) : (
          <p role="status">{t("正在打开课程…")}</p>
        )}
      </div>
    </section>
  );
}
