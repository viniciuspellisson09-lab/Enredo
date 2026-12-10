import type { LucideIcon } from 'lucide-react';

/**
 * Definição de um módulo na navegação principal. Cada módulo exporta a sua;
 * `src/app/modules.ts` reúne as que já funcionam de ponta a ponta.
 */
export interface ModuleDefinition {
  id: string;
  /** Rota de entrada do módulo. */
  to: '/' | '/settings';
  labelKey: 'nav.library' | 'nav.settings';
  /** Rotas que também pertencem ao módulo e mantêm o item destacado. */
  alsoActiveUnder?: string;
  icon: LucideIcon;
  /** `primary`: topo da barra lateral. `footer`: rodapé, para itens do aplicativo. */
  placement: 'primary' | 'footer';
}

/** Seções da tela de Configurações que aceitam link direto. */
export const SETTINGS_SECTIONS = ['aparencia', 'diagnostico'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function isSettingsSection(value: unknown): value is SettingsSection {
  return typeof value === 'string' && (SETTINGS_SECTIONS as readonly string[]).includes(value);
}
