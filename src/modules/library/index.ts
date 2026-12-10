import { LibraryBig } from 'lucide-react';

import type { ModuleDefinition } from '@/shared/navigation';

export { LibraryPage } from './LibraryPage';
export { ProjectFormDialog } from './ProjectFormDialog';
export { useSetProjectArchived } from './queries';

export const libraryModule: ModuleDefinition = {
  id: 'library',
  to: '/',
  labelKey: 'nav.library',
  // Um projeto aberto continua dentro da Biblioteca.
  alsoActiveUnder: '/projects',
  icon: LibraryBig,
  placement: 'primary',
};
