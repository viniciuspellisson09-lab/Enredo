import { ArrowUpRight, BookOpenText, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { commands, type ContextRequest, type ContextReview, type SearchKind } from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/shared/ui/dialog';
import { Field, Input, Select } from '@/shared/ui/field';
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states';

import { useOpenSource } from './use-open-source';

interface DocumentHost {
  nodeId: string;
  saveNow: () => Promise<boolean>;
  selection: () => string | null;
}

interface Props {
  projectId: string;
  document?: DocumentHost;
  triggerClassName?: string;
}

const kinds: SearchKind[] = ['node', 'entity', 'note', 'thread', 'card'];
interface Removed {
  key: string;
  title: string;
}

function Review({ projectId, document, onClose }: Props & { onClose: () => void }) {
  const { t } = useTranslation();
  const openSource = useOpenSource(projectId, onClose);
  const [selection] = useState(() => document?.selection() ?? null);
  const [includeCurrent, setIncludeCurrent] = useState(!!document);
  const [scope, setScope] = useState<SearchKind[]>(document ? [] : kinds);
  const [query, setQuery] = useState('');
  const [budget, setBudget] = useState(3072);
  const [removed, setRemoved] = useState<Removed[]>([]);
  const [review, setReview] = useState<ContextReview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [unsaved, setUnsaved] = useState(false);
  const searchable = scope.length > 0 && /[\p{L}\p{N}]/u.test(query);
  const linked = !!document && scope.some((kind) => kind !== 'node');
  const ready = includeCurrent || linked || searchable;

  async function collect(exclusions: Removed[]) {
    if (loading) return;
    setLoading(true);
    setError(null);
    setUnsaved(false);
    setReview(null);
    setRemoved(exclusions);
    try {
      if (document && !(await document.saveNow())) {
        setUnsaved(true);
        return;
      }
      const request: ContextRequest = {
        nodeId: document?.nodeId ?? null,
        selection: includeCurrent ? selection : null,
        includeCurrent,
        kinds: scope,
        query: query.trim(),
        budget,
        excluded: exclusions.map((item) => item.key),
      };
      setReview(await commands.aiContextReview(projectId, request));
    } catch (reason) {
      setError(reason);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-0 gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) void collect(removed);
        }}
        onChange={() => {
          setReview(null);
          setError(null);
          setUnsaved(false);
        }}
      >
        <fieldset disabled={loading} className="flex min-w-0 flex-col gap-4">
          <Field
            label={t('aiContext.words')}
            hint={document ? t('aiContext.hint') : t('aiContext.projectHint')}
          >
            {(control) => (
              <Input
                {...control}
                type="search"
                maxLength={200}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
              />
            )}
          </Field>
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-2 font-medium">{t('aiContext.scope')}</legend>
            {document ? (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={includeCurrent}
                  className="size-4 accent-primary"
                  onChange={(event) => {
                    setIncludeCurrent(event.target.checked);
                  }}
                />
                {selection ? t('aiContext.selected') : t('aiContext.current')}
              </label>
            ) : null}
            {kinds.map((kind) => (
              <label key={kind} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  value={kind}
                  checked={scope.includes(kind)}
                  className="size-4 shrink-0 accent-primary"
                  onChange={(event) => {
                    setScope(
                      event.target.checked ? [...scope, kind] : scope.filter((k) => k !== kind),
                    );
                  }}
                />
                {document && kind === 'node' ? t('aiContext.other') : t(`search.groups.${kind}`)}
              </label>
            ))}
          </fieldset>
          <Field label={t('aiContext.limit')} hint={t('aiContext.reserve')}>
            {(control) => (
              <Select
                {...control}
                value={budget}
                onChange={(event) => {
                  setBudget(Number(event.target.value));
                }}
              >
                {[512, 1536, 3072].map((value) => (
                  <option key={value} value={value}>
                    {t('aiContext.option', { count: value })}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button type="submit" disabled={!ready}>
            {t('aiContext.collect')}
          </Button>
        </fieldset>
      </form>
      <section
        aria-label={t('aiContext.preview')}
        className="flex min-h-0 flex-col gap-3 border-border md:border-l md:pl-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
          <h3 className="font-serif text-base font-semibold">{t('aiContext.preview')}</h3>
          <span role="status" className="text-xs text-muted-foreground tabular-nums">
            {review
              ? t('aiContext.usage', {
                  used: formatNumber(review.tokens),
                  budget: formatNumber(budget),
                })
              : null}
          </span>
        </div>
        <div className="min-h-0 overflow-y-auto pr-2 md:max-h-[60vh]">
          {loading ? (
            <LoadingState label={t('aiContext.loading')} />
          ) : unsaved ? (
            <p role="alert">{t('aiContext.saveError')}</p>
          ) : error ? (
            <ErrorState error={error} onRetry={() => void collect(removed)} />
          ) : !review ? (
            <EmptyState title={t('aiContext.before')} />
          ) : !review.sources.length ? (
            <EmptyState title={t('aiContext.empty')} />
          ) : null}
          {review?.limited ? (
            <p className="mb-3 text-sm text-muted-foreground">{t('aiContext.limited')}</p>
          ) : null}
          <ol className="divide-y divide-border">
            {review?.sources.map((source, index) => {
              const { hit, key } = source;
              const title = hit.title || t('relationships.untitled');
              return (
                <li key={key} className="flex flex-col gap-2 py-4 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs break-words text-muted-foreground">
                        {t(`search.groups.${hit.kind}`)} · {t(`aiContext.reasons.${source.reason}`)}
                        {hit.context ? ' · ' + hit.context : ''}
                      </p>
                      <button
                        type="button"
                        aria-label={t('aiContext.open', {
                          reference: 'F' + String(index + 1),
                          title,
                        })}
                        onClick={() => {
                          openSource(hit);
                        }}
                        className="mt-1 rounded-sm text-left font-serif text-base font-semibold break-words text-foreground underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="mr-1 font-sans text-xs text-primary">F{index + 1}</span>{' '}
                        {title}
                        <ArrowUpRight aria-hidden="true" className="ml-1 inline size-4" />
                      </button>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('aiContext.remove', { title })}
                      onClick={() => void collect([...removed, { key, title }])}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                  {source.excerpt ? (
                    <blockquote className="border-l-2 border-border pl-3 font-serif leading-relaxed break-words whitespace-pre-wrap select-text">
                      {source.excerpt}
                    </blockquote>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {t('aiContext.option', { count: source.tokens })}
                    {source.truncated ? ' · ' + t('aiContext.cut') : ''}
                  </p>
                </li>
              );
            })}
          </ol>
          {removed.length ? (
            <div className="mt-4 border-t border-border pt-3">
              <h4 className="mb-2 text-sm font-medium">{t('aiContext.removed')}</h4>
              {removed.map((item) => (
                <Button
                  key={item.key}
                  size="sm"
                  variant="ghost"
                  disabled={loading}
                  className="max-w-full"
                  onClick={() => void collect(removed.filter((source) => source.key !== item.key))}
                >
                  <RotateCcw aria-hidden="true" />
                  <span className="truncate">{t('aiContext.restore', { title: item.title })}</span>
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

export function ContextDialog(props: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {props.triggerClassName ? (
          <button type="button" className={props.triggerClassName}>
            {t('aiContext.title')}
          </button>
        ) : (
          <Button variant="ghost" size="sm">
            <BookOpenText aria-hidden="true" />
            {t('aiContext.title')}
          </Button>
        )}
      </DialogTrigger>
      {open ? (
        <DialogContent
          className="max-w-[min(58rem,94vw)]"
          title={t('aiContext.title')}
          description={t('aiContext.description')}
        >
          <Review
            {...props}
            onClose={() => {
              setOpen(false);
            }}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
