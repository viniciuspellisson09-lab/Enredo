import { useEffect, useState } from 'react';

/**
 * Começa falso e vira verdadeiro logo depois do primeiro quadro pintado.
 * Telas grandes (uma ficha rica, a Cronologia com milhares de acontecimentos)
 * desenham o topo primeiro e o resto em seguida, para a primeira tela aparecer
 * sem esperar a página inteira.
 */
export function useAfterFirstFrame(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    let timer = 0;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        setReady(true);
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [ready]);
  return ready;
}
