import { t, localeHref } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { api, storage, type Game } from "./api";
import { embedded } from "./transport";
export default function PrivacyControls({
  games,
  onDeleted,
}: {
  games: Game[];
  onDeleted: (id: string) => void;
}) {
  const [selected, setSelected] = useState(""),
    [confirmation, setConfirmation] = useState<"game" | "session" | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (confirmation) dialog.current?.showModal();
    else dialog.current?.close();
  }, [confirmation]);
  const game = games.find((g) => g.id === selected);
  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (confirmation === "game" && game) {
        await api(`/games/${game.id}/delete`, {
          expected_revision: game.revision,
        });
        onDeleted(game.id);
        if (storage.get("game") === game.id) storage.set("game", "");
        setSelected("");
        setConfirmation(null);
      } else if (confirmation === "session") {
        await api("/me/erase", {});
        storage.set("token", "");
        storage.set("game", "");
        location.assign(localeHref("/"));
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "删除未能完成，请刷新后重试。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="privacy-controls">
      <summary>{t("管理棋谱与保存期限")}</summary>
      <p>
        {embedded
          ? t(
              "学生棋谱与课程进度按当前学生账户保存。整户账户数据可由家长在账户设置中删除。",
            )
          : t(
              "免登录会话有效期为 30 天，到期后清理棋谱和课程进度。清除浏览器凭据后，无法从其他设备找回这次会话。",
            )}
        {t("备份最多保留 7 天。")}
      </p>
      {games.length > 0 && (
        <div className="privacy-row">
          <label htmlFor="delete-game">{t("选择要删除的棋谱")}</label>
          <select
            id="delete-game"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">{t("请选择")}</option>
            {games.map((item, i) => (
              <option key={item.id} value={item.id}>
                {t("第{0}盘 · {1}步 · {2}", i + 1, item.moves.length, t(item.outcome?.label || "进行中"))}
              </option>
            ))}
          </select>
          <button
            disabled={!game || busy}
            onClick={() => setConfirmation("game")}
          >
            {t("删除所选棋谱")}
          </button>
        </div>
      )}
      {!embedded && (
        <button
          className="text-button"
          onClick={() => setConfirmation("session")}
        >
          {t("删除本浏览器会话的全部记录")}
        </button>
      )}
      <dialog
        className="confirm-dialog"
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setConfirmation(null);
        }}
      >
        <h2>
          {confirmation === "game"
            ? t("删除这盘棋谱？")
            : t("删除本次会话的全部记录？")}
        </h2>
        <p>
          {confirmation === "game"
            ? t(
                "棋谱与关联复盘将被删除，操作无法撤销。请先下载需要保留的棋谱。",
              )
            : t("本次会话中的棋谱、复盘和课程进度将被删除，操作无法撤销。")}
        </p>
        {error && (
          <p className="error" role="alert">
            {t(error)}
          </p>
        )}
        <div className="action-grid">
          <button disabled={busy} onClick={() => setConfirmation(null)}>
            {t("取消")}
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => void remove()}
          >
            {busy ? t("正在删除…") : t("确认删除")}
          </button>
        </div>
      </dialog>
    </details>
  );
}
