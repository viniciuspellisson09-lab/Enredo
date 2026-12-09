import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';

import { BootstrapGate } from './BootstrapGate';
import { createQueryClient } from './query-client';
import { createAppRouter, type AppRouter } from './router';
import { ThemeSync } from './ThemeSync';

interface AppProps {
  /** Injetáveis para os testes; em produção valem os padrões. */
  queryClient?: QueryClient;
  router?: AppRouter;
}

export function App({ queryClient, router }: AppProps) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  const [appRouter] = useState(() => router ?? createAppRouter());

  return (
    <QueryClientProvider client={client}>
      <BootstrapGate>
        <ThemeSync />
        <RouterProvider router={appRouter} />
      </BootstrapGate>
    </QueryClientProvider>
  );
}
