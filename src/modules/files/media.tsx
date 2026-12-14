import { FileAudio, FileText, ImageOff } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';

import type { AssetGroup } from '@/shared/api';
import { cn } from '@/shared/lib/utils';

import { useAssetBytes } from './queries';

/**
 * Liga os bytes a um elemento `img` ou `audio` por um endereço `blob:`, que
 * vive enquanto o elemento está na tela. O endereço é posto direto no
 * elemento (sem estado), como nas capas.
 */
function useBlobSource<T extends HTMLImageElement | HTMLAudioElement>(
  data: ArrayBuffer | undefined,
  mime: string,
) {
  const element = useRef<T>(null);
  useEffect(() => {
    const target = element.current;
    if (!data || !target) return;
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    target.src = url;
    return () => {
      target.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [data, mime]);
  return element;
}

/** Uma imagem do acervo. Sem imagem, ou enquanto carrega, um quadro neutro. */
export function AssetImage({
  projectId,
  assetId,
  mime,
  alt,
  className,
  fit = 'cover',
  style,
}: {
  projectId: string;
  assetId: string | null;
  mime: string;
  alt: string;
  className?: string | undefined;
  fit?: 'cover' | 'contain';
  style?: CSSProperties;
}) {
  const bytes = useAssetBytes(projectId, assetId);
  const data = assetId !== null ? bytes.data : undefined;
  const image = useBlobSource<HTMLImageElement>(data, mime);
  const frame = cn('shrink-0 overflow-hidden rounded-sm border border-border bg-muted', className);
  if (data) {
    return (
      <img
        ref={image}
        alt={alt}
        style={style}
        className={cn(frame, fit === 'cover' ? 'object-cover' : 'object-contain')}
      />
    );
  }
  return (
    <div aria-hidden="true" className={cn(frame, 'flex items-center justify-center')}>
      {assetId === null ? <ImageOff className="size-4 text-muted-foreground/60" /> : null}
    </div>
  );
}

/** Tocador de um áudio do acervo, com os controles do sistema. */
export function AssetAudio({
  projectId,
  assetId,
  mime,
  label,
}: {
  projectId: string;
  assetId: string;
  mime: string;
  label: string;
}) {
  const bytes = useAssetBytes(projectId, assetId);
  const audio = useBlobSource<HTMLAudioElement>(bytes.data, mime);
  return <audio ref={audio} controls preload="metadata" aria-label={label} className="w-full" />;
}

/** Miniatura de um arquivo: a imagem, ou o sinal do tipo. */
export function AssetThumb({
  projectId,
  asset,
  className,
}: {
  projectId: string;
  asset: { id: string; group: AssetGroup; mime: string; name: string };
  className?: string | undefined;
}) {
  if (asset.group === 'image') {
    return (
      <AssetImage
        projectId={projectId}
        assetId={asset.id}
        mime={asset.mime}
        alt=""
        className={className}
      />
    );
  }
  const Icon = asset.group === 'audio' ? FileAudio : FileText;
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-sm border border-border bg-muted/50',
        className,
      )}
    >
      <Icon className="size-4 text-muted-foreground" />
    </div>
  );
}
