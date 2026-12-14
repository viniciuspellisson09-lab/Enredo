import { Editor, type JSONContent } from '@tiptap/react';
import { afterEach, describe, expect, it } from 'vitest';

import contract from '../../../crates/author-core/tests/fixtures/editor-all-features.json';

import { anchoredComments, commentRange, showComments } from './comment-mark';
import { editorExtensions } from './extensions';

/**
 * Contrato entre o editor e o núcleo. O arquivo de referência é o que o
 * editor produz com todos os recursos; o teste do núcleo
 * (`crates/author-core/tests/editor_contract.rs`) confere que ele é aceito ao
 * salvar. Se o editor mudar de formato, este teste falha antes do usuário.
 */
const ALL_FEATURES = [
  '<h1>Capítulo um</h1>',
  '<h2>Uma parte</h2>',
  '<h3>Uma seção</h3>',
  '<p>Texto com <strong>negrito</strong>, <em>itálico</em>, <u>sublinhado</u> e <strong><em><u>tudo junto</u></em></strong>.</p>',
  '<p>Linha um<br>linha dois</p>',
  '<p>Um <span data-comment-id="0193a5b0-0000-7000-8000-00000000000a">trecho <span data-comment-id="0193a5b0-0000-7000-8000-00000000000b">comentado</span></span>.</p>',
  '<p></p>',
  '<blockquote><p>Uma citação.</p></blockquote>',
  '<hr data-scene-break="">',
  '<ul><li><p>Item</p><ul><li><p>Subitem</p></li></ul></li></ul>',
  '<ol start="3"><li><p>Três</p></li><li><p>Quatro</p></li></ol>',
  '<p>— Travessão, “aspas”, guarda-chuva e acentuação: ação, pôr, à.</p>',
].join('');

/** Tipos que o núcleo aceita (`domain/document.rs`). */
const NODE_TYPES = new Set([
  'doc',
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'text',
  'hardBreak',
  'sceneBreak',
]);
const MARK_TYPES = new Set(['bold', 'italic', 'underline', 'comment']);

let editor: Editor | null = null;

function render(html: string): JSONContent {
  editor = new Editor({ extensions: editorExtensions('Comece a escrever…'), content: html });
  return editor.getJSON();
}

function collectTypes(node: JSONContent, nodes: Set<string>, marks: Set<string>) {
  if (node.type) nodes.add(node.type);
  for (const mark of node.marks ?? []) marks.add(mark.type);
  for (const child of node.content ?? []) collectTypes(child, nodes, marks);
}

afterEach(() => {
  editor?.destroy();
  editor = null;
});

describe('contrato do editor com o núcleo', () => {
  it('produz exatamente o formato de referência com todos os recursos', () => {
    expect(render(ALL_FEATURES)).toEqual(contract);
  });

  it('ao colar recursos que o Enredo não tem, guarda só o texto', () => {
    const pasted = render(
      [
        '<p><s>riscado</s> <code>código</code> <a href="https://exemplo.com">link</a></p>',
        '<pre><code>bloco de código</code></pre>',
        '<hr>',
        '<h4>Título 4</h4>',
        '<table><tr><td>célula</td></tr></table>',
        '<p><img src="x.png"> <span style="color:red">vermelho</span></p>',
      ].join(''),
    );
    const nodes = new Set<string>();
    const marks = new Set<string>();
    collectTypes(pasted, nodes, marks);

    expect([...nodes].filter((type) => !NODE_TYPES.has(type))).toEqual([]);
    expect([...marks].filter((type) => !MARK_TYPES.has(type))).toEqual([]);
    expect(editor?.getText()).toContain('riscado');
    expect(editor?.getText()).toContain('bloco de código');
    expect(editor?.getText()).toContain('célula');
  });

  it('o separador de cena fica só entre os blocos de cima', () => {
    const json = render(
      '<blockquote><p>Antes</p><hr><p>Depois</p></blockquote><ul><li><p>a</p><hr></li></ul>',
    );
    const inside = (node: JSONContent): boolean =>
      (node.content ?? []).some((child) => child.type === 'sceneBreak' || inside(child));
    for (const block of json.content ?? []) {
      expect(inside(block)).toBe(false);
    }
  });

  it('inserir um separador deixa o cursor num parágrafo depois dele', () => {
    render('<p>Fim da cena.</p>');
    editor?.commands.focus('end');
    editor?.commands.insertSceneBreak();
    editor?.commands.insertContent('Nova cena.');

    expect(editor?.getJSON().content.map((block) => block.type)).toEqual([
      'paragraph',
      'sceneBreak',
      'paragraph',
    ]);
    expect(editor?.getText()).toContain('Nova cena.');
  });
});

describe('âncora de comentário', () => {
  const A = '0193a5b0-0000-7000-8000-00000000000a';
  const B = '0193a5b0-0000-7000-8000-00000000000b';

  it('prende comentários ao trecho, aceita sobreposição e tira só o pedido', () => {
    render('<p>Uma frase inteira.</p>');
    if (!editor) throw new Error('sem editor');
    editor.chain().setTextSelection({ from: 1, to: 10 }).setComment(A).run();
    editor.chain().setTextSelection({ from: 5, to: 19 }).setComment(B).run();
    expect(anchoredComments(editor.state.doc)).toEqual(new Set([A, B]));
    expect(commentRange(editor.state.doc, A)).toEqual({ from: 1, to: 10 });

    editor.commands.unsetComment(A);
    expect(anchoredComments(editor.state.doc)).toEqual(new Set([B]));
    expect(editor.getText()).toBe('Uma frase inteira.');
  });

  it('apagar o trecho deixa o comentário sem âncora', () => {
    render(`<p>Antes <span data-comment-id="${A}">isto</span> depois.</p>`);
    if (!editor) throw new Error('sem editor');
    expect(anchoredComments(editor.state.doc)).toEqual(new Set([A]));
    editor.commands.deleteRange({ from: 7, to: 11 });
    expect(anchoredComments(editor.state.doc).size).toBe(0);
  });

  it('só destaca os comentários abertos', () => {
    render(
      `<p><span data-comment-id="${A}">um</span> <span data-comment-id="${B}">dois</span></p>`,
    );
    if (!editor) throw new Error('sem editor');
    showComments(editor, [A], A);
    const marked = editor.view.dom.querySelectorAll('.enredo-comment');
    expect([...marked].map((element) => element.textContent)).toEqual(['um']);
    expect(marked[0]?.classList.contains('is-current')).toBe(true);
  });
});
