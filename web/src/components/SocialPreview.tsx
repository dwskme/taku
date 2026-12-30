import { createSignal } from "solid-js";
import type { ContentPlatform } from "../lib/api";
import type { LinkedInLint } from "../lib/preview";

interface SocialPreviewProps {
  platform: ContentPlatform;
  title: string;
  body: string;
  liLint: LinkedInLint;
  xThread: string[];
}

export function SocialPreview(props: SocialPreviewProps) {
  const [expanded, setExpanded] = createSignal(false);

  const cleanBody = () => props.body.trim();

  return (
    <div
      class="flex flex-col gap-4 rounded-sm border hairline p-5"
      style={{ background: "var(--surface)" }}
    >
      <div
        class="flex items-center justify-between font-code text-xs"
        style={{ color: "var(--muted)" }}
      >
        <span class="uppercase">{props.platform} preview</span>
        <span>{props.liLint.chars} chars</span>
      </div>

      {props.platform === "linkedin" && (
        <div class="rounded-sm border hairline p-4 space-y-3.5" style={{ background: "var(--bg)" }}>
          <div class="flex items-start gap-3">
            <div
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-editorial text-sm font-medium"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              SK
            </div>
            <div class="min-w-0 leading-tight">
              <div class="text-sm font-semibold">Samir K C</div>
              <div class="truncate text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Software &amp; AI Systems Engineer · Building local-first AI &amp; backend systems
              </div>
              <div class="font-code text-[10px] mt-0.5" style={{ color: "var(--muted)" }}>
                Just now · Public
              </div>
            </div>
          </div>

          <div class="text-sm leading-relaxed whitespace-pre-wrap">
            {props.liLint.overFold && !expanded() ? (
              <>
                <span>{cleanBody().slice(0, props.liLint.foldIndex)}</span>
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  class="ml-1 font-code text-xs cursor-pointer"
                  style={{ color: "var(--accent)" }}
                >
                  …see more
                </button>
              </>
            ) : (
              <>
                <span>{cleanBody()}</span>
                {props.liLint.overFold && (
                  <button
                    type="button"
                    onClick={() => setExpanded(false)}
                    class="ml-2 font-code text-xs cursor-pointer"
                    style={{ color: "var(--muted)" }}
                  >
                    show less
                  </button>
                )}
              </>
            )}
          </div>

          <div
            class="flex items-center justify-between border-t hairline pt-2.5 font-code text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span>Like</span>
            <span>Comment</span>
            <span>Repost</span>
            <span>Send</span>
          </div>

          {props.liLint.warnings.length > 0 && (
            <ul
              class="border-t hairline pt-2 font-code text-[11px] space-y-0.5"
              style={{ color: "var(--accent)" }}
            >
              {props.liLint.warnings.map((w) => (
                <li>! {w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {props.platform === "x" && (
        <div class="space-y-0">
          {props.xThread.map((tweet, idx) => {
            const pct = Math.min(100, Math.round((tweet.length / 280) * 100));
            const isLast = () => idx === props.xThread.length - 1;
            return (
              <div class="flex gap-3">
                <div class="flex flex-col items-center">
                  <div
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-editorial text-xs font-medium"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    SK
                  </div>
                  {!isLast() && (
                    <div class="my-1 w-px flex-1" style={{ background: "var(--rule)" }} />
                  )}
                </div>
                <div class="flex-1 pb-4 min-w-0">
                  <div class="flex items-baseline gap-1.5 text-xs">
                    <span class="font-semibold">Samir K C</span>
                    <span class="font-code" style={{ color: "var(--muted)" }}>
                      @dwskme · {idx + 1}/{props.xThread.length}
                    </span>
                  </div>
                  <p class="mt-1 text-sm leading-relaxed whitespace-pre-wrap">{tweet}</p>
                  <div class="mt-2 flex items-center gap-2">
                    <div
                      class="h-1 flex-1 overflow-hidden rounded-full"
                      style={{ background: "var(--surface-raised)" }}
                    >
                      <div
                        class="h-full"
                        style={{
                          width: `${pct}%`,
                          background: tweet.length > 260 ? "var(--accent)" : "var(--muted)",
                        }}
                      />
                    </div>
                    <span class="font-code text-[10px]" style={{ color: "var(--muted)" }}>
                      {tweet.length}/280
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {props.platform === "reddit" && (
        <div class="rounded-sm border hairline p-4 space-y-2.5" style={{ background: "var(--bg)" }}>
          <div class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
            r/SideProject · u/dwskme · Just now
          </div>
          <div class="font-editorial text-xl leading-snug">
            {props.title || "Untitled Show-off"}
          </div>
          <p class="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
            {cleanBody()}
          </p>
          <div
            class="flex items-center gap-4 border-t hairline pt-2.5 font-code text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span>↑ Vote</span>
            <span>Comments</span>
            <span>Share</span>
          </div>
        </div>
      )}

      {props.platform === "blog" && (
        <article
          class="rounded-sm border hairline p-5 space-y-3"
          style={{ background: "var(--bg)" }}
        >
          <div class="font-code text-[11px]" style={{ color: "var(--muted)" }}>
            samirkc.dev · article preview
          </div>
          <h2 class="font-editorial text-2xl font-normal">{props.title || "Untitled Article"}</h2>
          <p class="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: "var(--muted)" }}>
            {cleanBody()}
          </p>
        </article>
      )}
    </div>
  );
}
