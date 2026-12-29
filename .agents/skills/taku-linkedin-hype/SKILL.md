---
name: taku-linkedin-hype
description: >-
  Draft high-signal OSS launch and engineering posts for LinkedIn (text + Typst
  carousel), X threads, Reddit Show-offs, and samirkc.dev MDX case studies.
---

# Taku LinkedIn & OSS Content Studio

Write sharp, credible engineering posts that earn stars and real discussion without hype fluff.

## Before Drafting
1. Read `/Users/dwskme/Development/web/samirkc.dev/src/data/brand-kit.json` for `writingStyle.voice` and `factualInvariant`.
2. Pull only verified facts from the target project's `README.md`, recent commits/tags, or vault card in `~/StudioVault/projects/`.

## Post Structure (LinkedIn / X / Reddit)
1. **Hook (first 2 lines, under 210 chars on LinkedIn):** Name the concrete problem, surprising result, or design tradeoff. No "Excited to announce" or emoji walls.
2. **Proof:** What actually shipped (architecture choice, screenshot/demo, snippet, or measured fact).
3. **Honest tradeoff:** One real limit or thing you deliberately skipped.
4. **CTA:** One crisp link or question inviting technical feedback.

## Hard Rules
- **Zero fabricated metrics:** Never invent latency, user counts, speedup percentages, or star projections.
- **Anti-slop (`humanizer`):** Active voice, short paragraphs, zero buzzwords ("game-changing", "revolutionary", "unleash").
- **Platform fit:** LinkedIn fold <= 210 chars; X posts <= 280 chars per tweet; Reddit titles descriptive and humble.
- **Human Approval Gate:** Save drafts to `~/StudioVault/content/<platform>/` with `status: draft` or `ready`. Never publish or delete without explicit user approval in Taku's queue.
