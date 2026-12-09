import "./voice.css";

const root = document.documentElement;
const accessibilityToggle = document.querySelector<HTMLButtonElement>("#accessibility-toggle");
const accessibilityPanel = document.querySelector<HTMLDivElement>("#accessibility-panel");
const fontToggle = document.querySelector<HTMLButtonElement>("#font-toggle");
const status = document.querySelector<HTMLParagraphElement>("#voice-status");

function paintFont() {
  if (!fontToggle) return;
  const enabled = root.classList.contains("vw-dyslexic");
  fontToggle.setAttribute("aria-pressed", String(enabled));
  fontToggle.textContent = enabled ? "Use system font" : "Use OpenDyslexic";
}

function closeOptions(returnFocus: boolean) {
  if (!accessibilityToggle || !accessibilityPanel) return;
  accessibilityPanel.hidden = true;
  accessibilityToggle.setAttribute("aria-expanded", "false");
  if (returnFocus) accessibilityToggle.focus();
}

paintFont();

fontToggle?.addEventListener("click", () => {
  const enabled = !root.classList.contains("vw-dyslexic");
  root.classList.toggle("vw-dyslexic", enabled);
  try {
    localStorage.setItem("vw-font", enabled ? "opendyslexic" : "system");
  } catch {}
  paintFont();
  if (status) {
    status.textContent = enabled
      ? "OpenDyslexic is on. Your browser remembers this choice."
      : "The system font is back on.";
  }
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
