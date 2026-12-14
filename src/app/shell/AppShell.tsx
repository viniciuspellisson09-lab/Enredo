import { Outlet } from '@tanstack/react-router';

import { useSaveOnExit } from '@/modules/writing/sessions';
import { useFocusMode } from '@/shared/focus-mode';

import { ShellLayout } from './ShellLayout';
import { Sidebar } from './Sidebar';

export function AppShell() {
  // Textos abertos são salvos quando a janela perde o foco ou vai fechar.
  useSaveOnExit();
  // No modo de concentração, a navegação some e fica só o texto.
  const focus = useFocusMode();
  return (
    <ShellLayout sidebar={focus ? null : <Sidebar />}>
      <Outlet />
    </ShellLayout>
  );
}
