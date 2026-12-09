import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import { ptBR } from './locales/pt-BR';

export const defaultLanguage = 'pt-BR';

export const resources = {
  'pt-BR': { translation: ptBR },
} as const;

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: (typeof resources)['pt-BR'];
  }
}

void i18n.use(initReactI18next).init({
  resources,
  lng: defaultLanguage,
  fallbackLng: defaultLanguage,
  interpolation: { escapeValue: false },
  returnNull: false,
});

export { i18n };
