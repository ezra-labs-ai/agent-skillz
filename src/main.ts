import "./style.css";
import { CrowdField } from "./crowd-field";
import { TetrisField } from "./tetris-field";

type Theme = "light" | "dark";

interface ReadingOption {
  button: HTMLButtonElement | null;
  className: string;
  key: string;
  onValue: string;
  offValue: string;
  onLabel: string;
  offLabel: string;
  onMessage: string;
  offMessage: string;
}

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

const a11yToggle = document.querySelector<HTMLButtonElement>("#a11y-toggle");
const a11yPanel = document.querySelector<HTMLDivElement>("#a11y-panel");
const fontToggle = document.querySelector<HTMLButtonElement>("#a11y-font-toggle");
const a11yStatus = document.querySelector<HTMLParagraphElement>("#a11y-status");

function wireReadingOption(option: ReadingOption) {
  const { button } = option;
  if (!button) return;

  const paint = () => {
    const enabled = root.classList.contains(option.className);
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? option.offLabel : option.onLabel;
  };

  paint();
  button.addEventListener("click", () => {
    const enabled = !root.classList.contains(option.className);
    root.classList.toggle(option.className, enabled);
    try {
      localStorage.setItem(option.key, enabled ? option.onValue : option.offValue);
    } catch {
      // ignore storage failures
    }
    paint();
    if (a11yStatus) {
      a11yStatus.textContent = enabled ? option.onMessage : option.offMessage;
    }
  });
}

function closeA11yPanel(returnFocus: boolean) {
  if (!a11yToggle || !a11yPanel) return;
  a11yPanel.hidden = true;
  a11yToggle.setAttribute("aria-expanded", "false");
  if (returnFocus) a11yToggle.focus();
}

wireReadingOption({
  button: fontToggle,
  className: "a11y-dyslexic",
  key: "vw-font",
  onValue: "opendyslexic",
  offValue: "system",
  onLabel: "Use OpenDyslexic",
  offLabel: "Use default font",
  onMessage: "OpenDyslexic is on. Your browser remembers this choice.",
  offMessage: "The default font is back on.",
});

wireReadingOption({
  button: document.querySelector<HTMLButtonElement>("#a11y-text-toggle"),
  className: "a11y-large-text",
  key: "vw-text-size",
  onValue: "large",
  offValue: "standard",
  onLabel: "Use larger text",
  offLabel: "Use standard text",
  onMessage: "Larger text is on. Your browser remembers this choice.",
  offMessage: "The standard text size is back on.",
});

wireReadingOption({
  button: document.querySelector<HTMLButtonElement>("#a11y-contrast-toggle"),
  className: "a11y-high-contrast",
  key: "vw-contrast",
  onValue: "high",
  offValue: "standard",
  onLabel: "Use high contrast",
  offLabel: "Use standard contrast",
  onMessage: "High contrast is on. Your browser remembers this choice.",
  offMessage: "The standard contrast is back on.",
});

wireReadingOption({
  button: document.querySelector<HTMLButtonElement>("#a11y-motion-toggle"),
  className: "a11y-reduce-motion",
  key: "vw-motion",
  onValue: "reduce",
  offValue: "standard",
  onLabel: "Stop motion",
  offLabel: "Allow motion",
  onMessage: "Motion is stopped. Your browser remembers this choice.",
  offMessage: "Motion is back on.",
});

a11yToggle?.addEventListener("click", () => {
  if (!a11yPanel) return;
  const opening = a11yPanel.hidden;
  a11yPanel.hidden = !opening;
  a11yToggle.setAttribute("aria-expanded", String(opening));
  if (opening) fontToggle?.focus();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && a11yPanel && !a11yPanel.hidden) {
    closeA11yPanel(true);
  }
});

document.addEventListener("click", (event) => {
  if (
    a11yPanel &&
    !a11yPanel.hidden &&
    event.target instanceof Node &&
    !a11yPanel.contains(event.target) &&
    !a11yToggle?.contains(event.target)
  ) {
    closeA11yPanel(false);
  }
});

const canvas = document.querySelector<HTMLCanvasElement>("#tetris-field");
const field = canvas ? new TetrisField(canvas) : null;

const crowdContainer = document.querySelector<HTMLElement>("#crowd-field");
const crowd = crowdContainer ? new CrowdField(crowdContainer) : null;

const year = document.querySelector<HTMLSpanElement>("#current-year");
if (year) {
  year.textContent = String(new Date().getFullYear());
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    field?.destroy();
    crowd?.destroy();
  });
}
