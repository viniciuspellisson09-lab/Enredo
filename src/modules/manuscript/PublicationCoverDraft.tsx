import { useTranslation } from 'react-i18next';
import { AssetImage } from '@/modules/files/media';
import { useAssets } from '@/modules/files/queries';
import type { CoverCrop, CoverPanel, CoverSpec } from '@/shared/api';

function Crop({ projectId, crop }: { projectId: string; crop: CoverCrop }) {
  const { t } = useTranslation();
  const assets = useAssets(projectId);
  const image = assets.data?.find((a) => a.id === crop.assetId && a.group === 'image');
  if (!image?.width || !image.height || image.width * image.height > 32_000_000) {
    return (
      <p className="p-1 text-xs">{!assets.isPending ? t('publication.pdf.unavailable') : null}</p>
    );
  }
  const anchor = String(crop.x) + '% ' + String(crop.y) + '%';
  return (
    <AssetImage
      projectId={projectId}
      assetId={crop.assetId}
      mime={image.mime}
      alt={image.name}
      className="absolute inset-0 size-full rounded-none border-none bg-transparent"
      style={{
        objectPosition: anchor,
        transformOrigin: anchor,
        transform: 'scale(' + String(crop.zoom) + ')',
      }}
    />
  );
}

// Mostra o enquadramento durante a edição. Só a prova do núcleo libera a exportação.
export function PublicationCoverDraft({
  projectId,
  cover,
  spread,
  pending,
}: {
  projectId: string;
  cover: CoverSpec;
  spread: boolean;
  pending: number;
}) {
  const { t } = useTranslation();
  const measures = spread ? cover.measures : null;
  const bleed = Math.min(25, Math.max(0, measures?.bleed ?? 0));
  const spine = Math.min(100, Math.max(0, measures?.spine ?? 0));
  const width = cover.width + bleed;
  const height = cover.height + 2 * bleed;
  const total = spread ? 2 * width + spine : width;
  const pct = (x: number) => String(100 * x) + '%';
  function face(panel: CoverPanel, back: boolean) {
    return (
      <div
        className="relative h-full overflow-hidden font-serif"
        style={{
          width: pct(width / total),
          color: panel.ink,
          backgroundColor: panel.background,
          containerType: 'inline-size',
        }}
      >
        {panel.crop ? (
          <>
            <Crop projectId={projectId} crop={panel.crop} />
            <div className="absolute inset-0 bg-black" style={{ opacity: panel.crop.dim / 100 }} />
          </>
        ) : null}
        {panel.labels.map((label, i) => (
          <div
            key={i}
            className="absolute whitespace-pre-wrap leading-[1.22]"
            style={{
              top: pct((bleed + 8 + ((cover.height - 16) * label.top) / 100) / height),
              left: pct((8 + (back ? bleed : 0)) / width),
              width: pct((cover.width - 16) / width),
              textAlign: label.centered ? 'center' : 'left',
              fontSize: String(((label.points * 25.4) / 72 / width) * 100) + 'cqw',
              fontWeight: label.bold ? 700 : 400,
            }}
          >
            {label.text}
          </div>
        ))}
      </div>
    );
  }
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex h-[clamp(20rem,56vh,40rem)] flex-col gap-3 rounded-md border border-border bg-muted p-4">
        <p className="text-center text-xs font-medium">{t('publication.pdf.draft')}</p>
        <div
          className="flex min-h-0 flex-1 items-center justify-center"
          style={{ containerType: 'size' }}
        >
          <div
            className="flex justify-between shadow-md"
            aria-hidden="true"
            style={{
              width: 'min(100%, ' + String((100 * total) / height) + 'cqh)',
              aspectRatio: String(total / height),
              backgroundColor: cover.front.background,
            }}
          >
            {spread && cover.back ? face(cover.back, true) : null}
            {face(cover.front, false)}
          </div>
        </div>
        <p className="text-center text-[0.8125rem] text-muted-foreground" role="status">
          {pending ? t('publication.pdf.pending', { pages: pending }) : t('publication.pdf.prompt')}
        </p>
      </div>
    </section>
  );
}
