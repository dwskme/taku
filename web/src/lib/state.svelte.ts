import {
  type ApiResult,
  type ApprovalItem,
  type DemoSeedResult,
  type HealthData,
  type RadarRepo,
  buildProjectDraft,
  fetchApprovals,
  fetchHealth,
  seedDemoWorkspace,
} from "./api";

export type Theme = "alabaster" | "obsidian";

export const SAMPLE_DRAFT = `---
title: "Why Taku splits engine from Obsidian vault"
platform: "linkedin"
status: "draft"
project: "taku"
---

Most personal AI studios trap your notes inside a proprietary database.

Taku keeps every draft, project card, and daily note as plain Markdown + YAML in ~/StudioVault. SQLite FTS5 is just a rebuildable index.

Honest limit: you still approve every publish by hand. Zero ban risk, zero surprise posts.

How do you keep your drafts portable across tools?`;

export const NEW_DRAFT_TEMPLATE = `---
title: "Untitled draft"
platform: "linkedin"
status: "draft"
project: ""
---

Write the concrete problem first, then the honest trade-off.`;

const THEME_KEY = "taku-theme";

function readInitialPath(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname || "/";
}

function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "alabaster";
  return window.localStorage.getItem(THEME_KEY) === "obsidian" ? "obsidian" : "alabaster";
}

function applyThemeDom(next: Theme): void {
  if (typeof document === "undefined") return;
  if (next === "obsidian") {
    document.documentElement.setAttribute("data-theme", "obsidian");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

class AppStore {
  pathname = $state(readInitialPath());
  theme = $state<Theme>(readInitialTheme());
  health = $state<HealthData | null>(null);

  studioDraft = $state(SAMPLE_DRAFT);
  activeDraftId = $state<string | undefined>(undefined);

  approvalsOpen = $state(false);
  approvals = $state<ApprovalItem[]>([]);
  approvalsLoaded = $state(false);
  approvalsOffline = $state(false);
  deskVersion = $state(0);

  commandOpen = $state(false);
  askOpen = $state(false);
  askContext = $state("");
  askPrompt = $state("");

  pendingApprovals = $derived(this.approvals.filter((a) => a.status === "pending"));
  pendingCount = $derived(
    this.approvalsLoaded ? this.pendingApprovals.length : (this.health?.pending_approvals ?? 0),
  );

  constructor() {
    applyThemeDom(this.theme);
    if (typeof window !== "undefined") {
      window.addEventListener("popstate", () => {
        this.pathname = readInitialPath();
      });
    }
  }

  navigate(to: string): void {
    if (typeof window !== "undefined" && window.location.pathname !== to) {
      window.history.pushState({}, "", to);
    }
    this.pathname = to;
  }

  toggleTheme(): void {
    this.theme = this.theme === "alabaster" ? "obsidian" : "alabaster";
    applyThemeDom(this.theme);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_KEY, this.theme);
    }
  }

  openStudioWithRepo(repo: RadarRepo): void {
    this.activeDraftId = undefined;
    this.studioDraft = buildProjectDraft(repo);
    this.navigate("/studio");
  }

  startNewDraft(): void {
    this.activeDraftId = undefined;
    this.studioDraft = NEW_DRAFT_TEMPLATE;
    this.navigate("/studio");
  }

  openAsk(context = "", prompt = ""): void {
    this.askContext = context;
    if (prompt) this.askPrompt = prompt;
    this.askOpen = true;
  }

  async refreshHealth(): Promise<void> {
    const res = await fetchHealth();
    if (res.ok) {
      this.health = res.data;
    } else if (res.offline) {
      this.health = null;
    }
  }

  async refreshApprovals(): Promise<void> {
    const res = await fetchApprovals();
    if (res.ok) {
      this.approvals = res.data;
      this.approvalsLoaded = true;
      this.approvalsOffline = false;
    } else if (res.offline) {
      this.approvalsOffline = true;
    }
  }

  async seedDemo(): Promise<ApiResult<DemoSeedResult>> {
    const res = await seedDemoWorkspace();
    if (res.ok) {
      await Promise.all([this.refreshHealth(), this.refreshApprovals()]);
      this.deskVersion += 1;
    }
    return res;
  }
}

export const app = new AppStore();
