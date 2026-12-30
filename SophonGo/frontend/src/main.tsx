import { createRoot } from "react-dom/client";
import "@fontsource/instrument-sans/latin-400.css";
import "@fontsource/instrument-sans/latin-500.css";
import "@fontsource/instrument-sans/latin-600.css";
import { App } from "./App";
import "./style.css";
createRoot(document.getElementById("root")!).render(<App />);
