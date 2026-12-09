import { Outlet } from '@tanstack/react-router';

import { ShellLayout } from './ShellLayout';
import { Sidebar } from './Sidebar';

export function AppShell() {
  return (
    <ShellLayout sidebar={<Sidebar />}>
      <Outlet />
    </ShellLayout>
  );
}
