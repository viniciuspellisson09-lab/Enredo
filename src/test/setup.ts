import '@testing-library/jest-dom/vitest';
import '@/shared/i18n';

import { clearMocks } from '@tauri-apps/api/mocks';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

// O jsdom não implementa estas APIs de layout, usadas pelo Radix e pela rolagem.
class ResizeObserverStub {
  observe(): void {
    /* sem layout no jsdom */
  }
  unobserve(): void {
    /* sem layout no jsdom */
  }
  disconnect(): void {
    /* sem layout no jsdom */
  }
}
globalThis.ResizeObserver = ResizeObserverStub;
Element.prototype.scrollIntoView = vi.fn();
window.scrollTo = vi.fn();

beforeEach(() => {
  // Estado inicial igual ao de index.html: tema escuro.
  document.documentElement.className = 'dark';
  document.documentElement.style.colorScheme = '';
  window.location.hash = '';
});

afterEach(() => {
  cleanup();
  clearMocks();
});
