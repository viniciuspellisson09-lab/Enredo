import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  type RouterHistory,
} from '@tanstack/react-router';

import { LibraryPage } from '@/modules/library';
import { BookStructurePage, TrashPage } from '@/modules/manuscript';
import { ProjectPage } from '@/modules/project';
import { SettingsPage } from '@/modules/settings';
import { CharactersPage, ProjectSetupPage, TemplateEditorPage, WorldPage } from '@/modules/sheets';
import { FilesPage } from '@/modules/files';
import { NotesPage } from '@/modules/notes';
import { RelationshipMapPage } from '@/modules/relationship-map';
import { ArcsPage, BoardsPage, StoryboardPage, ThreadsPage } from '@/modules/plot';
import { ChecksPage, RulerPage, TimelinePage } from '@/modules/timeline';
import { WritingPage } from '@/modules/writing';
import { closeProject } from '@/shared/api';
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

// Rota-mãe do projeto: sair dela (e não trocar de tela dentro do projeto)
// libera os arquivos. Se o fechamento falhar, o núcleo registra o motivo e
// fecha o projeto ao abrir outro ou ao encerrar.
const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/projects/$projectId',
  onLeave: () => {
    void closeProject();
  },
});

const projectIndexRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: '/',
  component: ProjectPage,
});

const bookRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'books/$bookId',
  component: BookStructurePage,
});

const writingRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'books/$bookId/write/$nodeId',
  component: WritingPage,
});

const trashRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'trash',
  component: TrashPage,
});

const charactersRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'characters',
  component: CharactersPage,
  validateSearch: (search: Record<string, unknown>): { category?: string; entity?: string } => ({
    ...(typeof search.category === 'string' ? { category: search.category } : {}),
    ...(typeof search.entity === 'string' ? { entity: search.entity } : {}),
  }),
});

const worldRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'world',
  component: WorldPage,
  validateSearch: (search: Record<string, unknown>): { category?: string; entity?: string } => ({
    ...(typeof search.category === 'string' ? { category: search.category } : {}),
    ...(typeof search.entity === 'string' ? { entity: search.entity } : {}),
  }),
});

const relationshipMapRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'world/map',
  component: RelationshipMapPage,
  validateSearch: (search: Record<string, unknown>): { map?: string; center?: string } => ({
    ...(typeof search.map === 'string' ? { map: search.map } : {}),
    ...(typeof search.center === 'string' ? { center: search.center } : {}),
  }),
});

const timelineRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'timeline',
  component: TimelinePage,
});

const rulerRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'timeline/ruler',
  component: RulerPage,
  validateSearch: (search: Record<string, unknown>): { view?: string } =>
    typeof search.view === 'string' ? { view: search.view } : {},
});

const checksRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'timeline/checks',
  component: ChecksPage,
});

const plotIndexRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'plot',
  component: () => <Navigate from="/projects/$projectId/plot" to="./threads" replace />,
});

const threadsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'plot/threads',
  component: ThreadsPage,
  validateSearch: (search: Record<string, unknown>): { thread?: string } =>
    typeof search.thread === 'string' ? { thread: search.thread } : {},
});

const storyboardRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'plot/storyboard',
  component: StoryboardPage,
  validateSearch: (search: Record<string, unknown>): { book?: string } =>
    typeof search.book === 'string' ? { book: search.book } : {},
});

const boardsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'plot/boards',
  component: BoardsPage,
  validateSearch: (search: Record<string, unknown>): { board?: string; card?: string } => ({
    ...(typeof search.board === 'string' ? { board: search.board } : {}),
    ...(typeof search.card === 'string' ? { card: search.card } : {}),
  }),
});

const arcsRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'plot/arcs',
  component: ArcsPage,
  validateSearch: (search: Record<string, unknown>): { arc?: string } =>
    typeof search.arc === 'string' ? { arc: search.arc } : {},
});

const notesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'notes',
  component: NotesPage,
  validateSearch: (search: Record<string, unknown>): { note?: string } =>
    typeof search.note === 'string' ? { note: search.note } : {},
});

const filesRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'files',
  component: FilesPage,
  validateSearch: (search: Record<string, unknown>): { asset?: string } =>
    typeof search.asset === 'string' ? { asset: search.asset } : {},
});

const setupRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'setup',
  component: ProjectSetupPage,
});

const templateEditorRoute = createRoute({
  getParentRoute: () => projectRoute,
  path: 'setup/templates/$templateId',
  component: TemplateEditorPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
  // `section` leva direto a uma seção da tela; valores desconhecidos são ignorados.
  validateSearch: (search: Record<string, unknown>): { section?: SettingsSection } =>
    isSettingsSection(search.section) ? { section: search.section } : {},
});

const routeTree = rootRoute.addChildren([
  libraryRoute,
  projectRoute.addChildren([
    projectIndexRoute,
    bookRoute,
    writingRoute,
    trashRoute,
    charactersRoute,
    worldRoute,
    relationshipMapRoute,
    timelineRoute,
    rulerRoute,
    checksRoute,
    plotIndexRoute,
    threadsRoute,
    storyboardRoute,
    boardsRoute,
    arcsRoute,
    notesRoute,
    filesRoute,
    setupRoute,
    templateEditorRoute,
  ]),
  settingsRoute,
]);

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
