import { Outlet } from '@tanstack/react-router';

import { useSaveOnExit } from '@/modules/writing';

import { ShellLayout } from './ShellLayout';
import { Sidebar } from './Sidebar';

export function AppShell() {
  // Textos abertos são salvos quando a janela perde o foco ou vai fechar.
  useSaveOnExit();
  return (
    <ShellLayout sidebar={<Sidebar />}>
      <Outlet />
    </ShellLayout>
  );
}
