<script lang="ts">
  import { Dialog } from "bits-ui";
  import {
    Check,
    Copy,
    Download,
    FileCode2,
    Film,
    Image,
    Loader2,
    Music,
    Pencil,
    Trash2,
    X,
  } from "lucide-svelte";
  import { toast } from "svelte-sonner";
  import Button from "./Button.svelte";

  interface Props {
    open?: boolean;
    title: string;
    content?: string;
    loading?: boolean;
    mediaUrl?: string;
    mediaKind?: "image" | "video" | "audio" | "text";
    filename?: string;
    onRename?: (newFilename: string) => Promise<boolean> | boolean;
    onDelete?: () => Promise<void> | void;
  }

  let {
    open = $bindable(false),
    title,
    content = "",
    loading = false,
    mediaUrl = "",
    mediaKind = "text",
    filename = "",
    onRename,
    onDelete,
  }: Props = $props();

  let copied = $state(false);
  let renaming = $state(false);
  let renameDraft = $state("");
  let savingRename = $state(false);
  let confirmDelete = $state(false);
  let deleting = $state(false);

  $effect(() => {
    if (!open) {
      renaming = false;
      confirmDelete = false;
      renameDraft = "";
    }
  });

  async function copyContent() {
    const textToCopy = mediaKind === "text" && content ? content : title;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      copied = true;
      toast.success(mediaKind === "text" && content ? `Copied ${title}` : `Copied path ${title}`);
      setTimeout(() => {
        copied = false;
      }, 1500);
    } catch {
      toast.error("Clipboard unavailable");
    }
  }

  function downloadFile() {
    const dlName = filename || title.split("/").pop() || "file";
    if (mediaUrl) {
      const a = document.createElement("a");
      a.href = mediaUrl;
      a.download = dlName;
      a.click();
      return;
    }
    if (content) {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = dlName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  function startRename() {
    renameDraft = filename || title.split("/").pop() || "";
    renaming = true;
    confirmDelete = false;
  }

  async function submitRename(e: Event) {
    e.preventDefault();
    const next = renameDraft.trim();
    if (!next || !onRename) return;
    savingRename = true;
    const ok = await onRename(next);
    savingRename = false;
    if (ok) renaming = false;
  }

  async function handleDelete() {
    if (!onDelete) return;
    deleting = true;
    await onDelete();
    deleting = false;
    confirmDelete = false;
    open = false;
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Portal>
    <Dialog.Overlay class="taku-overlay-anim fixed inset-0 z-50 bg-[var(--scrim)] backdrop-blur-[4px]" />
    <Dialog.Content
      class="taku-dialog-anim fixed left-1/2 top-[7%] z-50 flex max-h-[86vh] w-[min(94vw,880px)] -translate-x-1/2 flex-col overflow-hidden rounded-[var(--radius-overlay)] border border-rule-strong bg-overlay text-ink shadow-[var(--shadow-overlay)]"
    >
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2.5">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          {#if mediaKind === "image"}
            <Image class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
          {:else if mediaKind === "video"}
            <Film class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
          {:else if mediaKind === "audio"}
            <Music class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
          {:else}
            <FileCode2 class="h-4 w-4 shrink-0 text-accent" strokeWidth={1.85} />
          {/if}

          {#if renaming}
            <form onsubmit={(e) => void submitRename(e)} class="flex min-w-0 flex-1 items-center gap-1.5">
              <input
                type="text"
                bind:value={renameDraft}
                aria-label="New filename"
                class="h-7 min-w-0 flex-1 rounded-[var(--radius-control)] border border-accent bg-sunken px-2 font-code text-xs text-ink focus:outline-none"
              />
              <Button type="submit" variant="accent" size="sm" loading={savingRename}>
                Save
              </Button>
              <Button type="button" variant="ghost" size="sm" onclick={() => (renaming = false)}>
                Cancel
              </Button>
            </form>
          {:else}
            <Dialog.Title class="truncate font-code text-xs font-medium text-ink">
              {title}
            </Dialog.Title>
          {/if}
        </div>

        <div class="flex shrink-0 items-center gap-1">
          {#if mediaUrl || content}
            <Button variant="ghost" size="sm" disabled={loading} onclick={downloadFile} title="Download file">
              <Download class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span class="hidden sm:inline">Download</span>
            </Button>
          {/if}

          <Button
            variant="ghost"
            size="sm"
            disabled={loading || (mediaKind === "text" && !content && !title)}
            onclick={() => void copyContent()}
            title={mediaKind === "text" && content ? "Copy file text" : "Copy path"}
          >
            {#if copied}
              <Check class="h-3.5 w-3.5 text-ok" strokeWidth={1.85} />
              <span class="hidden sm:inline">Copied</span>
            {:else}
              <Copy class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span class="hidden sm:inline">Copy</span>
            {/if}
          </Button>

          {#if onRename && !renaming}
            <Button variant="ghost" size="sm" disabled={loading} onclick={startRename} title="Rename file">
              <Pencil class="h-3.5 w-3.5" strokeWidth={1.85} />
              <span class="hidden sm:inline">Rename</span>
            </Button>
          {/if}

          {#if onDelete}
            {#if confirmDelete}
              <Button variant="danger" size="sm" loading={deleting} onclick={() => void handleDelete()}>
                Confirm
              </Button>
              <Button variant="ghost" size="sm" onclick={() => (confirmDelete = false)}>
                Cancel
              </Button>
            {:else}
              <Button
                variant="ghost"
                size="sm"
                disabled={loading}
                onclick={() => {
                  confirmDelete = true;
                  renaming = false;
                }}
                title="Delete file"
                class="text-muted hover:text-danger"
              >
                <Trash2 class="h-3.5 w-3.5" strokeWidth={1.85} />
              </Button>
            {/if}
          {/if}

          <Dialog.Close
            class="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-raised hover:text-ink"
            aria-label="Close file viewer"
          >
            <X class="h-4 w-4" strokeWidth={1.85} />
          </Dialog.Close>
        </div>
      </div>

      <div class="flex flex-1 items-center justify-center overflow-auto bg-sunken p-4">
        {#if loading}
          <div class="flex items-center gap-2 py-8 text-xs text-muted">
            <Loader2 class="h-4 w-4 animate-spin text-accent" />
            <span>Loading {title}...</span>
          </div>
        {:else if mediaKind === "image" && mediaUrl}
          <img
            src={mediaUrl}
            alt={title}
            class="max-h-[70vh] max-w-full rounded-[4px] object-contain"
          />
        {:else if mediaKind === "video" && mediaUrl}
          <video
            controls
            src={mediaUrl}
            class="max-h-[70vh] w-full max-w-full rounded-[4px] bg-black"
          >
            <track kind="captions" />
          </video>
        {:else if mediaKind === "audio" && mediaUrl}
          <div class="flex w-full max-w-lg flex-col items-center gap-3 py-8">
            <Music class="h-8 w-8 text-accent" strokeWidth={1.5} />
            <div class="font-code text-xs text-ink-2">{filename || title}</div>
            <audio controls src={mediaUrl} class="w-full">
              <track kind="captions" />
            </audio>
          </div>
        {:else if !content}
          <p class="py-6 font-code text-xs text-muted">Empty file.</p>
        {:else}
          <pre class="h-full w-full self-start font-code text-xs leading-relaxed text-ink-2 whitespace-pre-wrap break-words">{content}</pre>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
