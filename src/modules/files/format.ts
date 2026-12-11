/** Tamanho legível em pt-BR: 820 B, 14,2 KB, 3,4 MB. */
export function formatSize(bytes: number): string {
  const number = (value: number) =>
    value.toLocaleString('pt-BR', { maximumFractionDigits: value < 10 ? 1 : 0 });
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${number(bytes / 1024)} KB`;
  return `${number(bytes / (1024 * 1024))} MB`;
}
