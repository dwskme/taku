import { markdown } from "@codemirror/lang-markdown";
import { yaml } from "@codemirror/lang-yaml";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { createEffect, onCleanup } from "solid-js";

interface MarkdownEditorProps {
  value: string;
  onChange: (next: string) => void;
}

export function MarkdownEditor(props: MarkdownEditorProps) {
  let hostEl: HTMLDivElement | undefined;
  let view: EditorView | undefined;
  let ignoreExternal = false;

  const initEditor = (el: HTMLDivElement) => {
    hostEl = el;
    const state = EditorState.create({
      doc: props.value,
      extensions: [
        basicSetup,
        markdown(),
        yaml(),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            ignoreExternal = true;
            props.onChange(update.state.doc.toString());
            ignoreExternal = false;
          }
        }),
      ],
    });
    view = new EditorView({ state, parent: hostEl });
  };

  createEffect(
    () => props.value,
    (next) => {
      if (!view || ignoreExternal) return;
      const current = view.state.doc.toString();
      if (next !== current) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: next },
        });
      }
    },
  );

  onCleanup(() => {
    view?.destroy();
    view = undefined;
  });

  return <div ref={initEditor} class="h-full min-h-[360px] w-full overflow-auto" />;
}
