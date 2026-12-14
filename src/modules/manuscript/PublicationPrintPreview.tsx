import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { type KeyboardEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type {
  PrintBlock,
  PrintPage,
  PrintPreview,
  PrintRun,
  PublicationFont,
  PublicationLayout,
  TocEntry,
} from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Select } from '@/shared/ui/field';

interface Props {
  print: PrintPreview;
  text: string;
  toc: TocEntry[];
  pageIndex: number;
  onPageIndexChange: (index: number) => void;
}

type PreviewMode = 'print' | 'text';
type SpreadMode = 'single' | 'spread';

const MIN_ZOOM = 60;
const MAX_ZOOM = 150;
const ZOOM_STEP = 15;
const BASE_PX_PER_MM = 2.4;

function fontFamilyCss(font: PublicationFont): string {
  switch (font) {
    case 'literata':
      return "'Literata Variable', 'Literata', Georgia, serif";
    case 'ibmPlexSans':
      return "'IBM Plex Sans Variable', 'IBM Plex Sans', system-ui, sans-serif";
    case 'mono':
      return "ui-monospace, 'Cascadia Mono', 'Courier New', monospace";
  }
}

export function PublicationPrintPreview({ print, text, toc, pageIndex, onPageIndexChange }: Props) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<PreviewMode>('print');
  const [spread, setSpread] = useState<SpreadMode>('single');
  const [zoom, setZoom] = useState(100);
  const [textZoom, setTextZoom] = useState('100');

  const total = print.pages.length;
  const clamped = total > 0 ? Math.min(Math.max(pageIndex, 1), total) : 1;

  function stepPage(delta: -1 | 1) {
    if (total === 0) return;
    const step = spread === 'spread' ? delta * 2 : delta;
    onPageIndexChange(Math.min(Math.max(clamped + step, 1), total));
  }

  function jumpNextChapter() {
    const next = print.pages.find((p) => p.index > clamped && p.isChapterFirstPage);
    if (next) {
      onPageIndexChange(next.index);
      return;
    }
    const first = print.pages.find((p) => p.isChapterFirstPage);
    if (first) onPageIndexChange(first.index);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (mode !== 'print') return;
    if (event.key === 'ArrowRight' || event.key === 'PageDown') {
      event.preventDefault();
      stepPage(1);
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
      event.preventDefault();
      stepPage(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      onPageIndexChange(1);
    } else if (event.key === 'End' && total > 0) {
      event.preventDefault();
      onPageIndexChange(total);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP));
    } else if (event.key === '-') {
      event.preventDefault();
      setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP));
    }
  }

  const visiblePages = selectVisiblePages(print.pages, clamped, spread);
  const pxPerMm = BASE_PX_PER_MM * (zoom / 100);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div
          className="inline-flex rounded-sm border border-border bg-surface p-0.5"
          role="tablist"
          aria-label={t('publication.print.modePrint')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'print'}
            className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium ${
              mode === 'print'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => {
              setMode('print');
            }}
          >
            <BookOpen className="size-3.5" aria-hidden="true" />
            {t('publication.print.modePrint')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'text'}
            className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium ${
              mode === 'text'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => {
              setMode('text');
            }}
          >
            <FileText className="size-3.5" aria-hidden="true" />
            {t('publication.print.modeText')}
          </button>
        </div>

        {mode === 'print' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-sm border border-border bg-surface p-0.5 text-xs">
              <button
                type="button"
                aria-pressed={spread === 'single'}
                className={`rounded-sm px-2 py-0.5 ${
                  spread === 'single'
                    ? 'bg-background font-medium text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                onClick={() => {
                  setSpread('single');
                }}
              >
                {t('publication.print.singlePage')}
              </button>
              <button
                type="button"
                aria-pressed={spread === 'spread'}
                className={`rounded-sm px-2 py-0.5 ${
                  spread === 'spread'
                    ? 'bg-background font-medium text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                onClick={() => {
                  setSpread('spread');
                }}
              >
                {t('publication.print.spreadPages')}
              </button>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('publication.print.zoomOut')}
                disabled={zoom <= MIN_ZOOM}
                onClick={() => {
                  setZoom((z) => Math.max(MIN_ZOOM, z - ZOOM_STEP));
                }}
              >
                <Minus className="size-3.5" aria-hidden="true" />
              </Button>
              <span className="min-w-10 text-center text-xs tabular-nums text-muted-foreground">
                {zoom}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('publication.print.zoomIn')}
                disabled={zoom >= MAX_ZOOM}
                onClick={() => {
                  setZoom((z) => Math.min(MAX_ZOOM, z + ZOOM_STEP));
                }}
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t('publication.print.zoomReset')}
                onClick={() => {
                  setZoom(100);
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : (
          <Select
            aria-label={t('publication.zoom')}
            className="h-8 w-24"
            value={textZoom}
            onChange={(event) => {
              setTextZoom(event.target.value);
            }}
          >
            {[80, 100, 125, 150, 200].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </Select>
        )}
      </div>

      {mode === 'print' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('publication.print.previousPage')}
                disabled={clamped <= 1}
                onClick={() => {
                  stepPage(-1);
                }}
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </Button>
              <span className="min-w-28 text-center tabular-nums text-foreground">
                {t('publication.print.pageCounter', { current: clamped, total })}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t('publication.print.nextPage')}
                disabled={clamped >= total}
                onClick={() => {
                  stepPage(1);
                }}
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
              {print.pages.some((p) => p.isChapterFirstPage) && (
                <Button type="button" variant="ghost" size="sm" onClick={jumpNextChapter}>
                  {t('publication.print.jumpChapter')}
                </Button>
              )}
            </div>
            <span className="text-muted-foreground">
              {print.pageWidthMm} × {print.pageHeightMm} mm · {t('publication.print.keyboardHint')}
            </span>
          </div>

          <div
            tabIndex={0}
            aria-label={t('publication.print.modePrint')}
            onKeyDown={handleKeyDown}
            className="min-h-0 flex-1 overflow-auto rounded-sm border border-border bg-surface/60 p-4 focus:outline-2 focus:outline-accent"
          >
            {visiblePages.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('publication.print.noPages')}</p>
            ) : (
              <div className="flex min-w-fit items-start justify-center gap-4">
                {visiblePages.map((page) => (
                  <PrintSheet
                    key={page.index}
                    page={page}
                    widthMm={print.pageWidthMm}
                    heightMm={print.pageHeightMm}
                    layout={print.layout}
                    pxPerMm={pxPerMm}
                    toc={toc}
                    onSelectPage={onPageIndexChange}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <pre
          tabIndex={0}
          aria-label={t('publication.preview')}
          className="min-h-0 flex-1 overflow-auto rounded-sm border border-border bg-background p-6 font-serif leading-relaxed break-words whitespace-pre-wrap text-foreground select-text focus-visible:ring-2 focus-visible:ring-ring"
          style={{ fontSize: `${textZoom}%` }}
        >
          {text}
        </pre>
      )}
    </div>
  );
}

function selectVisiblePages(pages: PrintPage[], current: number, spread: SpreadMode): PrintPage[] {
  if (pages.length === 0) return [];
  const idx = current - 1;
  if (spread === 'single') {
    const p = pages[idx];
    return p ? [p] : [];
  }
  if (current === 1) {
    const first = pages[0];
    return first ? [first] : [];
  }
  const evenIndex = current % 2 === 0 ? idx : idx - 1;
  const result: PrintPage[] = [];
  const left = pages[evenIndex];
  const right = pages[evenIndex + 1];
  if (left) result.push(left);
  if (right) result.push(right);
  return result;
}

interface SheetProps {
  page: PrintPage;
  widthMm: number;
  heightMm: number;
  layout: PublicationLayout;
  pxPerMm: number;
  toc: TocEntry[];
  onSelectPage: (index: number) => void;
}

function PrintSheet({ page, widthMm, heightMm, layout, pxPerMm, toc, onSelectPage }: SheetProps) {
  const { t } = useTranslation();
  const widthPx = Math.round(widthMm * pxPerMm);
  const heightPx = Math.round(heightMm * pxPerMm);
  const padLeft = Math.round(page.marginLeftMm * pxPerMm);
  const padRight = Math.round(page.marginRightMm * pxPerMm);
  const padTop = Math.round(layout.margins.topMm * pxPerMm);
  const padBottom = Math.round(layout.margins.bottomMm * pxPerMm);
  const fontPx = layout.fontSizePt * (25.4 / 72) * pxPerMm;
  const indentPx = layout.firstLineIndentMm * pxPerMm;
  const paraGapPx = layout.paragraphSpacingPt * (25.4 / 72) * pxPerMm;

  const sideLabel =
    page.side === 'odd' ? t('publication.print.oddSide') : t('publication.print.evenSide');

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">
          {t('publication.print.pageShort', { page: page.index })}
        </span>
        <span>· {sideLabel}</span>
        {page.isChapterFirstPage && (
          <span className="rounded-sm border border-border bg-background px-1.5 py-0.5 text-foreground">
            {t('publication.print.chapterFirst')}
          </span>
        )}
        {page.isBlank && (
          <span className="rounded-sm border border-border bg-background px-1.5 py-0.5">
            {t('publication.print.blankPage')}
          </span>
        )}
        <span>
          ·{' '}
          {t('publication.print.marginsLabel', {
            left: page.marginLeftMm,
            right: page.marginRightMm,
          })}
        </span>
      </div>

      <article
        aria-label={`${t('publication.print.pageShort', { page: page.index })} ${sideLabel}`}
        className="relative flex flex-col overflow-hidden border border-border bg-[#fcfbf8] text-[#1c1a17] shadow-sm"
        style={{
          width: `${String(widthPx)}px`,
          minHeight: `${String(heightPx)}px`,
          paddingLeft: `${String(padLeft)}px`,
          paddingRight: `${String(padRight)}px`,
          paddingTop: `${String(padTop)}px`,
          paddingBottom: `${String(padBottom)}px`,
          fontFamily: fontFamilyCss(layout.fontFamily),
          fontSize: `${String(fontPx)}px`,
          lineHeight: layout.lineHeight,
        }}
      >
        <div
          className="mb-2 flex min-h-4 items-center text-[0.72em] tracking-wide text-[#6b655c]"
          style={{
            justifyContent: page.side === 'even' ? 'flex-start' : 'flex-end',
          }}
        >
          {page.headerText && <span>{page.headerText}</span>}
        </div>

        <div
          className="flex-1"
          style={{
            textAlign: layout.alignment === 'justify' ? 'justify' : 'left',
          }}
        >
          {page.isBlank ? (
            <div className="flex h-full items-center justify-center text-center text-[0.8em] italic text-[#8a8378]">
              {t('publication.print.blankNote')}
            </div>
          ) : (
            page.blocks.map((block, i) => (
              <PrintBlockView
                key={i}
                block={block}
                layout={layout}
                indentPx={indentPx}
                paraGapPx={paraGapPx}
                toc={toc}
                onSelectPage={onSelectPage}
              />
            ))
          )}
        </div>

        <div className="mt-2 grid min-h-4 grid-cols-3 items-center text-[0.72em] text-[#6b655c]">
          <span className="text-left">{page.footerLeft ?? ''}</span>
          <span className="text-center">{page.footerCenter ?? ''}</span>
          <span className="text-right">{page.footerRight ?? ''}</span>
        </div>
      </article>
    </div>
  );
}

function PrintBlockView({
  block,
  layout,
  indentPx,
  paraGapPx,
  toc,
  onSelectPage,
}: {
  block: PrintBlock;
  layout: PublicationLayout;
  indentPx: number;
  paraGapPx: number;
  toc: TocEntry[];
  onSelectPage: (index: number) => void;
}) {
  switch (block.kind) {
    case 'titlePage':
      return (
        <div className="flex h-full flex-col items-center justify-center py-10 text-center">
          <h2 className="text-[1.8em] font-semibold leading-tight">{block.title}</h2>
          {block.subtitle && <p className="mt-2 text-[1.05em] text-[#4e4942]">{block.subtitle}</p>}
          {block.author && <p className="mt-8 text-[1em] tracking-wide">{block.author}</p>}
        </div>
      );
    case 'editorialHeading':
      return (
        <h3 className="mb-3 text-center text-[1.15em] font-semibold tracking-wide">{block.text}</h3>
      );
    case 'partHeading':
      return (
        <div className="my-6 text-center">
          <h2 className="text-[1.4em] font-semibold tracking-wider uppercase">{block.text}</h2>
        </div>
      );
    case 'chapterHeading':
      if (layout.chapterStyle === 'classic') {
        return (
          <header className="mb-4 mt-4 text-center">
            <div className="text-[0.75em] tracking-widest text-[#6b655c] uppercase">
              {block.number}
            </div>
            <h2 className="mt-1 text-[1.35em] font-semibold">{block.title}</h2>
          </header>
        );
      }
      if (layout.chapterStyle === 'leftAligned') {
        return (
          <header className="mb-3 mt-2 border-b border-[#c9c3b8] pb-1.5 text-left">
            <h2 className="text-[1.25em] font-semibold">
              {block.number}. {block.title}
            </h2>
          </header>
        );
      }
      return (
        <header className="mb-2 mt-1 text-left">
          <h2 className="text-[1.15em] font-semibold">{block.title}</h2>
        </header>
      );
    case 'sceneHeading':
      return <h3 className="mb-1.5 mt-3 text-[1.02em] font-semibold">{block.text}</h3>;
    case 'sceneBreak':
      return <div className="my-3 text-center tracking-[0.4em] text-[#6b655c]">* * *</div>;
    case 'paragraph':
      return (
        <p
          style={{
            textIndent: block.indent ? `${String(indentPx)}px` : undefined,
            marginBottom: paraGapPx > 0 ? `${String(paraGapPx)}px` : undefined,
          }}
        >
          <Runs runs={block.runs} />
        </p>
      );
    case 'blockquote':
      return (
        <blockquote className="my-2 border-l-2 border-[#b7b0a4] pl-3 italic text-[#3a3630]">
          <Runs runs={block.runs} />
        </blockquote>
      );
    case 'listItem':
      return (
        <div
          className="flex gap-1.5"
          style={{
            paddingLeft: `${String((block.depth + 1) * 10)}px`,
            marginBottom: paraGapPx > 0 ? `${String(paraGapPx / 2)}px` : undefined,
          }}
        >
          <span className="shrink-0">{block.marker}</span>
          <span>
            <Runs runs={block.runs} />
          </span>
        </div>
      );
    case 'tocLine':
      return (
        <button
          type="button"
          className="flex w-full items-baseline justify-between gap-2 py-0.5 text-left hover:underline"
          style={{ paddingLeft: `${String(block.level * 12)}px` }}
          onClick={() => {
            const target = toc.find((entry) => entry.id === block.id)?.pageIndex;
            if (target) onSelectPage(target);
          }}
        >
          <span>
            {block.number !== null ? `${String(block.number)}. ` : ''}
            {block.title}
          </span>
          <span className="tabular-nums text-[#6b655c]">{block.pageNumber ?? ''}</span>
        </button>
      );
  }
}

function Runs({ runs }: { runs: PrintRun[] }) {
  return (
    <>
      {runs.map((run, i) => {
        const cls = [
          run.bold ? 'font-semibold' : '',
          run.italic ? 'italic' : '',
          run.underline ? 'underline' : '',
          run.strike ? 'line-through' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return cls ? (
          <span key={i} className={cls}>
            {run.text}
          </span>
        ) : (
          <span key={i}>{run.text}</span>
        );
      })}
    </>
  );
}
