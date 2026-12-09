import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  type RouterHistory,
} from '@tanstack/react-router';

import { HomePage } from '@/modules/home';
import { SettingsPage } from '@/modules/settings';
import { isSettingsSection, type SettingsSection } from '@/shared/navigation';

import { AppShell } from './shell/AppShell';

const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: () => <Navigate to="/" replace />,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
  // `section` leva direto a uma seção da tela; valores desconhecidos são ignorados.
  validateSearch: (search: Record<string, unknown>): { section?: SettingsSection } =>
    isSettingsSection(search.section) ? { section: search.section } : {},
});

const routeTree = rootRoute.addChildren([homeRoute, settingsRoute]);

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
