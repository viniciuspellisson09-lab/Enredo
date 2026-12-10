import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEditorState, type Editor } from '@tiptap/react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useOutline } from '@/modules/manuscript';
import {
  commands,
  queryKeys,
  type BookReplace,
  type BookSearch,
  type SearchQuery,
} from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { cn } from '@/shared/lib/utils';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogClose, DialogContent, DialogFooter } from '@/shared/ui/dialog';
import { ErrorState } from '@/shared/ui/states';

import { updateFind, useFind } from './find-store';
import { refreshCounts } from './queries';
import {
  goToMatch,
  isSearchable,
  replaceAll,
  replaceCurrent,
  searchState,
  setSearch,
} from './search';

/** O que a barra precisa do editor aberto para substituir no livro. */
export interface FindHost {
  /** Salva o que estiver pendente. `false` se algo ficou sem salvar. */
  saveNow: () => Promise<boolean>;
  /** Lê de novo o texto aberto, depois que o núcleo o alterou. */
  reloadOpenText: () => Promise<void>;
}

class UnsavedText extends Error {}

function Toggle({
  label,
  pressed,
  onChange,
  children,
}: {
  label: string;
  pressed: boolean;
  onChange: (pressed: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={() => {
        onChange(!pressed);
      }}
      className={cn(
        'flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-xs font-semibold transition-colors outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring',
        pressed
          ? 'bg-secondary text-foreground'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      {children}
    </button>
  );
}

function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettled(value);
    }, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [value, delay]);
  return settled;
}

/** Resultados da busca no livro inteiro, com link para cada texto. */
function BookResults({
  projectId,
  bookId,
  nodeId,
  results,
}: {
  projectId: string;
  bookId: string;
  nodeId: string;
  results: UseQueryResult<BookSearch>;
}) {
  const { t } = useTranslation();
  const outline = useOutline(projectId, bookId);
  if (results.isPending && results.fetchStatus === 'idle') return null;
  if (results.isError) {
    return <ErrorState error={results.error} title={t('writing.find.book.error')} />;
  }
  if (!results.data) {
    return (
      <p className="text-[0.8125rem] text-muted-foreground">{t('writing.find.book.loading')}</p>
    );
  }
  if (results.data.total === 0) {
    return <p className="text-[0.8125rem] text-muted-foreground">{t('writing.find.none')}</p>;
  }
  const titleOf = (id: string) => {
    const node = outline.data?.nodes.find((item) => item.id === id);
    if (!node) return t('writing.find.book.unknown');
    return node.title || t(`structure.untitled.${node.kind}`);
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[0.8125rem] text-muted-foreground" data-testid="book-total">
        {t('writing.find.book.total', {
          count: results.data.total,
          formatted: formatNumber(results.data.total),
          where: t('writing.find.book.texts', { count: results.data.texts.length }),
        })}
      </p>
      <ul aria-label={t('writing.find.book.listLabel')} className="flex flex-col gap-1.5">
        {results.data.texts.map((text) => (
          <li key={text.nodeId}>
            <Link
              to="/projects/$projectId/books/$bookId/write/$nodeId"
              params={{ projectId, bookId, nodeId: text.nodeId }}
              aria-current={text.nodeId === nodeId ? 'page' : undefined}
              className="block rounded-md px-2 py-1.5 text-[0.8125rem] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-accent"
            >
              <span className="font-medium text-foreground">{titleOf(text.nodeId)}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                {t('writing.find.book.count', { count: text.count })}
              </span>
              {text.snippets.map((snippet, index) => (
                <span key={index} className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {snippet.before}
                  <mark className="rounded-[2px] bg-amber-300/50 px-0.5 text-foreground">
                    {snippet.matched}
                  </mark>
                  {snippet.after}
                </span>
              ))}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Localizar e substituir, no texto aberto ou no livro inteiro. */
export function FindBar({
  projectId,
  bookId,
  nodeId,
  editor,
  host,
}: {
  projectId: string;
  bookId: string;
  nodeId: string;
  editor: Editor;
  host: FindHost;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const find = useFind();
  const input = useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [replaced, setReplaced] = useState<BookReplace | null>(null);
  const query: SearchQuery = {
    text: find.text,
    matchCase: find.matchCase,
    wholeWord: find.wholeWord,
  };
  const bookQuery = useDebounced(query, 300);
  const bookResults = useQuery({
    queryKey: queryKeys.bookSearch(projectId, bookId, bookQuery),
    queryFn: () => commands.bookFind(projectId, bookId, bookQuery),
    enabled: find.scope === 'book' && isSearchable(bookQuery),
    refetchOnWindowFocus: false,
  });
  const bookTotal = bookResults.data;
  const counter = useEditorState({
    editor,
    selector: ({ editor: live }) => {
      const { matches, current } = searchState(live.state);
      return { total: matches.length, current };
    },
  });

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [find.focusRequest]);

  // Destaca as ocorrências no texto aberto enquanto a barra está aberta.
  const { text, matchCase, wholeWord } = find;
  useEffect(() => {
    setSearch(editor, text ? { text, matchCase, wholeWord } : null);
  }, [editor, text, matchCase, wholeWord]);
  useEffect(
    () => () => {
      setSearch(editor, null);
    },
    [editor],
  );

  const replaceInBook = useMutation({
    mutationFn: async () => {
      if (!(await host.saveNow())) throw new UnsavedText();
      return commands.bookReplace(projectId, bookId, query, find.replacement);
    },
    onSuccess: async (result) => {
      setReplaced(result);
      setConfirming(false);
      refreshCounts(queryClient, projectId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.bookSearches(projectId) });
      void queryClient.invalidateQueries({ queryKey: ['versions', projectId] });
      if (result.texts.some((item) => item.nodeId === nodeId)) await host.reloadOpenText();
    },
  });

  const close = () => {
    updateFind({ open: false });
    editor.commands.focus();
  };
  const inText = find.scope === 'text';

  return (
    <section
      role="search"
      aria-label={t('writing.find.label')}
      className="flex flex-col gap-2 border-b border-border bg-muted/30 px-6 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-md border border-border bg-background p-0.5">
          {(['text', 'book'] as const).map((scope) => (
            <button
              key={scope}
              type="button"
              aria-pressed={find.scope === scope}
              onClick={() => {
                updateFind({ scope });
              }}
              className={cn(
                'rounded-[5px] px-2 py-1 text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                find.scope === scope
                  ? 'bg-secondary text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`writing.find.scope.${scope}`)}
            </button>
          ))}
        </div>
        <input
          ref={input}
          type="text"
          aria-label={t('writing.find.text')}
          placeholder={t('writing.find.text')}
          value={find.text}
          maxLength={500}
          spellCheck={false}
          onChange={(event) => {
            updateFind({ text: event.target.value });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            } else if (event.key === 'Enter' && inText) {
              event.preventDefault();
              goToMatch(editor, counter.current + (event.shiftKey ? -1 : 1));
            }
          }}
          className="h-8 w-56 rounded-md border border-input bg-background px-2.5 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <span className="min-w-24 text-xs text-muted-foreground" data-testid="find-counter">
          {find.text
            ? counter.total === 0
              ? t('writing.find.none')
              : t('writing.find.counter', {
                  current: counter.current + 1,
                  total: counter.total,
                })
            : null}
        </span>
        <div className="flex items-center gap-0.5">
          <Toggle
            label={t('writing.find.matchCase')}
            pressed={find.matchCase}
            onChange={(pressed) => {
              updateFind({ matchCase: pressed });
            }}
          >
            Aa
          </Toggle>
          <Toggle
            label={t('writing.find.wholeWord')}
            pressed={find.wholeWord}
            onChange={(pressed) => {
              updateFind({ wholeWord: pressed });
            }}
          >
            <span className="underline underline-offset-2">ab</span>
          </Toggle>
          <Button
            variant="ghost"
            size="sm"
            className="size-8 p-0"
            aria-label={t('writing.find.previous')}
            title={`${t('writing.find.previous')} (Shift+Enter)`}
            disabled={counter.total === 0}
            onClick={() => {
              goToMatch(editor, counter.current - 1);
            }}
          >
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="size-8 p-0"
            aria-label={t('writing.find.next')}
            title={`${t('writing.find.next')} (Enter)`}
            disabled={counter.total === 0}
            onClick={() => {
              goToMatch(editor, counter.current + 1);
            }}
          >
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
        <button
          type="button"
          aria-label={t('writing.find.close')}
          onClick={close}
          className="ml-auto rounded-sm p-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          aria-label={t('writing.find.replacement')}
          placeholder={t('writing.find.replacement')}
          value={find.replacement}
          maxLength={500}
          onChange={(event) => {
            updateFind({ replacement: event.target.value });
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              close();
            }
          }}
          className="h-8 w-56 rounded-md border border-input bg-background px-2.5 text-[0.8125rem] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {inText ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={counter.total === 0}
              onClick={() => {
                replaceCurrent(editor, find.replacement);
              }}
            >
              {t('writing.find.replace')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={counter.total === 0}
              onClick={() => {
                replaceAll(editor, find.replacement);
              }}
            >
              {t('writing.find.replaceAll')}
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={!bookTotal || bookTotal.total === 0}
            onClick={() => {
              setReplaced(null);
              replaceInBook.reset();
              setConfirming(true);
            }}
          >
            {t('writing.find.book.replace')}
          </Button>
        )}
      </div>

      {inText ? null : (
        <div className="max-h-64 overflow-y-auto">
          {replaced ? (
            <p role="status" className="mb-2 text-[0.8125rem] text-foreground">
              {t('writing.find.book.done', {
                count: replaced.total,
                formatted: formatNumber(replaced.total),
                where: t('writing.find.book.texts', { count: replaced.texts.length }),
              })}
            </p>
          ) : null}
          <BookResults
            projectId={projectId}
            bookId={bookId}
            nodeId={nodeId}
            results={bookResults}
          />
        </div>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        {confirming && bookTotal ? (
          <DialogContent
            title={t('writing.find.book.confirmTitle')}
            description={t('writing.find.book.confirmDescription')}
          >
            <p className="text-[0.8125rem] text-foreground">
              {t('writing.find.book.confirmSummary', {
                count: bookTotal.total,
                formatted: formatNumber(bookTotal.total),
                where: t('writing.find.book.texts', { count: bookTotal.texts.length }),
                text: find.text,
                replacement: find.replacement,
              })}
            </p>
            {replaceInBook.error instanceof UnsavedText ? (
              <p role="alert" className="text-[0.8125rem] text-destructive">
                {t('writing.find.book.unsaved')}
              </p>
            ) : replaceInBook.error ? (
              <ErrorState error={replaceInBook.error} title={t('writing.find.book.replaceError')} />
            ) : null}
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="ghost">{t('writing.find.book.cancel')}</Button>
              </DialogClose>
              <Button
                variant="destructive"
                disabled={replaceInBook.isPending}
                onClick={() => {
                  replaceInBook.mutate();
                }}
              >
                {replaceInBook.isPending
                  ? t('writing.find.book.replacing')
                  : t('writing.find.book.confirm')}
              </Button>
            </DialogFooter>
          </DialogContent>
        ) : null}
      </Dialog>
    </section>
  );
}
