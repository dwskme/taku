import {
  type AiToolEvent,
  type ApiResult,
  type ApprovalItem,
  type DemoSeedResult,
  type HealthData,
  type ProfileConfig,
  type QueueJob,
  type RadarRepo,
  buildProjectDraft,
  fetchApprovals,
  fetchHealth,
  fetchProfile,
  fetchProjects,
  fetchQueue,
  seedDemoWorkspace,
} from "./api";

import { buildProjectUrl, readTabProject, writeTabProject } from "./session";

export interface DeskChatTurn {
  id: string;
  prompt: string;
  reply: string;
  tools: AiToolEvent[];
  status: "done" | "error";
  created_at: string;
  request_id?: string;
}

const DESK_CHAT_KEY = "taku-desk-chat";

function readInitialDeskChat(): Record<string, DeskChatTurn[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(DESK_CHAT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DeskChatTurn[]>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export const DEFAULT_PROFILE: ProfileConfig = {
  id: "default",
  name: "Studio Author",
  headline: "Builder & Software Engineer",
  initials: "SA",
  handle: "@author",
  reddit_user: "u/author",
  subreddit: "r/SideProject",
  blog_domain: "example.dev",
};

export type Theme = "blood" | "midnight" | "swiss" | "industrial" | "forest" | "mocha";

export interface ThemeMeta {
  id: Theme;
  label: string;
  vibe: string;
  dark: boolean;
  swatchClass: string;
}

export const THEMES: readonly ThemeMeta[] = [
  {
    id: "blood",
    label: "Blood",
    vibe: "Obsidian + crimson signal",
    dark: true,
    swatchClass: "swatch-blood",
  },
  {
    id: "midnight",
    label: "Midnight",
    vibe: "Cool graphite + cobalt",
    dark: true,
    swatchClass: "swatch-midnight",
  },
  {
    id: "swiss",
    label: "Swiss",
    vibe: "Gallery white + vermilion",
    dark: false,
    swatchClass: "swatch-swiss",
  },
  {
    id: "industrial",
    label: "Industrial",
    vibe: "Warm grey + signal orange",
    dark: false,
    swatchClass: "swatch-industrial",
  },
  {
    id: "forest",
    label: "Forest",
    vibe: "Deep moss + emerald",
    dark: true,
    swatchClass: "swatch-forest",
  },
  {
    id: "mocha",
    label: "Mocha",
    vibe: "Velvet slate + warm peach",
    dark: true,
    swatchClass: "swatch-mocha",
  },
] as const;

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
const SIDEBAR_COLLAPSED_KEY = "taku-sidebar-collapsed";
const PERSONA_KEY = "taku-persona";
const VALID_THEMES = new Set<string>(THEMES.map((t) => t.id));

function readInitialPath(): string {
  if (typeof window === "undefined") return "/";
  return window.location.pathname || "/";
}

function normalizeTheme(raw: string | null): Theme {
  if (raw === "obsidian") return "blood";
  if (raw === "alabaster") return "swiss";
  if (raw && VALID_THEMES.has(raw)) return raw as Theme;
  return "blood";
}

function readInitialTheme(): Theme {
  if (typeof window === "undefined") return "blood";
  return normalizeTheme(window.localStorage.getItem(THEME_KEY));
}

function readInitialProject(): string {
  if (typeof window === "undefined") return "";
  return readTabProject(window.location.search, window.sessionStorage);
}

function readInitialSidebarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
}

function readInitialPersona(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(PERSONA_KEY) || "";
}
function applyThemeDom(next: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", next);
}

class AppStore {
  pathname = $state(readInitialPath());
  theme = $state<Theme>(readInitialTheme());
  health = $state<HealthData | null>(null);
  healthStatus = $state<"checking" | "online" | "offline">("checking");

  activeProject = $state<string>(readInitialProject());
  availableProjects = $state<Array<{ slug: string; title: string }>>([]);

  activePersonaId = $state<string>(readInitialPersona());
  profile = $state<ProfileConfig>({ ...DEFAULT_PROFILE });
  personas = $state<ProfileConfig[]>([{ ...DEFAULT_PROFILE }]);
  profileProjectOverride = $state(false);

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

  logsOpen = $state(false);
  errorLogCount = $state(0);

  queueOpen = $state(false);
  queueItems = $state<QueueJob[]>([]);
  deskChatByScope = $state<Record<string, DeskChatTurn[]>>(readInitialDeskChat());

  sidebarCollapsed = $state<boolean>(readInitialSidebarCollapsed());
  mobileNavOpen = $state(false);

  sseStatus = $state<"connecting" | "connected" | "reconnecting" | "offline">("connecting");
  lastSyncAt = $state<string | null>(null);
  reindexing = $state(false);

  quickComposerOpen = $state(false);

  isDark = $derived(this.theme !== "swiss" && this.theme !== "industrial");
  pendingApprovals = $derived(this.approvals.filter((a) => a.status === "pending"));
  pendingCount = $derived(
    this.approvalsLoaded ? this.pendingApprovals.length : (this.health?.pending_approvals ?? 0),
  );
  activeQueueCount = $derived(
    this.queueItems.filter(
      (j) => j.status === "running" || j.status === "queued" || j.status === "awaiting_callback",
    ).length,
  );

  constructor() {
    applyThemeDom(this.theme);
    if (typeof window !== "undefined") {
      window.addEventListener("popstate", () => {
        this.pathname = readInitialPath();
        this.activeProject = readTabProject(window.location.search, window.sessionStorage);
      });
    }
  }

  navigate(to: string): void {
    if (typeof window !== "undefined") {
      const [rawPath, rawSearch = ""] = to.split("?");
      const nextUrl =
        this.activeProject && !new URLSearchParams(rawSearch).has("project")
          ? buildProjectUrl(rawPath, rawSearch, this.activeProject)
          : to;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.pushState({}, "", nextUrl);
      }
      this.pathname = rawPath || "/";
      this.mobileNavOpen = false;
      return;
    }
    this.pathname = to.split("?")[0] || "/";
    this.mobileNavOpen = false;
  }

  setSidebarCollapsed(next: boolean): void {
    this.sidebarCollapsed = next;
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
    }
  }

  toggleSidebar(): void {
    this.setSidebarCollapsed(!this.sidebarCollapsed);
  }

  setTheme(next: Theme): void {
    this.theme = next;
    applyThemeDom(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(THEME_KEY, next);
    }
  }

  toggleTheme(): void {
    const idx = THEMES.findIndex((t) => t.id === this.theme);
    const next = THEMES[(idx + 1) % THEMES.length].id;
    this.setTheme(next);
  }

  setActiveProject(slug: string): void {
    this.activeProject = slug;
    if (typeof window !== "undefined") {
      writeTabProject(slug, window.sessionStorage);
      const nextUrl = buildProjectUrl(window.location.pathname, window.location.search, slug);
      window.history.replaceState({}, "", nextUrl);
    }
    void this.refreshProfile(slug);
  }

  setActivePersona(id: string): void {
    this.activePersonaId = id;
    if (typeof window !== "undefined") {
      if (id) window.localStorage.setItem(PERSONA_KEY, id);
      else window.localStorage.removeItem(PERSONA_KEY);
    }
    void this.refreshProfile(this.activeProject);
  }

  async refreshProfile(projectSlug?: string): Promise<void> {
    const res = await fetchProfile({
      project: projectSlug ?? (this.activeProject || undefined),
      persona: this.activePersonaId || undefined,
    });
    if (res.ok) {
      this.profile = res.data.profile;
      this.personas = res.data.personas.length > 0 ? res.data.personas : [res.data.profile];
      this.profileProjectOverride = res.data.project_override;
    }
  }

  bindTaskProject(slug: string, navigateTo?: string): void {
    this.setActiveProject(slug);
    if (navigateTo) this.navigate(navigateTo);
  }

  openStudioWithRepo(repo: RadarRepo): void {
    this.activeDraftId = undefined;
    this.studioDraft = buildProjectDraft(repo);
    this.navigate("/studio");
  }

  startNewDraft(): void {
    this.activeDraftId = undefined;
    const proj = this.activeProject || "";
    this.studioDraft = proj
      ? NEW_DRAFT_TEMPLATE.replace('project: ""', `project: "${proj}"`)
      : NEW_DRAFT_TEMPLATE;
    this.navigate("/studio");
  }

  openAsk(context = "", prompt = ""): void {
    this.askContext = context;
    if (prompt) this.askPrompt = prompt;
    this.askOpen = true;
  }

  openQuickComposer(): void {
    this.quickComposerOpen = true;
  }

  promoteToDraft(title: string, project = "", sourceKind = "task"): void {
    this.activeDraftId = undefined;
    const safeTitle = (title.trim() || "Untitled draft").replace(/"/g, '\\"');
    const proj = project.trim() || this.activeProject || "";
    this.studioDraft = `---\ntitle: "${safeTitle}"\nplatform: "linkedin"\nstatus: "draft"\nproject: "${proj}"\nsource: "${sourceKind}"\n---\n\nShipped: ${title.trim()}\n\nWhat changed and why it matters:\n- \n\nHonest limit:\n- `;
    this.navigate("/studio");
  }

  async refreshHealth(): Promise<void> {
    const res = await fetchHealth();
    if (res.ok) {
      this.health = res.data;
      this.healthStatus = "online";
    } else if (res.offline) {
      this.health = null;
      this.healthStatus = "offline";
    }
  }

  async refreshProjectsList(): Promise<void> {
    const res = await fetchProjects();
    if (res.ok) {
      this.availableProjects = res.data
        .filter((p) => p.slug !== "_template")
        .map((p) => ({ slug: p.slug, title: p.title || p.slug }));
    }
  }

  appendDeskTurn(scope: string, turn: DeskChatTurn): void {
    const key = scope || "_global";
    const prev = this.deskChatByScope[key] ?? [];
    const next = [turn, ...prev].slice(0, 20);
    this.deskChatByScope = { ...this.deskChatByScope, [key]: next };
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(DESK_CHAT_KEY, JSON.stringify(this.deskChatByScope));
      } catch {}
    }
  }

  clearDeskChat(scope: string): void {
    const key = scope || "_global";
    const next = { ...this.deskChatByScope };
    delete next[key];
    this.deskChatByScope = next;
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(DESK_CHAT_KEY, JSON.stringify(this.deskChatByScope));
      } catch {}
    }
  }

  async refreshQueue(): Promise<void> {
    const res = await fetchQueue();
    if (res.ok) {
      this.queueItems = Array.isArray(res.data)
        ? res.data
        : (res.data.items ?? res.data.jobs ?? []);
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
      await Promise.all([
        this.refreshHealth(),
        this.refreshApprovals(),
        this.refreshProjectsList(),
      ]);
      this.deskVersion += 1;
    }
    return res;
  }
}

export const app = new AppStore();
