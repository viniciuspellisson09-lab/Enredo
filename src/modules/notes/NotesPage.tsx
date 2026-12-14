import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NameDialog } from '@/modules/sheets/NameDialog';
import { anyContains } from '@/modules/sheets/filter';
import { commands, type Note, type NoteFields, type NoteSummary } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Input, Select } from '@/shared/ui/field';
import { quietControl } from '@/shared/ui/quiet-controls';
import { ErrorState, LoadingState } from '@/shared/ui/states';
import { UndoNotice } from '@/shared/ui/undo-notice';

import { NoteEditor } from './NoteEditor';
import { NoteMargin } from './NoteMargin';
import { useNote, useNoteMutation, useNotes } from './queries';

const rowActive =
  'aria-[current]:before:absolute aria-[current]:before:inset-y-2 aria-[current]:before:left-0 aria-[current]:before:w-0.5 aria-[current]:before:bg-primary';

/** Notas agrupadas por categoria; as sem categoria vão por último. */
function byCategory(notes: NoteSummary[]) {
  const groups = new Map<string, NoteSummary[]>();
  for (const note of notes) {
    const list = groups.get(note.category) ?? [];
    list.push(note);
    groups.set(note.category, list);
  }
  return [...groups.entries()].sort(([a], [b]) =>
    a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'pt-BR'),
  );
}

function NoteList({
  notes,
  selectedId,
  onSelect,
}: {
  notes: NoteSummary[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      {byCategory(notes).map(([category, items]) => {
        const name = category || t('notes.uncategorized');
        return (
          <section key={category} aria-label={name} className="flex flex-col">
            <h2 className="px-4 pb-1 text-[0.6875rem] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              {name}
            </h2>
            <ul className="flex flex-col">
              {items.map((note) => (
                <li key={note.id}>
                  <button
                    type="button"
                    {...(note.id === selectedId ? { 'aria-current': 'true' as const } : {})}
                    className={cn(
                      'relative flex w-full flex-col gap-0.5 border-b border-border/60 px-4 py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                      rowActive,
                    )}
                    onClick={() => {
                      onSelect(note.id);
                    }}
                  >
                    <span className="font-serif text-[0.9375rem] leading-snug break-words text-foreground">
                      {note.title}
                    </span>
                    <span className="text-[0.75rem] text-muted-foreground">
                      {t('notes.words', { count: note.wordCount })}
                      {note.tags.length > 0 ? ` · ${note.tags.join(', ')}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Título e categoria, no alto da nota; gravam ao sair do campo. */
function NoteHeader({
  projectId,
  note,
  categories,
}: {
  projectId: string;
  note: Note;
  categories: string[];
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<NoteFields>({ title: note.title, category: note.category });
  const listId = useId();
  const update = useNoteMutation(projectId, (fields: NoteFields) =>
    commands.noteUpdate(projectId, note.id, fields),
  );
  const save = () => {
    if (draft.title.trim() === '') {
      setDraft({ ...draft, title: note.title });
      return;
    }
    if (draft.title.trim() !== note.title || draft.category.trim() !== note.category) {
      update.mutate(draft);
    }
  };
  return (
    <header className="flex flex-col gap-1">
      <input
        aria-label={t('notes.fields.category')}
        list={listId}
        className={cn(
          quietControl,
          'text-[0.6875rem] font-semibold tracking-[0.14em] text-primary uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case',
        )}
        placeholder={t('notes.fields.categoryPlaceholder')}
        value={draft.category}
        onChange={(event) => {
          setDraft({ ...draft, category: event.target.value });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        onBlur={save}
      />
      <datalist id={listId}>
        {categories.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>
      <input
        aria-label={t('notes.fields.title')}
        className={cn(
          quietControl,
          'py-0 font-serif text-[1.875rem] leading-tight font-semibold tracking-[-0.01em]',
        )}
        value={draft.title}
        onChange={(event) => {
          setDraft({ ...draft, title: event.target.value });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft({ ...draft, title: note.title });
        }}
        onBlur={save}
      />
      <p className="text-[0.75rem] text-muted-foreground">
        {t('notes.words', { count: note.wordCount })} ·{' '}
        {t('notes.updated', { date: new Date(note.updatedAt).toLocaleDateString('pt-BR') })}
      </p>
      {update.isError ? <ErrorState error={update.error} title={t('notes.saveError')} /> : null}
    </header>
  );
}

function NotePane({
  projectId,
  noteId,
  categories,
  onDeleted,
}: {
  projectId: string;
  noteId: string;
  categories: string[];
  onDeleted: (note: Note) => void;
}) {
  const { t } = useTranslation();
  const note = useNote(projectId, noteId);
  const remove = useNoteMutation(projectId, () => commands.noteDelete(projectId, noteId));
  if (note.isError) {
    return (
      <div className="flex-1 p-10">
        <ErrorState error={note.error} title={t('notes.loadError')} />
      </div>
    );
  }
  if (!note.data) {
    return <LoadingState className="flex-1 p-10" label={t('notes.loading')} />;
  }
  const data = note.data;
  return (
    <div className="flex h-full min-w-0 flex-1">
      <div className="h-full min-w-0 flex-1 overflow-y-auto">
        <article
          aria-label={data.title}
          className="mx-auto flex w-full max-w-[42rem] flex-col gap-6 px-10 pt-8 pb-16"
        >
          <NoteHeader
            key={`${data.title}|${data.category}`}
            projectId={projectId}
            note={data}
            categories={categories}
          />
          <NoteEditor
            key={data.id}
            projectId={projectId}
            noteId={data.id}
            title={data.title}
            content={data.content}
          />
        </article>
      </div>
      <NoteMargin projectId={projectId} note={data}>
        <div className="flex flex-col items-start gap-2 border-t border-border pt-4">
          <Button
            variant="ghost"
            size="sm"
            disabled={remove.isPending}
            onClick={() => {
              remove.mutate(undefined, {
                onSuccess: () => {
                  onDeleted(data);
                },
              });
            }}
          >
            <Trash2 aria-hidden="true" />
            {t('notes.delete')}
          </Button>
          {remove.isError ? <ErrorState error={remove.error} title={t('notes.saveError')} /> : null}
        </div>
      </NoteMargin>
    </div>
  );
}

/**
 * Caderno de pesquisa: as notas por categoria à esquerda, o texto no meio e,
 * na margem, tags, ligações, links e anexos.
 */
export function NotesPage() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: '/projects/$projectId/notes' });
  const { note: selectedId } = useSearch({ from: '/projects/$projectId/notes' });
  const navigate = useNavigate({ from: '/projects/$projectId/notes' });
  const notes = useNotes(projectId);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleted, setDeleted] = useState<Note | null>(null);
  const create = useNoteMutation(projectId, (title: string) =>
    commands.noteCreate(projectId, { title, category: '' }, null),
  );
  const restore = useNoteMutation(projectId, (id: string) => commands.noteRestore(projectId, id));
  const select = (id: string | undefined) => {
    void navigate({ search: id === undefined ? {} : { note: id } });
  };

  if (notes.isError) {
    return (
      <div className="p-10">
        <ErrorState
          error={notes.error}
          title={t('notes.loadError')}
          onRetry={() => {
            void notes.refetch();
          }}
        />
      </div>
    );
  }
  if (!notes.data) {
    return <LoadingState className="p-10" label={t('notes.loading')} />;
  }
  const categories = [...new Set(notes.data.map((note) => note.category))]
    .filter((category) => category !== '')
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const tags = [...new Set(notes.data.flatMap((note) => note.tags))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
  const shown = notes.data.filter(
    (note) =>
      (tag === '' || note.tags.includes(tag)) &&
      anyContains([note.title, note.category, ...note.tags], query),
  );

  return (
    <div className="flex h-full">
      <h1 className="sr-only">{t('notes.title')}</h1>
      <div className="flex w-72 shrink-0 flex-col border-r border-border">
        <div className="flex flex-col gap-2 px-4 pt-5 pb-3">
          <Button
            className="self-start"
            onClick={() => {
              create.reset();
              setCreating(true);
            }}
          >
            <Plus aria-hidden="true" />
            {t('notes.new')}
          </Button>
          {notes.data.length > 0 ? (
            <>
              <Input
                aria-label={t('notes.search')}
                placeholder={t('notes.search')}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
              {tags.length > 0 ? (
                <Select
                  aria-label={t('notes.tagFilter')}
                  value={tag}
                  onChange={(event) => {
                    setTag(event.target.value);
                  }}
                >
                  <option value="">{t('notes.allTags')}</option>
                  {tags.map((candidate) => (
                    <option key={candidate} value={candidate}>
                      {candidate}
                    </option>
                  ))}
                </Select>
              ) : null}
            </>
          ) : null}
        </div>
        <nav aria-label={t('notes.listLabel')} className="min-h-0 flex-1 overflow-y-auto pt-2 pb-6">
          {notes.data.length === 0 ? (
            <div className="flex flex-col gap-1.5 px-4">
              <p className="font-serif text-foreground">{t('notes.empty')}</p>
              <p className="text-[0.8125rem] text-muted-foreground">{t('notes.emptyHint')}</p>
            </div>
          ) : shown.length === 0 ? (
            <p className="px-4 text-muted-foreground">{t('notes.noMatch')}</p>
          ) : (
            <NoteList notes={shown} selectedId={selectedId} onSelect={select} />
          )}
        </nav>
      </div>
      <div className="flex h-full min-w-0 flex-1 flex-col">
        {deleted ? (
          <div className="px-10 pt-6">
            <UndoNotice
              message={t('notes.deleted', { title: deleted.title })}
              undoLabel={t('notes.undo')}
              onUndo={() => {
                restore.mutate(deleted.id, {
                  onSuccess: () => {
                    setDeleted(null);
                    select(deleted.id);
                  },
                });
              }}
              onDismiss={() => {
                setDeleted(null);
              }}
            />
          </div>
        ) : null}
        {selectedId === undefined ? (
          deleted ? null : (
            <p className="px-10 pt-10 font-serif text-muted-foreground italic">
              {t('notes.selectHint')}
            </p>
          )
        ) : (
          <div className="min-h-0 flex-1">
            <NotePane
              key={selectedId}
              projectId={projectId}
              noteId={selectedId}
              categories={categories}
              onDeleted={(note) => {
                setDeleted(note);
                select(undefined);
              }}
            />
          </div>
        )}
      </div>
      <NameDialog
        open={creating}
        title={t('notes.newTitle')}
        label={t('notes.fields.title')}
        submitLabel={t('notes.create')}
        pendingLabel={t('notes.creating')}
        pending={create.isPending}
        error={create.error}
        errorTitle={t('notes.saveError')}
        onSubmit={(title) => {
          create.mutate(title, {
            onSuccess: (note) => {
              setCreating(false);
              select(note.id);
            },
          });
        }}
        onClose={() => {
          setCreating(false);
        }}
      />
    </div>
  );
}
