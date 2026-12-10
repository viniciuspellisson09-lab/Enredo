import { commands } from './client';

let closing: Promise<unknown> = Promise.resolve();

/**
 * Fecha o projeto aberto no núcleo. Um erro não interrompe a navegação: o
 * núcleo registra o motivo e fecha o projeto ao abrir outro ou ao encerrar.
 */
export function closeProject(): Promise<unknown> {
  closing = commands.projectClose().catch(() => undefined);
  return closing;
}

/**
 * Espera o último fechamento terminar. A Biblioteca usa isto para mostrar o
 * progresso gravado ao fechar, e não o anterior.
 */
export function projectClosed(): Promise<unknown> {
  return closing;
}
