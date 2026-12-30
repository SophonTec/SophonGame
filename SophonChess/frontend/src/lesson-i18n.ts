import { locale, t } from "./i18n";
import messages from "./lesson-messages.en.json";

const english: Record<string, string> = messages;
/** Reviewed curriculum copy, loaded only with Learn; never translate private work. */
export function lessonText(source: string): string {
  return locale === "en" ? (english[source] ?? t(source)) : source;
}
