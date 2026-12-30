import { t } from "./i18n";
import { lessonText } from "./lesson-i18n";
import { useEffect, useRef, useState } from "react";
import { Board } from "./Board";
import { mutate, operation, request, type Color } from "./api";
type Lesson = {
  id: string;
  title: string;
  stage: string;
  size: number;
  color: Color;
  board: string[];
  highlights: string[];
  body: string;
  question: string;
};
export default function Learn() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [current, setCurrent] = useState(0);
  const [completed, setCompleted] = useState<string[]>([]);
  const [result, setResult] = useState<{
    correct: boolean;
    feedback: string;
    board: string[];
  } | null>(null);
  const [error, setError] = useState("");
  const control = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      request<Lesson[]>("/lessons", {}, controller.signal),
      request<{ completed: string[] }>("/progress", {}, controller.signal),
    ])
      .then(([data, progress]) => {
        setLessons(data);
        setCompleted(progress.completed);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => {
      controller.abort();
      control.current?.abort();
    };
  }, []);
  const lesson = lessons[current];
  function select(value: number) {
    setCurrent(value);
    setResult(null);
    setError("");
  }
  async function answer(move: string) {
    if (busy || !lesson) return;
    const controller = new AbortController();
    control.current = controller;
    setBusy(true);
    setError("");
    try {
      const value = await mutate<{
        correct: boolean;
        feedback: string;
        board: string[];
      }>(
        operation(`/lessons/${lesson.id}/attempts`, { move }),
        controller.signal,
        () => {},
      );
      setResult(value);
      if (value.correct)
        setCompleted((old) => [...new Set([...old, lesson.id])]);
    } catch (e) {
      if (!controller.signal.aborted)
        setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{t("看懂，再动手")}</span>
          <h1>{t("一步步学围棋")}</h1>
        </div>
        <span className="progress-text">
          {t("已完成 {0} / {1} 课", completed.length, lessons.length)}
        </span>
      </div>
      {error && (
        <p className="notice" role="alert">
          {lessonText(error)}
        </p>
      )}
      <div className="lesson-layout">
        <nav className="lesson-menu" aria-label={t("围棋课程")}>
          {lessons.map((item, i) => (
            <div key={item.id}>
              {(i === 0 || lessons[i - 1].stage !== item.stage) && (
                <div className="lesson-stage">{lessonText(item.stage)}</div>
              )}
              <button
                className={current === i ? "active" : ""}
                onClick={() => select(i)}
                disabled={busy}
              >
                {lessonText(item.title)}
                <small>{completed.includes(item.id) ? t("已完成") : ""}</small>
              </button>
            </div>
          ))}
        </nav>
        {lesson && (
          <article className="lesson-content">
            <h2>{lessonText(lesson.title)}</h2>
            <p className="muted">{lessonText(lesson.body)}</p>
            <div className="exercise">
              <Board
                board={result?.correct ? result.board : lesson.board}
                color={lesson.color}
                coordinates
                onPlay={answer}
                disabled={busy || result?.correct}
                highlights={lesson.highlights}
              />
              <div>
                <p className="question">{lessonText(lesson.question)}</p>
                <span className="muted">{t("点击棋盘上的交叉点回答。")}</span>
                {result && (
                  <div
                    className={`feedback ${result.correct ? "" : "incorrect"}`}
                    role="status"
                  >
                    {lessonText(result.feedback)}
                  </div>
                )}
                {result?.correct && (
                  <>
                    <button
                      className="primary full"
                      onClick={() =>
                        current + 1 < lessons.length
                          ? select(current + 1)
                          : select(0)
                      }
                    >
                      {current + 1 < lessons.length
                        ? t("下一课")
                        : t("回到第一课")}
                    </button>
                    <button
                      className="secondary full"
                      onClick={() => setResult(null)}
                    >
                      {t("再练一次")}
                    </button>
                  </>
                )}
              </div>
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
