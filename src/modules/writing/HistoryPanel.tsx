import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { Bookmark, History, RotateCcw, X } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AppError,
  commands,
  queryKeys,
  type DocumentVersion,
  type TextDocument,
} from '@/shared/api';
import { useWhen } from '@/shared/i18n/use-when';
import { formatNumber } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { Field, Input } from '@/shared/ui/field';
import { ErrorState, LoadingState } from '@/shared/ui/states';

import { editorExtensions } from './extensions';

/** Tamanho máximo do nome de uma versão (o mesmo do núcleo). */
export const VERSION_LABEL_MAX = 120;

/** O texto na tela não pôde ser salvo antes de uma operação do histórico. */
class UnsavedText extends Error {}

/** O que o histórico precisa do editor aberto. */
export interface HistoryHost {
  projectId: string;
  nodeId: string;
  /** Salva o que estiver pendente. `false` se algo ficou sem salvar. */
  saveNow: () => Promise<boolean>;
  /** Revisão do texto que a tela tem em mãos. */
  revision: () => number;
  /** A tela passa a mostrar o texto restaurado. */
  onRestored: (document: TextDocument) => void;
}

function useVersionName() {
  const { t } = useTranslation();
  return (version: DocumentVersion) =>
    version.kind === 'manual' && version.label
      ? version.label
      : t(`writing.history.kind.${version.kind}`);
}

function useInvalidateVersions(projectId: string, nodeId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.versions(projectId, nodeId) });
}

// ------------------------------------------------------------ nova versão

function CreateVersionForm({ host, onDone }: { host: HistoryHost; onDone: () => void }) {
  const { t } = useTranslation();
  const invalidate = useInvalidateVersions(host.projectId, host.nodeId);
  const [label, setLabel] = useState('');
  const [problem, setProblem] = useState<'required' | 'tooLong' | null>(null);
  const create = useMutation({
    mutationFn: async (name: string) => {
      // A versão guarda o texto gravado: o que está na tela precisa chegar lá antes.
      if (!(await host.saveNow())) throw new UnsavedText();
      return commands.versionCreate(host.projectId, host.nodeId, name);
    },
    onSuccess: async () => {
      await invalidate();
      onDone();
    },
  });

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const name = label.trim();
    const found = !name
      ? 'required'
      : Array.from(name).length > VERSION_LABEL_MAX
        ? 'tooLong'
        : null;
    setProblem(found);
    if (!found) create.mutate(name);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field
        label={t('writing.history.create.label')}
        error={
          problem === 'required'
            ? t('writing.history.create.required')
            : problem === 'tooLong'
              ? t('writing.history.create.tooLong', { max: VERSION_LABEL_MAX })
              : undefined
        }
      >
        {(control) => (
          <Input
            {...control}
            name="label"
            value={label}
            placeholder={t('writing.history.create.placeholder')}
            onChange={(event) => {
              setLabel(event.target.value);
              setProblem(null);
            }}
            autoComplete="off"
            autoFocus
          />
        )}
      </Field>

      {create.error instanceof UnsavedText ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {t('writing.history.create.unsaved')}
        </p>
      ) : create.error ? (
        <ErrorState error={create.error} title={t('writing.history.create.error')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('writing.history.create.cancel')}</Button>
        </DialogClose>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending
            ? t('writing.history.create.saving')
            : t('writing.history.create.submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

// ------------------------------------------------------- ver e restaurar

/** O texto de uma versão, com a formatação, sem edição. */
function VersionText({ content, label }: { content: unknown; label: string }) {
  const editor = useEditor({
    injectCSS: false,
    editable: false,
    extensions: editorExtensions(''),
    content: content as JSONContent,
    editorProps: {
      attributes: {
        // Sem a altura mínima da folha de escrita: a caixa acompanha o texto.
        class: 'enredo-prose min-h-0',
        lang: 'pt-BR',
        'aria-label': label,
        'aria-readonly': 'true',
        role: 'document',
      },
    },
  });
  return (
    <div className="max-h-[55vh] overflow-y-auto rounded-md border border-border bg-background px-6 py-4">
      <EditorContent editor={editor} />
    </div>
  );
}

function VersionPreview({
  host,
  version,
  onDone,
}: {
  host: HistoryHost;
  version: DocumentVersion;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const name = useVersionName();
  const invalidate = useInvalidateVersions(host.projectId, host.nodeId);
  const loaded = useQuery({
    queryKey: queryKeys.version(host.projectId, version.id),
    queryFn: () => commands.versionGet(host.projectId, version.id),
    gcTime: 0,
  });
  const restore = useMutation({
    mutationFn: async () => {
      if (!(await host.saveNow())) throw new UnsavedText();
      return commands.versionRestore(host.projectId, host.nodeId, version.id, host.revision());
    },
    onSuccess: async (document) => {
      host.onRestored(document);
      await invalidate();
      onDone();
    },
  });
  const isCurrent = version.revision === host.revision();
  const conflict = restore.error instanceof AppError && restore.error.code === 'CONFLICT';

  return (
    <div className="flex flex-col gap-4">
      {loaded.data ? (
        <VersionText content={loaded.data.content} label={name(version)} />
      ) : loaded.isError ? (
        <ErrorState
          error={loaded.error}
          title={t('writing.history.preview.loadError')}
          onRetry={() => {
            void loaded.refetch();
          }}
        />
      ) : (
        <LoadingState label={t('writing.history.preview.loading')} />
      )}

      <p className="text-[0.8125rem] text-muted-foreground">
        {isCurrent
          ? t('writing.history.preview.current')
          : t('writing.history.preview.restoreHint')}
      </p>

      {restore.error instanceof UnsavedText ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {t('writing.history.create.unsaved')}
        </p>
      ) : conflict ? (
        <p role="alert" className="text-[0.8125rem] text-destructive">
          {t('writing.history.preview.changed')}
        </p>
      ) : restore.error ? (
        <ErrorState error={restore.error} title={t('writing.history.preview.restoreError')} />
      ) : null}

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">{t('writing.history.preview.close')}</Button>
        </DialogClose>
        <Button
          disabled={isCurrent || !loaded.data || restore.isPending}
          onClick={() => {
            restore.mutate();
          }}
        >
          <RotateCcw aria-hidden="true" />
          {restore.isPending
            ? t('writing.history.preview.restoring')
            : t('writing.history.preview.restore')}
        </Button>
      </DialogFooter>
    </div>
  );
}

// ------------------------------------------------------------------ painel

function VersionRow({
  version,
  onOpen,
}: {
  version: DocumentVersion;
  onOpen: (version: DocumentVersion) => void;
}) {
  const { t } = useTranslation();
  const when = useWhen();
  const name = useVersionName();
  const manual = version.kind === 'manual';
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          onOpen(version);
        }}
        className={cn(
          'flex w-full flex-col gap-0.5 rounded-md px-3 py-2 text-left transition-colors outline-none',
          'hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
        )}
      >
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          {manual ? (
            <Bookmark aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          ) : null}
          <span className="min-w-0 truncate">{name(version)}</span>
        </span>
        <span className="text-[0.8125rem] text-muted-foreground">
          {when(version.createdAt)}
          {' · '}
          {t('writing.history.words', {
            count: version.wordCount,
            formatted: formatNumber(version.wordCount),
          })}
        </span>
      </button>
    </li>
  );
}

/** Painel lateral com as versões do texto aberto. */
export function HistoryPanel({ host, onClose }: { host: HistoryHost; onClose: () => void }) {
  const { t } = useTranslation();
  const when = useWhen();
  const name = useVersionName();
  const [creating, setCreating] = useState(false);
  const [previewing, setPreviewing] = useState<DocumentVersion | null>(null);
  const versions = useQuery({
    queryKey: queryKeys.versions(host.projectId, host.nodeId),
    queryFn: () => commands.versionsList(host.projectId, host.nodeId),
    refetchOnWindowFocus: false,
  });

  return (
    <aside
      aria-labelledby="historico-titulo"
      className="flex w-72 shrink-0 flex-col border-l border-border bg-muted/30"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <h2
          id="historico-titulo"
          className="flex items-center gap-2 text-[0.875rem] font-semibold text-foreground"
        >
          <History aria-hidden="true" className="size-4 text-muted-foreground" />
          {t('writing.history.title')}
        </h2>
        <button
          type="button"
          aria-label={t('writing.history.close')}
          onClick={onClose}
          className="rounded-sm p-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      <p className="px-4 pt-1 pb-3 text-[0.8125rem] text-muted-foreground">
        {t('writing.history.description')}
      </p>
      <div className="px-4 pb-3">
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => {
            setCreating(true);
          }}
        >
          <Bookmark aria-hidden="true" />
          {t('writing.history.saveVersion')}
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-border px-1 py-2">
        {versions.data ? (
          versions.data.length === 0 ? (
            <p className="px-3 py-2 text-[0.8125rem] text-muted-foreground">
              {t('writing.history.empty')}
            </p>
          ) : (
            <ul aria-label={t('writing.history.listLabel')} className="flex flex-col">
              {versions.data.map((version) => (
                <VersionRow key={version.id} version={version} onOpen={setPreviewing} />
              ))}
            </ul>
          )
        ) : versions.isError ? (
          <ErrorState
            className="mx-2"
            error={versions.error}
            title={t('writing.history.loadError')}
            onRetry={() => {
              void versions.refetch();
            }}
          />
        ) : (
          <LoadingState label={t('writing.history.loading')} />
        )}
      </div>

      <Dialog open={creating} onOpenChange={setCreating}>
        {creating ? (
          <DialogContent
            title={t('writing.history.create.title')}
            description={t('writing.history.create.description')}
          >
            <CreateVersionForm
              host={host}
              onDone={() => {
                setCreating(false);
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      <Dialog
        open={previewing !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewing(null);
        }}
      >
        {previewing ? (
          <DialogContent
            className="max-w-3xl"
            title={name(previewing)}
            description={when(previewing.createdAt)}
          >
            <VersionPreview
              host={host}
              version={previewing}
              onDone={() => {
                setPreviewing(null);
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </aside>
  );
}
