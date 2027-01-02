<script lang="ts">
  import { Tabs } from "bits-ui";
  import {
    Check,
    ChevronDown,
    ChevronRight,
    Copy,
    Download,
    Loader2,
    Palette,
    Plug,
    Plus,
    RefreshCw,
    Save,
    Terminal,
    Trash2,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import SelectMenu from "../components/ui/SelectMenu.svelte";
  import {
    type AiProbeResult,
    type AiProviderKind,
    type AiProviderProfile,
    type AiRoutingPolicy,
    type AiTaskKind,
    type CslAuditReport,
    type DoctorReport,
    type Mcp2CliReport,
    type McpPlaybookDescriptor,
    type McpToolDescriptor,
    type ModelDiscoveryResult,
    type OnboardingStatus,
    type PlaybookDefinition,
    type PluginCatalogEntry,
    type PluginDescriptor,
    type ProfileConfig,
    type ProviderTestResult,
    type PublisherAdapter,
    type TakuTomlSettings,
    type TokenLedger,
    type ToolStatus,
    createBackupSnapshot,
    createPlugin,
    deletePlugin,
    discoverProviderModels,
    exportPortableConfig,
    fetchAiRouting,
    fetchBridgeAdapters,
    fetchMcp2CliCommands,
    fetchMcpCatalog,
    fetchMcpPermissions,
    fetchOnboardingStatus,
    fetchPlaybooks,
    fetchPlugins,
    fetchSettings,
    fetchTokenLedger,
    fetchToolsStatus,
    fetchVaultDoctor,
    probeAiProviders,
    runCslPolicyAudit,
    saveAiRouting,
    saveSettings,
    slugifyTitle,
    streamToolInstall,
    testProviderCompletion,
    togglePlugin,
    updateTokenLimits,
  } from "../lib/api";
  import { cn } from "../lib/cn";
  import { DEFAULT_PROFILE, THEMES, app } from "../lib/state.svelte";

  const INSTALLABLE_TOOLS = [
    "d2",
    "typst",
    "takumi",
    "freeze",
    "vhs",
    "qmd",
    "vale",
    "ffmpeg",
    "asciinema",
    "hl",
    "lnav",
  ] as const;

  const DEFAULT_SETTINGS: TakuTomlSettings = {
    studio: {
      name: "Taku",
      host: "127.0.0.1",
      port: 4177,
      vault_path: "~/StudioVault",
      index_db_path: "~/StudioVault/.taku/index.db",
      vaults: [],
    },
    profile: { ...DEFAULT_PROFILE },
    profiles: [],
    brand: {
      brand_kit_path: "",
      site_root: "",
    },
    radar: {
      dev_roots: ["~/Development/apps", "~/Development/ai", "~/Development/web"],
      ignore_dirs: ["node_modules", "target", ".git", "dist"],
    },
    adapters: {
      kiroku_enabled: false,
      kiroku_db_path: "~/.kiroku/library.db",
      apple_reminders_enabled: false,
      kept_enabled: false,
      kept_url: "http://127.0.0.1:8000",
    },
    tools: {},
  };

  let newPersonaName = $state("");
  let newPersonaHandle = $state("");
  let newPersonaDomain = $state("");

  function addPersona() {
    const name = newPersonaName.trim();
    if (!name) return;
    const id = slugifyTitle(name);
    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "P";
    const next: ProfileConfig = {
      id,
      name,
      headline: settings.profile.headline,
      initials,
      handle: newPersonaHandle.trim() || `@${id}`,
      reddit_user: `u/${id}`,
      subreddit: settings.profile.subreddit || "r/SideProject",
      blog_domain: newPersonaDomain.trim() || settings.profile.blog_domain,
    };
    settings.profiles = [...settings.profiles.filter((p) => p.id !== id), next];
    newPersonaName = "";
    newPersonaHandle = "";
    newPersonaDomain = "";
    toast.success(`Added persona ${name} (save taku.toml to persist)`);
  }

  function removePersona(id: string) {
    settings.profiles = settings.profiles.filter((p) => p.id !== id);
    if (app.activePersonaId === id) {
      app.setActivePersona("");
    }
  }

  const MCP_CONFIG_SNIPPET = JSON.stringify(
    {
      mcpServers: {
        taku: {
          command: "bun",
          args: ["run", "--cwd", "/path/to/taku", "mcp"],
        },
      },
    },
    null,
    2,
  );

  let configPath = $state("taku.toml");
  const configDisplayName = $derived(configPath.split("/").pop() || "taku.toml");
  let settings = $state<TakuTomlSettings>(structuredClone(DEFAULT_SETTINGS));
  let devRootsText = $state(DEFAULT_SETTINGS.radar.dev_roots.join(", "));
  let ignoreDirsText = $state(DEFAULT_SETTINGS.radar.ignore_dirs.join(", "));
  let saving = $state(false);
  let offline = $state(false);

  let tools = $state<ToolStatus[]>([]);
  let installingTool = $state<string | null>(null);
  let installLog = $state("");

  let plugins = $state<PluginDescriptor[]>([]);
  let catalog = $state<PluginCatalogEntry[]>([]);
  let showCatalog = $state(false);
  let mcpTools = $state<McpToolDescriptor[]>([]);
  let mcpPlaybooks = $state<McpPlaybookDescriptor[]>([]);
  let mcpFilter = $state("");
  let copiedToolName = $state<string | null>(null);
  let mcpConfigSnippet = $state(MCP_CONFIG_SNIPPET);
  let copiedMcp = $state(false);

  const filteredMcpTools = $derived.by(() => {
    const q = mcpFilter.trim().toLowerCase();
    if (!q) return mcpTools;
    return mcpTools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  });

  async function copyToolExample(tool: McpToolDescriptor) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(tool.example_args, null, 2));
      copiedToolName = tool.name;
      toast.success(`Copied ${tool.name} example payload`);
      setTimeout(() => {
        if (copiedToolName === tool.name) copiedToolName = null;
      }, 1500);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }

  let newPluginName = $state("");
  let newPluginDesc = $state("");
  let newPluginKind = $state("mcp");
  let addingPlugin = $state(false);

  const AI_PROVIDERS: Array<{ value: AiProviderKind; label: string }> = [
    { value: "instant", label: "Instant (0 quota)" },
    { value: "ollama", label: "Ollama" },
    { value: "mlx-serve", label: "mlx-serve" },
    { value: "rapid-mlx", label: "Rapid-MLX" },
    { value: "agy", label: "Antigravity CLI" },
    { value: "claude", label: "Claude CLI" },
    { value: "codex", label: "Codex CLI" },
  ];
  const AI_TASKS: Array<{ id: AiTaskKind; label: string }> = [
    { id: "triage", label: "Triage" },
    { id: "draft", label: "Draft" },
    { id: "critique", label: "Critique" },
    { id: "diagram", label: "Diagram" },
    { id: "video_script", label: "Video Script" },
    { id: "log_fix", label: "Log Fix" },
    { id: "research", label: "Research" },
  ];

  let settingsTab = $state("plugins");

  const CLI_MODEL_PRESETS: Record<string, string[]> = {
    agy: ["default", "gemini-2.5-pro", "gemini-2.5-flash", "claude-sonnet-4"],
    claude: ["default", "claude-sonnet-4", "claude-haiku-3.5"],
    codex: ["default", "o4-mini", "gpt-4.1"],
  };

  let aiRouting = $state<AiRoutingPolicy | null>(null);
  let savingRouting = $state(false);
  let probingAi = $state(false);
  let aiProbes = $state<AiProbeResult[]>([]);
  let providerModels = $state<Record<string, ModelDiscoveryResult>>({});
  let providerTests = $state<Record<string, ProviderTestResult>>({});
  let busyProviderId = $state<string | null>(null);

  let newProvId = $state("");
  let newProvName = $state("");
  let newProvKind = $state<AiProviderProfile["kind"]>("openai-compat");
  let newProvUrl = $state("https://openrouter.ai/api/v1");
  let newProvModel = $state("anthropic/claude-3.5-haiku");
  let newProvEnv = $state("OPENROUTER_API_KEY");

  let mcp2cliReport = $state<Mcp2CliReport | null>(null);
  let cslAudit = $state<CslAuditReport | null>(null);
  let runningAudit = $state(false);

  const dynamicProviderOptions = $derived(
    (aiRouting?.providers ?? []).length > 0
      ? (aiRouting?.providers ?? []).map((p) => ({ value: p.id, label: p.name }))
      : AI_PROVIDERS,
  );

  async function handleDiscoverModels(id: string) {
    busyProviderId = `models:${id}`;
    const res = await discoverProviderModels(id);
    busyProviderId = null;
    if (res.ok) {
      providerModels = { ...providerModels, [id]: res.data };
      toast.success(res.data.ok ? `${id}: ${res.data.detail}` : `${id}: ${res.data.detail}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handleTestProvider(id: string) {
    busyProviderId = `test:${id}`;
    const prov = aiRouting?.providers.find((p) => p.id === id);
    const res = await testProviderCompletion(
      id,
      prov ? { model: prov.default_model, base_url: prov.base_url } : undefined,
    );
    busyProviderId = null;
    if (res.ok) {
      providerTests = { ...providerTests, [id]: res.data };
      if (res.data.ok) toast.success(`${id} OK (${res.data.latency_ms}ms)`);
      else toast.error(`${id}: ${res.data.error || "failed"}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  function handleAddCustomProvider(e: SubmitEvent) {
    e.preventDefault();
    if (!aiRouting) return;
    const id = slugifyTitle(newProvId.trim() || newProvName.trim());
    const name = newProvName.trim() || id;
    if (!id) return;
    if (aiRouting.providers.some((p) => p.id === id)) {
      toast.error(`Provider '${id}' already exists`);
      return;
    }
    const next: AiProviderProfile = {
      id,
      name,
      kind: newProvKind,
      base_url: newProvUrl.trim(),
      default_model: newProvModel.trim() || "default",
      api_key_env: newProvEnv.trim(),
      temperature: 0.4,
      max_tokens: 1024,
      timeout_ms: 15000,
      enabled: true,
    };
    aiRouting.providers = [...aiRouting.providers, next];
    newProvId = "";
    newProvName = "";
    toast.success(`Added ${name} — click Save Routing to persist`);
  }

  async function handleRunCslAudit() {
    runningAudit = true;
    const res = await runCslPolicyAudit();
    runningAudit = false;
    if (res.ok) {
      cslAudit = res.data;
      toast.success(res.data.ok ? "Policy audit passed" : "Policy audit found issues");
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  let onboarding = $state<OnboardingStatus | null>(null);
  let doctorReport = $state<DoctorReport | null>(null);
  let runningDoctor = $state(false);
  let backingUp = $state(false);
  let exportingCfg = $state(false);
  let tokenLedger = $state<TokenLedger | null>(null);
  let tokenCapInput = $state(200000);
  let savingTokenCap = $state(false);
  let mcpPermissions = $state<
    Array<{ name: string; category: string; tier: "read" | "local-write" | "external-gated" }>
  >([]);
  let bridgeAdapters = $state<PublisherAdapter[]>([]);
  let deterministicPlaybooks = $state<PlaybookDefinition[]>([]);

  const mcpTierCounts = $derived({
    read: mcpPermissions.filter((p) => p.tier === "read").length,
    localWrite: mcpPermissions.filter((p) => p.tier === "local-write").length,
    externalGated: mcpPermissions.filter((p) => p.tier === "external-gated").length,
  });

  async function handleRunDoctor() {
    runningDoctor = true;
    const res = await fetchVaultDoctor();
    runningDoctor = false;
    if (res.ok) {
      doctorReport = res.data;
      toast.success(`Vault Doctor: ${res.data.summary}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Doctor failed (${res.status})`);
    }
  }

  async function handleBackupSnapshot() {
    backingUp = true;
    const res = await createBackupSnapshot();
    backingUp = false;
    if (res.ok) {
      toast.success(`Snapshot saved (${res.data.file_count} files)`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Backup failed (${res.status})`);
    }
  }

  async function handleExportConfig() {
    exportingCfg = true;
    const res = await exportPortableConfig();
    exportingCfg = false;
    if (res.ok) {
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "taku-config-export.json";
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Exported redacted taku-config-export.json");
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Export failed (${res.status})`);
    }
  }

  async function handleSaveTokenCap() {
    savingTokenCap = true;
    const res = await updateTokenLimits({ daily_token_cap: Math.max(0, Number(tokenCapInput) || 0) });
    savingTokenCap = false;
    if (res.ok) {
      tokenLedger = res.data;
      tokenCapInput = res.data.daily_token_cap;
      toast.success(`Daily token cap updated (${res.data.daily_token_cap.toLocaleString()})`);
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handleToggleKillSwitch() {
    if (!tokenLedger) return;
    const next = !tokenLedger.kill_switch;
    const res = await updateTokenLimits({ kill_switch: next });
    if (res.ok) {
      tokenLedger = res.data;
      toast.success(next ? "AI kill-switch ENABLED" : "AI kill-switch disabled");
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handleSaveRouting() {
    if (!aiRouting) return;
    savingRouting = true;
    const res = await saveAiRouting(aiRouting);
    savingRouting = false;
    if (res.ok) {
      aiRouting = res.data;
      toast.success("AI routing policy saved");
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Save failed (${res.status})`);
    }
  }

  async function handleProbeAi() {
    probingAi = true;
    const res = await probeAiProviders();
    probingAi = false;
    if (res.ok) {
      aiProbes = res.data.results;
      const up = aiProbes.filter((p) => p.available).length;
      toast.success(`Probed ${aiProbes.length} providers (${up} ready)`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Probe failed (${res.status})`);
    }
  }

  async function loadAll() {
    const [
      settingsRes,
      toolsRes,
      pluginsRes,
      mcpRes,
      routingRes,
      onboardRes,
      tokenRes,
      permRes,
      adapterRes,
      playbookRes,
      mcp2cliRes,
    ] = await Promise.all([
      fetchSettings(),
      fetchToolsStatus(),
      fetchPlugins(),
      fetchMcpCatalog(),
      fetchAiRouting(),
      fetchOnboardingStatus(),
      fetchTokenLedger(),
      fetchMcpPermissions(),
      fetchBridgeAdapters(),
      fetchPlaybooks(),
      fetchMcp2CliCommands(),
    ]);
    if (mcp2cliRes.ok) mcp2cliReport = mcp2cliRes.data;
    if (routingRes.ok) aiRouting = routingRes.data;
    if (onboardRes.ok) onboarding = onboardRes.data;
    if (tokenRes.ok) {
      tokenLedger = tokenRes.data;
      tokenCapInput = tokenRes.data.daily_token_cap;
    }
    if (permRes.ok) mcpPermissions = permRes.data;
    if (adapterRes.ok) bridgeAdapters = adapterRes.data;
    if (playbookRes.ok) deterministicPlaybooks = playbookRes.data;

    offline = !settingsRes.ok && settingsRes.offline;
    if (settingsRes.ok) {
      configPath = settingsRes.data.path;
      settings = settingsRes.data.settings;
      devRootsText = settings.radar.dev_roots.join(", ");
      ignoreDirsText = settings.radar.ignore_dirs.join(", ");
    }
    if (toolsRes.ok) {
      tools = toolsRes.data;
    }
    if (pluginsRes.ok) {
      plugins = Array.isArray(pluginsRes.data.plugins) ? pluginsRes.data.plugins : [];
      catalog = Array.isArray(pluginsRes.data.catalog) ? pluginsRes.data.catalog : [];
      if (pluginsRes.data.mcp_config_snippet) {
        mcpConfigSnippet = JSON.stringify(pluginsRes.data.mcp_config_snippet, null, 2);
      }
    }
    if (mcpRes.ok) {
      mcpTools = mcpRes.data.tools;
      mcpPlaybooks = mcpRes.data.playbooks;
    }
  }

  $effect(() => {
    void loadAll();
  });

  const toolRows = $derived.by(() => {
    const byName = new Map(tools.map((t) => [t.name.toLowerCase(), t]));
    return INSTALLABLE_TOOLS.map(
      (name) =>
        byName.get(name) ?? {
          name,
          category: "cli",
          installed: false,
          path: "",
        },
    );
  });

  async function handleSaveSettings(e: SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    saving = true;
    const payload: TakuTomlSettings = {
      ...settings,
      studio: {
        ...settings.studio,
        port: Number(settings.studio.port) || 4177,
      },
      radar: {
        dev_roots: devRootsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        ignore_dirs: ignoreDirsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      },
    };
    const res = await saveSettings(payload);
    saving = false;

    if (res.ok) {
      settings = res.data.settings;
      await app.refreshProfile();
      toast.success("Saved taku.toml");
      return;
    }
    if (res.offline) {
      toast.info("Backend offline. Start taku-backend to save settings.");
      return;
    }
    toast.error(`Save failed (${res.status}): ${res.error}`);
  }

  async function handleInstallTool(name: string) {
    if (installingTool) return;
    installingTool = name;
    installLog = `$ installing ${name}...\n`;

    await streamToolInstall(name, {
      onChunk: (text) => {
        installLog += text;
      },
      onError: (msg) => {
        installLog += `\n[error] ${msg}\n`;
        toast.error(`Install failed: ${msg}`);
      },
      onDone: (data) => {
        if (data.ok !== false) {
          toast.success(`Installed ${name}`);
        }
      },
    });

    installingTool = null;
    const toolsRes = await fetchToolsStatus();
    if (toolsRes.ok) tools = toolsRes.data;
  }

  async function handleTogglePlugin(plugin: PluginDescriptor) {
    const next = plugin.enabled === false;
    plugins = plugins.map((p) => (p.id === plugin.id ? { ...p, enabled: next } : p));
    const res = await togglePlugin(plugin.id, next);
    if (res.ok) {
      toast.success(`${next ? "Enabled" : "Disabled"} ${plugin.name}`);
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    }
  }

  async function handleAddPlugin(e: SubmitEvent) {
    e.preventDefault();
    if (!newPluginName.trim() || addingPlugin) return;
    addingPlugin = true;
    const id = slugifyTitle(newPluginName);
    const res = await createPlugin({
      id,
      name: newPluginName.trim(),
      kind: newPluginKind,
      description: newPluginDesc.trim() || "Custom vault plugin",
      enabled: true,
    });
    addingPlugin = false;

    if (res.ok) {
      newPluginName = "";
      newPluginDesc = "";
      toast.success(`Added plugin ${res.data.name}`);
      await loadAll();
      return;
    }
    if (res.offline) toast.info("Backend offline");
    else toast.error(`Failed to add plugin (${res.status})`);
  }

  async function handleInstallCatalogEntry(entry: PluginCatalogEntry) {
    const payload = entry.template ?? {
      id: entry.id,
      name: entry.name,
      kind: entry.kind || "mcp",
      description: entry.description,
      enabled: true,
    };
    const res = await createPlugin({ ...payload, id: entry.id, name: entry.name });
    if (res.ok) {
      toast.success(`Installed ${entry.name} template into ~/StudioVault/plugins`);
      await loadAll();
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Install failed (${res.status})`);
    }
  }

  async function handleRemovePlugin(plugin: PluginDescriptor) {
    const res = await deletePlugin(plugin.id);
    if (res.ok) {
      plugins = plugins.filter((p) => p.id !== plugin.id);
      toast.success(`Removed ${plugin.name}`);
    } else if (res.offline) {
      toast.info("Backend offline");
    } else {
      toast.error(`Remove failed (${res.status})`);
    }
  }

  async function copyMcpConfig() {
    try {
      await navigator.clipboard.writeText(mcpConfigSnippet);
      copiedMcp = true;
      toast.success("Copied Antigravity MCP config");
      setTimeout(() => {
        copiedMcp = false;
      }, 1800);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }
</script>

<div class="space-y-10">
  <header class="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-6">
    <div class="space-y-1.5">
      <h1 class="font-editorial text-[28px] font-medium leading-[1.16] tracking-[-0.02em] text-ink">
        Settings & Plugins
      </h1>
      <p class="text-sm text-muted">
        Choose a studio theme, edit
        <span class="font-code text-ink-2" title={configPath}>{configDisplayName}</span>, install
        native CLI tools, and manage plugins and MCP bridges.
      </p>
    </div>

    <Button variant="default" size="sm" onclick={() => void loadAll()}>
      <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
      <span>Reload</span>
    </Button>
  </header>

  <Tabs.Root bind:value={settingsTab} class="space-y-6">
    <Tabs.List class="inline-flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-1">
      <Tabs.Trigger
        value="plugins"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        AI &amp; Plugins
      </Tabs.Trigger>
      <Tabs.Trigger
        value="general"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        General &amp; Theme
      </Tabs.Trigger>
      <Tabs.Trigger
        value="tools"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        Tools &amp; CLI
      </Tabs.Trigger>
      <Tabs.Trigger
        value="security"
        class="cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-ink data-[state=active]:bg-surface data-[state=active]:text-ink data-[state=active]:shadow-[var(--shadow-control)]"
      >
        Security &amp; Doctor
      </Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="general" class="space-y-6">
  <section id="settings-theme" class="space-y-4">
    <div class="flex items-center gap-2">
      <Palette class="h-4 w-4 text-accent" strokeWidth={1.85} />
      <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Studio Theme</h2>
    </div>

    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {#each THEMES as t (t.id)}
        <button
          type="button"
          onclick={() => app.setTheme(t.id)}
          aria-pressed={app.theme === t.id}
          class={cn(
            "flex cursor-pointer items-center gap-3.5 rounded-[var(--radius-panel)] border bg-surface p-3.5 text-left transition-[border-color,background-color] duration-110 hover:border-rule-strong",
            app.theme === t.id
              ? "border-accent shadow-[var(--shadow-panel)]"
              : "border-rule",
          )}
        >
          <span
            class={cn("h-8 w-8 shrink-0 rounded-full border border-rule-strong", t.swatchClass)}
            aria-hidden="true"
          ></span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium text-ink">{t.label}</span>
              {#if app.theme === t.id}
                <Badge variant="accent">active</Badge>
              {/if}
            </div>
            <div class="truncate text-xs text-muted">{t.vibe}</div>
          </div>
        </button>
      {/each}
    </div>
  </section>

  <section id="settings-workspace" class="space-y-5 border-t border-rule pt-8">
    <div class="flex items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Workspace configuration</h2>
      {#if offline}
        <Badge variant="warn">Offline preview</Badge>
      {/if}
    </div>

    <form onsubmit={(e) => void handleSaveSettings(e)} class="space-y-6">
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <label for="set-vault" class="text-xs font-medium text-ink-2">StudioVault path</label>
          <Input
            id="set-vault"
            surface="surface"
            bind:value={settings.studio.vault_path}
            class="font-code text-xs"
          />
        </div>
        <div class="space-y-1.5">
          <label for="set-site" class="text-xs font-medium text-ink-2">Site root (publish target)</label>
          <Input
            id="set-site"
            surface="surface"
            bind:value={settings.brand.site_root}
            class="font-code text-xs"
          />
        </div>
        <div class="space-y-1.5">
          <label for="set-roots" class="text-xs font-medium text-ink-2">
            Radar dev roots (comma-separated)
          </label>
          <Input
            id="set-roots"
            surface="surface"
            bind:value={devRootsText}
            class="font-code text-xs"
          />
        </div>
        <div class="space-y-1.5">
          <label for="set-ignore" class="text-xs font-medium text-ink-2">
            Radar ignore dirs (comma-separated)
          </label>
          <Input
            id="set-ignore"
            surface="surface"
            bind:value={ignoreDirsText}
            class="font-code text-xs"
          />
        </div>
      </div>

      <details class="rounded-[var(--radius-panel)] border border-rule bg-surface">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink">
          <span>Identity &amp; personas ([profile])</span>
          <span class="font-code text-[11px] text-muted">{settings.profile.name || "Optional"}</span>
        </summary>
        <div class="space-y-4 border-t border-rule p-3.5">
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div class="space-y-1.5">
            <label for="prof-name" class="text-xs font-medium text-ink-2">Display name</label>
            <Input id="prof-name" surface="surface" bind:value={settings.profile.name} class="text-xs" />
          </div>
          <div class="space-y-1.5">
            <label for="prof-initials" class="text-xs font-medium text-ink-2">Initials</label>
            <Input id="prof-initials" surface="surface" bind:value={settings.profile.initials} class="font-code text-xs" />
          </div>
          <div class="space-y-1.5">
            <label for="prof-headline" class="text-xs font-medium text-ink-2">Headline</label>
            <Input id="prof-headline" surface="surface" bind:value={settings.profile.headline} class="text-xs" />
          </div>
          <div class="space-y-1.5">
            <label for="prof-handle" class="text-xs font-medium text-ink-2">Social handle</label>
            <Input id="prof-handle" surface="surface" bind:value={settings.profile.handle} class="font-code text-xs" />
          </div>
          <div class="space-y-1.5">
            <label for="prof-reddit" class="text-xs font-medium text-ink-2">Reddit user</label>
            <Input id="prof-reddit" surface="surface" bind:value={settings.profile.reddit_user} class="font-code text-xs" />
          </div>
          <div class="space-y-1.5">
            <label for="prof-domain" class="text-xs font-medium text-ink-2">Blog domain</label>
            <Input id="prof-domain" surface="surface" bind:value={settings.profile.blog_domain} class="font-code text-xs" />
          </div>
        </div>

        <div class="space-y-2.5 pt-2">
          <div class="text-xs font-medium text-ink-2">Additional personas</div>
          {#if settings.profiles.length > 0}
            <ul class="divide-y divide-rule border-t border-b border-rule">
              {#each settings.profiles as p (p.id)}
                <li class="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <div class="flex min-w-0 items-center gap-2.5">
                    <span class="font-medium text-ink">{p.name}</span>
                    <span class="font-code text-muted">{p.handle}</span>
                    <span class="font-code text-muted">{p.blog_domain}</span>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <Button
                      variant={app.activePersonaId === p.id ? "accent" : "ghost"}
                      size="sm"
                      onclick={() => app.setActivePersona(p.id)}
                    >
                      {app.activePersonaId === p.id ? "Active" : "Use"}
                    </Button>
                    <button
                      type="button"
                      onclick={() => removePersona(p.id)}
                      aria-label={`Remove persona ${p.name}`}
                      class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                    </button>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="flex flex-wrap items-center gap-2">
            <Input surface="surface" bind:value={newPersonaName} placeholder="Persona name" class="h-8 w-44 text-xs" />
            <Input surface="surface" bind:value={newPersonaHandle} placeholder="@handle" class="h-8 w-32 font-code text-xs" />
            <Input surface="surface" bind:value={newPersonaDomain} placeholder="domain.dev" class="h-8 w-40 font-code text-xs" />
            <Button variant="default" size="sm" onclick={addPersona}>
              <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Add persona</span>
            </Button>
          </div>
        </div>
      </div>

      <div class="space-y-2.5 border-t border-rule pt-4 text-xs text-ink-2">
        <div class="font-medium text-ink">Optional local bridges</div>
        <div class="flex flex-wrap items-center gap-6">
          <label class="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              bind:checked={settings.adapters.kiroku_enabled}
              class="h-4 w-4 accent-accent cursor-pointer"
            />
            <span>Kiroku watchlist</span>
          </label>
          <label class="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              bind:checked={settings.adapters.apple_reminders_enabled}
              class="h-4 w-4 accent-accent cursor-pointer"
            />
            <span>Apple Reminders</span>
          </label>
          <label class="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              bind:checked={settings.adapters.kept_enabled}
              class="h-4 w-4 accent-accent cursor-pointer"
            />
            <span>Kept archive bridge</span>
          </label>
        </div>
        </div>
      </details>

      <div>
        <Button type="submit" variant="accent" loading={saving}>
          {#if saving}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {:else}
            <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
          {/if}
          <span>{saving ? "Saving..." : "Save taku.toml"}</span>
        </Button>
      </div>
    </form>
  </section>
    </Tabs.Content>

    <Tabs.Content value="tools" class="space-y-4">
  <section id="settings-toolbelt" class="space-y-4">
    <div class="flex items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Native toolbelt</h2>
      <span class="font-code text-[11px] text-muted">1-click local CLI install</span>
    </div>

    <ul class="divide-y divide-rule border-t border-b border-rule">
      {#each toolRows as t (t.name)}
        <li class="flex flex-wrap items-center justify-between gap-3 px-1.5 py-3 transition-colors duration-100 hover:bg-surface/65">
          <div class="flex min-w-0 items-center gap-3">
            <Terminal class="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.85} />
            <span class="font-code text-xs font-medium text-ink">{t.name}</span>
            <Badge variant={!offline && t.installed ? "ok" : "muted"}>
              {offline ? "offline" : t.installed ? "installed" : "missing"}
            </Badge>
            {#if t.path}
              <span class="hidden truncate font-code text-[11px] text-muted sm:inline">
                {t.path}
              </span>
            {/if}
          </div>

          {#if !t.installed}
            <Button
              variant="default"
              size="sm"
              loading={installingTool === t.name}
              disabled={installingTool !== null && installingTool !== t.name}
              onclick={() => void handleInstallTool(t.name)}
            >
              {#if installingTool === t.name}
                <Loader2 class="h-3.5 w-3.5 animate-spin" />
                <span>Installing...</span>
              {:else}
                <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Install</span>
              {/if}
            </Button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if installLog}
      <pre class="max-h-48 overflow-auto rounded-[var(--radius-panel)] border border-rule bg-sunken p-4 font-code text-[11px] leading-relaxed text-ink-2">{installLog}</pre>
    {/if}
  </section>
    </Tabs.Content>

    <Tabs.Content value="plugins" class="space-y-3">
  <section id="settings-plugins" class="space-y-3">
    <details class="rounded-[var(--radius-panel)] border border-rule bg-surface">
      <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <span class="flex items-center gap-2 text-xs font-medium text-ink">
          <Plug class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
          <span>Plugins &amp; MCP Hub</span>
          <Badge variant="muted">{plugins.length} plugins</Badge>
        </span>
        <span class="font-code text-[11px] text-muted">Expand to manage plugins &amp; MCP config</span>
      </summary>
      <div class="space-y-3 border-t border-rule p-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="font-code text-[11px] text-muted">~/StudioVault/plugins/*/taku-plugin.json</span>
          <Button variant="default" size="sm" onclick={() => void copyMcpConfig()}>
            {#if copiedMcp}
              <Check class="h-3.5 w-3.5 text-ok" strokeWidth={2} />
              <span>Copied MCP Config</span>
            {:else}
              <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Copy Antigravity MCP Config</span>
            {/if}
          </Button>
        </div>

    <form onsubmit={(e) => void handleAddPlugin(e)} class="flex flex-wrap items-center gap-2">
      <Input
        surface="surface"
        bind:value={newPluginName}
        placeholder="Custom plugin name..."
        aria-label="Custom plugin name"
        class="h-8.5 w-48 text-xs"
      />
      <Input
        surface="surface"
        bind:value={newPluginDesc}
        placeholder="Short description..."
        aria-label="Custom plugin description"
        class="h-8.5 min-w-[200px] flex-1 text-xs"
      />
      <select
        bind:value={newPluginKind}
        aria-label="Plugin kind"
        class="h-8.5 rounded-[var(--radius-control)] border border-rule bg-surface px-2.5 font-code text-xs text-ink"
      >
        <option value="mcp">mcp</option>
        <option value="adapter">adapter</option>
        <option value="ui">ui</option>
      </select>
      <Button type="submit" variant="accent" size="sm" loading={addingPlugin} class="h-8.5 px-3">
        <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
        <span>Add Plugin</span>
      </Button>
    </form>

    {#if plugins.length > 0}
      <ul class="divide-y divide-rule border-t border-b border-rule">
        {#each plugins as plugin (plugin.id)}
          <li class="flex flex-wrap items-center justify-between gap-3 px-1.5 py-3.5 transition-colors duration-100 hover:bg-surface/65">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2.5">
                <div class="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-rule bg-raised">
                  <Plug class="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                </div>
                <span class="text-sm font-medium text-ink">{plugin.name}</span>
                {#if plugin.kind}
                  <Badge variant="muted">{plugin.kind}</Badge>
                {/if}
                <Badge variant={plugin.enabled !== false && plugin.status !== "unavailable" ? "ok" : "muted"}>
                  {plugin.enabled === false ? "disabled" : plugin.status || "connected"}
                </Badge>
              </div>
              {#if plugin.description}
                <p class="text-xs text-muted">{plugin.description}</p>
              {/if}
            </div>
            <div class="flex items-center gap-2">
              <Button variant="default" size="sm" onclick={() => void handleTogglePlugin(plugin)}>
                <span>{plugin.enabled === false ? "Enable" : "Disable"}</span>
              </Button>
              {#if plugin.source === "vault" || plugin.manifest_path}
                <Button variant="danger" size="sm" onclick={() => void handleRemovePlugin(plugin)}>
                  <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>Remove</span>
                </Button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="border-t border-b border-rule py-4 text-sm text-muted">
        {offline
          ? "Start taku-backend to inspect connected plugins and manifests."
          : "No plugins installed yet."}
      </div>
    {/if}

    {#if catalog.length > 0}
      <div class="space-y-3 pt-2">
        <button
          type="button"
          onclick={() => (showCatalog = !showCatalog)}
          aria-expanded={showCatalog}
          class="flex w-full cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-rule bg-surface px-3.5 py-2.5 text-left transition-colors duration-100 hover:border-rule-strong"
        >
          <span class="flex items-center gap-2 text-xs font-medium text-ink">
            {#if showCatalog}
              <ChevronDown class="h-3.5 w-3.5 text-muted" strokeWidth={1.85} />
            {:else}
              <ChevronRight class="h-3.5 w-3.5 text-muted" strokeWidth={1.85} />
            {/if}
            <span>Experimental & Coming Soon Catalog</span>
          </span>
          <span class="font-code text-[11px] text-muted tabular-nums">
            {catalog.length} templates
          </span>
        </button>
        {#if showCatalog}
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {#each catalog as item (item.id)}
              <div class="flex flex-col justify-between gap-3 rounded-[var(--radius-panel)] border border-rule bg-surface p-4 shadow-[var(--shadow-panel)]">
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-medium text-ink">{item.name}</span>
                    <Badge variant={item.stage === "experimental" ? "warn" : "muted"}>
                      {item.stage === "experimental" ? "experimental" : "coming soon"}
                    </Badge>
                  </div>
                  <p class="text-xs leading-relaxed text-muted">{item.description}</p>
                </div>
                <Button
                  variant="default"
                  size="sm"
                  onclick={() => void handleInstallCatalogEntry(item)}
                >
                  <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>Install Template</span>
                </Button>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <details class="rounded-[var(--radius-control)] border border-rule bg-sunken">
      <summary class="flex cursor-pointer list-none items-center justify-between px-3 py-2 font-code text-[11px] text-ink-2">
        <span>MCP JSON Config Snippet</span>
        <span class="text-muted">View JSON</span>
      </summary>
      <pre class="overflow-x-auto border-t border-rule p-3 font-code text-xs leading-relaxed text-ink-2">{mcpConfigSnippet}</pre>
    </details>
      </div>
    </details>

    {#if aiRouting}
      <details open class="rounded-[var(--radius-panel)] border border-rule bg-surface">
        <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
          <span class="flex items-center gap-2 text-xs font-medium text-ink">
            <span>AI Routing Matrix</span>
            <Badge variant="muted">{AI_TASKS.length} tasks</Badge>
          </span>
          <span class="font-code text-[11px] text-muted">Local-first task routing</span>
        </summary>
        <div class="space-y-3 border-t border-rule p-3.5">
        <div class="flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" size="sm" loading={probingAi} onclick={() => void handleProbeAi()}>
            <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Test Providers</span>
          </Button>
          <Button variant="accent" size="sm" loading={savingRouting} onclick={() => void handleSaveRouting()}>
            <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Save Routing</span>
          </Button>
        </div>

        <div class="divide-y divide-rule rounded-[var(--radius-control)] border border-rule bg-sunken/40">
          {#each AI_TASKS as task (task.id)}
            <div class="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="font-medium text-ink">{task.label}</div>
                <div class="font-code text-[11px] text-muted">{aiRouting.matrix[task.id].hint}</div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <div class="w-44 shrink-0">
                  <SelectMenu
                    value={aiRouting.matrix[task.id].provider}
                    options={dynamicProviderOptions}
                    ariaLabel={`${task.label} provider`}
                    onchange={(v) => {
                      if (!aiRouting) return;
                      aiRouting.matrix[task.id].provider = v as AiProviderKind;
                      const matched = aiRouting.providers.find((p) => p.id === v);
                      if (matched?.default_model) {
                        aiRouting.matrix[task.id].model = matched.default_model;
                      }
                    }}
                  />
                </div>
                <input
                  type="text"
                  bind:value={aiRouting.matrix[task.id].model}
                  aria-label={`${task.label} model`}
                  placeholder="model..."
                  class="h-8 w-40 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink"
                />
              </div>
            </div>
          {/each}
        </div>
        </div>
      </details>

        <details class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
          <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <span class="flex items-center gap-2 font-medium text-ink">
              <span>LLM Provider Workbench</span>
              <Badge variant="muted">{aiRouting.providers.filter((p) => p.enabled).length}/{aiRouting.providers.length} enabled</Badge>
            </span>
            <span class="font-code text-[11px] text-muted">Ollama, CLIs, OpenAI-compat</span>
          </summary>
          <div class="space-y-3 border-t border-rule p-3.5">

          <div class="grid gap-3 lg:grid-cols-2">
            {#each aiRouting.providers as prov (prov.id)}
              <div class="space-y-2 rounded-[var(--radius-control)] border border-rule bg-sunken/70 p-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <input
                      type="checkbox"
                      bind:checked={prov.enabled}
                      aria-label={`Enable ${prov.name}`}
                      class="h-3.5 w-3.5 accent-accent"
                    />
                    <span class="font-medium text-ink">{prov.name}</span>
                    <Badge variant="muted">{prov.kind}</Badge>
                  </div>
                  <div class="flex items-center gap-1.5">
                    {#if prov.kind === "local-http" || prov.kind === "openai-compat"}
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busyProviderId === `models:${prov.id}`}
                        onclick={() => void handleDiscoverModels(prov.id)}
                      >
                        Models
                      </Button>
                    {/if}
                    <Button
                      variant="default"
                      size="sm"
                      loading={busyProviderId === `test:${prov.id}`}
                      onclick={() => void handleTestProvider(prov.id)}
                    >
                      Live Test
                    </Button>
                  </div>
                </div>

                {#if prov.kind !== "builtin"}
                  <div class="grid gap-2 sm:grid-cols-2">
                    {#if prov.kind === "local-http" || prov.kind === "openai-compat"}
                      <label class="space-y-0.5">
                        <span class="font-code text-[10px] text-muted">Base URL</span>
                        <input
                          type="text"
                          bind:value={prov.base_url}
                          class="h-7.5 w-full rounded-[4px] border border-rule bg-surface px-2 font-code text-[11px] text-ink"
                        />
                      </label>
                    {/if}
                    <label class="space-y-0.5">
                      <span class="font-code text-[10px] text-muted">Default model</span>
                      <input
                        type="text"
                        value={prov.default_model}
                        oninput={(e) => {
                          const prev = prov.default_model;
                          const next = (e.currentTarget as HTMLInputElement).value;
                          prov.default_model = next;
                          if (aiRouting) {
                            for (const row of Object.values(aiRouting.matrix)) {
                              if (row.provider === prov.id && (!row.model.trim() || row.model === prev)) {
                                row.model = next;
                              }
                            }
                          }
                        }}
                        class="h-7.5 w-full rounded-[4px] border border-rule bg-surface px-2 font-code text-[11px] text-ink"
                      />
                    </label>
                    {#if prov.kind === "openai-compat" || prov.kind === "local-http"}
                      <label class="space-y-0.5">
                        <span class="font-code text-[10px] text-muted">API key env var</span>
                        <input
                          type="text"
                          bind:value={prov.api_key_env}
                          placeholder="e.g. OPENROUTER_API_KEY"
                          class="h-7.5 w-full rounded-[4px] border border-rule bg-surface px-2 font-code text-[11px] text-ink"
                        />
                      </label>
                      <div class="grid grid-cols-2 gap-1.5">
                        <label class="space-y-0.5">
                          <span class="font-code text-[10px] text-muted">Temp</span>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="2"
                            bind:value={prov.temperature}
                            class="h-7.5 w-full rounded-[4px] border border-rule bg-surface px-2 font-code text-[11px] text-ink"
                          />
                        </label>
                        <label class="space-y-0.5">
                          <span class="font-code text-[10px] text-muted">Max tok</span>
                          <input
                            type="number"
                            bind:value={prov.max_tokens}
                            class="h-7.5 w-full rounded-[4px] border border-rule bg-surface px-2 font-code text-[11px] text-ink"
                          />
                        </label>
                      </div>
                    {/if}
                  </div>
                {/if}

                {#if CLI_MODEL_PRESETS[prov.id]}
                  <div class="flex flex-wrap items-center gap-1 pt-0.5">
                    <span class="font-code text-[10px] text-muted">presets:</span>
                    {#each CLI_MODEL_PRESETS[prov.id] as presetModel (presetModel)}
                      <button
                        type="button"
                        onclick={() => {
                          const prev = prov.default_model;
                          prov.default_model = presetModel;
                          if (aiRouting) {
                            for (const row of Object.values(aiRouting.matrix)) {
                              if (row.provider === prov.id && (!row.model.trim() || row.model === prev)) {
                                row.model = presetModel;
                              }
                            }
                          }
                        }}
                        class="cursor-pointer rounded-[4px] border px-1.5 py-0.5 font-code text-[10px] transition-colors {prov.default_model === presetModel ? 'border-accent bg-accent-soft text-accent-ink' : 'border-rule bg-surface text-ink-2 hover:border-accent'}"
                      >
                        {presetModel}
                      </button>
                    {/each}
                  </div>
                {/if}

                {#if providerModels[prov.id]}
                  <div class="space-y-1">
                    <div class="font-code text-[10px] text-muted">
                      {providerModels[prov.id].detail} ({providerModels[prov.id].latency_ms}ms)
                    </div>
                    {#if providerModels[prov.id].models.length > 0}
                      <div class="flex flex-wrap gap-1">
                        {#each providerModels[prov.id].models.slice(0, 8) as m (m)}
                          <button
                            type="button"
                            onclick={() => {
                              const prev = prov.default_model;
                              prov.default_model = m;
                              if (aiRouting) {
                                for (const row of Object.values(aiRouting.matrix)) {
                                  if (row.provider === prov.id && (!row.model.trim() || row.model === prev)) {
                                    row.model = m;
                                  }
                                }
                              }
                            }}
                            class="cursor-pointer rounded-[4px] border border-rule bg-surface px-1.5 py-0.5 font-code text-[10px] text-ink-2 hover:border-accent hover:text-accent-ink"
                          >
                            {m}
                          </button>
                        {/each}
                      </div>
                    {/if}
                  </div>
                {/if}

                {#if providerTests[prov.id]}
                  <div class="font-code text-[10px] {providerTests[prov.id].ok ? 'text-ok' : 'text-danger'}">
                    {providerTests[prov.id].ok
                      ? `OK — ${providerTests[prov.id].latency_ms}ms (${providerTests[prov.id].reply_preview})`
                      : `FAIL — ${providerTests[prov.id].latency_ms}ms (${providerTests[prov.id].error})`}
                  </div>
                {/if}
              </div>
            {/each}
          </div>

          <details class="rounded-[var(--radius-control)] border border-rule bg-sunken/50">
            <summary class="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-ink">
              <span>Add Custom Provider</span>
              <span class="font-code text-[10px] text-muted">OpenAI-compat / local HTTP</span>
            </summary>
            <form onsubmit={handleAddCustomProvider} class="flex flex-wrap items-center gap-2 border-t border-rule p-3">
            <input
              type="text"
              bind:value={newProvName}
              placeholder="Custom name (e.g. OpenRouter)"
              class="h-8 w-44 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 text-xs text-ink"
            />
            <select
              bind:value={newProvKind}
              aria-label="Custom provider kind"
              class="h-8 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-xs text-ink"
            >
              <option value="openai-compat">openai-compat</option>
              <option value="local-http">local-http</option>
            </select>
            <input
              type="text"
              bind:value={newProvUrl}
              placeholder="Base URL"
              class="h-8 min-w-[180px] flex-1 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink"
            />
            <input
              type="text"
              bind:value={newProvModel}
              placeholder="Default model"
              class="h-8 w-40 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink"
            />
            <input
              type="text"
              bind:value={newProvEnv}
              placeholder="API key env var"
              class="h-8 w-40 rounded-[var(--radius-control)] border border-rule bg-sunken px-2 font-code text-[11px] text-ink"
            />
            <Button type="submit" variant="default" size="sm">
              <Plus class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Add Provider</span>
            </Button>
          </form>
          </details>
          </div>
        </details>

        <details class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
          <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
            <span class="font-medium text-ink">Thresholds &amp; Provider Probes</span>
            <span class="font-code text-[11px] text-muted tabular-nums">
              Pro cap {aiRouting.thresholds.daily_pro_calls_cap}/day
            </span>
          </summary>
          <div class="space-y-3 border-t border-rule p-3.5">
        <div class="grid gap-3 sm:grid-cols-3">
          <label class="space-y-1">
            <span class="font-code text-[11px] text-muted">Max local chars</span>
            <input
              type="number"
              bind:value={aiRouting.thresholds.max_local_chars}
              class="h-8 w-full rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 text-xs text-ink"
            />
          </label>
          <label class="space-y-1">
            <span class="font-code text-[11px] text-muted">Daily Pro cap</span>
            <input
              type="number"
              bind:value={aiRouting.thresholds.daily_pro_calls_cap}
              class="h-8 w-full rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 text-xs text-ink"
            />
          </label>
          <label class="flex items-center gap-2 pt-4 text-xs text-ink-2">
            <input
              type="checkbox"
              bind:checked={aiRouting.thresholds.auto_escalate_to_pro}
              class="h-3.5 w-3.5 accent-accent"
            />
            <span>Auto-escalate overflow to Pro</span>
          </label>
        </div>

        {#if aiProbes.length > 0}
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {#each aiProbes as probe (probe.provider)}
              <div class="flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-surface p-2.5 text-xs">
                <div class="min-w-0">
                  <div class="font-code font-medium text-ink">{probe.provider}</div>
                  <div class="truncate text-[11px] text-muted">{probe.detail}</div>
                </div>
                <Badge variant={probe.available ? "ok" : "muted"}>
                  {probe.available ? "ready" : "off"}
                </Badge>
              </div>
            {/each}
          </div>
        {/if}
          </div>
        </details>
    {/if}

    {#if mcpTools.length > 0 || mcpPlaybooks.length > 0}
      <details class="rounded-[var(--radius-panel)] border border-rule bg-surface">
        <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
          <span class="flex items-center gap-2 text-xs font-medium text-ink">
            <span>MCP Tools &amp; Playbooks Inspector</span>
            <Badge variant="muted">{mcpTools.length} tools</Badge>
            <Badge variant="accent">{mcpPlaybooks.length} playbooks</Badge>
          </span>
          <span class="font-code text-[11px] text-muted">Expand to browse &amp; copy JSON</span>
        </summary>
        <div class="space-y-3 border-t border-rule p-3.5">
          <div class="flex justify-end">
            <Input
              type="search"
              surface="sunken"
              bind:value={mcpFilter}
              placeholder="Filter tools..."
              aria-label="Filter MCP tools"
              class="h-8 w-56 text-xs"
            />
          </div>

        {#if mcpPlaybooks.length > 0}
          <div class="grid gap-2.5 sm:grid-cols-2">
            {#each mcpPlaybooks as pb (pb.name)}
              <div class="space-y-1 rounded-[var(--radius-control)] border border-rule bg-surface p-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-code text-xs font-medium text-ink">{pb.name}</span>
                  <Badge variant="accent">playbook</Badge>
                </div>
                <p class="text-xs text-muted">{pb.description}</p>
                {#if pb.args.length > 0}
                  <div class="font-code text-[10px] text-muted">
                    args: {pb.args.join(", ")}
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {/if}

        <ul class="divide-y divide-rule border-t border-b border-rule">
          {#each filteredMcpTools as tool (tool.name)}
            <li class="flex flex-wrap items-center justify-between gap-3 px-1.5 py-2.5 text-xs hover:bg-surface/60">
              <div class="min-w-0 flex-1 space-y-0.5">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-code font-medium text-ink">{tool.name}</span>
                  <Badge variant="muted">{tool.category}</Badge>
                </div>
                <p class="text-xs text-muted">{tool.description}</p>
              </div>
              <Button variant="ghost" size="sm" onclick={() => void copyToolExample(tool)}>
                {#if copiedToolName === tool.name}
                  <Check class="h-3.5 w-3.5 text-ok" strokeWidth={1.85} />
                  <span>Copied</span>
                {:else}
                  <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>Copy JSON</span>
                {/if}
              </Button>
            </li>
          {/each}
        </ul>
        </div>
      </details>
    {/if}
  </section>
    </Tabs.Content>

    <Tabs.Content value="security" class="space-y-3">
  <section class="space-y-3">
    <details open class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
      <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <span class="flex items-center gap-2 font-medium text-ink">
          <span>Vault Doctor</span>
          {#if doctorReport}
            <Badge variant={doctorReport.ok ? "ok" : "danger"}>{doctorReport.summary}</Badge>
          {/if}
        </span>
        <span class="font-code text-[11px] text-muted">Vault &amp; FTS5 health</span>
      </summary>
      <div class="space-y-3 border-t border-rule p-3.5">
        <div class="flex justify-end">
          <Button variant="default" size="sm" loading={runningDoctor} onclick={() => void handleRunDoctor()}>
            <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Run Doctor</span>
          </Button>
        </div>
        {#if doctorReport}
          <ul class="divide-y divide-rule border-t border-rule">
            {#each doctorReport.checks as chk (chk.id)}
              <li class="flex items-start justify-between gap-2 py-2">
                <div class="min-w-0">
                  <div class="font-medium text-ink">{chk.label}</div>
                  <div class="truncate font-code text-[10px] text-muted">{chk.detail}</div>
                </div>
                <Badge variant={chk.status === "ok" ? "ok" : chk.status === "warn" ? "warn" : "danger"}>
                  {chk.status}
                </Badge>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-muted">Click Run Doctor to check vault folders, duplicate titles, and FTS5 index health.</p>
        {/if}
      </div>
    </details>

    <details class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
      <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <span class="flex items-center gap-2 font-medium text-ink">
          <span>Onboarding &amp; Backups</span>
          {#if onboarding}
            <Badge variant={onboarding.ready ? "ok" : "warn"}>
              {onboarding.ready ? "ready" : "setup needed"}
            </Badge>
          {/if}
        </span>
        <span class="font-code text-[11px] text-muted">Readiness, snapshots &amp; export</span>
      </summary>
      <div class="space-y-3 border-t border-rule p-3.5">
        <div class="flex flex-wrap items-center justify-end gap-1.5">
          <Button variant="ghost" size="sm" loading={backingUp} onclick={() => void handleBackupSnapshot()}>
            <Save class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Backup Snapshot</span>
          </Button>
          <Button variant="ghost" size="sm" loading={exportingCfg} onclick={() => void handleExportConfig()}>
            <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Export Config</span>
          </Button>
        </div>
        {#if onboarding}
          <ul class="divide-y divide-rule border-t border-rule">
            {#each onboarding.steps as step (step.id)}
              <li class="flex items-start justify-between gap-2 py-2">
                <div class="min-w-0">
                  <div class="font-medium text-ink">{step.label}</div>
                  <div class="font-code text-[10px] text-muted">{step.detail}</div>
                  {#if !step.ok}
                    <div class="mt-0.5 text-[10px] text-warn">{step.fallback}</div>
                  {/if}
                </div>
                <Badge variant={step.ok ? "ok" : "muted"}>{step.ok ? "ok" : "opt"}</Badge>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-muted">Connect backend to inspect local readiness.</p>
        {/if}
      </div>
    </details>

    <details class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
      <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <span class="flex items-center gap-2 font-medium text-ink">
          <span>Token Limits &amp; MCP Security</span>
          {#if tokenLedger}
            <Badge variant={tokenLedger.kill_switch ? "danger" : "ok"}>
              {tokenLedger.kill_switch ? "kill-switch ON" : "active"}
            </Badge>
          {/if}
        </span>
        <span class="font-code text-[11px] text-muted">Daily budget &amp; permission tiers</span>
      </summary>
      <div class="space-y-3 border-t border-rule p-3.5">
        {#if !tokenLedger && mcpPermissions.length === 0}
          <p class="text-muted">Connect backend to view token limits and MCP permissions.</p>
        {/if}
        {#if tokenLedger}
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-sunken px-3 py-2 font-code text-[11px] text-ink-2 tabular-nums">
            <span>Used today: {(tokenLedger.total_in + tokenLedger.total_out).toLocaleString()}</span>
            <span>Cap: {tokenLedger.daily_token_cap.toLocaleString()}</span>
            <span>Calls: {tokenLedger.calls}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input
              type="number"
              bind:value={tokenCapInput}
              aria-label="Daily token cap"
              class="h-8 w-36 rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 text-xs text-ink"
            />
            <Button variant="default" size="sm" loading={savingTokenCap} onclick={() => void handleSaveTokenCap()}>
              Save Cap
            </Button>
            <Button
              variant={tokenLedger.kill_switch ? "accent" : "danger"}
              size="sm"
              onclick={() => void handleToggleKillSwitch()}
            >
              {tokenLedger.kill_switch ? "Resume AI" : "Kill-Switch"}
            </Button>
          </div>
        {/if}
        {#if mcpPermissions.length > 0}
          <div class="flex flex-wrap gap-2 border-t border-rule pt-2.5 font-code text-[10px]">
            <Badge variant="ok">read: {mcpTierCounts.read}</Badge>
            <Badge variant="warn">local-write: {mcpTierCounts.localWrite}</Badge>
            <Badge variant="danger">external-gated: {mcpTierCounts.externalGated}</Badge>
          </div>
        {/if}
      </div>
    </details>

    <details class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
      <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <span class="font-medium text-ink">Universal Bridge &amp; Playbooks</span>
        <span class="font-code text-[11px] text-muted tabular-nums">
          {bridgeAdapters.length} adapters, {deterministicPlaybooks.length} playbooks
        </span>
      </summary>
      <div class="space-y-3 border-t border-rule p-3.5">
        {#if bridgeAdapters.length === 0 && deterministicPlaybooks.length === 0}
          <p class="text-muted">Connect backend to view bridge adapters and playbooks.</p>
        {/if}
        {#if bridgeAdapters.length > 0}
          <div class="space-y-1.5">
            <div class="font-code text-[11px] text-muted">Publisher Adapters</div>
            <ul class="space-y-1">
              {#each bridgeAdapters as adapter (adapter.id)}
                <li class="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-rule bg-sunken px-2.5 py-1.5">
                  <div class="min-w-0">
                    <span class="font-medium text-ink">{adapter.name}</span>
                    <span class="ml-1.5 text-[10px] text-muted">{adapter.hint}</span>
                  </div>
                  <Badge variant="warn">approval-gated</Badge>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
        {#if deterministicPlaybooks.length > 0}
          <div class="space-y-1.5 border-t border-rule pt-2.5">
            <div class="font-code text-[11px] text-muted">Deterministic Playbooks</div>
            <ul class="space-y-1">
              {#each deterministicPlaybooks as pb (pb.id)}
                <li class="flex items-center justify-between gap-2 text-[11px]">
                  <span class="font-medium text-ink">{pb.name}</span>
                  <span class="truncate text-muted">{pb.description}</span>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </div>
    </details>

    <details class="rounded-[var(--radius-panel)] border border-rule bg-surface text-xs">
      <summary class="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
        <span class="flex items-center gap-2 font-medium text-ink">
          <span>mcp2cli &amp; csl-core Policy Audit</span>
          {#if cslAudit}
            <Badge variant={cslAudit.ok ? "ok" : "danger"}>
              {cslAudit.ok ? "policy ok" : "issues found"}
            </Badge>
          {/if}
        </span>
        <span class="font-code text-[11px] text-muted">CLI wrappers &amp; security audit</span>
      </summary>
      <div class="space-y-3 border-t border-rule p-3.5">
        <div class="flex justify-end">
          <Button variant="default" size="sm" loading={runningAudit} onclick={() => void handleRunCslAudit()}>
            <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>Run Policy Audit</span>
          </Button>
        </div>

      {#if mcp2cliReport}
        <div class="space-y-1.5">
          <div class="font-code text-[10px] text-muted">
            {mcp2cliReport.mcp2cli_installed ? "mcp2cli installed" : mcp2cliReport.install_hint}
          </div>
          <div class="grid gap-2 md:grid-cols-2">
            {#each mcp2cliReport.commands as cmd (cmd.id)}
              <div class="space-y-1 rounded-[var(--radius-control)] border border-rule bg-sunken p-2.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-medium text-ink">{cmd.label}</span>
                  <button
                    type="button"
                    onclick={() => {
                      void navigator.clipboard?.writeText(cmd.command);
                      toast.success("Copied mcp2cli command");
                    }}
                    class="cursor-pointer font-code text-[10px] text-accent-ink hover:underline"
                  >
                    copy
                  </button>
                </div>
                <pre class="overflow-x-auto font-code text-[10px] text-ink-2">{cmd.command}</pre>
                <div class="text-[10px] text-muted">{cmd.token_saving_note}</div>
              </div>
            {/each}
          </div>
        </div>
      {/if}

      {#if cslAudit}
        <ul class="divide-y divide-rule border-t border-rule">
          {#each cslAudit.checks as chk (chk.id)}
            <li class="flex items-start justify-between gap-2 py-2">
              <div class="min-w-0">
                <div class="font-medium text-ink">{chk.label}</div>
                <div class="font-code text-[10px] text-muted">{chk.detail}</div>
              </div>
              <Badge variant={chk.status === "ok" ? "ok" : chk.status === "warn" ? "warn" : "danger"}>
                {chk.status}
              </Badge>
            </li>
          {/each}
        </ul>
      {/if}
      </div>
    </details>
  </section>
    </Tabs.Content>
  </Tabs.Root>
</div>
