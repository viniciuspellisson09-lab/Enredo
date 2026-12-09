import { useEffect } from 'react';

import { applyTheme, useAppearance } from '@/modules/settings';

/** Mantém o tema do documento igual à preferência salva. */
export function ThemeSync() {
  const { data } = useAppearance();
  const theme = data?.theme;

  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  return null;
}
