/**
 * Leitura e escrita dos valores das fichas, conforme o tipo do campo. As
 * regras de forma são as do núcleo (`crates/author-core/src/domain/sheet.rs`):
 * a tela só prepara o valor; quem decide se ele vale é o núcleo.
 */
import type { EntitySheet, FieldOptions, FieldType } from '@/shared/api';

export { isDateParts } from '@/modules/timeline/dates';

/** Lê um número digitado em português (vírgula decimal, ponto de milhar). */
export function parseNumber(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const normalized = trimmed
    .replace(/\s/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return undefined;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : undefined;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6 }).format(value);
}

/** Valores que o editor de texto longo considera vazios. */
export function isEmptyDocument(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return true;
  const content = (value as { content?: unknown }).content;
  if (!Array.isArray(content)) return true;
  return content.every(
    (node) =>
      typeof node === 'object' &&
      node !== null &&
      (node as { type?: unknown }).type === 'paragraph' &&
      !Array.isArray((node as { content?: unknown }).content),
  );
}

/** Lista de textos a partir de um texto com um item por linha. */
export function parseLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

export function choiceLabel(options: FieldOptions, id: unknown): string | undefined {
  return options.choices.find((choice) => choice.id === id)?.label;
}

/** O valor gravado de um campo, ou `null` se estiver vazio. */
export function valueOf(sheet: EntitySheet, fieldId: string): unknown {
  return sheet.values.find((value) => value.fieldId === fieldId)?.value ?? null;
}

/** Tipos editados num controle que já mostra o valor (sem "modo de leitura"). */
export function editsInPlace(type: FieldType): boolean {
  return type === 'boolean' || type === 'choice' || type === 'multiChoice';
}
