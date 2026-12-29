import { createSignal } from "solid-js";

function currentPath(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname || "/";
}

const [pathname, setPathname] = createSignal<string>(currentPath());

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => setPathname(currentPath()));
}

export { pathname };

export function navigate(to: string): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname !== to) {
    window.history.pushState({}, "", to);
  }
  setPathname(to);
}
