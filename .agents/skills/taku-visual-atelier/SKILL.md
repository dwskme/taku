---
name: taku-visual-atelier
description: >-
  Generate on-brand editorial visuals, LinkedIn carousels, technical diagrams,
  and code cards using Swiss Editorial Atelier (UI) and brand-kit.json (exports).
---

# Taku Visual Atelier

Pick the lightest deterministic offline tool for every visual asset.

## Theme Split (do not mix)
- **Taku UI / Atelier:** Swiss Editorial — `Newsreader` + `Geist Sans` + `IBM Plex Mono`, Alabaster `#f7f5f0`, Charcoal `#1a1917`, Terracotta `#b85334` (Obsidian dark `#121110`).
- **`samirkc.dev` Exports:** Read `/Users/dwskme/Development/web/samirkc.dev/src/data/brand-kit.json` dynamically — Paper `#fbf7ee`, Ink `#1f2a44`, Rust `#8e402a`, Moss `#3f543c`. Never use neon/cyberpunk gradients or pure `#000000`/`#ffffff`.

## Tool Routing
1. **Social / OG / Preview Cards:** `Takumi` (Rust HTML/CSS → PNG/WebP/SVG, zero Chromium).
2. **LinkedIn Carousels & Editorial Slides:** `Typst` (`.typ` → multi-page PDF/PNG).
3. **Architecture & Flow Diagrams:** `D2` (`d2 --sketch` → crisp offline SVG).
4. **Code / Terminal Snippets:** `Charmbracelet Freeze` (SVG/PNG).
5. **Bespoke Editorial Illustrations:** Agent `image-generator` using `thumbnailStyle.promptTemplate` from `brand-kit.json`.

## Output Location
- Save generated assets in `~/StudioVault/media/<project-slug>/` and link them from the corresponding Markdown record's YAML frontmatter.
