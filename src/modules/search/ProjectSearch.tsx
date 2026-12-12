import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, queryKeys, type SearchHit, type SearchKind } from '@/shared/api';
import { cn } from '@/shared/lib/utils';
import { Dialog, DialogContent } from '@/shared/ui/dialog';

const GROUPS: SearchKind[] = ['node', 'entity', 'relationship', 'note', 'thread', 'card'];
/** Mesmo limite do núcleo: com ele, a lista avisa que há mais. */
const RESULTS_MAX = 50;
const DEBOUNCE_MS = 120;

/** O texto digitado, só depois de uma pausa: não busca a cada tecla. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettled(value);
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [value]);
  return settled;
}

function Snippet({ hit }: { hit: SearchHit }) {
  if (hit.snippet.length === 0) return null;
  return (
    <span className="line-clamp-2 text-[0.8125rem] leading-snug text-muted-foreground">
      {hit.snippet.map((part, index) =>
        part.hit ? (
          <mark
            // Partes não mudam de lugar: o índice é estável aqui.
            key={index}
            className="bg-transparent font-medium text-foreground underline decoration-primary decoration-2 underline-offset-2"
          >
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </span>
  );
}

/** Resultados em grupos fixos (manuscrito, fichas, relações, notas, linhas e cartões). */
function grouped(hits: SearchHit[]) {
  let start = 0;
  return GROUPS.map((kind) => ({ kind, hits: hits.filter((hit) => hit.kind === kind) }))
    .filter((group) => group.hits.length > 0)
    .map((group) => {
      const placed = { ...group, start };
      start += group.hits.length;
      return placed;
    });
}

function SearchBody({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const ids = useId();
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const settled = useSettled(text.trim());
  const ready = settled.length >= 2;
  const results = useQuery({
    queryKey: queryKeys.projectSearch(projectId, settled),
    queryFn: () => commands.projectSearch(projectId, settled),
    enabled: ready,
    staleTime: 0,
    gcTime: 30_000,
    placeholderData: keepPreviousData,
  });
  const groups = ready && results.data ? grouped(results.data) : [];
  const ordered = groups.flatMap((group) => group.hits);
  const current = Math.min(active, Math.max(ordered.length - 1, 0));
  const optionId = (index: number) => `${ids}-opcao-${String(index)}`;

  function open(hit: SearchHit) {
    onDone();
    const target = hit.target;
    switch (target.kind) {
      case 'node':
        void navigate({
          to: '/projects/$projectId/books/$bookId/write/$nodeId',
          params: { projectId, bookId: target.bookId, nodeId: target.nodeId },
        });
        return;
      case 'entity':
      case 'relationship':
        if (target.group === 'characters') {
          void navigate({
            to: '/projects/$projectId/characters',
            params: { projectId },
            search: { entity: target.entityId },
          });
        } else {
          void navigate({
            to: '/projects/$projectId/world',
            params: { projectId },
            search: { category: target.categoryId, entity: target.entityId },
          });
        }
        return;
      case 'thread':
        void navigate({
          to: '/projects/$projectId/plot/threads',
          params: { projectId },
          search: { thread: target.threadId },
        });
        return;
      case 'card':
        void navigate({
          to: '/projects/$projectId/plot/boards',
          params: { projectId },
          search: { board: target.boardId, card: target.cardId },
        });
        return;
      case 'note':
        void navigate({
          to: '/projects/$projectId/notes',
          params: { projectId },
          search: { note: target.noteId },
        });
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (ordered.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = (current + step + ordered.length) % ordered.length;
      setActive(next);
      document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const hit = ordered[current];
      if (hit) open(hit);
    }
  }

  let status: string;
  if (!ready) status = t('search.hint');
  else if (results.isError) status = t('search.error');
  else if (results.data === undefined) status = t('search.loading');
  else if (results.data.length === 0) status = t('search.none', { query: settled });
  else status = t('search.results', { count: results.data.length });

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex items-center gap-2 border-b border-foreground/70 pb-1.5">
        <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <input
          // O diálogo abre para digitar: o foco vai direto à busca.
          autoFocus
          type="text"
          enterKeyHint="search"
          role="combobox"
          aria-label={t('search.label')}
          aria-expanded={ordered.length > 0}
          aria-controls={`${ids}-lista`}
          aria-autocomplete="list"
          {...(ordered.length > 0 ? { 'aria-activedescendant': optionId(current) } : {})}
          placeholder={t('search.placeholder')}
          className="min-w-0 flex-1 bg-transparent font-serif text-[1.125rem] text-foreground outline-none placeholder:text-muted-foreground/80"
          value={text}
          maxLength={200}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <p role="status" className="text-[0.75rem] text-muted-foreground">
        {status}
      </p>
      <div
        id={`${ids}-lista`}
        role="listbox"
        aria-label={t('search.title')}
        className="-mx-2 max-h-[min(28rem,60vh)] overflow-y-auto"
      >
        {groups.map((group) => (
          <div
            key={group.kind}
            role="group"
            aria-labelledby={`${ids}-grupo-${group.kind}`}
            className="pb-3"
          >
            <div
              id={`${ids}-grupo-${group.kind}`}
              role="presentation"
              className="mx-2 mb-1 border-b border-border pb-1 text-[0.6875rem] font-semibold tracking-[0.14em] text-foreground uppercase"
            >
              {t(`search.groups.${group.kind}`)}
            </div>
            {group.hits.map((hit, offset) => {
              const mine = group.start + offset;
              const selected = mine === current;
              return (
                <div
                  key={`${hit.kind}:${JSON.stringify(hit.target)}`}
                  id={optionId(mine)}
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  className={cn(
                    'relative flex cursor-pointer flex-col gap-0.5 rounded-sm px-3 py-1.5',
                    selected &&
                      'bg-muted/70 before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:bg-primary',
                  )}
                  onMouseMove={() => {
                    if (!selected) setActive(mine);
                  }}
                  onClick={() => {
                    open(hit);
                  }}
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 truncate font-serif text-foreground">
                      {hit.title || t('relationships.untitled')}
                    </span>
                    <span className="max-w-[45%] shrink-0 truncate text-[0.75rem] text-muted-foreground">
                      {hit.context}
                    </span>
                  </span>
                  <Snippet hit={hit} />
                </div>
              );
            })}
          </div>
        ))}
        {ready && results.data?.length === RESULTS_MAX ? (
          <p className="mx-2 text-[0.75rem] text-muted-foreground">{t('search.limit')}</p>
        ) : null}
      </div>
      <p className="border-t border-border pt-2 text-[0.75rem] text-muted-foreground">
        {t('search.keys')}
      </p>
    </div>
  );
}

/**
 * Busca no projeto inteiro: o item "Buscar" da barra lateral e o atalho
 * Ctrl+K, de qualquer tela do projeto (inclusive com o editor em foco).
 */
export function ProjectSearch({
  projectId,
  triggerClassName,
}: {
  projectId: string;
  triggerClassName: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button
        type="button"
        className={cn(triggerClassName, 'w-full justify-between')}
        aria-keyshortcuts="Control+K"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        <span>{t('nav.search')}</span>
        <span aria-hidden="true" className="text-[0.6875rem] text-sidebar-foreground/70">
          {t('search.shortcut')}
        </span>
      </button>
      {open ? (
        <DialogContent
          className="top-[12vh] max-w-2xl translate-y-0 gap-4"
          title={t('search.title')}
          description={t('search.description')}
        >
          <SearchBody
            projectId={projectId}
            onDone={() => {
              setOpen(false);
            }}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
