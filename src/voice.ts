import "./voice.css";

const root = document.documentElement;
const accessibilityToggle = document.querySelector<HTMLButtonElement>("#accessibility-toggle");
const accessibilityPanel = document.querySelector<HTMLDivElement>("#accessibility-panel");
const fontToggle = document.querySelector<HTMLButtonElement>("#font-toggle");
const status = document.querySelector<HTMLParagraphElement>("#voice-status");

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

function wireOption(option: ReadingOption) {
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
    } catch {}
    paint();
    if (status) {
      status.textContent = enabled ? option.onMessage : option.offMessage;
    }
  });
}

function closeOptions(returnFocus: boolean) {
  if (!accessibilityToggle || !accessibilityPanel) return;
  accessibilityPanel.hidden = true;
  accessibilityToggle.setAttribute("aria-expanded", "false");
  if (returnFocus) accessibilityToggle.focus();
}

wireOption({
  button: fontToggle,
  className: "vw-dyslexic",
  key: "vw-font",
  onValue: "opendyslexic",
  offValue: "system",
  onLabel: "Use OpenDyslexic",
  offLabel: "Use system font",
  onMessage: "OpenDyslexic is on. Your browser remembers this choice.",
  offMessage: "The system font is back on.",
});

wireOption({
  button: document.querySelector<HTMLButtonElement>("#text-toggle"),
  className: "vw-large-text",
  key: "vw-text-size",
  onValue: "large",
  offValue: "standard",
  onLabel: "Use larger text",
  offLabel: "Use standard text",
  onMessage: "Larger text is on. Your browser remembers this choice.",
  offMessage: "The standard text size is back on.",
});

wireOption({
  button: document.querySelector<HTMLButtonElement>("#contrast-toggle"),
  className: "vw-high-contrast",
  key: "vw-contrast",
  onValue: "high",
  offValue: "standard",
  onLabel: "Use high contrast",
  offLabel: "Use standard contrast",
  onMessage: "High contrast is on. Your browser remembers this choice.",
  offMessage: "The standard contrast is back on.",
});

accessibilityToggle?.addEventListener("click", () => {
  if (!accessibilityPanel) return;
  const opening = accessibilityPanel.hidden;
  accessibilityPanel.hidden = !opening;
  accessibilityToggle.setAttribute("aria-expanded", String(opening));
  if (opening) fontToggle?.focus();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && accessibilityPanel && !accessibilityPanel.hidden) {
    closeOptions(true);
  }
});

document.addEventListener("click", (event) => {
  if (
    accessibilityPanel &&
    !accessibilityPanel.hidden &&
    event.target instanceof Node &&
    !accessibilityPanel.contains(event.target) &&
    !accessibilityToggle?.contains(event.target)
  ) {
    closeOptions(false);
  }
});
