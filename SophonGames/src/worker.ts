import { forecast } from "./forecast.ts";
globalThis.onmessage = (e: MessageEvent) =>
  postMessage(forecast(e.data.slug, e.data.s));
