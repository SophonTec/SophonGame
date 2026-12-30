import { analyse } from "./forecast.ts";
globalThis.onmessage = (e: MessageEvent) => postMessage(analyse(e.data));
