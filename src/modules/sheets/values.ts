/**
 * Leitura e escrita dos valores das fichas, conforme o tipo do campo. As
 * regras de forma são as do núcleo (`crates/author-core/src/domain/sheet.rs`):
 * a tela só prepara o valor; quem decide se ele vale é o núcleo.
 */
import type { EntitySheet, FieldOptions, FieldType } from '@/shared/api';

/** Data guardada pelas partes, como o núcleo aceita. */
export interface DateParts {
  year: number;
  month?: number;
  day?: number;
  hour?: number;
  minute?: number;
}

export function isDateParts(value: unknown): value is DateParts {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { year?: unknown }).year === 'number'
  );
}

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

/**
 * Monta a data a partir dos campos digitados. Ano vazio = sem data. Cada
 * parte exige a anterior; `undefined` indica uma data incompleta ou inválida.
 */
export function buildDate(parts: {
  year: string;
  month: string;
  day: string;
}): DateParts | null | undefined {
  const toInteger = (text: string) => {
    const trimmed = text.trim();
    if (trimmed === '') return null;
    return /^-?\d+$/.test(trimmed) ? Number(trimmed) : undefined;
  };
  const year = toInteger(parts.year);
  const month = toInteger(parts.month);
  const day = toInteger(parts.day);
  if (year === undefined || month === undefined || day === undefined) return undefined;
  if (year === null) return month === null && day === null ? null : undefined;
  if (day !== null && month === null) return undefined;
  if ((month !== null && month < 1) || (day !== null && day < 1)) return undefined;
  const date: DateParts = { year };
  if (month !== null) date.month = month;
  if (day !== null) date.day = day;
  return date;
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
