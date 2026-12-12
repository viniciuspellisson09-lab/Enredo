import { AllSelection } from '@tiptap/pm/state';
import { Editor } from '@tiptap/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { commands } from '@/shared/api';

import { captureWritingTarget } from './ai-target';
import { editorExtensions } from './extensions';

const host = {
  projectId: 'p',
  nodeId: 'n',
  revision: () => 4,
  saveNow: () => Promise.resolve(true),
  onRestored: vi.fn(),
};
let editor: Editor;

function selectAll(html: string) {
  editor = new Editor({ extensions: editorExtensions(''), content: html });
  editor.view.dispatch(editor.state.tr.setSelection(new AllSelection(editor.state.doc)));
  vi.spyOn(commands, 'documentGet').mockResolvedValue({
    revision: 4,
    nodeId: 'n',
    content: editor.getJSON(),
    schemaVersion: 1,
    wordCount: 3,
    charCount: 15,
    updatedAt: null,
    intact: true,
  });
  return captureWritingTarget(editor, host);
}
afterEach(() => {
  editor.destroy();
});

describe('Destinos do Assistente de escrita', () => {
  it('aceita a seleção total e preserva o estilo uniforme em mais de um parágrafo', async () => {
    const target = selectAll('<p><strong>Ela veio.</strong></p><p><strong>Ficou.</strong></p>');
    const change = target.preview(true, 'Ela chegou.\nE ficou.');
    expect(change?.before).toBe('Ela veio.\nFicou.');
    expect(await change?.apply(4, () => true)).toBe(true);
    expect(editor.getHTML()).toBe(
      '<p><strong>Ela chegou.</strong></p><p><strong>E ficou.</strong></p>',
    );
  });
  it.each([
    '<p><strong>Ela</strong> veio.</p>',
    '<p><span data-comment-id="a">Ela veio.</span></p>',
    '<p>Ela</p><hr><p>veio.</p>',
  ])('protege as âncoras e a estrutura de %s', (html) => {
    const target = selectAll(html);
    expect(target.preview(true, 'Chegou.')).toBeNull();
  });
  it('recusa uma operação se a janela fechou ou se o cursor se moveu', async () => {
    const change = selectAll('<p>Ela veio.</p>').preview(true, 'Chegou.');
    expect(await change?.apply(4, () => false)).toBe(false);
    editor.commands.setTextSelection(2);
    expect(await change?.apply(4, () => true)).toBe(false);
    expect(editor.getText()).toBe('Ela veio.');
  });
});
