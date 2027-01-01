import "@fontsource-variable/anek-latin/standard.css";
import "@fontsource-variable/anek-devanagari/standard.css";
import "@fontsource-variable/anek-bangla/standard.css";
import "@fontsource-variable/anek-telugu/standard.css";
import "@fontsource-variable/anek-tamil/standard.css";
import "@fontsource-variable/anek-gujarati/standard.css";
import "@fontsource-variable/anek-kannada/standard.css";
import "@fontsource-variable/anek-malayalam/standard.css";
import "@fontsource-variable/anek-gurmukhi/standard.css";
import "@fontsource-variable/anek-odia/standard.css";
import "@fontsource-variable/noto-sans-arabic/standard.css";
import "./style.css";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(<App />);
