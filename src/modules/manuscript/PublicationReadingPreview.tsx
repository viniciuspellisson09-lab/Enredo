import { ChevronLeft, ChevronRight } from 'lucide-react';
import { createElement, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { trimSize } from './publication-cover';
import type { ReadingPreview, PublicationLayout } from '@/shared/api';
import { Button } from '@/shared/ui/button';
import { Select } from '@/shared/ui/field';

const elements = new Set([
  'p',
  'strong',
  'em',
  'u',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'ul',
  'ol',
  'li',
  'blockquote',
  'nav',
  'div',
]);

// Recria apenas os elementos editoriais conhecidos. O XHTML nunca é injetado
// no documento da aplicação e um link só pode selecionar uma seção local.
function fragment(body: string, book: ReadingPreview) {
  const xml = new DOMParser().parseFromString(
    `<root xmlns:epub="http://www.idpf.org/2007/ops">${body}</root>`,
    'application/xml',
  );
  function render(node: Node, key: number): ReactNode {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (!(node instanceof Element)) return null;
    const tag = node.localName;
    if (tag === 'br') return <br key={key} />;
    if (tag === 'img' && book.coverPng) {
      return (
        <img
          key={key}
          className="mx-auto h-full object-contain"
          alt={node.getAttribute('alt') ?? ''}
          src={`data:image/png;base64,${book.coverPng}`}
        />
      );
    }
    if (tag === 'a') {
      const index = book.spine.findIndex((s) => s.file === node.getAttribute('href'));
      if (index < 0) return node.textContent;
      return (
        <button
          key={key}
          className="my-1 text-left text-primary underline underline-offset-4"
          type="button"
          data-section={index}
        >
          {node.textContent}
        </button>
      );
    }
    if (!elements.has(tag)) return null;
    const attrs =
      tag === 'ol'
        ? {
            start: Number(node.getAttribute('start') ?? 1),
            type: node.getAttribute('type') ?? undefined,
          }
        : node.getAttribute('class') === 'break'
          ? { role: 'separator', className: 'my-5 text-center' }
          : {};
    return createElement(tag, { key, ...attrs }, Array.from(node.childNodes, render));
  }
  return Array.from(xml.documentElement.childNodes, render);
}

function exampleStyle(layout: PublicationLayout, zoom: number) {
  const [w, h] = trimSize(layout);
  const { innerMm, outerMm, topMm, bottomMm } = layout.margins;
  const scale = ((zoom / 100) * 96) / 25.4;
  const fonts = {
    literata: 'Literata, serif',
    ibmPlexSans: '"IBM Plex Sans", sans-serif',
    mono: '"Liberation Mono", monospace',
  };
  return {
    width: w * scale,
    minHeight: h * scale,
    padding: [topMm, outerMm, bottomMm, innerMm].map((n) => String(n * scale) + 'px').join(' '),
    fontFamily: fonts[layout.fontFamily],
    fontSize: String((layout.fontSizePt * zoom) / 100) + 'pt',
    lineHeight: layout.lineHeight,
    textAlign: layout.alignment,
    '--indent': String(layout.firstLineIndentMm * scale) + 'px',
    '--spacing': String((layout.paragraphSpacingPt * zoom) / 100) + 'pt',
  };
}

export function PublicationReadingPreview({
  book,
  layout,
}: {
  book: ReadingPreview;
  layout: PublicationLayout | null;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState('100');
  const [width, setWidth] = useState('100');
  const [page, setPage] = useState(false);
  const [w, h] = layout ? trimSize(layout) : [0, 0];
  const viewport = useRef<HTMLElement>(null);
  const section = book.spine[index];
  function go(next: number) {
    if (next < 0 || next >= book.spine.length) return;
    setIndex(next);
    if (viewport.current) {
      viewport.current.scrollTop = 0;
      viewport.current.scrollLeft = 0;
      viewport.current.focus({ preventScroll: true });
    }
  }
  const content = useMemo(() => fragment(section?.body ?? '', book), [section, book]);
  return (
    <section className="flex h-[clamp(20rem,56vh,40rem)] min-w-0 flex-col gap-2 rounded-md border border-border bg-background p-3">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('publication.epub.previous')}
          disabled={index === 0}
          onClick={() => {
            go(index - 1);
          }}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Select
          aria-label={t('publication.epub.navigation')}
          value={index}
          className="min-w-0"
          onChange={(e) => {
            setIndex(Number(e.target.value));
            if (viewport.current) viewport.current.scrollTop = 0;
          }}
        >
          {book.spine.map((item, i) => (
            <option key={item.file} value={i}>
              {i + 1} · {item.level ? '↳ ' : ''}
              {item.title}
            </option>
          ))}
        </Select>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('publication.epub.next')}
          disabled={index >= book.spine.length - 1}
          onClick={() => {
            go(index + 1);
          }}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select
          aria-label={t('publication.zoom')}
          value={zoom}
          onChange={(e) => {
            setZoom(e.target.value);
          }}
        >
          {[85, 100, 125, 150, 200].map((n) => (
            <option key={n} value={n}>
              {t('publication.epub.size', { n })}
            </option>
          ))}
        </Select>
        {layout ? (
          <Select
            aria-label={t('publication.docx.mode')}
            value={page ? 'page' : 'structure'}
            onChange={(e) => {
              setPage(e.target.value === 'page');
              if (viewport.current) {
                viewport.current.scrollLeft = 0;
                viewport.current.scrollTop = 0;
              }
            }}
          >
            <option value="structure">{t('publication.docx.structure')}</option>
            <option value="page">{t('publication.docx.page')}</option>
          </Select>
        ) : (
          <Select
            aria-label={t('publication.epub.width')}
            value={width}
            onChange={(e) => {
              setWidth(e.target.value);
            }}
          >
            {(['100', '75', '55'] as const).map((n) => (
              <option key={n} value={n}>
                {t(`publication.epub.widths.${n}`)}
              </option>
            ))}
          </Select>
        )}
      </div>
      {layout && section?.word && (
        <p className="text-xs text-muted-foreground">
          <strong className="text-foreground">{section.word.name}</strong> ·{' '}
          {t(
            index === 0
              ? 'publication.docx.start'
              : section.word.pageBreak
                ? 'publication.docx.next'
                : 'publication.docx.flow',
          )}
          {page
            ? ' · ' + t('publication.docx.example', { w, h })
            : ' · ' + t('publication.docx.styles')}
        </p>
      )}
      <p className="sr-only" role="status">
        {section?.title}
      </p>
      <article
        ref={viewport}
        tabIndex={0}
        lang={book.language}
        aria-label={t(layout ? 'publication.docx.preview' : 'publication.epub.preview')}
        className="min-h-0 flex-1 overflow-auto rounded border-y border-border bg-muted/25 outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        onClick={(e) => {
          if (e.target instanceof HTMLButtonElement && e.target.dataset.section) {
            go(Number(e.target.dataset.section));
          }
        }}
        onKeyDown={(e) => {
          if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            go(index + (e.key === 'ArrowLeft' ? -1 : 1));
          }
        }}
      >
        <div
          className="mx-auto min-h-full [&>div:has(img)]:h-full bg-card px-[5%] py-4 font-serif leading-relaxed break-words [overflow-wrap:anywhere] [&_h1]:mb-5 [&_h1]:text-[1.55em] [&_h1]:leading-tight [&_h1]:font-semibold [&_h2]:my-3 [&_h2]:text-[1.25em] [&_h3]:my-3 [&_h3]:font-semibold [&_h4]:font-semibold [&_h5]:font-semibold [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:pl-4 [&_p]:whitespace-pre-wrap [&_p+p]:indent-[var(--indent,1.25em)] [&_p]:mb-[var(--spacing,0px)] [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:pl-6 [&_ol]:list-decimal [&_ol[type=a]]:list-[lower-alpha] [&_ol[type=A]]:list-[upper-alpha] [&_ol[type=i]]:list-[lower-roman] [&_ol[type=I]]:list-[upper-roman] [&_nav_ol]:list-none [&_nav>ol]:pl-0"
          style={
            layout && page
              ? exampleStyle(layout, Number(zoom))
              : {
                  height: section?.file === 'cover.xhtml' ? '100%' : undefined,
                  width: width + '%',
                  fontSize: zoom + '%',
                }
          }
        >
          {content}
        </div>
      </article>
      <p className="text-xs text-muted-foreground">
        {t(layout ? 'publication.docx.limits' : 'publication.epub.keys')}
      </p>
    </section>
  );
}
