import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { Mark, type Editor } from '@tiptap/react';

declare module '@tiptap/react' {
  interface Commands<ReturnType> {
    comment: {
      /** Prende o comentário `id` ao trecho selecionado. */
      setComment: (id: string) => ReturnType;
      /** Tira do texto todas as marcas do comentário `id`. */
      unsetComment: (id: string) => ReturnType;
    };
  }
}

interface CommentStorage {
  /** Comentários abertos: só eles aparecem destacados no texto. */
  active: Set<string>;
  /** Comentário em foco no painel. */
  current: string | null;
}

const highlightKey = new PluginKey<DecorationSet>('enredo-comment-highlight');

/** Cada trecho marcado com um comentário, na ordem do texto. */
function eachCommentRange(
  doc: ProseMirrorNode,
  visit: (id: string, from: number, to: number) => void,
) {
  doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (mark.type.name === 'comment') {
        visit(String(mark.attrs.id), pos, pos + node.nodeSize);
      }
    }
  });
}

function highlights(doc: ProseMirrorNode, storage: CommentStorage): DecorationSet {
  const decorations: Decoration[] = [];
  eachCommentRange(doc, (id, from, to) => {
    if (!storage.active.has(id)) return;
    const current = storage.current === id;
    decorations.push(
      Decoration.inline(from, to, {
        class: current ? 'enredo-comment is-current' : 'enredo-comment',
      }),
    );
  });
  return DecorationSet.create(doc, decorations);
}

/**
 * Âncora de um comentário: uma marca que guarda só o id. O texto do
 * comentário fica no núcleo. Vários comentários podem cobrir o mesmo trecho.
 * O destaque vem de decorações, para que comentários resolvidos ou excluídos
 * não apareçam marcados.
 */
export const CommentMark = Mark.create<object, CommentStorage>({
  name: 'comment',
  inclusive: false,
  excludes: '',

  addStorage() {
    return { active: new Set<string>(), current: null };
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-comment-id'),
        renderHTML: (attributes) => ({ 'data-comment-id': attributes.id as string }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-comment-id]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', HTMLAttributes, 0];
  },

  addCommands() {
    return {
      setComment:
        (id) =>
        ({ commands }) =>
          commands.setMark(this.name, { id }),
      unsetComment:
        (id) =>
        ({ state, tr, dispatch }) => {
          let found = false as boolean;
          state.doc.descendants((node, pos) => {
            if (!node.isText) return;
            for (const mark of node.marks) {
              if (mark.type.name === this.name && mark.attrs.id === id) {
                found = true;
                tr.removeMark(pos, pos + node.nodeSize, mark);
              }
            }
          });
          if (found && dispatch) dispatch(tr);
          return found;
        },
    };
  },

  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin<DecorationSet>({
        key: highlightKey,
        state: {
          init: (_, state) => highlights(state.doc, storage),
          apply: (tr, old) =>
            tr.docChanged || tr.getMeta(highlightKey) ? highlights(tr.doc, storage) : old,
        },
        props: {
          decorations: (state) => highlightKey.getState(state),
        },
      }),
    ];
  },
});

/** Atualiza quais comentários aparecem destacados e qual está em foco. */
export function showComments(editor: Editor, active: Iterable<string>, current: string | null) {
  // O Tiptap guarda o estado de cada extensão pelo nome.
  const storage = (editor.storage as unknown as Record<'comment', CommentStorage>).comment;
  storage.active = new Set(active);
  storage.current = current;
  if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(highlightKey, true));
}

/** Ids dos comentários que ainda têm trecho no texto. */
export function anchoredComments(doc: ProseMirrorNode): Set<string> {
  const ids = new Set<string>();
  eachCommentRange(doc, (id) => {
    ids.add(id);
  });
  return ids;
}

/** Do início do primeiro ao fim do último trecho do comentário. */
export function commentRange(
  doc: ProseMirrorNode,
  id: string,
): { from: number; to: number } | null {
  let range: { from: number; to: number } | null = null;
  eachCommentRange(doc, (found, from, to) => {
    if (found !== id) return;
    range = range ? { from: Math.min(range.from, from), to: Math.max(range.to, to) } : { from, to };
  });
  return range;
}
