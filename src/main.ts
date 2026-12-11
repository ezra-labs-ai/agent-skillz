import "./style.css";
import { TetrisField } from "./tetris-field";

type Theme = "light" | "dark";

const root = document.documentElement;
const themeToggle = document.querySelector<HTMLButtonElement>(".theme-toggle");
const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem("agent-skillz-theme");
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

function applyTheme(theme: Theme) {
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  themeColor?.setAttribute("content", theme === "dark" ? "#0a0a0b" : "#fafafa");

  if (themeToggle) {
    const label = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
    themeToggle.setAttribute("aria-label", label);
    themeToggle.setAttribute("title", label);
    themeToggle.setAttribute("aria-pressed", String(theme === "dark"));
  }
}

applyTheme(root.dataset.theme === "dark" ? "dark" : "light");

themeToggle?.addEventListener("click", () => {
  const nextTheme: Theme = root.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme);

  try {
    localStorage.setItem("agent-skillz-theme", nextTheme);
  } catch {
    return;
  }
});

systemTheme.addEventListener("change", (event) => {
  if (!savedTheme()) {
    applyTheme(event.matches ? "dark" : "light");
  }
});

const canvas = document.querySelector<HTMLCanvasElement>("#tetris-field");
const field = canvas ? new TetrisField(canvas) : null;

const year = document.querySelector<HTMLSpanElement>("#current-year");
if (year) {
  year.textContent = String(new Date().getFullYear());
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => field?.destroy());
}
