import { House } from 'lucide-react';

import type { ModuleDefinition } from '@/shared/navigation';

export { HomePage } from './HomePage';

export const homeModule: ModuleDefinition = {
  id: 'home',
  to: '/',
  labelKey: 'nav.home',
  icon: House,
  placement: 'primary',
};
