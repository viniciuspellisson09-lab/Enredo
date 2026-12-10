import type { ProjectDetails } from '@/shared/api';

/**
 * Limites dos dados de um projeto. São os mesmos do núcleo
 * (`crates/author-core/src/domain/project.rs`), que valida de novo e é quem
 * decide; aqui eles servem para avisar antes de enviar.
 */
export const PROJECT_LIMITS = {
  name: 120,
  genre: 80,
  description: 2000,
} as const;

export type ProjectField = keyof typeof PROJECT_LIMITS;
export type ProjectFieldProblem = 'required' | 'tooLong';
export type ProjectProblems = Partial<Record<ProjectField, ProjectFieldProblem>>;

/** Conta caracteres como o núcleo: por ponto de código, sem as pontas em branco. */
export function characterCount(value: string): number {
  return Array.from(value.trim()).length;
}

/** Corta o texto no limite, sem partir um caractere ao meio. */
export function truncateCharacters(value: string, max: number): string {
  return Array.from(value).slice(0, max).join('');
}

export function validateProjectName(name: string): ProjectFieldProblem | undefined {
  const length = characterCount(name);
  if (length === 0) return 'required';
  if (length > PROJECT_LIMITS.name) return 'tooLong';
  return undefined;
}

export function validateProjectDetails(details: ProjectDetails): ProjectProblems {
  const problems: ProjectProblems = {};
  const name = validateProjectName(details.name);
  if (name) problems.name = name;
  if (characterCount(details.genre) > PROJECT_LIMITS.genre) problems.genre = 'tooLong';
  if (characterCount(details.description) > PROJECT_LIMITS.description) {
    problems.description = 'tooLong';
  }
  return problems;
}
