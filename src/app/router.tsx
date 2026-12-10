import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  type RouterHistory,
} from '@tanstack/react-router';

import { LibraryPage } from '@/modules/library';
import { ProjectPage } from '@/modules/project';
import { SettingsPage } from '@/modules/settings';
import { commands } from '@/shared/api';
import { isSettingsSection, type SettingsSection } from '@/shared/navigation';

import { AppShell } from './shell/AppShell';

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: () => <Navigate to="/" replace />,
});

const libraryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: LibraryPage,
});

const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/projects/$projectId',
  component: ProjectPage,
  // Sair do projeto libera os arquivos dele. Se o fechamento falhar, o núcleo
  // registra o motivo e fecha o projeto ao abrir outro ou ao encerrar.
  onLeave: () => {
    commands.projectClose().catch(() => undefined);
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
  // `section` leva direto a uma seção da tela; valores desconhecidos são ignorados.
  validateSearch: (search: Record<string, unknown>): { section?: SettingsSection } =>
    isSettingsSection(search.section) ? { section: search.section } : {},
});

const routeTree = rootRoute.addChildren([libraryRoute, projectRoute, settingsRoute]);

/**
 * O histórico por hash funciona igual no servidor de desenvolvimento e dentro
 * do Tauri, sem depender de como cada um resolve caminhos desconhecidos.
 */
export function createAppRouter(history: RouterHistory = createHashHistory()) {
  return createRouter({ routeTree, history, defaultPreload: false });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

declare module '@tanstack/react-router' {
  interface Register {
    router: AppRouter;
  }
}
