import { libraryModule } from '@/modules/library';
import { settingsModule } from '@/modules/settings';
import type { ModuleDefinition } from '@/shared/navigation';

/**
 * Registro de módulos. A navegação mostra apenas o que está listado aqui, e
 * só entra aqui o que funciona de ponta a ponta. Cada fase acrescenta os seus.
 */
export const modules: readonly ModuleDefinition[] = [libraryModule, settingsModule];
