import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/shared/ui/button';
import { Select } from '@/shared/ui/field';

interface Props {
  data: ArrayBuffer;
  text: string;
  pageIndex: number;
  onPageIndexChange: (index: number) => void;
  onReady: (ready: boolean) => void;
  low: boolean;
}

// A cópia é transferida ao worker local. A prova original permanece no núcleo.
export function PublicationPdfProof({
  data,
  text,
  pageIndex,
  onPageIndexChange,
  onReady,
  low,
}: Props) {
  const { t } = useTranslation();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [showText, setShowText] = useState(false);
  const [zoom, setZoom] = useState(100);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pages = doc?.numPages ?? 1;
  useEffect(() => {
    const isLive = () => live;
    let live = true;
    let task: PDFDocumentLoadingTask | undefined;
    async function open() {
      const pdf = await import('pdfjs-dist');
      if (!isLive()) return;
      pdf.GlobalWorkerOptions.workerSrc = workerUrl;
      task = pdf.getDocument({
        data: data.slice(0),
        isEvalSupported: false,
        useSystemFonts: false,
        disableFontFace: true,
        useWorkerFetch: false,
        stopAtErrors: true,
      });
      const loaded = await task.promise;
      if (isLive()) setDoc(loaded);
    }
    void open().catch(() => {
      if (isLive()) setFailed(true);
    });
    return () => {
      live = false;
      void task?.destroy().catch(() => undefined);
    };
  }, [data]);

  useEffect(() => {
    const el = canvas.current;
    if (!doc || !el) return;
    const isLive = () => live;
    let live = true;
    let render: RenderTask | undefined;
    onReady(false);
    void doc
      .getPage(pageIndex)
      .then(async (page) => {
        if (!isLive()) return;
        const size = page.getViewport({ scale: 1 });
        const scale = Math.min(4, 3000 / Math.max(size.width, size.height));
        const viewport = page.getViewport({ scale });
        el.width = Math.ceil(viewport.width);
        el.height = Math.ceil(viewport.height);
        render = page.render({ canvas: el, viewport });
        await render.promise;
        if (isLive()) {
          setFailed(false);
          onReady(true);
        }
      })
      .catch(() => {
        if (isLive()) setFailed(true);
      });
    return () => {
      live = false;
      render?.cancel();
    };
  }, [doc, pageIndex, onReady]);

  const pageLabel = t('publication.pdf.page', { index: pageIndex, pages });
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex h-[clamp(20rem,56vh,40rem)] flex-col rounded-md border border-border">
        <div className="flex flex-wrap items-center gap-1 border-b border-border p-1.5">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('publication.pdf.previous')}
            disabled={showText || pageIndex <= 1}
            onClick={() => {
              onPageIndexChange(pageIndex - 1);
            }}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="text-xs tabular-nums" role="status">
            {doc ? pageLabel : t('publication.pdf.loading')}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('publication.pdf.next')}
            disabled={showText || pageIndex >= pages}
            onClick={() => {
              onPageIndexChange(pageIndex + 1);
            }}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
          <Select
            aria-label={t('publication.pdf.scale')}
            disabled={showText}
            className="ml-auto h-8 w-auto text-xs"
            value={zoom}
            onChange={(e) => {
              setZoom(Number(e.target.value));
            }}
          >
            {[100, 125, 150, 200, 300].map((n) => (
              <option value={n} key={n}>
                {n === 100 ? t('publication.pdf.fit') : String(n) + '%'}
              </option>
            ))}
          </Select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setShowText(!showText);
            }}
          >
            {t(showText ? 'publication.pdf.view' : 'publication.pdf.text')}
          </Button>
        </div>
        {failed ? (
          <p className="p-3 text-sm" role="alert">
            {t('publication.pdf.fail')}
          </p>
        ) : null}
        {showText ? (
          <pre
            tabIndex={0}
            className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap p-4 font-sans text-sm"
          >
            {text}
          </pre>
        ) : null}
        <div
          hidden={showText || failed}
          tabIndex={0}
          role="region"
          aria-label={t('publication.pdf.proof')}
          className="min-h-0 flex-1 overflow-auto rounded-b-md bg-muted p-3 outline-offset-[-2px]"
          onKeyDown={(e) => {
            const dest = (
              {
                ArrowLeft: pageIndex - 1,
                ArrowRight: pageIndex + 1,
                Home: 1,
                End: pages,
              } as Record<string, number>
            )[e.key];
            if (dest !== undefined) {
              e.preventDefault();
              onPageIndexChange(Math.min(pages, Math.max(1, dest)));
              e.currentTarget.scrollTop = 0;
            }
          }}
        >
          <div
            className="flex items-center justify-center"
            style={{ width: String(zoom) + '%', height: String(zoom) + '%' }}
          >
            <canvas
              ref={canvas}
              role="img"
              aria-label={pageLabel}
              className="max-h-full max-w-full shadow-md"
            />
          </div>
        </div>
      </div>
      <p className="text-[0.8125rem] text-muted-foreground">{t('publication.pdf.savedProof')}</p>
      {low ? (
        <p className="text-sm font-medium" role="status">
          {t('publication.pdf.low')}
        </p>
      ) : null}
    </section>
  );
}
