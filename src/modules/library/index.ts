import { LibraryBig } from 'lucide-react';

import type { ModuleDefinition } from '@/shared/navigation';

export { DeleteProjectDialog } from './DeleteProjectDialog';
export { LibraryPage } from './LibraryPage';
export { ProjectFormDialog } from './ProjectFormDialog';
export {
  useCheckBackup,
  useChooseProjectCover,
  useRemoveProjectCover,
  useSetProjectArchived,
} from './queries';
export { useBackupMoment } from './backup-moment';
export { RestoreBackupDialog } from './RestoreBackupDialog';

export const libraryModule: ModuleDefinition = {
  id: 'library',
  to: '/',
  labelKey: 'nav.library',
  // Um projeto aberto continua dentro da Biblioteca.
  alsoActiveUnder: '/projects',
  icon: LibraryBig,
  placement: 'primary',
};
