import { useQuery } from '@tanstack/react-query';
import { ImageOff } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { commands, queryKeys } from '@/shared/api';
import { cn } from '@/shared/lib/utils';

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

/** Tipo da imagem pelo nome guardado (`<sha256>.<ext>`). */
function coverMime(file: string): string {
  const extension = file.slice(file.lastIndexOf('.') + 1);
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
}

/**
 * Bytes de uma capa, lidos do núcleo. O nome do arquivo é o hash do
 * conteúdo, então a mesma capa nunca precisa ser lida de novo.
 */
function useCoverBytes(projectId: string, file: string | null): ArrayBuffer | undefined {
  const bytes = useQuery({
    queryKey: queryKeys.cover(projectId, file ?? ''),
    queryFn: () => commands.coverGet(projectId, file ?? ''),
    enabled: file !== null,
    staleTime: Infinity,
  });
  return file !== null ? bytes.data : undefined;
}

/**
 * Capa de um projeto ou livro, na proporção de um livro (2:3). Sem capa, ou
 * enquanto ela carrega, mostra um quadro neutro.
 */
export function Cover({
  projectId,
  file,
  alt,
  className,
}: {
  projectId: string;
  file: string | null;
  /** Texto alternativo, por exemplo `Capa de O Farol`. */
  alt: string;
  className?: string;
}) {
  const data = useCoverBytes(projectId, file);
  const image = useRef<HTMLImageElement>(null);

  // O endereço `blob:` vive enquanto a imagem está na tela e é liberado
  // quando a capa muda ou some.
  useEffect(() => {
    const element = image.current;
    if (!data || file === null || !element) return;
    const url = URL.createObjectURL(new Blob([data], { type: coverMime(file) }));
    element.src = url;
    return () => {
      element.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [data, file]);

  const frame = cn(
    'aspect-[2/3] shrink-0 overflow-hidden rounded-md border border-border bg-muted',
    className,
  );
  if (data) {
    return <img ref={image} alt={alt} className={cn(frame, 'object-cover')} />;
  }
  return (
    <div aria-hidden="true" className={cn(frame, 'flex items-center justify-center')}>
      {file === null ? <ImageOff className="size-5 text-muted-foreground/60" /> : null}
    </div>
  );
}
