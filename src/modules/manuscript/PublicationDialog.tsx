import { Link } from '@tanstack/react-router';
import { BookOpen, FileDown, FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { flushAllSessions, hasUnsavedSessions } from '@/modules/writing/sessions';
import {
  commands,
  toAppError,
  type BookOutline,
  type PublicationOptions,
  type PublicationPreview,
} from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTrigger } from '@/shared/ui/dialog';
import { Field, Select } from '@/shared/ui/field';
import { ErrorState } from '@/shared/ui/states';

interface Props {
  projectId: string;
  outline: BookOutline;
}

export function PublicationDialog(props: Props) {
  const { t } = useTranslation();
  const available = props.outline.nodes.some((n) => n.kind === 'chapter');
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!available}>
          <FileDown aria-hidden="true" />
          {t('publication.open')}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t('publication.title')}
        description={props.outline.book.title}
        className="w-[calc(100vw-3rem)] max-w-5xl gap-4 break-words"
      >
        <PublicationWorkspace {...props} />
      </DialogContent>
    </Dialog>
  );
}

type Stage = 'generateBusy' | 'choosing' | 'writing';

function PublicationWorkspace({ projectId, outline }: Props) {
  const { t } = useTranslation();
  const bookId = outline.book.id;
  const chapters = outline.nodes.filter((n) => n.kind === 'chapter');
  const [options, setOptions] = useState<PublicationOptions>({
    bookId,
    chapters: null,
    sceneTitles: false,
  });
  const [review, setReview] = useState<PublicationPreview | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const request = useRef<string | null>(null);
  const range = options.chapters;
  const first = chapters.findIndex((c) => c.id === range?.first);
  const busy = stage !== null;

  useEffect(
    () => () => {
      const id = request.current;
      request.current = null;
      if (id) void commands.publicationCancel(id).catch(() => undefined);
    },
    [],
  );

  function change(patch: Partial<PublicationOptions>) {
    setOptions({ ...options, ...patch });
    setReview(null);
    setError(null);
    setMessage('');
    setSaved(null);
  }

  async function run(preview: PublicationPreview | null) {
    if (request.current) return;
    const id = crypto.randomUUID();
    request.current = id;
    setError(null);
    setSaved(null);
    setMessage('');
    setStage(preview ? 'choosing' : 'generateBusy');
    if (!preview) setReview(null);
    try {
      await flushAllSessions();
      if (request.current !== id) return;
      if (hasUnsavedSessions()) {
        setReview(null);
        setMessage(t('publication.unsaved'));
        return;
      }
      if (!preview) {
        const result = await commands.publicationPreview(projectId, options);
        if (request.current === id) setReview(result);
        return;
      }
      const file = await commands.publicationExport(
        projectId,
        options,
        preview.reviewId,
        id,
        () => {
          if (request.current === id) setStage('writing');
        },
      );
      if (request.current !== id) return;
      setMessage(file ? t('publication.saved', { file }) : t('publication.cancelled'));
      if (file) setSaved(id);
    } catch (reason) {
      const problem = toAppError(reason);
      if (problem.code !== 'PUBLICATION_DESTINATION' && problem.code !== 'IO') setReview(null);
      setError(problem);
    } finally {
      if (request.current === id) {
        request.current = null;
        setStage(null);
      }
    }
  }

  return (
    <>
      <div className="grid shrink-0 gap-5 md:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 text-sm">
            <legend className="mb-3 font-medium">{t('publication.contents')}</legend>
            <label className="flex items-center gap-2">
              <input
                className="accent-primary"
                type="radio"
                name="publication"
                checked={!range}
                onChange={() => {
                  change({ chapters: null });
                }}
              />
              {t('publication.whole')}
            </label>
            <label className="flex items-center gap-2">
              <input
                className="accent-primary"
                type="radio"
                name="publication"
                checked={!!range}
                onChange={() => {
                  const start = chapters.at(0);
                  const end = chapters.at(-1);
                  if (start && end) change({ chapters: { first: start.id, last: end.id } });
                }}
              />
              {t('publication.excerpt')}
            </label>
            {range ? (
              <>
                {(['first', 'last'] as const).map((key) => (
                  <Field key={key} label={t(`publication.${key}`)}>
                    {(control) => (
                      <Select
                        {...control}
                        value={range[key]}
                        onChange={(event) => {
                          const next = { ...range, [key]: event.target.value };
                          if (
                            key === 'first' &&
                            chapters.findIndex((n) => n.id === next.last) <
                              event.target.selectedIndex
                          )
                            next.last = next.first;
                          change({ chapters: next });
                        }}
                      >
                        {chapters.map((node, i) => (
                          <option
                            key={node.id}
                            value={node.id}
                            disabled={key === 'last' && i < first}
                          >
                            {i + 1} · {node.title || t('structure.untitled.chapter')}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                ))}
                <p className="text-[0.8125rem] text-muted-foreground">{t('publication.partial')}</p>
              </>
            ) : null}
            <label className="flex items-center gap-2">
              <input
                className="accent-primary"
                type="checkbox"
                checked={options.sceneTitles}
                onChange={(event) => {
                  change({ sceneTitles: event.target.checked });
                }}
              />
              {t('publication.titles')}
            </label>
          </fieldset>
          <p className="border-t border-border pt-3 text-[0.8125rem] text-muted-foreground">
            {t('publication.privacy')}
          </p>
          {review ? <Contents outline={outline} projectId={projectId} review={review} /> : null}
        </div>
        <Proof review={review} />
      </div>
      {error ? <ErrorState error={error} /> : null}
      <DialogFooter className="flex-wrap items-center border-t border-border pt-4">
        <p role="status" className="mr-auto min-w-0 text-sm">
          {stage ? t(`publication.${stage}`) : message}
        </p>
        {saved ? (
          <Button
            variant="outline"
            onClick={() => void commands.publicationReveal(saved).catch(setError)}
          >
            <FolderOpen aria-hidden="true" />
            {t('publication.reveal')}
          </Button>
        ) : null}
        {stage === 'writing' ? (
          <Button
            variant="outline"
            onClick={() => {
              if (request.current) void commands.publicationCancel(request.current).catch(setError);
            }}
          >
            {t('publication.cancel')}
          </Button>
        ) : (
          <>
            <Button
              disabled={busy}
              variant={review ? 'outline' : 'default'}
              onClick={() => void run(null)}
            >
              {review ? t('publication.refresh') : t('publication.generate')}
            </Button>
            <Button disabled={busy || !review?.canExport} onClick={() => void run(review)}>
              <FileDown aria-hidden="true" />
              {t('publication.export')}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

function Contents({ review, projectId, outline }: Props & { review: PublicationPreview }) {
  const { t } = useTranslation();
  const included = new Set(review.sections.map((s) => s.id));
  const empty = review.sections.filter((s) => s.empty);
  return (
    <div className="flex flex-col gap-2 text-[0.8125rem]">
      {empty.length ? (
        <div className="rounded-md border border-border p-2">
          <p className="font-medium">{t('publication.empty')}</p>
          <ul className="max-h-28 overflow-auto">
            {empty.map((item) => (
              <li key={item.id}>
                <Link
                  className="underline underline-offset-2"
                  to="/projects/$projectId/books/$bookId/write/$nodeId"
                  params={{ projectId, bookId: outline.book.id, nodeId: item.id }}
                >
                  {t(`structure.kinds.${item.kind}`)} ·{' '}
                  {item.title || t(`structure.untitled.${item.kind}`)}
                </Link>
              </li>
            ))}
          </ul>
          {!review.canExport ? <p role="alert">{t('publication.blocked')}</p> : null}
        </div>
      ) : null}
      <details>
        <summary className="cursor-pointer font-medium">
          {t('publication.included')} ({review.sections.length})
        </summary>
        <ol className="max-h-36 overflow-auto">
          {review.sections.map((item) => (
            <li key={item.id}>
              {t(`structure.kinds.${item.kind}`)} ·{' '}
              {item.title || t(`structure.untitled.${item.kind}`)}
            </li>
          ))}
        </ol>
      </details>
      {review.omittedChapters ? (
        <details>
          <summary className="cursor-pointer font-medium">
            {t('publication.omitted')} ({review.omittedChapters})
          </summary>
          <ul className="max-h-32 overflow-auto">
            {outline.nodes
              .filter((n) => n.kind === 'chapter' && !included.has(n.id))
              .map((n) => (
                <li key={n.id}>{n.title || t('structure.untitled.chapter')}</li>
              ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function Proof({ review }: { review: PublicationPreview | null }) {
  const { t } = useTranslation();
  const [zoom, setZoom] = useState('100');
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{t('publication.preview')}</h3>
        <Select
          aria-label={t('publication.zoom')}
          className="h-8 w-24"
          value={zoom}
          onChange={(event) => {
            setZoom(event.target.value);
          }}
        >
          {[80, 100, 125, 150, 200].map((n) => (
            <option key={n} value={n}>
              {n}%
            </option>
          ))}
        </Select>
      </div>
      <div className="h-[clamp(16rem,45vh,36rem)] rounded-md border border-border bg-background">
        {review ? (
          <pre
            key={review.reviewId}
            tabIndex={0}
            aria-label={t('publication.preview')}
            className="h-full overflow-auto rounded-md p-6 font-serif leading-relaxed break-words whitespace-pre-wrap text-foreground select-text focus-visible:ring-2 focus-visible:ring-ring"
            style={{ fontSize: zoom + '%' }}
          >
            {review.text}
          </pre>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-muted-foreground">
            <BookOpen aria-hidden="true" className="size-8" strokeWidth={1.5} />
            <p className="max-w-xs">{t('publication.prompt')}</p>
          </div>
        )}
      </div>
      <div className="text-[0.8125rem] text-muted-foreground">
        {review ? (
          <p role="status">
            {review.words === 1
              ? t('publication.singleWord')
              : t('publication.words', { total: formatNumber(review.words) })}
          </p>
        ) : null}
        <p>{t('publication.plain')}</p>
      </div>
    </section>
  );
}
