<script lang="ts">
  import { markdown } from "@codemirror/lang-markdown";
  import { yaml } from "@codemirror/lang-yaml";
  import { EditorState } from "@codemirror/state";
  import { EditorView } from "@codemirror/view";
  import { untrack } from "svelte";

  interface Props {
    value: string;
    onchange: (next: string) => void;
    ariaLabel?: string;
  }

  let { value, onchange, ariaLabel = "Markdown draft editor" }: Props = $props();
  let hostEl: HTMLDivElement | undefined = $state();
  let view: EditorView | undefined;
  let ignoreExternal = false;

  $effect(() => {
    if (!hostEl) return;
    const state = EditorState.create({
      doc: untrack(() => value),
      extensions: [
        markdown(),
        yaml(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            ignoreExternal = true;
            onchange(update.state.doc.toString());
            ignoreExternal = false;
          }
        }),
      ],
    });
    const instance = new EditorView({ state, parent: hostEl });
    view = instance;
    return () => {
      instance.destroy();
      view = undefined;
    };
  });

  $effect(() => {
    const next = value;
    if (!view || ignoreExternal) return;
    const current = view.state.doc.toString();
    if (next !== current) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: next },
      });
    }
  });
</script>

<div
  bind:this={hostEl}
  class="cm-editor-shell h-full min-h-[380px] w-full overflow-auto px-4 py-3"
></div>
