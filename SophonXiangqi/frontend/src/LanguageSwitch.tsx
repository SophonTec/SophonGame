import { locale, setLocale, t } from "./i18n";

export default function LanguageSwitch() {
  return (
    <div className="language-switch" role="group" aria-label={t("界面语言")}>
      <button
        type="button"
        lang="zh-CN"
        aria-pressed={locale === "zh"}
        onClick={() => setLocale("zh")}
      >
        中文
      </button>
      <span aria-hidden="true">/</span>
      <button
        type="button"
        lang="en"
        aria-pressed={locale === "en"}
        onClick={() => setLocale("en")}
      >
        English
      </button>
    </div>
  );
}
