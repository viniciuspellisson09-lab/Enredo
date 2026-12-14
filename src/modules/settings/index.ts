import type { ModuleDefinition } from '@/shared/navigation';

export { applyTheme, useAppearance, useSetTheme } from './appearance';

export const settingsModule: ModuleDefinition = {
  id: 'settings',
  to: '/settings',
  labelKey: 'nav.settings',
  placement: 'footer',
};
