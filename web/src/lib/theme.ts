import { createSignal } from "solid-js";

export type Theme = "alabaster" | "obsidian";

const STORAGE_KEY = "taku-theme";

function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "alabaster";
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === "obsidian" ? "obsidian" : "alabaster";
}

export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  if (theme === "obsidian") {
    document.documentElement.setAttribute("data-theme", "obsidian");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

const [theme, setThemeSignal] = createSignal<Theme>(readInitialTheme());
applyTheme(theme());

export { theme };

export function toggleTheme(): void {
  const next: Theme = theme() === "alabaster" ? "obsidian" : "alabaster";
  setThemeSignal(next);
  applyTheme(next);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, next);
  }
}
