---
name: taku-demo-director
description: >-
  Direct and render 45-60s offline product showcase videos on Apple Silicon
  (18 GB) using Cap, Charmbracelet VHS, Kokoro-82M/chatterbox-mlx, Parakeet-MLX, and FFmpeg.
---

# Taku Demo Director (Offline Media Lab)

Turn an OSS feature into a tight, repeatable showcase video — zero cloud APIs, zero idle RAM.

## Pipeline (Apple M3 Pro / 18 GB)
1. **Storyboard (45–60s max):** 4–5 beats: Problem (5s) -> Core Flow (25s) -> Architecture/Proof (15s) -> CTA (5s). Write narration lines + visual cues in `~/StudioVault/media/<slug>/storyboard.md`.
2. **Capture:**
   - CLI / terminal flows -> **Charmbracelet VHS** (`demo.tape` → MP4/GIF/WebM).
   - GUI / web app flows -> **Cap** local Studio mode (or Playwright clip fallback).
3. **Voiceover (local MLX):**
   - Fast narration -> **Kokoro-82M** (`mlx-audio`).
   - Optional own-voice clone -> **chatterbox-mlx** (`Chatterbox-Nano` / `Turbo`).
4. **Captions & QC:** **Parakeet-MLX** (<500 ms English STT) to generate `.srt`/`.vtt` captions and verify narration matches script.
5. **Assemble:** **FFmpeg** stitches capture + voiceover + burned/sidecar captions + intro/outro card (`Takumi`/`Typst` PNG).

## Rules
- Never run heavy diffusion video models on 18 GB RAM for dev-tool demos.
- Keep `.tape`, storyboard, and script files under versioned project media folder so demos re-render when the app changes.
