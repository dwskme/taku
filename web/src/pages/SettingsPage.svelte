<script lang="ts">
  import { Check, Copy, Download, Loader2, Plug, RefreshCw, Save, Terminal } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Badge from "../components/ui/Badge.svelte";
  import Button from "../components/ui/Button.svelte";
  import Input from "../components/ui/Input.svelte";
  import {
    type PluginDescriptor,
    type TakuTomlSettings,
    type ToolStatus,
    fetchPlugins,
    fetchSettings,
    fetchToolsStatus,
    saveSettings,
    streamToolInstall,
  } from "../lib/api";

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
  ] as const;

  const DEFAULT_SETTINGS: TakuTomlSettings = {
    studio: {
      name: "Taku",
      host: "127.0.0.1",
      port: 4177,
      vault_path: "~/StudioVault",
      index_db_path: "~/StudioVault/.taku/index.db",
    },
    brand: {
      brand_kit_path: "~/Development/web/samirkc.dev/src/data/brand-kit.json",
      site_root: "~/Development/web/samirkc.dev",
    },
    radar: {
      dev_roots: ["~/Development/apps", "~/Development/ai", "~/Development/web"],
      ignore_dirs: ["node_modules", "target", ".git", "dist"],
    },
    adapters: {
      kiroku_enabled: true,
      kiroku_db_path: "~/.kiroku/library.db",
      apple_reminders_enabled: true,
      kept_enabled: false,
      kept_url: "http://127.0.0.1:8000",
    },
    tools: {},
  };

  const MCP_CONFIG_SNIPPET = JSON.stringify(
    {
      mcpServers: {
        taku: {
          command: "bun",
          args: ["run", "--cwd", "~/Development/web/samirkc-studio", "mcp"],
        },
      },
    },
    null,
    2,
  );

  let configPath = $state("taku.toml");
  let settings = $state<TakuTomlSettings>(structuredClone(DEFAULT_SETTINGS));
  let devRootsText = $state(DEFAULT_SETTINGS.radar.dev_roots.join(", "));
  let ignoreDirsText = $state(DEFAULT_SETTINGS.radar.ignore_dirs.join(", "));
  let saving = $state(false);
  let offline = $state(false);

  let tools = $state<ToolStatus[]>([]);
  let installingTool = $state<string | null>(null);
  let installLog = $state("");

  let plugins = $state<PluginDescriptor[]>([]);
  let mcpConfigSnippet = $state(MCP_CONFIG_SNIPPET);
  let copiedMcp = $state(false);

  async function loadAll() {
    const [settingsRes, toolsRes, pluginsRes] = await Promise.all([
      fetchSettings(),
      fetchToolsStatus(),
      fetchPlugins(),
    ]);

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
      if (pluginsRes.data.mcp_config_snippet) {
        mcpConfigSnippet = JSON.stringify(pluginsRes.data.mcp_config_snippet, null, 2);
      }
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
        const ok = data.ok !== false;
        if (ok) {
          toast.success(`Installed ${name}`);
        }
      },
    });

    installingTool = null;
    const toolsRes = await fetchToolsStatus();
    if (toolsRes.ok) tools = toolsRes.data;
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
  <header class="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-6">
    <div class="space-y-1.5">
      <h1 class="font-editorial text-[28px] font-normal leading-[1.18] tracking-[-0.015em] text-ink">
        Settings & Plugins
      </h1>
      <p class="text-sm text-muted">
        Configure <span class="font-code text-ink-2">{configPath}</span>, install native CLI tools,
        and manage local app plugins and MCP bridges.
      </p>
    </div>

    <Button variant="ghost" size="sm" onclick={() => void loadAll()}>
      <RefreshCw class="h-3.5 w-3.5" strokeWidth={1.75} />
      <span>Reload</span>
    </Button>
  </header>

  <section class="space-y-5">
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

      <div class="flex flex-wrap items-center gap-6 border-t border-rule pt-4 text-xs text-ink-2">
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

      <div>
        <Button type="submit" variant="accent" loading={saving}>
          {#if saving}
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
          {:else}
            <Save class="h-3.5 w-3.5" strokeWidth={1.75} />
          {/if}
          <span>{saving ? "Saving..." : "Save taku.toml"}</span>
        </Button>
      </div>
    </form>
  </section>

  <section class="space-y-4 border-t border-rule pt-8">
    <div class="flex items-baseline justify-between gap-2">
      <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Native toolbelt</h2>
      <span class="font-code text-[11px] text-muted">1-click local CLI install</span>
    </div>

    <ul class="divide-y divide-rule border-t border-b border-rule">
      {#each toolRows as t (t.name)}
        <li class="flex flex-wrap items-center justify-between gap-3 px-1.5 py-3 transition-colors duration-100 hover:bg-surface/65">
          <div class="flex min-w-0 items-center gap-3">
            <Terminal class="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} />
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
                <Download class="h-3.5 w-3.5" strokeWidth={1.75} />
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

  <section class="space-y-5 border-t border-rule pt-8">
    <div class="flex flex-wrap items-baseline justify-between gap-3">
      <div class="space-y-1">
        <h2 class="text-sm font-medium tracking-[-0.006em] text-ink">Plugins & MCP Hub</h2>
        <p class="text-xs text-muted">
          Built-in local adapters plus custom manifests in
          <span class="font-code text-ink-2">~/StudioVault/plugins/*/taku-plugin.json</span>.
        </p>
      </div>
      <Button variant="default" size="sm" onclick={() => void copyMcpConfig()}>
        {#if copiedMcp}
          <Check class="h-3.5 w-3.5 text-ok" strokeWidth={2} />
          <span>Copied MCP Config</span>
        {:else}
          <Copy class="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>Copy Antigravity MCP Config</span>
        {/if}
      </Button>
    </div>

    {#if plugins.length > 0}
      <ul class="divide-y divide-rule border-t border-b border-rule">
        {#each plugins as plugin (plugin.id)}
          <li class="flex flex-wrap items-baseline justify-between gap-3 px-1.5 py-3.5 transition-colors duration-100 hover:bg-surface/65">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2.5">
                <Plug class="h-3.5 w-3.5 shrink-0 text-muted" strokeWidth={1.75} />
                <span class="text-sm font-medium text-ink">{plugin.name}</span>
                {#if plugin.kind}
                  <Badge variant="muted">{plugin.kind}</Badge>
                {/if}
                <Badge variant={plugin.enabled !== false && plugin.status !== "unavailable" ? "ok" : "muted"}>
                  {plugin.status || (plugin.enabled !== false ? "connected" : "disabled")}
                </Badge>
              </div>
              {#if plugin.description}
                <p class="text-xs text-muted">{plugin.description}</p>
              {/if}
            </div>
            {#if plugin.capabilities && plugin.capabilities.length > 0}
              <div class="flex flex-wrap gap-1.5">
                {#each plugin.capabilities.slice(0, 4) as cap (cap)}
                  <Badge variant="muted">{cap}</Badge>
                {/each}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <div class="flex flex-wrap items-center justify-between gap-3 border-t border-b border-rule py-4">
        <p class="text-sm text-muted">
          {offline
            ? "Start taku-backend to inspect connected plugins and manifests."
            : "No plugins reported yet."}
        </p>
      </div>
    {/if}

    <pre class="overflow-x-auto rounded-[var(--radius-panel)] border border-rule bg-sunken p-4 font-code text-xs leading-relaxed text-ink-2">{mcpConfigSnippet}</pre>
  </section>
</div>
