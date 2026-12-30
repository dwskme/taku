# Taku (卓) — Studio Design System

> **Direction:** Swiss Editorial Atelier meets Machined Industrial Utility.
> **Stack:** Svelte 5 (runes) · Tailwind CSS v4 (`@theme`) · `bits-ui` v2 · `paneforge` · CodeMirror 6 · `lucide-svelte`.
> **Mandate:** Zero AI-slop. Every surface, hairline, typographic step, and interaction state exists to lower cognitive load and sharpen craft.

---

## 1. Diagnostic: Why the Current UI Feels Flat & Rigid

An audit of `web/src/styles/app.css`, `Shell.svelte`, `components/ui/*`, and `pages/*.svelte` revealed five root causes:

1. **Collapsed surface ladder:** Alabaster separates `--bg` (`#f7f5f0`) and `--surface` (`#fbfaf7`) by ~2% lightness with no recessed well (`--surface-sunken`), no floating overlay tier (`--surface-overlay`), and no calibrated multi-pass shadows or top-edge specular hairlines. Panels blend into the canvas.
2. **One-size-fits-all container rigidity:** `Shell.svelte` locks `<main>` to `max-w-5xl` (`1024px`) for every room. Content Studio's 3-column workbench (Drafts + CodeMirror + Live Preview) is suffocated inside `1024px`, while Desk and Library lack tailored editorial measures.
3. **Missing tactile states & broken focus:** Raw `focus:outline-none` on inputs strips keyboard focus rings (violating Hallmark Floor #6). Buttons rely on flat `hover:opacity-90` with no press response, no bevel/depth, and uniform `rounded-sm` (`2px`) across buttons, panels, and dialogs.
4. **Redundant page eyebrows & glued arrows:** Every page repeats its active sidebar label as a small muted line above the `<h1>`, and inline links glue `<ArrowUpRight>`/`<ArrowRight>` icons directly to text strings (violating Hallmark Floor #9 and #10).
5. **Inline `style=""` fragmentation & missing semantic states:** Hardcoded `style="background: var(--surface)"` bypasses Tailwind v4 `@theme` utilities, and the lack of `--ok`, `--warn`, and `--danger` tokens forces terracotta `--accent` to do double duty for status indicators, diluting its 10% scarcity.

---

## 2. Studio Craft References & Actionable Principles

No buzzwords. Every reference below maps to a concrete rule in this system:

| Reference | Concrete Lesson Applied to Taku |
| :--- | :--- |
| **Swiss International Style (Josef Müller-Brockmann)** | Strict 8pt vertical/horizontal rhythm, flush-left typography anchored to strong vertical axes, and whitespace treated as active architectural mass rather than empty padding. |
| **Dieter Rams / Braun** | Bone-warm light and matte-charcoal dark neutrals; one decisive warm accent (terracotta) reserved strictly for focal actions and active selection; honest, unornamented geometry. |
| **Linear** | Multi-tier luminance surface ladder (`sunken → canvas → surface → raised → overlay`) bound by 1px low-contrast hairlines instead of heavy borders or muddy shadows; monochrome-first discipline. |
| **Raycast** | Hardware-grade floating overlays (`backdrop-filter: blur(12px)`, crisp 1px top inset highlight, multi-pass shadow), keyboard-first navigation with right-aligned `<kbd>` caps, and instant (<120ms) state transitions. |
| **Things 3 (Cultured Code)** | Generous row breathing room on daily focus lists, calm editorial hierarchy on the Desk, and tactile checkbox/list micro-feedback that makes routine work feel deliberate. |
| **Vercel / Geist** | Tight, engineered tracking on `Geist Sans` UI labels (`12px–14px`), locked modular type scale, and crisp tabular numerals (`font-variant-numeric: tabular-nums`) for counts, dates, and telemetry. |
| **Pentagram & Studio Dumbar** | High-contrast pairing between an authoritative literary serif (`Newsreader`) for room titles/headings and disciplined neo-grotesque/mono voices for controls and data—freedom through constraint. |
| **Teenage Engineering** | Subtle physical utility in the workbench rooms (architectural dot-grid canvas in Visual Lab, precision-milled 4-beat timeline scrubber in Media Lab, clean monospace metadata) without skeuomorphic clutter. |

---

## 3. Hallmark Anti-AI-Slop Floor (Non-Negotiable)

Every file under `web/src/` must satisfy all rules below:

1. **Tokenized color & type only:** Every color and `font-family` passes through `:root` / `[data-theme="obsidian"]` / `@theme`. Zero raw hex values or font names in Svelte components.
2. **Motion discipline:** Never `transition: all`. Never animate `width`, `height`, `top`, or `left`. Animate `transform`, `opacity`, `background-color`, `border-color`, and `color` only.
3. **No mixed-style headings:** Never place a single italic word inside a roman heading. Headings use one weight and one color.
4. **Safe viewport clipping:** `overflow-x: clip` on `html` and `body`. Never `overflow-x: hidden`, never `100vw`.
5. **Grid & text safety:** Media- or editor-bearing grid tracks use `minmax(0, 1fr)`; display headings carry `overflow-wrap: break-word; min-width: 0`.
6. **Instant `:focus-visible`:** Every interactive element (including inputs, textareas, tabs, and CodeMirror wrappers) shows a crisp 2px `--accent` focus ring via `:focus-visible` (or `:focus-within` for composite editors) with zero transition delay on the outline. Never use `focus:outline-none` without a `:focus-visible` ring.
7. **Reduced motion:** Full `prefers-reduced-motion: reduce` media query collapsing transitions/animations to `0.01ms`.
8. **Zero fabricated proof:** Never invent metrics, counts, or fake telemetry.
9. **Zero eyebrows & zero tracked capitals:** Never place a small muted label above an `<h1>` repeating the room name. Never use `uppercase` + `tracking-widest` labels or small caps. All labels, table headers, nav links, and tags are sentence- or lower-case, untracked.
10. **Zero middle-dot meta strings, glued arrows, or decorative status dots:** Separate metadata with horizontal spacing (`gap-3`) or clean columns, never `·`. Never glue `→` or `↗` onto link text; use leading icons on action buttons or clean unadorned text links with subtle underline on hover. Never render colored pulsing/static dots next to labels.
11. **Zero slop tropes:** No purple-blue gradients, no card-inside-a-card nesting, no emoji as UI icons, no hand-drawn browser/OS window chrome.
12. **Capped & centered at 1920px:** Editorial and index rooms cap their measure so gutters grow on ultrawide displays while line lengths stay comfortable.
13. **Hallmark CSS stamp:** Line 1 of `web/src/styles/app.css` preserves the Hallmark stamp and critique line.

---

## 4. Strict 60-30-10 Color Architecture

- **60% Architectural Canvas (`--bg`, `--surface-sunken`):** Warm Alabaster stone in Light mode; deep matte Obsidian graphite in Dark mode. Carries the eye effortlessly during long sessions.
- **30% Structural Surfaces, Hairlines & Ink Layers (`--surface`, `--surface-raised`, `--surface-overlay`, `--rule`, `--rule-strong`, `--ink`, `--ink-2`, `--muted`):** Creates a tangible 5-step luminance ladder so hierarchy reads from elevation and contrast rather than heavy borders.
- **10% Decisive Functional Accent (`--accent`, `--accent-ink`, `--accent-soft`) + Calibrated Semantics (`--ok`, `--warn`, `--danger`):** Terracotta marks the single primary CTA per view, active focus rings, and active workbench selections. Semantic colors appear *only* for truthful status states (installed CLI, pending approval, error, warning).

### Exact CSS Tokens (`web/src/styles/app.css`)

```css
/* hallmark: v2.0.0 | theme: swiss-editorial-atelier (by request) | scope: app | genre: editorial
 * critique: alabaster/obsidian 60-30-10 studio with 5-tier luminance ladder, terracotta signal, 8pt rhythm, paneforge workbenches; zero eyebrows, zero nested cards, zero glued arrows.
 */
@import "tailwindcss";
@import "@fontsource-variable/newsreader";
@import "@fontsource-variable/geist";
@import "@fontsource/ibm-plex-mono/400.css";
@import "@fontsource/ibm-plex-mono/500.css";

@theme {
  /* Typography */
  --font-serif: "Newsreader Variable", Georgia, serif;
  --font-sans: "Geist Variable", -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, monospace;

  /* Semantic Color Utilities (maps to :root / [data-theme="obsidian"]) */
  --color-canvas: var(--bg);
  --color-sunken: var(--surface-sunken);
  --color-surface: var(--surface);
  --color-raised: var(--surface-raised);
  --color-overlay: var(--surface-overlay);

  --color-ink: var(--ink);
  --color-ink-2: var(--ink-2);
  --color-muted: var(--muted);

  --color-rule: var(--rule);
  --color-rule-strong: var(--rule-strong);

  --color-accent: var(--accent);
  --color-accent-ink: var(--accent-ink);
  --color-accent-soft: var(--accent-soft);

  --color-ok: var(--ok);
  --color-ok-soft: var(--ok-soft);
  --color-warn: var(--warn);
  --color-warn-soft: var(--warn-soft);
  --color-danger: var(--danger);
  --color-danger-soft: var(--danger-soft);

  /* Radii (strict per nesting level — never mix arbitrarily) */
  --radius-control: 6px;   /* buttons, inputs, tabs, badges, nav items */
  --radius-panel: 8px;     /* workbench panes, preview cards, media tiles */
  --radius-overlay: 10px;  /* command palette, dialogs, popovers */
}

:root {
  /* 60% Architectural Canvas */
  --bg: #f5f3ee;
  --surface-sunken: #ece8df;

  /* 30% Structural Surfaces & Hairlines */
  --surface: #fdfcfa;
  --surface-raised: #f0ece3;
  --surface-overlay: #fffefb;
  --rule: #e2dcd1;
  --rule-strong: #cec6b8;
  --highlight-top: rgba(255, 255, 255, 0.85);

  /* Typography Ink Spectrum */
  --ink: #191816;
  --ink-2: #45423d;
  --muted: #615d56;

  /* 10% Decisive Terracotta Accent */
  --accent: #b85334;
  --accent-hover: #a44629;
  --accent-ink: #9d4024;
  --accent-soft: #f6e7e1;
  --accent-on: #fdfcfa;

  /* Calibrated Semantic States */
  --ok: #2f6b48;
  --ok-soft: #e6f0ea;
  --warn: #8f5b12;
  --warn-soft: #f6edd9;
  --danger: #a8322d;
  --danger-soft: #f7e6e5;

  /* Elevation & Scrim (multi-pass calibrated studio shadows) */
  --scrim: rgba(25, 24, 22, 0.32);
  --shadow-control: 0 1px 2px rgba(25, 24, 22, 0.05), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(25, 24, 22, 0.04), 0 4px 12px rgba(25, 24, 22, 0.03);
  --shadow-overlay: 0 12px 32px -4px rgba(25, 24, 22, 0.14), 0 2px 6px rgba(25, 24, 22, 0.06);

  /* Canvas Grid Dot (Visual Lab stage) */
  --canvas-dot: rgba(25, 24, 22, 0.11);

  color-scheme: light;
}

[data-theme="obsidian"] {
  /* 60% Architectural Canvas */
  --bg: #11100f;
  --surface-sunken: #0b0a09;

  /* 30% Structural Surfaces & Hairlines */
  --surface: #181715;
  --surface-raised: #22201d;
  --surface-overlay: #272522;
  --rule: #2b2824;
  --rule-strong: #3d3934;
  --highlight-top: rgba(255, 255, 255, 0.06);

  /* Typography Ink Spectrum */
  --ink: #f0ede6;
  --ink-2: #c2bdb4;
  --muted: #938d84;

  /* 10% Decisive Terracotta Accent */
  --accent: #df7554;
  --accent-hover: #e78667;
  --accent-ink: #e88a6b;
  --accent-soft: #2a1a15;
  --accent-on: #11100f;

  /* Calibrated Semantic States */
  --ok: #6cb98a;
  --ok-soft: #16261d;
  --warn: #e0a952;
  --warn-soft: #2b2112;
  --danger: #e5736e;
  --danger-soft: #2d1716;

  /* Elevation & Scrim */
  --scrim: rgba(0, 0, 0, 0.64);
  --shadow-control: 0 1px 2px rgba(0, 0, 0, 0.32), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(0, 0, 0, 0.35), 0 6px 16px rgba(0, 0, 0, 0.22), inset 0 1px 0 var(--highlight-top);
  --shadow-overlay: 0 20px 48px -8px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08);

  /* Canvas Grid Dot (Visual Lab stage) */
  --canvas-dot: rgba(240, 237, 230, 0.11);

  color-scheme: dark;
}
```

### Verified WCAG 2.1 Contrast Table

| Pair | Alabaster (Light) | Obsidian (Dark) | Standard |
| :--- | :--- | :--- | :--- |
| `--ink` on `--bg` | `16.00:1` | `16.26:1` | AAA |
| `--ink` on `--surface` | `17.30:1` | `15.32:1` | AAA |
| `--ink-2` on `--bg` | `9.02:1` | `10.17:1` | AAA |
| `--muted` on `--bg` | `5.90:1` | `5.78:1` | AA+ |
| `--muted` on `--surface` | `6.38:1` | `5.45:1` | AA+ |
| `--accent-on` on `--accent` (CTA button) | `4.74:1` | `6.16:1` | AA+ |
| `--accent-ink` on `--bg` (small text links) | `5.66:1` | `6.59:1` | AA+ |
| `--accent-ink` on `--accent-soft` (badges) | `5.57:1` | `6.59:1` | AA+ |
| `--ok` on `--bg` | `5.71:1` | `8.10:1` | AA+ |
| `--warn` on `--bg` | `5.16:1` | `9.02:1` | AA+ |
| `--danger` on `--bg` | `5.99:1` | `6.34:1` | AA+ |

---

## 5. 8pt Spatial Grid & Modular Typography Scale

### 8pt Spatial System
All padding, gaps, heights, and vertical rhythm derive from a **4px micro / 8px base grid**:
- **Micro (`4px` / `gap-1`):** Icon-to-label inside compact badges, inline kbd spacing.
- **Tight (`8px` / `gap-2`):** Button groups, form input + submit button, nav item icon-to-label.
- **Base (`16px` / `p-4`, `gap-4`):** Card/panel internal padding, list row gaps, compact section spacing.
- **Roomy (`24px` / `p-6`, `gap-6`):** Drawer/dialog padding, split-column gutters, header bottom padding.
- **Editorial (`32px`–`48px` / `py-8`, `space-y-10`):** Major section separation on Desk, Radar, Library, and Media Lab.
- **Control Heights:** Small (`28px` / `h-7`), Default (`34px` / `h-8.5` or `36px` / `h-9`), Input (`36px` / `h-9`), Top Bar (`48px` / `h-12`), Sidebar Rail (`232px` / `w-[232px]`).

### Adaptive Container Modes (Fixes the `max-w-5xl` Cramp)
Instead of locking every room into `1024px`, `Shell.svelte` exposes a layout mode per route (capped cleanly at `1920px` so gutters grow on ultrawide monitors):
1. **Editorial Mode (`max-w-[1080px]`, `px-8 py-10`):** Used by **Desk** and **Knowledge Library**. Generous margins, calm reading rhythm, prose capped at `62ch`.
2. **Index Mode (`max-w-[1200px]`, `px-8 py-8`):** Used by **Project Radar** and **Media Lab**. Room for multi-column metadata rows and 4-beat timeline without squeezing.
3. **Workbench Mode (`max-w-[1680px]`, `px-6 py-5`, full viewport height `h-[calc(100vh-3rem)]`):** Used by **Content Studio** and **Visual Lab**. Gives `paneforge` split panes true breathing room so the editor and live preview sit comfortably side by side.

### Modular Typography Scale

| Role | Face | Size | Line-Height | Tracking | Weight | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Display (Desk Hero)** | `Newsreader` | `36px` (`2.25rem`) | `1.12` | `-0.02em` | `400` | Desk opening statement only |
| **Page Title (`h1`)** | `Newsreader` | `28px` (`1.75rem`) | `1.18` | `-0.015em` | `400` | Room titles (Radar, Studio, Library, Visual, Media) |
| **Item Title (`h2`)** | `Newsreader` | `20px` (`1.25rem`) | `1.28` | `-0.01em` | `400` | Repo titles, Kiroku titles, Decision titles, Drawer titles |
| **Section Head (`h2`/`h3`)** | `Geist Sans` | `14px` (`0.875rem`) | `1.4` | `-0.006em` | `500` | Section headings ("Today's focus", "Vault drafts") |
| **Body** | `Geist Sans` | `14px` (`0.875rem`) | `1.6` | `0` | `400` | Descriptions, focus items, preview copy, drawer body |
| **UI Control / Nav** | `Geist Sans` | `13px` (`0.8125rem`) | `1.35` | `0` | `400` / `500` | Sidebar links, buttons, inputs, tabs, command items |
| **Caption / Meta** | `Geist Sans` | `12px` (`0.75rem`) | `1.4` | `0` | `400` | Helper text, empty notes, secondary metadata |
| **Code / Telemetry** | `IBM Plex Mono` | `12px` (`0.75rem`) | `1.55` | `0` | `400` / `500` | Paths, git tags, char counts, `<kbd>`, CodeMirror (`13px`) |

**Typography Craft Rules:**
- Enable `font-variant-numeric: tabular-nums` on all numeric counters (`NumberFlow`, char counts, beat timestamps, approval counts) so numbers never jitter.
- Set `font-optical-sizing: auto` on `Newsreader` so display sizes render with crisp hairlines.
- Never use `uppercase` or wide letter-spacing on labels. Sentence case everywhere.

---

## 6. Component Architecture & 8-State Micro-Interactions

### Primitives to Adopt & Style (`bits-ui` v2 + `paneforge` + `shadcn-svelte` patterns)
Install `paneforge` (`bun add paneforge`) in `web/package.json` for resizable split workbenches. Build/refactor clean, reusable primitives under `web/src/components/ui/`:

1. **`Button.svelte`** — 5 calibrated variants, 2 heights (`sm`: `h-7 px-2.5 text-xs`, `md`: `h-8.5 px-3.5 text-[13px]`):
   - `default`: `bg-surface border border-rule text-ink` + `--shadow-control`. Hover: `bg-raised border-rule-strong`.
   - `primary`: `bg-ink text-canvas border border-ink`. Hover: `opacity-92`.
   - `accent`: `bg-accent text-[var(--accent-on)] border border-accent`. Hover: `bg-[var(--accent-hover)]`. Reserved for **one** primary action per view.
   - `ghost`: `bg-transparent border border-transparent text-muted`. Hover: `bg-raised text-ink`.
   - `danger`: `bg-danger-soft border border-danger/30 text-danger`. Hover: `bg-danger text-[var(--accent-on)]`.
2. **`Input.svelte` & `Textarea.svelte`** — Recessed well (`bg-sunken` on canvas, or `bg-canvas` inside a `bg-surface` panel), `1px solid var(--rule)`, `rounded-[var(--radius-control)]`, placeholder in `text-muted/75`. Focus uses `focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/25` (zero `focus:outline-none` dead ends).
3. **`Badge.svelte`** — Flat, non-nested semantic pills (`rounded-[4px]`, `px-1.5 py-0.5`, `font-code text-[11px]`): `default`, `muted`, `accent`, `ok`, `warn`, `danger`. Never put a bordered badge inside a bordered chip (no box-in-box).
4. **`Tabs` (`bits-ui`)** — Segmented control resting in a `bg-sunken` track (`p-0.5 rounded-[var(--radius-control)] border border-rule`); active `Tabs.Trigger` lifts to `bg-surface text-ink` with `--shadow-control`.
5. **`Dialog` / `Sheet` (`bits-ui`)** — Backdrop `bg-[var(--scrim)] backdrop-blur-[4px]`. Surface `bg-overlay border border-rule-strong shadow-[var(--shadow-overlay)]`. Enter/exit via `transform` + `opacity` only (`150ms cubic-bezier(0.16, 1, 0.3, 1)`).
6. **`PaneGroup` / `Pane` / `PaneResizer` (`paneforge`)** — Used in **Content Studio** and **Visual Lab**. The `PaneResizer` is a `1px` `bg-rule` hairline with an `8px` hit target; on hover/drag it highlights to `bg-accent` with a subtle `2px × 24px` centered grip pill.
7. **`CommandPalette` (`bits-ui` Command)** — Centered floating overlay (`top-[14%]`, `w-[min(92vw,560px)]`), `bg-overlay`, `shadow-[var(--shadow-overlay)]`, clean search header with leading magnifier, grouped items with `data-selected` highlight (`bg-raised text-ink`), right-aligned `<kbd>` hints, and a 32px footer bar showing `↑↓ navigate · ↵ select · esc close` (spaced with `gap-4`, no middle dots!).
8. **`Kbd.svelte`** — Tiny recessed keycap (`bg-sunken border border-rule border-b-rule-strong rounded-[4px] px-1.5 py-0.5 font-code text-[10px] text-muted`).
9. **Lists & Panels (Zero Card-in-Card Rule):**
   - Primary lists (Desk focus, Radar repos, Library hits, Decisions, Jobs) live directly on `--bg` separated by `1px` `--rule` hairlines with subtle full-row hover tint (`hover:bg-surface/65`). Do **not** wrap every list item in a bordered card, and never nest a bordered card inside another bordered card.

### 8-State Interactive Micro-Interaction Specification
Every interactive control must explicitly handle all 8 states using `transform`, `opacity`, `background-color`, `border-color`, and `color` only (`120ms ease-out`):

| State | Visual & Physical Treatment |
| :--- | :--- |
| **1. Default** | Crisp resting contrast, `--shadow-control` on raised buttons, recessed `--surface-sunken` on inputs. |
| **2. Hover** | Immediate (`100ms`) luminance shift (`bg-raised`, `border-rule-strong`, `text-ink`). No layout shift. |
| **3. Focus-Visible** | Instant (`0ms` outline transition) `2px solid var(--accent)` with `2px` offset (or `ring-2 ring-accent/30` + `border-accent` on inputs). |
| **4. Active (Pressed)** | Tactile mechanical depression: `active:scale-[0.985]` or `active:translate-y-[0.5px]` on buttons and clickable list rows. |
| **5. Selected / Current** | Active nav link gets `bg-raised text-ink font-medium` + a `2px` left terracotta indicator bar (`bg-accent`). Active tabs lift to `bg-surface` with `--shadow-control`. |
| **6. Disabled** | `opacity-45 pointer-events-none cursor-not-allowed`, no hover elevation. |
| **7. Loading / Busy** | Button retains width, swaps leading icon for a `14px` spinning `Loader2` (`animate-spin`), sets `aria-busy="true"`, dims text to `85%`. |
| **8. Error / Warning** | Input border shifts to `border-danger` with `bg-danger-soft/30`; inline helper copy in `text-danger text-xs` directly beneath the field. |

---

## 7. Page-by-Page Redesign Blueprint

### 0. Shell (`Shell.svelte`)
- **Structure:** Fixed `232px` left rail (`bg-surface border-r border-rule`) + fluid right column (`bg-canvas`).
- **Sidebar Top:** Quiet `Newsreader` wordmark `Taku` paired with `卓` on the baseline (no version badge clutter at the top—move `v0.7.5-beta` subtly into the bottom utility footer or tooltip).
- **Command Trigger:** Full-width recessed button (`bg-sunken border border-rule`) with leading `Search` icon, "Search or jump..." in `text-muted`, and right-aligned `<Kbd>⌘K</Kbd>`.
- **Navigation Rail:** 6 rooms (`Desk`, `Radar`, `Studio`, `Library`, `Visual`, `Media`) with `16px` `lucide-svelte` icons (`strokeWidth={1.65}`), `h-8.5` row height, and a crisp `2px` left `bg-accent` indicator bar on the active room.
- **Sidebar Footer:** `Approvals` button with live `NumberFlow` count pill (switches to `accent` badge automatically when `pendingCount > 0`), and a compact segmented Alabaster / Obsidian theme switcher (`Sun` / `Moon` toggle) so both modes feel intentional and one click away.
- **Top Bar (`48px`):** Minimal architectural breadcrumb/status bar: left side shows `~/StudioVault` path + quiet `Open in Obsidian` action (leading `ExternalLink` icon, no glued arrow); right side shows truthful engine status (`Blood engine · 127.0.0.1:4177` separated by `gap-3`, or `Offline preview` badge in `warn` soft tint — zero decorative status dots).

### 1. Desk (`DeskPage.svelte`) — *Editorial Mode (`max-w-[1080px]`)*
- **Signature Moment:** A calm, unhurried opening masthead with today's date aligned to the baseline of the `Newsreader` `36px` headline—no redundant "Desk" eyebrow above it—and an asymmetric **7 / 5 column grid** (`lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] gap-12`).
- **Action Bar:** Two quiet buttons aligned right of the masthead: `Load Demo` (`default` variant) and `Approvals` (`accent` variant when `pendingCount > 0`, `default` otherwise).
- **Left Column (7fr — Today's Focus):**
  - Clean `Geist Sans` `14px` medium section title + right-aligned `Open backlog` text link.
  - Things 3–inspired tactile checklist: custom-styled square checkboxes (`16px`, `rounded-[4px]`, crisp terracotta fill + white checkmark on checked), generous `py-3.5` rows separated by `--rule`, subtle hover row highlight, and strikethrough fade on completion.
  - Inline quick-capture input directly beneath the list (`bg-surface`, subtle `+` icon, `Enter` to commit, no bulky separate box).
- **Right Column (5fr — Unwind & Reminders):**
  - **Kiroku Shelf:** Hairline-divided editorial list with `Newsreader` `18px` titles, subtle right-aligned media type badge and tabular progress (`Ep 4/12`).
  - **Apple Reminders:** Compact hairline list below Kiroku when items exist, keeping total screen density calm (Hallmark ~80-word discipline).

### 2. Project Radar (`RadarPage.svelte`) — *Index Mode (`max-w-[1200px]`)*
- **Signature Moment:** Swiss tabular repository index—high-signal, scannable in 2 seconds without card clutter.
- **Header:** `Newsreader` `28px` title ("Project Radar") with inline `NumberFlow` repo count in `font-code text-muted`, paired with a single primary `Scan Repositories` button (`accent` or `primary` variant).
- **Toolbar:** Compact inline filter/search input (`Filter by name or stack...`) + quiet status note on the right.
- **Repository Index:** Clean full-width hairline rows (`grid-cols-[minmax(0,1fr)_auto]` on desktop, `py-4`, hover tint `hover:bg-surface/70`):
  - Left: `Newsreader` `20px` repo name + inline stack badges (`muted`, max 4) + one-line summary in `text-ink-2` + monospace git pulse (`latest_tag` in `text-accent-ink` + `latest_commit` in `text-muted`, spaced by `gap-3`).
  - Right: Two compact `sm` actions — `Obsidian` (`ghost`) and `Draft Post` (`default` with leading `PenLine` icon, no glued arrow).

### 3. Content Studio (`StudioPage.svelte`) — *Workbench Mode (`max-w-[1680px]`, Full-Height Split)*
- **Signature Moment:** A distraction-free 3-pane `paneforge` authoring studio where writing and platform-accurate previewing feel effortless.
- **Compact Studio Toolbar (`h-12`, single row):** Left: `Newsreader` `22px` title + active draft filename in `font-code text-muted`. Right: `Obsidian` (`ghost`), `Reload` (`ghost`), `Save` (`default`), `Copy Bundle` (`default`), and `Queue Publish` (`accent` — the single accent CTA).
- **3-Pane `PaneGroup` (`direction="horizontal"`, `h-[calc(100vh-8.5rem)]`):**
  1. **Pane 1 — Vault Drafts (`defaultSize={18}`, `minSize={14}`, `maxSize={26}`):** `bg-surface` panel with `+ New` button, compact platform filter strip (`all`, `linkedin`, `x`, `reddit`, `blog`), and scrollable draft list with active left accent bar.
  2. **Pane 2 — Markdown & YAML Editor (`defaultSize={44}`, `minSize={30}`):** Clean `bg-surface` panel with a slim, border-bottom metadata strip (`Title`, `status`, `project` inputs seamlessly integrated with no boxy clutter) above a full-height CodeMirror 6 editor (`13px IBM Plex Mono`, `1.75` line-height, subtle active-line wash).
  3. **Pane 3 — Live Platform Preview (`defaultSize={38}`, `minSize={28}`):** `bg-sunken` preview stage (so the platform card naturally elevates above the stage without card-in-card borders!) with `bits-ui` segmented platform tabs (`LinkedIn`, `X`, `Reddit`, `Blog`) + live `NumberFlow` char counter in the header, and the crisp `bg-surface` preview card centered inside the stage. LinkedIn fold warnings render cleanly in `bg-warn-soft text-warn` below the card.

### 4. Knowledge Library (`LibraryPage.svelte`) — *Editorial Mode (`max-w-[1080px]`)*
- **Signature Moment:** Search-first calm archival index inspired by classic reference catalogs.
- **Header:** `Newsreader` `28px` title ("Knowledge Library") + one-line subtitle.
- **Hero Search Bar:** Prominent `44px` (`h-11`) search input (`bg-surface border border-rule-strong shadow-[var(--shadow-control)]`) with leading `Search` icon, clear `X` button when non-empty, and `primary` Search button.
- **Results List:** Hairline-divided editorial hits (`py-5`): `Newsreader` `20px` title, right-aligned `kind` badge + monospace relative path, and `62ch` snippet excerpt in `text-ink-2`.
- **Quiet Archive Colophon:** When idle, a restrained 3-column architectural footer strip (`border-t border-rule pt-6`) stating the three archive invariants—zero box clutter.

### 5. Visual Lab (`VisualPage.svelte`) — *Workbench Mode (`max-w-[1680px]`)*
- **Signature Moment:** Split `paneforge` diagram/card workbench with an architectural dot-grid canvas (`radial-gradient(var(--canvas-dot) 1px, transparent 1px)` at `16px × 16px`) that gives SVG/PNG previews physical drafting-table presence.
- **Header:** `Newsreader` `28px` title + right-aligned `Log Decision` button (`default`) and compact inline **Native Toolbelt Strip** (clean inline monospace labels with `ok` / `muted` semantic badges—no nested pill-inside-box cards).
- **Split `PaneGroup` (`direction="horizontal"`, `min-h-[420px]`):**
  - **Left Pane (`defaultSize={46}`):** Segmented tool switcher (`d2`, `typst`, `freeze`, `takumi`), compact `project` + `asset name` inputs, recessed monospace source editor (`bg-sunken`), and `accent` `Render / Save Source` CTA.
  - **Right Pane (`defaultSize={54}`):** Architectural dot-grid preview stage (`bg-sunken`) with top monospace caption bar (`Live visual canvas` + output path) and centered rendered SVG/PNG preview.
- **Asset Filmstrip:** Horizontal scroll strip of rendered thumbnails (`h-20`, `bg-surface border border-rule rounded-[var(--radius-panel)]`) with active `border-accent` selection state.
- **Design Decisions Log:** Clean hairline-divided editorial ledger below the workbench + slide-over `bits-ui` Dialog drawer (`bg-overlay`) for logging new ADR/design decisions.

### 6. Offline Media Lab (`MediaPage.svelte`) — *Index Mode (`max-w-[1200px]`)*
- **Signature Moment:** Precision-milled **4-Beat Storyboard Timeline** (`0:00–0:05 Hook`, `0:05–0:35 Core Flow`, `0:35–0:50 Proof`, `0:50–0:60 CTA`) with connected horizontal progress track and active beat highlight (`border-accent bg-surface shadow-[var(--shadow-panel)]`).
- **Storyboard Composer:** Compact 2-column form (`project` + `title` on row 1, `hook` on row 2, `demo steps` monospace textarea on row 3) with `accent` `Generate Storyboard + .tape` CTA.
- **Vault Media Contact Sheet:** Clean 3-column responsive grid (`grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4`) with uniform `16:10` recessed media frames (`bg-sunken`) for images/video/audio and quiet monospace filename + `kind` badge beneath.
- **Automation & Webhooks Ledger:** Inline trigger form (`hookName` + `Trigger Hook` button) above a tight hairline job log with semantic status badges (`ok`, `warn`, `danger`, `accent`).

### 7. Command Palette (`CommandPalette.svelte`) & Approvals Drawer (`ApprovalsDrawer.svelte`)
- **Command Palette:** Floating Raycast-grade modal (`bg-overlay`, `backdrop-blur-[4px]` scrim, `shadow-[var(--shadow-overlay)]`), `48px` search input with leading `Search` icon, grouped `Rooms` and `Actions` with `bg-raised` active row highlight and right-aligned `<Kbd>` shortcuts (`G D`, `G R`, `G S`, `⌘K`), plus a `32px` bottom legend bar (`bg-sunken border-t border-rule`).
- **Approvals Drawer:** Right-hand `440px` slide-over sheet (`bg-overlay border-l border-rule-strong shadow-[var(--shadow-overlay)]`). Each pending approval displays `#id`, action `accent` badge, target path/summary in a recessed `bg-sunken` code block, and unmistakable action hierarchy: `Approve` (`accent` or `primary`) + `Reject` (`danger` ghost/soft).

---

## 8. Implementation Checklist for `@ui-builder`

1. Install `paneforge` in `web/` (`bun add paneforge`).
2. Replace `web/src/styles/app.css` with the exact `@theme`, `:root`, `[data-theme="obsidian"]`, focus-visible, CodeMirror, and `prefers-reduced-motion` rules from Section 4.
3. Refactor/add `web/src/components/ui/`: `Button.svelte`, `Badge.svelte`, `Input.svelte`, `Kbd.svelte`, `CommandPalette.svelte`, `ApprovalsDrawer.svelte`. Eliminate all inline `style="background: var(--...)"` across pages in favor of Tailwind v4 `@theme` classes (`bg-canvas`, `bg-surface`, `bg-sunken`, `bg-raised`, `text-ink`, `text-muted`, `border-rule`).
4. Upgrade `Shell.svelte` to support adaptive container modes (`editorial`, `index`, `workbench`) and refined sidebar/topbar chrome.
5. Redesign all 6 pages (`DeskPage`, `RadarPage`, `StudioPage`, `LibraryPage`, `VisualPage`, `MediaPage`) per Section 7, integrating `paneforge` into Studio and Visual Lab.
6. Verify zero `focus:outline-none` without `:focus-visible`, zero glued arrows, zero eyebrows, zero nested cards, and clean `bun run typecheck` + `bun run build`.

---

## 9. Impeccable & Taste Refinements

High-signal additions cherry-picked from **Impeccable** (`impeccable.style` / `pbakaus/impeccable`) and **Taste Skill** (`Leonxlnx/taste-skill`) that sharpen our 60-30-10 + Hallmark Floor system without altering its foundation:

1. **Zero Pure `#000000` or `#ffffff` (Warm-Tinted Neutrals):** Every neutral surface—including Alabaster's floating `--surface-overlay` (`#fffefb`) and Obsidian's `--surface-sunken` (`#0b0a09`)—carries a faint warm stone undertone (~0.005–0.01 OKLCH chroma toward terracotta/sand) so surfaces cohere organically instead of reading as sterile default grays.
2. **Typeset Wrapping (`text-wrap: balance` & `text-wrap: pretty`):** Apply `text-wrap: balance` on `h1, h2, h3` to eliminate single-word display orphans, and `text-wrap: pretty` on body paragraphs (`p`) in Desk, Radar, Library, and Approvals for print-grade rag.
3. **Calibrated Taste Dials per Room Mode:** Prevent uniform template drift by holding each layout mode to explicit Variance / Motion / Density targets:
   - **Editorial (Desk, Library):** Variance `6/10` (asymmetric 7/5 rhythm) · Motion `3/10` (calm) · Density `4/10` (breathable).
   - **Index (Radar, Media):** Variance `4/10` (crisp tabular axes) · Motion `3/10` (snappy row feedback) · Density `7/10` (fast scan).
   - **Workbench (Studio, Visual):** Variance `5/10` (user-resizable `paneforge` split) · Motion `2/10` (zero distraction while editing) · Density `8/10` (cockpit utility).
4. **Weighted Deceleration Curves (Zero Bounce/Elastic Easing):** Standardize motion tokens in `:root` to `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` (`150ms` for drawers, command palette, and tab indicators) and `--ease-snappy: cubic-bezier(0.2, 0, 0, 1)` (`110ms` for hover/press feedback). Never use elastic or bouncy spring curves.
5. **Optical Alignment & Gestalt Proximity:** Pull `36px` `Newsreader` display heads `-0.02em` left so serif stems sit flush on the vertical grid axis; enforce strict proximity ratios (internal item gap `4px–8px` < row separation `16px` < section separation `32px–48px`).
6. **Intentional Empty & Offline States:** Every empty or backend-offline state renders inside a calm hairline slot with one factual sentence and—where actionable—one quiet next step (`Load Demo`, `Scan Repositories`, `New draft`), never an unstyled orphan `<p>`.
7. **Squint Test & Zero-Slop Copy:** Every room must pass the **Squint Test** (one unmistakable primary CTA and one visual anchor when blurred). Ban AI-slop copy ("seamless", "unleash", "elevate", "supercharge", "streamline") in all UI headings, descriptions, and toasts.

---

## 10. Blood-Inspired Visual Overhaul & 6-Theme Architecture

### 10.1 Concrete Visual Lessons from `blood-lang.org`
Studying `blood-lang.org` (`anomalyco/blood`) reveals why its interface feels razor-sharp and unmistakable rather than flat or muted:
1. **Obsidian Depth with Razor Structural Borders:** Near-black void canvas (`#09090b`) paired with crisp graphite surfaces (`#131316`) and unmistakable `1px` structural hairlines (`#26262c` / `#3a3a44`)—every panel edge is clearly defined.
2. **High-Voltage Single Accent + Wine Depth:** Decisive Blood Crimson (`#dc1f3a`) for primary CTAs, active indicators, and focus rings, paired with deep wine/berry (`#2a1018`) for soft badge containers and luminous rose-crimson (`#fb657c`) for high-contrast small text links on dark surfaces.
3. **Commanding Typographic Contrast:** Heavy, tight-tracked display headlines paired with crisp, un-muted body ink (`#f4f4f6`) and prominent monospace terminal/telemetry blocks—never timid low-contrast gray-on-beige.
4. **Industrial Terminal Utility:** Code snippets, status strips, and tool-call indicators read like precision instruments with clear borders, tabular figures, and instant hover/press feedback.

### 10.2 The 6-Theme Token Specification (`web/src/styles/app.css`)
Make **`blood`** the flagship default (`:root` / `[data-theme="blood"]`), and support 5 additional distinct, high-contrast themes via `[data-theme="<id>"]` persisted in `localStorage` (`taku-theme`). Every theme uses warm- or cool-tinted neutrals (zero pure `#000000` or `#ffffff`) and passes WCAG 2.1 AA+ contrast (`>= 4.5:1` for text & CTA labels, `>= 5.8:1` for muted text on surfaces).

```css
/* ============================================================================
 * 1. BLOOD (Flagship Default Dark — blood-lang.org inspired)
 * Deep obsidian, razor hairlines, crisp editorial ink, decisive crimson signal
 * ========================================================================== */
:root,
[data-theme="blood"] {
  --bg: #09090b;
  --surface-sunken: #050507;
  --surface: #131316;
  --surface-raised: #1b1b20;
  --surface-overlay: #212127;
  --rule: #26262c;
  --rule-strong: #3a3a44;
  --highlight-top: rgba(255, 255, 255, 0.07);

  --ink: #f4f4f6;
  --ink-2: #c4c4cc;
  --muted: #90909c;

  --accent: #dc1f3a;
  --accent-hover: #f02846;
  --accent-ink: #fb657c;
  --accent-soft: #2a1018;
  --accent-on: #fffafb;

  --ok: #4ade80;
  --ok-soft: #10261a;
  --warn: #f5b942;
  --warn-soft: #2b200e;
  --danger: #f87171;
  --danger-soft: #2f1416;

  --scrim: rgba(4, 4, 6, 0.72);
  --shadow-control: 0 1px 2px rgba(0, 0, 0, 0.45), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(0, 0, 0, 0.5), 0 8px 24px rgba(0, 0, 0, 0.35), inset 0 1px 0 var(--highlight-top);
  --shadow-overlay: 0 24px 56px -8px rgba(0, 0, 0, 0.78), 0 4px 12px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.09);
  --canvas-dot: rgba(244, 244, 246, 0.12);
  color-scheme: dark;
}

/* ============================================================================
 * 2. MIDNIGHT (Linear-Grade Cool Graphite Dark + Electric Cobalt)
 * ========================================================================== */
[data-theme="midnight"] {
  --bg: #0a0c10;
  --surface-sunken: #06070a;
  --surface: #11151d;
  --surface-raised: #181e2a;
  --surface-overlay: #1f2736;
  --rule: #242c3c;
  --rule-strong: #374359;
  --highlight-top: rgba(226, 236, 255, 0.07);

  --ink: #f0f4fa;
  --ink-2: #bcc6d8;
  --muted: #8896ae;

  --accent: #3b82f6;
  --accent-hover: #60a5fa;
  --accent-ink: #76adff;
  --accent-soft: #11213d;
  --accent-on: #060b14;

  --ok: #34d399;
  --ok-soft: #0f2620;
  --warn: #fbbf24;
  --warn-soft: #2a200e;
  --danger: #f87171;
  --danger-soft: #2c1418;

  --scrim: rgba(4, 6, 12, 0.72);
  --shadow-control: 0 1px 2px rgba(0, 0, 0, 0.45), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(0, 0, 0, 0.48), 0 8px 24px rgba(0, 0, 0, 0.32), inset 0 1px 0 var(--highlight-top);
  --shadow-overlay: 0 24px 56px -8px rgba(0, 0, 0, 0.76), 0 4px 12px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(226, 236, 255, 0.1);
  --canvas-dot: rgba(240, 244, 250, 0.12);
  color-scheme: dark;
}

/* ============================================================================
 * 3. SWISS (Sharp Editorial Stark White + Deep Ink Black + Vermilion)
 * ========================================================================== */
[data-theme="swiss"] {
  --bg: #fafaf8;
  --surface-sunken: #f0efec;
  --surface: #fffefb;
  --surface-raised: #e9e7e2;
  --surface-overlay: #fffefb;
  --rule: #dad7d0;
  --rule-strong: #b8b3a8;
  --highlight-top: rgba(255, 255, 255, 0.92);

  --ink: #0d0d0e;
  --ink-2: #38383d;
  --muted: #5c5c63;

  --accent: #d92d20;
  --accent-hover: #b42318;
  --accent-ink: #b92217;
  --accent-soft: #fdeceb;
  --accent-on: #fffefb;

  --ok: #1f6f43;
  --ok-soft: #e5f3eb;
  --warn: #94560a;
  --warn-soft: #fbf0db;
  --danger: #b42318;
  --danger-soft: #fdeceb;

  --scrim: rgba(13, 13, 14, 0.36);
  --shadow-control: 0 1px 2px rgba(13, 13, 14, 0.06), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(13, 13, 14, 0.05), 0 6px 16px rgba(13, 13, 14, 0.04);
  --shadow-overlay: 0 16px 40px -6px rgba(13, 13, 14, 0.18), 0 2px 6px rgba(13, 13, 14, 0.08);
  --canvas-dot: rgba(13, 13, 14, 0.13);
  color-scheme: light;
}

/* ============================================================================
 * 4. INDUSTRIAL (Teenage Engineering Tactile Warm Technical Grey + Signal Orange)
 * ========================================================================== */
[data-theme="industrial"] {
  --bg: #e6e4de;
  --surface-sunken: #dad7cf;
  --surface: #f2f0eb;
  --surface-raised: #dcd9d1;
  --surface-overlay: #f7f6f2;
  --rule: #c7c3b8;
  --rule-strong: #a6a194;
  --highlight-top: rgba(255, 255, 255, 0.78);

  --ink: #141413;
  --ink-2: #3a3936;
  --muted: #57554f;

  --accent: #cc400a;
  --accent-hover: #b33607;
  --accent-ink: #a83508;
  --accent-soft: #f8e2d8;
  --accent-on: #fffdfb;

  --ok: #256441;
  --ok-soft: #dfece4;
  --warn: #8c540b;
  --warn-soft: #f2e6cf;
  --danger: #a82c25;
  --danger-soft: #f5dfde;

  --scrim: rgba(20, 20, 19, 0.42);
  --shadow-control: 0 1px 0 rgba(20, 20, 19, 0.08), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(20, 20, 19, 0.07), 0 4px 12px rgba(20, 20, 19, 0.05);
  --shadow-overlay: 0 16px 40px -6px rgba(20, 20, 19, 0.22), 0 2px 6px rgba(20, 20, 19, 0.1);
  --canvas-dot: rgba(20, 20, 19, 0.16);
  color-scheme: light;
}

/* ============================================================================
 * 5. FOREST (Deep Moss Dark + Warm Parchment Ink + Emerald/Sage)
 * ========================================================================== */
[data-theme="forest"] {
  --bg: #0b110e;
  --surface-sunken: #070b09;
  --surface: #121c17;
  --surface-raised: #19261f;
  --surface-overlay: #203027;
  --rule: #24362c;
  --rule-strong: #374f41;
  --highlight-top: rgba(239, 240, 230, 0.06);

  --ink: #eff0e6;
  --ink-2: #c4c7ba;
  --muted: #8f998a;

  --accent: #2ea86f;
  --accent-hover: #3bc082;
  --accent-ink: #57d195;
  --accent-soft: #102b1e;
  --accent-on: #07120c;

  --ok: #57d195;
  --ok-soft: #102b1e;
  --warn: #e5b555;
  --warn-soft: #2b2210;
  --danger: #eb7873;
  --danger-soft: #2d1717;

  --scrim: rgba(4, 8, 6, 0.72);
  --shadow-control: 0 1px 2px rgba(0, 0, 0, 0.44), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(0, 0, 0, 0.46), 0 8px 24px rgba(0, 0, 0, 0.3), inset 0 1px 0 var(--highlight-top);
  --shadow-overlay: 0 24px 56px -8px rgba(0, 0, 0, 0.74), 0 4px 12px rgba(0, 0, 0, 0.46), inset 0 1px 0 rgba(239, 240, 230, 0.09);
  --canvas-dot: rgba(239, 240, 230, 0.12);
  color-scheme: dark;
}

/* ============================================================================
 * 6. MOCHA (Velvet Catppuccin Mocha Dark + Warm Peach/Lavender)
 * ========================================================================== */
[data-theme="mocha"] {
  --bg: #181825;
  --surface-sunken: #11111b;
  --surface: #1e1e2e;
  --surface-raised: #28283d;
  --surface-overlay: #313244;
  --rule: #313244;
  --rule-strong: #45475a;
  --highlight-top: rgba(205, 214, 244, 0.07);

  --ink: #cdd6f4;
  --ink-2: #bac2de;
  --muted: #9399b2;

  --accent: #fab387;
  --accent-hover: #f9c4a2;
  --accent-ink: #fab387;
  --accent-soft: #312324;
  --accent-on: #11111b;

  --ok: #a6e3a1;
  --ok-soft: #1d2e26;
  --warn: #f9e2af;
  --warn-soft: #302a1f;
  --danger: #f38ba8;
  --danger-soft: #331e28;

  --scrim: rgba(11, 11, 18, 0.7);
  --shadow-control: 0 1px 2px rgba(0, 0, 0, 0.36), inset 0 1px 0 var(--highlight-top);
  --shadow-panel: 0 1px 2px rgba(0, 0, 0, 0.4), 0 8px 24px rgba(0, 0, 0, 0.28), inset 0 1px 0 var(--highlight-top);
  --shadow-overlay: 0 24px 56px -8px rgba(0, 0, 0, 0.68), 0 4px 12px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(205, 214, 244, 0.1);
  --canvas-dot: rgba(205, 214, 244, 0.12);
  color-scheme: dark;
}
```

### 10.3 Upgraded Typography, Iconography & Tactile Surface Craft
To eliminate any remaining flatness across all 6 themes:
1. **Stronger Display & Hierarchy Contrast:** Push `Newsreader Variable` display heads (`36px`, `-0.025em` tracking, `line-height: 1.08`) and room titles (`28px`, `-0.02em`) to **`font-weight: 500`** (up from timid `400`), paired with `Geist Variable` `500`/`600` for section heads and `IBM Plex Mono` `500` for live telemetry, tool-call pills, and version tags.
2. **Crisper Iconography (`lucide-svelte`):** Use `strokeWidth={1.85}` (`2.0` on active nav & primary CTAs) at `15px–16px`. Give hero actions, live AI tool-call badges, and plugin tiles dedicated `28px × 28px` icon wells (`rounded-[6px] bg-raised border border-rule`) so icons feel anchored rather than floating loosely.
3. **Machined Buttons & Surfaces:**
   - Primary `accent` CTAs carry a subtle top specular highlight (`inset 0 1px 0 rgba(255,255,255,0.2)`) and crisp `active:scale-[0.98]` press feedback (`110ms var(--ease-snappy)`).
   - Default secondary buttons use `bg-raised/70 border-rule-strong hover:bg-raised` so they stand out cleanly from `bg-surface` panels.
   - Kanban columns, Project Workspace tabs, and Visual/Media cards sit on `bg-surface` with `border-rule` + `shadow-[var(--shadow-panel)]` and sharpen to `border-rule-strong` on hover—strictly zero card-in-card nesting.
4. **1-Click 6-Theme Swatch Switcher:** Place a compact 6-swatch theme strip (showing each theme's `bg` + `accent` split dot/chip with accessible `aria-label` and `aria-pressed`) in the sidebar footer, plus full labeled preview cards in `/settings`. Default to `blood` on first launch; map legacy `obsidian` → `blood` and `alabaster` → `swiss` seamlessly on load.


