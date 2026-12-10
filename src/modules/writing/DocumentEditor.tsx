import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from '@tiptap/react';
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  History,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  SeparatorHorizontal,
  TriangleAlert,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AppError,
  commands,
  queryKeys,
  type TextDocument,
  type WritingProgress,
} from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';

import { ConflictDialog } from './ConflictDialog';
import { editorExtensions } from './extensions';
import { HistoryPanel, type HistoryHost } from './HistoryPanel';
import { TodayProgress } from './progress';
import { refreshCounts } from './queries';
import { SaveController, type SaveState } from './save-controller';
import { SaveStatus } from './SaveStatus';
import { registerSession } from './sessions';

const NO_LISTENER = () => undefined;

function ToolbarButton({
  label,
  shortcut,
  icon: Icon,
  active,
  disabled,
  onClick,
}: {
  label: string;
  shortcut?: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      {...(active === undefined ? {} : { 'aria-pressed': active })}
      disabled={disabled}
      // Mantém a seleção no texto: o botão não toma o foco do editor.
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={onClick}
      className={cn(
        'flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none',
        'hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:pointer-events-none disabled:opacity-40',
        active && 'bg-accent text-foreground',
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      h1: current.isActive('heading', { level: 1 }),
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      quote: current.isActive('blockquote'),
      bullet: current.isActive('bulletList'),
      ordered: current.isActive('orderedList'),
      canSceneBreak: current.can().insertSceneBreak(),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  return (
    <div
      role="toolbar"
      aria-label={t('writing.toolbar.label')}
      className="flex items-center gap-0.5"
    >
      <ToolbarButton
        label={t('writing.toolbar.bold')}
        shortcut="Ctrl+B"
        icon={Bold}
        active={state.bold}
        onClick={() => chain().toggleBold().run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.italic')}
        shortcut="Ctrl+I"
        icon={Italic}
        active={state.italic}
        onClick={() => chain().toggleItalic().run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.underline')}
        shortcut="Ctrl+U"
        icon={Underline}
        active={state.underline}
        onClick={() => chain().toggleUnderline().run()}
      />
      <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
      <ToolbarButton
        label={t('writing.toolbar.heading1')}
        icon={Heading1}
        active={state.h1}
        onClick={() => chain().toggleHeading({ level: 1 }).run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.heading2')}
        icon={Heading2}
        active={state.h2}
        onClick={() => chain().toggleHeading({ level: 2 }).run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.heading3')}
        icon={Heading3}
        active={state.h3}
        onClick={() => chain().toggleHeading({ level: 3 }).run()}
      />
      <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
      <ToolbarButton
        label={t('writing.toolbar.quote')}
        icon={Quote}
        active={state.quote}
        onClick={() => chain().toggleBlockquote().run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.bulletList')}
        icon={List}
        active={state.bullet}
        onClick={() => chain().toggleBulletList().run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.orderedList')}
        icon={ListOrdered}
        active={state.ordered}
        onClick={() => chain().toggleOrderedList().run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.sceneBreak')}
        shortcut="Ctrl+Alt+Enter"
        icon={SeparatorHorizontal}
        disabled={!state.canSceneBreak}
        onClick={() => chain().insertSceneBreak().run()}
      />
      <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
      <ToolbarButton
        label={t('writing.toolbar.undo')}
        shortcut="Ctrl+Z"
        icon={Undo2}
        disabled={!state.canUndo}
        onClick={() => chain().undo().run()}
      />
      <ToolbarButton
        label={t('writing.toolbar.redo')}
        shortcut="Ctrl+Y"
        icon={Redo2}
        disabled={!state.canRedo}
        onClick={() => chain().redo().run()}
      />
    </div>
  );
}

function editorText(editor: Editor | null): string {
  return editor ? editor.getText({ blockSeparator: '\n\n' }).trim() : '';
}

/**
 * Editor de um texto com salvamento automático. Montado com `key` igual ao id
 * do item: trocar de texto cria um editor novo a partir do que está gravado.
 */
export function DocumentEditor({
  projectId,
  nodeId,
  document: loaded,
  label,
}: {
  projectId: string;
  nodeId: string;
  document: TextDocument;
  /** Nome acessível da área de texto. */
  label: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [counts, setCounts] = useState({ words: loaded.wordCount, chars: loaded.charCount });
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  const [controller, setController] = useState<SaveController | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const controllerRef = useRef<SaveController | null>(null);
  const editorRef = useRef<Editor | null>(null);
  // Valores de abertura: o controle de salvamento parte deles uma única vez.
  const initial = useRef(loaded);

  const editor = useEditor({
    // Os estilos básicos do editor estão em `globals.css` (a janela bloqueia
    // estilos injetados em tempo de execução).
    injectCSS: false,
    extensions: editorExtensions(t('writing.placeholder')),
    content: loaded.content as JSONContent,
    editorProps: {
      attributes: {
        class: 'enredo-prose',
        spellcheck: 'true',
        lang: 'pt-BR',
        'aria-label': label,
        'aria-multiline': 'true',
        role: 'textbox',
      },
    },
    onUpdate: () => {
      controllerRef.current?.markChanged();
    },
    onBlur: () => {
      void controllerRef.current?.flush();
    },
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // O controle nasce e morre com a tela. Ao sair, o último salvamento usa uma
  // cópia do conteúdo, porque o editor deixa de existir.
  useEffect(() => {
    const start = initial.current;
    const created = new SaveController({
      revision: start.revision,
      savedAt: start.updatedAt,
      getContent: () => editorRef.current?.getJSON(),
      save: async (content, baseRevision) => {
        const saved = await commands.documentSave(projectId, nodeId, baseRevision, content);
        queryClient.setQueryData<WritingProgress>(queryKeys.writingProgress(projectId), (old) =>
          old ? { ...old, wordsToday: saved.wordsToday } : old,
        );
        return saved;
      },
      isConflict: (error) => error instanceof AppError && error.code === 'CONFLICT',
      onSaved: (result) => {
        setCounts({ words: result.wordCount, chars: result.charCount });
        refreshCounts(queryClient, projectId);
        // Um salvamento pode ter criado uma versão automática.
        void queryClient.invalidateQueries({ queryKey: queryKeys.versions(projectId, nodeId) });
      },
    });
    const unregister = registerSession(created);
    controllerRef.current = created;
    setController(created);
    return () => {
      const current = editorRef.current;
      if (current && !current.isDestroyed) created.freezeContent(current.getJSON());
      if (controllerRef.current === created) controllerRef.current = null;
      void created.flush().finally(() => {
        unregister();
        created.dispose();
        // Depois do último salvamento: o núcleo guarda uma versão do estado
        // final, se o texto mudou. Uma falha aqui não perde nada.
        commands.documentClose(projectId, nodeId).catch(() => undefined);
      });
    };
  }, [queryClient, projectId, nodeId]);

  const fallback = useRef<SaveState>({ status: 'saved', savedAt: loaded.updatedAt });
  const subscribe = useCallback(
    (listener: () => void) => (controller ? controller.subscribe(listener) : NO_LISTENER),
    [controller],
  );
  const state = useSyncExternalStore(subscribe, () => controller?.getState() ?? fallback.current);

  const conflict = state.status === 'conflict';
  const stored = useQuery({
    queryKey: [...queryKeys.document(projectId, nodeId), 'stored'],
    queryFn: () => commands.documentGet(projectId, nodeId),
    enabled: conflict,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const history: HistoryHost = {
    projectId,
    nodeId,
    saveNow: async () => {
      if (!controller) return false;
      await controller.flush();
      return !controller.hasUnsavedChanges();
    },
    revision: () => controller?.getRevision() ?? loaded.revision,
    onRestored: (restored) => {
      editor.commands.setContent(restored.content as JSONContent, { emitUpdate: false });
      setCounts({ words: restored.wordCount, chars: restored.charCount });
      controller?.replaceSaved(restored.revision, restored.updatedAt);
      refreshCounts(queryClient, projectId);
    },
  };

  const copyText = () => {
    navigator.clipboard
      .writeText(editorText(editor))
      .then(() => {
        setCopied('done');
      })
      .catch(() => {
        setCopied('failed');
      });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-6 py-2">
        <Toolbar editor={editor} />
        <div className="flex items-center gap-3">
          <SaveStatus
            state={state}
            copied={copied}
            onCopy={copyText}
            onRetry={() => {
              void controller?.retryNow();
            }}
          />
          <Button
            variant={historyOpen ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={historyOpen}
            onClick={() => {
              setHistoryOpen((open) => !open);
            }}
          >
            <History aria-hidden="true" />
            {t('writing.history.open')}
          </Button>
        </div>
      </div>

      {loaded.intact ? null : (
        <div
          role="note"
          className="flex items-start gap-2 border-b border-border bg-destructive/5 px-6 py-2.5 text-[0.8125rem] text-foreground"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p>{t('writing.integrity')}</p>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <div
          className="min-h-0 flex-1 cursor-text overflow-y-auto"
          onClick={(event) => {
            // Clicar na margem leva ao fim do texto, como numa folha.
            if (event.target === event.currentTarget) editor.commands.focus('end');
          }}
        >
          <div className="mx-auto w-full max-w-[42rem] px-8 py-10">
            <EditorContent editor={editor} />
          </div>
        </div>
        {historyOpen ? (
          <HistoryPanel
            host={history}
            onClose={() => {
              setHistoryOpen(false);
            }}
          />
        ) : null}
      </div>

      <footer className="flex items-center gap-3 border-t border-border px-6 py-1.5 text-[0.8125rem] text-muted-foreground">
        <span data-testid="word-count">
          {t('writing.counts.words', {
            count: counts.words,
            formatted: formatNumber(counts.words),
          })}
        </span>
        <span aria-hidden="true">·</span>
        <span data-testid="char-count">
          {t('writing.counts.chars', {
            count: counts.chars,
            formatted: formatNumber(counts.chars),
          })}
        </span>
        <span aria-hidden="true">·</span>
        <TodayProgress projectId={projectId} />
        <span className="ml-auto">{t('writing.counts.hint')}</span>
      </footer>

      <ConflictDialog
        open={conflict}
        localText={conflict ? editorText(editor) : ''}
        stored={stored.isFetching ? undefined : stored.data}
        storedError={stored.error}
        onRetryLoad={() => {
          void stored.refetch();
        }}
        onKeepLocal={(version) => {
          controller?.resolveConflict(version.revision, version.updatedAt, true);
        }}
        onUseStored={(version) => {
          editor.commands.setContent(version.content as JSONContent, { emitUpdate: false });
          setCounts({ words: version.wordCount, chars: version.charCount });
          controller?.resolveConflict(version.revision, version.updatedAt, false);
        }}
      />
    </div>
  );
}
