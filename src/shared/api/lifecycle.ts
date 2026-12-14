import { commands } from './client';

declare global {
  interface Window {
    /** Chamado pelo lado Rust quando a pessoa pede para fechar a janela. */
    __ENREDO_CLOSE_REQUESTED__?: () => void;
  }
}

/**
 * Registra o que precisa terminar antes de a janela fechar (por exemplo, o
 * último salvamento). O lado Rust segura o fechamento, chama este tratador e
 * fecha a janela quando ele termina, ou depois de alguns segundos se ele não
 * responder. Devolve a função que desfaz o registro.
 */
export function onCloseRequested(beforeClose: () => Promise<void>): () => void {
  let closing = false;
  const handler = () => {
    if (closing) return;
    closing = true;
    void beforeClose()
      .catch(() => undefined)
      .then(() => commands.appCloseWindow())
      .catch(() => {
        // Se o fechamento falhar, um novo pedido volta a ser atendido.
        closing = false;
      });
  };
  window.__ENREDO_CLOSE_REQUESTED__ = handler;
  return () => {
    if (window.__ENREDO_CLOSE_REQUESTED__ === handler) {
      delete window.__ENREDO_CLOSE_REQUESTED__;
    }
  };
}
