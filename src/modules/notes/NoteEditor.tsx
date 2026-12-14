import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { noteExtensions } from '@/modules/writing';

import { useSaveNoteContent } from './queries';

/** Tempo sem digitar antes de gravar o texto. */
export const NOTE_SAVE_DELAY_MS = 1200;

/**
 * Texto de uma nota, com a voz do manuscrito. Grava sozinho depois de uma
 * pausa, ao sair do texto e ao trocar de nota.
 */
export function NoteEditor({
  projectId,
  noteId,
  title,
  content,
}: {
  projectId: string;
  noteId: string;
  title: string;
  content: unknown;
}) {
  const { t } = useTranslation();
  const save = useSaveNoteContent(projectId, noteId);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<JSONContent | null>(null);
  // `save.mutate` muda a cada render; a referência guarda a mais recente.
  const mutate = useRef(save.mutate);
  useEffect(() => {
    mutate.current = save.mutate;
  });

  // Só usa referências: a mesma função vale para a vida toda do editor.
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (pending.current) {
      mutate.current(pending.current);
      pending.current = null;
    }
  }, []);

  const editor = useEditor({
    extensions: noteExtensions(t('notes.fields.textPlaceholder')),
    content: (content as JSONContent | null) ?? '',
    editorProps: {
      attributes: {
        'aria-label': t('notes.fields.text', { title }),
        'aria-multiline': 'true',
        role: 'textbox',
        class: 'enredo-prose min-h-64',
      },
    },
    onUpdate: ({ editor: current }) => {
      pending.current = current.getJSON();
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, NOTE_SAVE_DELAY_MS);
    },
    onBlur: () => {
      flush();
    },
  });

  // Ao trocar de nota ou sair da tela, o que falta gravar é gravado.
  useEffect(() => flush, [flush]);

  const status = save.isPending
    ? t('notes.saving')
    : save.isError
      ? t('notes.saveError')
      : save.isSuccess
        ? t('notes.saved')
        : '';

  return (
    <div className="flex flex-col gap-2">
      <EditorContent editor={editor} />
      <p
        role="status"
        className={
          save.isError
            ? 'min-h-5 text-[0.75rem] text-destructive'
            : 'min-h-5 text-[0.75rem] text-muted-foreground'
        }
      >
        {status}
      </p>
    </div>
  );
}
