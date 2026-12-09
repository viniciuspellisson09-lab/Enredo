import { Settings } from 'lucide-react';

import type { ModuleDefinition } from '@/shared/navigation';

export { applyTheme, useAppearance, useSetTheme } from './appearance';
export { SettingsPage } from './SettingsPage';

export const settingsModule: ModuleDefinition = {
  id: 'settings',
  to: '/settings',
  labelKey: 'nav.settings',
  icon: Settings,
  placement: 'footer',
};
