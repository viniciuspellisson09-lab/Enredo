import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';

/**
 * Recursos do editor. Precisam bater com o que o núcleo aceita ao salvar
 * (`crates/author-core/src/domain/document.rs`): parágrafos, títulos de
 * nível 1 a 3, citação, listas, quebra de linha, negrito, itálico e
 * sublinhado. O teste de contrato (`extensions.test.ts`) confere isso.
 */
export function editorExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      code: false,
      codeBlock: false,
      strike: false,
      horizontalRule: false,
      link: false,
    }),
    Placeholder.configure({ placeholder }),
  ];
}
