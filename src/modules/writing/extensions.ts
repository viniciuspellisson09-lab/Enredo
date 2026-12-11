import { TextSelection } from '@tiptap/pm/state';
import { Node, nodeInputRule } from '@tiptap/react';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';

import { CommentMark } from './comment-mark';
import { SearchHighlight } from './search';

declare module '@tiptap/react' {
  interface Commands<ReturnType> {
    sceneBreak: {
      /** Insere um separador de cena no ponto do cursor. */
      insertSceneBreak: () => ReturnType;
    };
  }
}

/**
 * O documento aceita o separador de cena só entre os blocos de cima, nunca
 * dentro de citações ou listas, como o núcleo exige.
 */
const EnredoDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block | sceneBreak)+',
});

/**
 * Separador de cena (por exemplo, `* * *`). Um nó próprio, sem texto, que
 * não conta palavras. Também nasce de `***` seguido de espaço, ou de um
 * `<hr>` colado de outro programa.
 */
export const SceneBreak = Node.create({
  name: 'sceneBreak',
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: 'hr' }];
  },
  renderHTML() {
    return ['hr', { 'data-scene-break': '' }];
  },
  addCommands() {
    return {
      insertSceneBreak:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from } = state.selection;
          if ($from.depth < 1) return false;
          const sceneBreak = this.type.create();
          const paragraph = state.schema.nodes.paragraph;
          if (!paragraph) return false;
          // O separador entra depois do bloco de cima em que está o cursor
          // (ou no lugar dele, se for um parágrafo vazio), nunca dentro de
          // uma citação ou lista.
          const block = $from.node(1);
          const replaceEmpty = block.type === paragraph && block.content.size === 0;
          const from = $from.before(1);
          const at = replaceEmpty ? from : $from.after(1);
          if (dispatch) {
            if (replaceEmpty) tr.delete(from, from + block.nodeSize);
            tr.insert(at, sceneBreak);
            const after = at + sceneBreak.nodeSize;
            const next = tr.doc.resolve(after).nodeAfter;
            if (next?.type !== paragraph) tr.insert(after, paragraph.create());
            tr.setSelection(TextSelection.create(tr.doc, after + 1));
            tr.scrollIntoView();
          }
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return { 'Mod-Alt-Enter': () => this.editor.commands.insertSceneBreak() };
  },
  addInputRules() {
    return [nodeInputRule({ find: /^\*\*\*\s$/, type: this.type })];
  },
});

/**
 * Recursos do editor. Precisam bater com o que o núcleo aceita ao salvar
 * (`crates/author-core/src/domain/document.rs`): parágrafos, títulos de
 * nível 1 a 3, citação, listas, quebra de linha, separador de cena, negrito,
 * itálico, sublinhado e a âncora de comentário. O teste de contrato (`extensions.test.ts`) confere
 * isso.
 */
export function editorExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      document: false,
      heading: { levels: [1, 2, 3] },
      code: false,
      codeBlock: false,
      strike: false,
      horizontalRule: false,
      link: false,
    }),
    EnredoDocument,
    SceneBreak,
    CommentMark,
    SearchHighlight,
    Placeholder.configure({ placeholder }),
  ];
}

/**
 * Recursos dos campos de texto longo das fichas: parágrafos, citação, listas,
 * negrito, itálico e sublinhado. É um subconjunto do manuscrito, então o
 * núcleo aceita o resultado com a mesma validação.
 */
export function fieldExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      heading: false,
      code: false,
      codeBlock: false,
      strike: false,
      horizontalRule: false,
      link: false,
    }),
    Placeholder.configure({ placeholder }),
  ];
}

/**
 * Recursos do texto de uma nota: os dos campos longos, com títulos de nível
 * 2 e 3 para organizar a pesquisa. Também é um subconjunto do manuscrito.
 */
export function noteExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3] },
      code: false,
      codeBlock: false,
      strike: false,
      horizontalRule: false,
      link: false,
    }),
    Placeholder.configure({ placeholder }),
  ];
}
