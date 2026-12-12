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
// O editor (ProseMirror) mede posições do texto para rolar até o cursor.
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
const emptyRect = () => new DOMRect(0, 0, 0, 0);
Range.prototype.getClientRects = emptyRects;
Range.prototype.getBoundingClientRect = emptyRect;
window.scrollTo = vi.fn();
// Sem canvas no jsdom: a régua estima a largura dos nomes.
HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
// Capas viram endereços `blob:`, que o jsdom não cria.
let blobUrls = 0;
URL.createObjectURL = vi.fn(() => {
  blobUrls += 1;
  return `blob:enredo/${String(blobUrls)}`;
});
URL.revokeObjectURL = vi.fn();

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
