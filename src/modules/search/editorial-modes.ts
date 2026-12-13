import type { WritingMode } from '@/shared/api';

export const editorialModes = [
  'narrative',
  'character',
  'planning',
  'research',
] as const satisfies readonly WritingMode[];

export function isEditorial(mode: WritingMode): mode is (typeof editorialModes)[number] {
  return editorialModes.some((item) => item === mode);
}
