/** Conta caracteres como o núcleo: por ponto de código, sem as pontas em branco. */
export function characterCount(value: string): number {
  return Array.from(value.trim()).length;
}

/** Corta o texto no limite, sem partir um caractere ao meio. */
export function truncateCharacters(value: string, max: number): string {
  return Array.from(value).slice(0, max).join('');
}
