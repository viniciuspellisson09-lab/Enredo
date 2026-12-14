import { Link } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, BookOpen, FileDown, FolderOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  defaultEditionInput,
  defaultLayout,
  isTextElement,
  templatePreset,
  toEditionInput,
} from '@/modules/manuscript/publication-defaults';
import { PublicationCoverDraft } from '@/modules/manuscript/PublicationCoverDraft';
import { PublicationCoverPanel } from '@/modules/manuscript/PublicationCoverPanel';
import { initialCover, trimSize } from '@/modules/manuscript/publication-cover';
import { PublicationReadingPreview } from '@/modules/manuscript/PublicationReadingPreview';
import { PublicationPdfProof } from '@/modules/manuscript/PublicationPdfProof';
import { PublicationLayoutPanel } from '@/modules/manuscript/PublicationLayoutPanel';
import { PublicationPrintPreview } from '@/modules/manuscript/PublicationPrintPreview';
import { flushAllSessions, hasUnsavedSessions } from '@/modules/writing/sessions';
import {
  commands,
  toAppError,
  type BookOutline,
  type ChapterRange,
  type EditorialElement,
  type EditorialElementKind,
  type PublicationEditionInput,
  type PublicationOptions,
  type ReadingPreview,
  type PdfOutput,
  type PublicationPreview,
  type PublicationTemplate,
} from '@/shared/api';
import { formatNumber } from '@/shared/lib/format';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogTrigger } from '@/shared/ui/dialog';
import { Field, Input, Select, Textarea } from '@/shared/ui/field';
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

type Stage = 'generateBusy' | 'choosing' | 'writing' | 'savingEdition';
type Tab = 'contents' | 'edition' | 'layout' | 'cover';
type Format = 'txt' | 'epub' | 'docx' | PdfOutput;
type Review = PublicationPreview | ReadingPreview;
const languages = ['pt-BR', 'pt-PT', 'en', 'es', 'fr', 'it', 'de'] as const;

function disableAll(list: EditorialElement[]): EditorialElement[] {
  return list.map((item) => ({ ...item, enabled: false }));
}

function reorder(list: EditorialElement[], index: number, delta: -1 | 1): EditorialElement[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = list.slice();
  const current = next[index];
  const other = next[target];
  if (!current || !other) return list;
  next[index] = other;
  next[target] = current;
  return next;
}

function PublicationWorkspace({ projectId, outline }: Props) {
  const { t } = useTranslation();
  const bookId = outline.book.id;
  const chapters = outline.nodes.filter((n) => n.kind === 'chapter');
  const [tab, setTab] = useState<Tab>('contents');
  const [edition, setEdition] = useState<PublicationEditionInput>(() => defaultEditionInput());
  const [dirty, setDirty] = useState(false);
  const [range, setRange] = useState<ChapterRange | null>(null);
  const [partialOpening, setPartialOpening] = useState<EditorialElement[] | null>(null);
  const [partialClosing, setPartialClosing] = useState<EditorialElement[] | null>(null);
  const [focusElement, setFocusElement] = useState<EditorialElementKind | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [language, setLanguage] = useState('pt-BR');
  const [includeFront, setIncludeFront] = useState(false);
  const [description, setDescription] = useState('');
  const [readingId, setReadingId] = useState<string | null>(null);
  const [format, setFormat] = useState<Format>('txt');
  const [pages, setPages] = useState(0);
  const [pdf, setPdf] = useState<{ id: string; data: ArrayBuffer } | null>(null);
  const [ready, setReady] = useState(false);
  const [low, setLow] = useState(false);
  const isEpub = format === 'epub';
  const isDocx = format === 'docx';
  const reading = isEpub || isDocx;
  const missingAlt = reading && includeFront && !!edition.cover?.front.crop && !description.trim();
  const proofId = readingId ?? pdf?.id;
  const proofReady = format === 'txt' || (reading ? !!readingId : !!pdf && ready);
  const isCover = format === 'front' || format === 'spread';
  const [pageIndex, setPageIndex] = useState(1);
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const request = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const first = chapters.findIndex((c) => c.id === range?.first);
  const busy = !loaded || stage !== null;

  useEffect(() => {
    let active = true;
    void commands
      .publicationEditionGet(projectId, bookId)
      .then((savedEdition) => {
        if (!active) return;
        setEdition(toEditionInput(savedEdition));
        setIncludeFront(!!savedEdition.cover);
        setLoaded(true);
      })
      .catch((reason: unknown) => {
        if (active) setError(toAppError(reason));
      });
    return () => {
      active = false;
    };
  }, [projectId, bookId]);

  useEffect(
    () => () => {
      const id = request.current;
      request.current = null;
      if (id) void commands.publicationCancel(id).catch(() => undefined);
    },
    [],
  );

  useEffect(
    () => () => {
      if (proofId) void commands.publicationCancel(proofId).catch(() => undefined);
    },
    [proofId],
  );

  function selectFormat(next: Format) {
    clearReview();
    setFormat(next);
    if (next === 'spread' || next === 'front') {
      setTab('cover');
      if (!edition.cover)
        updateEdition((prev) => ({ ...prev, cover: initialCover(outline.book.title, prev) }));
    } else if (tab === 'cover' || next === 'epub' || next === 'docx') setTab('contents');
  }

  function toggleFront(enabled: boolean) {
    setIncludeFront(enabled);
    if (enabled && !edition.cover)
      updateEdition((prev) => ({ ...prev, cover: initialCover(outline.book.title, prev) }));
    clearReview();
  }

  function clearReview() {
    setPdf(null);
    setReadingId(null);
    setReady(false);
    setLow(false);
    setReview(null);
    setError(null);
    setMessage('');
    setSaved(null);
  }

  function updateEdition(updater: (prev: PublicationEditionInput) => PublicationEditionInput) {
    setEdition((prev) => {
      const next = updater(prev);
      if (!next.cover) return next;
      const [width, height] = trimSize(next.layout);
      const measures = next.cover.measures;
      return {
        ...next,
        coverAssetId: next.cover.front.crop?.assetId ?? null,
        cover: {
          ...next.cover,
          width,
          height,
          measures:
            measures && prev.layout !== next.layout ? { ...measures, confirmedPages: 0 } : measures,
        },
      };
    });
    setDirty(true);
    clearReview();
  }

  function changeTemplate(next: PublicationTemplate) {
    const preset = templatePreset(next);
    updateEdition((prev) => ({
      ...prev,
      template: next,
      sceneTitles: preset.sceneTitles,
      opening: preset.opening,
      closing: preset.closing,
      layout: preset.layout,
    }));
    if (range) {
      setPartialOpening(disableAll(preset.opening));
      setPartialClosing(disableAll(preset.closing));
    }
  }

  function selectWholeBook() {
    setRange(null);
    setIncludeFront(!!edition.cover);
    setPartialOpening(null);
    setPartialClosing(null);
    clearReview();
  }

  function selectRange(next: ChapterRange) {
    if (!range) {
      setIncludeFront(false);
      setPartialOpening(disableAll(edition.opening));
      setPartialClosing(disableAll(edition.closing));
    }
    if (format === 'spread') setFormat('interior');
    setRange(next);
    clearReview();
  }

  function currentOptions(): PublicationOptions {
    return {
      bookId,
      chapters: range,
      sceneTitles: edition.sceneTitles,
      opening: range ? partialOpening : null,
      closing: range ? partialClosing : null,
    };
  }

  async function saveEditionOnly() {
    if (request.current) return;
    const id = crypto.randomUUID();
    request.current = id;
    setError(null);
    setMessage('');
    setStage('savingEdition');
    try {
      const persisted = await commands.publicationEditionSave(projectId, bookId, edition);
      if (request.current !== id) return;
      setEdition(toEditionInput(persisted));
      setDirty(false);
      setMessage(t('publication.edition.saved'));
    } catch (reason) {
      if (request.current === id) setError(toAppError(reason));
    } finally {
      if (request.current === id) {
        request.current = null;
        setStage(null);
      }
    }
  }

  async function run(preview: Review | null) {
    if (missingAlt) {
      setTab('cover');
      return;
    }
    if (request.current) return;
    const id = crypto.randomUUID();
    request.current = id;
    setError(null);
    setSaved(null);
    setMessage('');
    setStage(preview ? 'choosing' : 'generateBusy');
    if (!preview) clearReview();
    try {
      await flushAllSessions();
      if (request.current !== id) return;
      if (hasUnsavedSessions()) {
        clearReview();
        setMessage(t('publication.unsaved'));
        return;
      }
      if (!preview && dirty) {
        const persisted = await commands.publicationEditionSave(projectId, bookId, edition);
        if (request.current !== id) return;
        setEdition(toEditionInput(persisted));
        setDirty(false);
      }
      const options = currentOptions();
      if (!preview) {
        if (reading) {
          const prepare = isDocx ? commands.publicationDocx : commands.publicationEpub;
          const result = await prepare(
            projectId,
            options,
            {
              language,
              coverDescription: includeFront ? description.trim() : null,
            },
            id,
          );
          if (request.current !== id) {
            void commands.publicationCancel(id).catch(() => undefined);
            return;
          }
          setReview(result);
          if (result.canExport) setReadingId(id);
          else setTab('contents');
          return;
        }
        const result = await commands.publicationPreview(projectId, options);
        if (request.current === id) {
          setReview(result);
          setPageIndex(1);
          const count = result.print.totalPages;
          if (!range) setPages(count);
          if (!result.canExport) {
            setTab('contents');
            return;
          }
          if (format === 'txt') return;
          const m = edition.cover?.measures;
          if (
            format === 'spread' &&
            (!m ||
              m.spine < 0.1 ||
              m.spine > 100 ||
              m.bleed < 0 ||
              m.bleed > 25 ||
              m.confirmedPages !== count)
          ) {
            setTab('cover');
            return;
          }
          const data = await commands.publicationPdf(
            projectId,
            options,
            result.reviewId,
            id,
            format,
            setLow,
          );
          if (request.current === id) setPdf({ id, data });
          else void commands.publicationCancel(id).catch(() => undefined);
        }
        return;
      }
      if (!proofReady) return;
      const file = await commands.publicationExport(
        projectId,
        options,
        preview.reviewId,
        id,
        () => {
          if (request.current === id) setStage('writing');
        },
        ...(proofId ? [proofId] : []),
      );
      if (request.current !== id) return;
      setMessage(file ? t('publication.saved', { file }) : t('publication.cancelled'));
      if (file) setSaved(id);
    } catch (reason) {
      if (request.current !== id) return;
      const problem = toAppError(reason);
      if (problem.code !== 'PUBLICATION_DESTINATION' && problem.code !== 'IO') clearReview();
      setError(problem);
    } finally {
      if (request.current === id) {
        request.current = null;
        setStage(null);
      }
    }
  }

  function jumpToElement(kind: EditorialElementKind) {
    setTab('edition');
    setFocusElement(kind);
  }

  const activeOpening = range ? (partialOpening ?? disableAll(edition.opening)) : edition.opening;
  const activeClosing = range ? (partialClosing ?? disableAll(edition.closing)) : edition.closing;

  function toggleElement(
    group: 'opening' | 'closing',
    kind: EditorialElementKind,
    enabled: boolean,
  ) {
    const update = (list: EditorialElement[]) =>
      list.map((item) => (item.kind === kind ? { ...item, enabled } : item));
    if (range) {
      if (group === 'opening') {
        setPartialOpening(update(activeOpening));
      } else {
        setPartialClosing(update(activeClosing));
      }
      clearReview();
      return;
    }
    updateEdition((prev) => ({
      ...prev,
      [group]: update(prev[group]),
    }));
  }

  function moveElement(group: 'opening' | 'closing', index: number, delta: -1 | 1) {
    if (range) {
      if (group === 'opening') {
        setPartialOpening(reorder(activeOpening, index, delta));
      } else {
        setPartialClosing(reorder(activeClosing, index, delta));
      }
      clearReview();
      return;
    }
    updateEdition((prev) => ({
      ...prev,
      [group]: reorder(prev[group], index, delta),
    }));
  }

  return (
    <>
      <div className="grid shrink-0 gap-5 md:grid-cols-[19rem_minmax(0,1fr)]">
        <div className="flex max-h-[clamp(18rem,56vh,40rem)] min-w-0 flex-col gap-3 overflow-y-auto pr-1">
          <Field
            label={t('publication.pdf.format')}
            hint={range && !reading ? t('publication.pdf.partial') : ''}
          >
            {(control) => (
              <Select
                {...control}
                value={format}
                disabled={busy}
                onChange={(e) => {
                  selectFormat(e.target.value as Format);
                }}
              >
                {(['txt', 'epub', 'docx', 'interior', 'front', 'spread'] as const).map((key) => (
                  <option key={key} value={key} disabled={key === 'spread' && !!range}>
                    {t(`publication.pdf.${key}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div
            role="tablist"
            aria-label={t('publication.title')}
            className={`grid gap-1 rounded-md border border-border bg-muted/40 p-1 ${isEpub ? 'grid-cols-3' : 'grid-cols-[1fr_0.85fr_1.1fr_0.7fr]'}`}
          >
            {(['contents', 'edition', 'layout', 'cover'] as const)
              .filter((item) => !isEpub || item !== 'layout')
              .map((item, idx, visibleTabs) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  tabIndex={tab === item ? 0 : -1}
                  disabled={busy}
                  aria-selected={tab === item}
                  onKeyDown={(event) => {
                    const last = visibleTabs.length - 1;
                    let nextIdx: number | null = null;
                    if (event.key === 'ArrowRight') nextIdx = idx === last ? 0 : idx + 1;
                    else if (event.key === 'ArrowLeft') nextIdx = idx === 0 ? last : idx - 1;
                    else if (event.key === 'Home') nextIdx = 0;
                    else if (event.key === 'End') nextIdx = last;
                    if (nextIdx === null) return;
                    event.preventDefault();
                    const nextTab = visibleTabs[nextIdx];
                    if (!nextTab) return;
                    if (nextTab === 'cover' && !isCover && !reading) selectFormat('front');
                    else setTab(nextTab);
                    const buttons =
                      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                        '[role="tab"]',
                      );
                    buttons?.[nextIdx]?.focus();
                  }}
                  onClick={() => {
                    if (item === 'cover' && !isCover && !reading) selectFormat('front');
                    else setTab(item);
                  }}
                  className={
                    tab === item
                      ? 'rounded bg-background px-0.5 py-1.5 text-xs font-medium text-foreground shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring'
                      : 'rounded px-0.5 py-1.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring'
                  }
                >
                  {t(`publication.tabs.${item}`)}
                </button>
              ))}
          </div>

          {reading && tab === 'contents' ? (
            <Field label={t('publication.epub.language')} hint={t('publication.epub.languageHint')}>
              {(control) => (
                <Select
                  {...control}
                  disabled={busy}
                  value={language}
                  onChange={(event) => {
                    setLanguage(event.target.value);
                    clearReview();
                  }}
                >
                  {languages.map((key) => (
                    <option key={key} value={key}>
                      {t(`publication.epub.languages.${key}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ) : null}
          {reading && (tab === 'cover' || tab === 'contents') ? (
            <fieldset disabled={busy} className="flex min-w-0 flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={includeFront}
                  onChange={(e) => {
                    toggleFront(e.target.checked);
                  }}
                />
                {t('publication.epub.includeCover')}
              </label>
              {includeFront && tab === 'cover' ? (
                <Field
                  label={t('publication.epub.description')}
                  hint={t('publication.epub.altHint')}
                  error={missingAlt ? t('publication.epub.required') : undefined}
                >
                  {(control) => (
                    <Textarea
                      {...control}
                      maxLength={1000}
                      className="min-h-16"
                      value={description}
                      onChange={(e) => {
                        setDescription(e.target.value);
                        clearReview();
                      }}
                    />
                  )}
                </Field>
              ) : includeFront ? (
                <button
                  type="button"
                  className="rounded-sm text-left text-xs underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setTab('cover');
                  }}
                >
                  {missingAlt ? t('publication.epub.required') : t('publication.epub.edit')}
                </button>
              ) : null}
            </fieldset>
          ) : null}

          {tab === 'contents' ? (
            <>
              <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3 text-sm">
                <legend className="mb-2 font-medium">{t('publication.contents')}</legend>
                <label className="flex items-center gap-2">
                  <input
                    className="accent-primary"
                    type="radio"
                    name="publication"
                    checked={!range}
                    onChange={selectWholeBook}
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
                      if (start && end) selectRange({ first: start.id, last: end.id });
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
                              selectRange(next);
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
                    <p className="text-[0.8125rem] text-muted-foreground">
                      {t('publication.partial')}
                    </p>
                  </>
                ) : null}
                <label className="flex items-center gap-2">
                  <input
                    className="accent-primary"
                    type="checkbox"
                    checked={edition.sceneTitles}
                    onChange={(event) => {
                      updateEdition((prev) => ({ ...prev, sceneTitles: event.target.checked }));
                    }}
                  />
                  {t('publication.titles')}
                </label>
              </fieldset>
              <p className="border-t border-border pt-3 text-[0.8125rem] text-muted-foreground">
                {t('publication.privacy')}
              </p>
              {review && (!isCover || !review.canExport) ? (
                <Contents
                  outline={outline}
                  projectId={projectId}
                  review={review}
                  onEditElement={jumpToElement}
                  onSelectPage={setPageIndex}
                />
              ) : null}
            </>
          ) : tab === 'edition' ? (
            <EditionPanel
              busy={busy}
              dirty={dirty}
              edition={edition}
              partial={range !== null}
              opening={activeOpening}
              closing={activeClosing}
              focusElement={focusElement}
              onFocused={() => {
                setFocusElement(null);
              }}
              onTemplateChange={changeTemplate}
              onAuthorChange={(author) => {
                updateEdition((prev) => ({ ...prev, author }));
              }}
              onToggle={toggleElement}
              onMove={moveElement}
              onTextChange={(kind, value) => {
                updateEdition((prev) => ({
                  ...prev,
                  texts: { ...prev.texts, [kind]: value },
                }));
              }}
              onSave={() => void saveEditionOnly()}
            />
          ) : tab === 'cover' && reading && !includeFront ? (
            <p className="text-sm text-muted-foreground">{t('publication.epub.noCover')}</p>
          ) : tab === 'cover' && edition.cover ? (
            <>
              <PublicationCoverPanel
                projectId={projectId}
                cover={edition.cover}
                pages={pages}
                busy={busy}
                spread={format === 'spread'}
                digital={reading}
                onChange={(cover) => {
                  if (cover.front.crop?.assetId !== edition.cover?.front.crop?.assetId)
                    setDescription('');
                  updateEdition((prev) => ({ ...prev, cover }));
                }}
              />
              <Button
                variant="outline"
                disabled={busy || !dirty}
                onClick={() => void saveEditionOnly()}
              >
                {t('publication.edition.save')}
              </Button>
            </>
          ) : (
            <PublicationLayoutPanel
              revision={isDocx}
              layout={edition.layout}
              busy={busy}
              onChange={(layout) => {
                updateEdition((prev) => ({ ...prev, layout }));
              }}
              onResetPreset={() => {
                updateEdition((prev) => ({ ...prev, layout: defaultLayout(prev.template) }));
              }}
            />
          )}
        </div>
        {format === 'txt' ? (
          <Proof
            review={review && 'print' in review ? review : null}
            pageIndex={pageIndex}
            onPageIndexChange={setPageIndex}
          />
        ) : review && 'spine' in review && review.canExport ? (
          <PublicationReadingPreview
            key={readingId}
            book={review}
            layout={isDocx ? edition.layout : null}
          />
        ) : pdf && review && 'print' in review ? (
          <PublicationPdfProof
            key={pdf.id}
            data={pdf.data}
            pageIndex={pageIndex}
            onPageIndexChange={setPageIndex}
            onReady={setReady}
            low={low}
            text={
              isCover
                ? [
                    ...(format === 'spread' ? (edition.cover?.back?.labels ?? []) : []),
                    ...(edition.cover?.front.labels ?? []),
                  ]
                    .map((l) => l.text)
                    .join('\n\n')
                : review.text
            }
          />
        ) : (isCover || (reading && tab === 'cover' && includeFront)) &&
          edition.cover &&
          review?.canExport !== false ? (
          <PublicationCoverDraft
            projectId={projectId}
            cover={edition.cover}
            spread={format === 'spread'}
            pending={review && format === 'spread' && !busy ? pages : 0}
          />
        ) : (
          <div className="flex h-[clamp(20rem,56vh,40rem)] flex-col items-center justify-center gap-4 rounded-md border border-border p-6 text-center text-muted-foreground">
            <BookOpen aria-hidden="true" className="size-8" strokeWidth={1.5} />
            <p className="max-w-xs" role="status">
              {review && !review.canExport
                ? t('publication.blocked')
                : reading
                  ? t(isDocx ? 'publication.docx.prompt' : 'publication.epub.prompt')
                  : t('publication.pdf.prompt')}
            </p>
          </div>
        )}
      </div>
      {error ? <ErrorState error={error} /> : null}
      <DialogFooter className="flex-wrap items-center border-t border-border pt-4">
        <p role="status" className="mr-auto min-w-0 text-sm">
          {stage === 'savingEdition'
            ? t('publication.edition.saving')
            : stage
              ? t(`publication.${stage}`)
              : message}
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
              disabled={busy || (missingAlt && tab === 'cover')}
              variant={review ? 'outline' : 'default'}
              onClick={() => void run(null)}
            >
              {review ? t('publication.refresh') : t('publication.generate')}
            </Button>
            <Button
              disabled={busy || !review?.canExport || !proofReady}
              onClick={() => void run(review)}
            >
              <FileDown aria-hidden="true" />
              {t(
                format === 'txt'
                  ? 'publication.export'
                  : reading
                    ? isDocx
                      ? 'publication.docx.export'
                      : 'publication.epub.export'
                    : 'publication.pdf.export',
              )}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

interface EditionPanelProps {
  busy: boolean;
  dirty: boolean;
  edition: PublicationEditionInput;
  partial: boolean;
  opening: EditorialElement[];
  closing: EditorialElement[];
  focusElement: EditorialElementKind | null;
  onFocused: () => void;
  onTemplateChange: (template: PublicationTemplate) => void;
  onAuthorChange: (author: string) => void;
  onToggle: (group: 'opening' | 'closing', kind: EditorialElementKind, enabled: boolean) => void;
  onMove: (group: 'opening' | 'closing', index: number, delta: -1 | 1) => void;
  onTextChange: (kind: keyof PublicationEditionInput['texts'], value: string) => void;
  onSave: () => void;
}

function EditionPanel({
  busy,
  dirty,
  edition,
  partial,
  opening,
  closing,
  focusElement,
  onFocused,
  onTemplateChange,
  onAuthorChange,
  onToggle,
  onMove,
  onTextChange,
  onSave,
}: EditionPanelProps) {
  const { t } = useTranslation();
  const fieldRefs = useRef<Partial<Record<EditorialElementKind, HTMLTextAreaElement | null>>>({});

  useEffect(() => {
    if (!focusElement) return;
    const node = fieldRefs.current[focusElement];
    if (node) {
      node.focus();
      onFocused();
    }
  }, [focusElement, onFocused]);

  function renderGroup(group: 'opening' | 'closing', list: EditorialElement[]) {
    return (
      <fieldset disabled={busy} className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{t(`publication.edition.${group}`)}</legend>
        {list.map((item, index) => {
          const name = t(`publication.edition.elements.${item.kind}`);
          const textKind = isTextElement(item.kind) ? item.kind : null;
          return (
            <div
              key={item.kind}
              className="flex flex-col gap-1.5 rounded-md border border-border p-2"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <label className="flex min-w-0 items-center gap-2">
                  <input
                    className="accent-primary"
                    type="checkbox"
                    checked={item.enabled}
                    onChange={(event) => {
                      onToggle(group, item.kind, event.target.checked);
                    }}
                  />
                  <span className="truncate">{name}</span>
                </label>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    disabled={busy || index === 0}
                    aria-label={t('publication.edition.moveUp', { name })}
                    onClick={() => {
                      onMove(group, index, -1);
                    }}
                  >
                    <ArrowUp className="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    disabled={busy || index === list.length - 1}
                    aria-label={t('publication.edition.moveDown', { name })}
                    onClick={() => {
                      onMove(group, index, 1);
                    }}
                  >
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
              {textKind && item.enabled ? (
                <Textarea
                  ref={(node) => {
                    fieldRefs.current[item.kind] = node;
                  }}
                  aria-label={name}
                  className="min-h-16 text-xs"
                  placeholder={t(`publication.edition.placeholders.${textKind}`)}
                  value={edition.texts[textKind]}
                  onChange={(event) => {
                    onTextChange(textKind, event.target.value);
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </fieldset>
    );
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <Field label={t('publication.edition.template')} hint={t('publication.edition.templateHint')}>
        {(control) => (
          <Select
            {...control}
            disabled={busy}
            value={edition.template}
            onChange={(event) => {
              onTemplateChange(event.target.value as PublicationTemplate);
            }}
          >
            <option value="novel">{t('publication.edition.templates.novel')}</option>
            <option value="critique">{t('publication.edition.templates.critique')}</option>
          </Select>
        )}
      </Field>
      <Field label={t('publication.edition.author')} hint={t('publication.edition.authorHint')}>
        {(control) => (
          <Input
            {...control}
            disabled={busy}
            value={edition.author}
            onChange={(event) => {
              onAuthorChange(event.target.value);
            }}
          />
        )}
      </Field>
      {partial ? (
        <p className="rounded-md border border-border bg-muted/40 p-2 text-[0.8125rem] text-muted-foreground">
          {t('publication.edition.partialNote')}
        </p>
      ) : null}
      {renderGroup('opening', opening)}
      {renderGroup('closing', closing)}
      <Button type="button" variant="outline" disabled={busy || !dirty} onClick={onSave}>
        {t('publication.edition.save')}
      </Button>
    </div>
  );
}

function Contents({
  review,
  projectId,
  outline,
  onEditElement,
  onSelectPage,
}: Props & {
  review: Review;
  onEditElement: (kind: EditorialElementKind) => void;
  onSelectPage: (pageIndex: number) => void;
}) {
  const { t } = useTranslation();
  const included = new Set(review.sections.map((s) => s.id));
  const empty = review.sections.filter((s) => s.empty);
  return (
    <div className="flex flex-col gap-2 text-[0.8125rem]">
      {review.emptyElements.length ? (
        <div className="rounded-md border border-border p-2">
          <p className="font-medium">{t('publication.emptyElements')}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {review.emptyElements.map((kind) => {
              const name = t(`publication.edition.elements.${kind}`);
              return (
                <li key={kind}>
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() => {
                      onEditElement(kind);
                    }}
                  >
                    {t('publication.editElement', { name })}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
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
      {'toc' in review && review.toc.length ? (
        <details>
          <summary className="cursor-pointer font-medium">
            {t('publication.toc')} ({review.toc.length})
          </summary>
          <ol className="max-h-36 overflow-auto">
            {review.toc.map((entry) => (
              <li key={entry.id} className={entry.level > 0 ? 'pl-3' : undefined}>
                {entry.pageIndex !== null ? (
                  <button
                    type="button"
                    className="flex w-full items-baseline justify-between gap-2 text-left hover:underline"
                    onClick={() => {
                      if (entry.pageIndex !== null) onSelectPage(entry.pageIndex);
                    }}
                  >
                    <span>
                      {entry.number !== null ? `${String(entry.number)}. ` : ''}
                      {entry.title}
                    </span>
                    {entry.pageNumber !== null ? (
                      <span className="tabular-nums text-muted-foreground">
                        {t('publication.print.pageShort', { page: entry.pageNumber })}
                      </span>
                    ) : null}
                  </button>
                ) : (
                  <>
                    {entry.number !== null ? `${String(entry.number)}. ` : ''}
                    {entry.title}
                  </>
                )}
              </li>
            ))}
          </ol>
        </details>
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

function Proof({
  review,
  pageIndex,
  onPageIndexChange,
}: {
  review: PublicationPreview | null;
  pageIndex: number;
  onPageIndexChange: (index: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex h-[clamp(20rem,56vh,40rem)] flex-col rounded-md border border-border bg-background p-3">
        {review ? (
          <PublicationPrintPreview
            key={review.reviewId}
            print={review.print}
            text={review.text}
            toc={review.toc}
            pageIndex={pageIndex}
            onPageIndexChange={onPageIndexChange}
          />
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
