import { describe, expect, it } from 'vitest';

import type { ManuscriptNode, NodeKind } from '@/shared/api';

import {
  canBeInside,
  depthOf,
  dropTarget,
  holdsText,
  isSamePlace,
  moveTarget,
  wordTotals,
} from './structure';

/**
 * Livro de exemplo, em ordem de leitura:
 *
 * - prologo (capítulo)
 *   - p-c1 (cena)
 * - parte1
 *   - cap1
 *     - c1, c2
 *   - cap2
 *     - c3
 * - parte2
 *   - cap3 (vazio)
 * - epilogo (capítulo)
 */
function node(
  id: string,
  kind: NodeKind,
  parentId: string | null,
  position: number,
): ManuscriptNode {
  return {
    id,
    bookId: 'livro',
    parentId,
    kind,
    title: id,
    summary: '',
    position,
    createdAt: '2026-11-02T14:30:00Z',
    updatedAt: '2026-11-02T14:30:00Z',
    wordCount: 0,
  };
}

const nodes: ManuscriptNode[] = [
  node('prologo', 'chapter', null, 0),
  node('p-c1', 'scene', 'prologo', 0),
  node('parte1', 'part', null, 1),
  node('cap1', 'chapter', 'parte1', 0),
  node('c1', 'scene', 'cap1', 0),
  node('c2', 'scene', 'cap1', 1),
  node('cap2', 'chapter', 'parte1', 1),
  node('c3', 'scene', 'cap2', 0),
  node('parte2', 'part', null, 2),
  node('cap3', 'chapter', 'parte2', 0),
  node('epilogo', 'chapter', null, 3),
];

describe('hierarquia', () => {
  it('parte só na raiz, capítulo na raiz ou em parte, cena só em capítulo', () => {
    expect(canBeInside('part', null)).toBe(true);
    expect(canBeInside('part', 'part')).toBe(false);
    expect(canBeInside('chapter', null)).toBe(true);
    expect(canBeInside('chapter', 'part')).toBe(true);
    expect(canBeInside('chapter', 'chapter')).toBe(false);
    expect(canBeInside('scene', null)).toBe(false);
    expect(canBeInside('scene', 'part')).toBe(false);
    expect(canBeInside('scene', 'chapter')).toBe(true);
    expect(canBeInside('scene', 'scene')).toBe(false);
  });

  it('calcula o recuo de cada item', () => {
    const depths = depthOf(nodes);
    expect(depths.get('prologo')).toBe(0);
    expect(depths.get('p-c1')).toBe(1);
    expect(depths.get('cap1')).toBe(1);
    expect(depths.get('c2')).toBe(2);
  });
});

describe('mover por comando', () => {
  it('sobe e desce entre os irmãos', () => {
    expect(moveTarget(nodes, 'parte1', 'up')).toEqual({ parentId: null, index: 0 });
    expect(moveTarget(nodes, 'parte1', 'down')).toEqual({ parentId: null, index: 2 });
    expect(moveTarget(nodes, 'cap2', 'up')).toEqual({ parentId: 'parte1', index: 0 });
    expect(moveTarget(nodes, 'c1', 'down')).toEqual({ parentId: 'cap1', index: 1 });
  });

  it('não existe movimento além das bordas para partes e capítulos', () => {
    expect(moveTarget(nodes, 'prologo', 'up')).toBeNull();
    expect(moveTarget(nodes, 'epilogo', 'down')).toBeNull();
    expect(moveTarget(nodes, 'cap1', 'up')).toBeNull();
    expect(moveTarget(nodes, 'cap2', 'down')).toBeNull();
  });

  it('cena na borda passa ao capítulo vizinho na ordem de leitura', () => {
    // Primeira cena do cap1 sobe para o fim do prólogo.
    expect(moveTarget(nodes, 'c1', 'up')).toEqual({ parentId: 'prologo', index: 1 });
    // Última cena do cap1 desce para o início do cap2.
    expect(moveTarget(nodes, 'c2', 'down')).toEqual({ parentId: 'cap2', index: 0 });
    // Cruza a fronteira entre partes.
    expect(moveTarget(nodes, 'c3', 'down')).toEqual({ parentId: 'cap3', index: 0 });
    // Sem capítulo antes do primeiro.
    expect(moveTarget(nodes, 'p-c1', 'up')).toBeNull();
  });

  it('"para dentro" leva o capítulo da raiz ao fim da parte logo acima', () => {
    expect(moveTarget(nodes, 'epilogo', 'in')).toEqual({ parentId: 'parte2', index: 1 });
    // Acima do prólogo não há parte.
    expect(moveTarget(nodes, 'prologo', 'in')).toBeNull();
    // Já está dentro de uma parte.
    expect(moveTarget(nodes, 'cap1', 'in')).toBeNull();
    // Só capítulos mudam de nível.
    expect(moveTarget(nodes, 'parte2', 'in')).toBeNull();
    expect(moveTarget(nodes, 'c1', 'in')).toBeNull();
  });

  it('"para fora" coloca o capítulo logo depois da parte', () => {
    expect(moveTarget(nodes, 'cap1', 'out')).toEqual({ parentId: null, index: 2 });
    expect(moveTarget(nodes, 'cap3', 'out')).toEqual({ parentId: null, index: 3 });
    expect(moveTarget(nodes, 'prologo', 'out')).toBeNull();
    expect(moveTarget(nodes, 'c1', 'out')).toBeNull();
  });

  it('item desconhecido não tem movimento', () => {
    expect(moveTarget(nodes, 'nao-existe', 'up')).toBeNull();
  });
});

describe('soltar ao arrastar', () => {
  it('cena sobre cena: antes ou depois dela', () => {
    expect(dropTarget(nodes, 'c3', 'c1', 'before')).toEqual({ parentId: 'cap1', index: 0 });
    expect(dropTarget(nodes, 'c3', 'c2', 'after')).toEqual({ parentId: 'cap1', index: 2 });
    // Dentro do mesmo capítulo, a posição é contada sem a cena arrastada.
    expect(dropTarget(nodes, 'c1', 'c2', 'after')).toEqual({ parentId: 'cap1', index: 1 });
  });

  it('cena logo abaixo de um capítulo entra como a primeira dele', () => {
    expect(dropTarget(nodes, 'c1', 'cap3', 'after')).toEqual({ parentId: 'cap3', index: 0 });
  });

  it('cena logo acima de um capítulo ou parte vai para o fim do capítulo anterior', () => {
    expect(dropTarget(nodes, 'c3', 'cap2', 'before')).toEqual({ parentId: 'cap1', index: 2 });
    expect(dropTarget(nodes, 'c1', 'parte1', 'before')).toEqual({ parentId: 'prologo', index: 1 });
    // Antes do primeiro capítulo não há onde pôr uma cena.
    expect(dropTarget(nodes, 'c1', 'prologo', 'before')).toBeNull();
    // Logo abaixo de uma parte fica um capítulo, não uma cena.
    expect(dropTarget(nodes, 'c1', 'parte2', 'after')).toBeNull();
  });

  it('capítulo sobre capítulo, cena ou parte', () => {
    expect(dropTarget(nodes, 'epilogo', 'cap1', 'before')).toEqual({
      parentId: 'parte1',
      index: 0,
    });
    // Sobre uma cena: depois do capítulo dela.
    expect(dropTarget(nodes, 'epilogo', 'c1', 'before')).toEqual({ parentId: 'parte1', index: 1 });
    // Logo abaixo de uma parte: primeiro capítulo dela.
    expect(dropTarget(nodes, 'epilogo', 'parte2', 'after')).toEqual({
      parentId: 'parte2',
      index: 0,
    });
    // Logo acima de uma parte: antes dela, na raiz.
    expect(dropTarget(nodes, 'cap1', 'parte2', 'before')).toEqual({ parentId: null, index: 2 });
  });

  it('parte só fica na raiz: sobre algo de outra parte, vai para depois dela', () => {
    expect(dropTarget(nodes, 'parte2', 'prologo', 'before')).toEqual({ parentId: null, index: 0 });
    expect(dropTarget(nodes, 'parte2', 'c1', 'before')).toEqual({ parentId: null, index: 2 });
    expect(dropTarget(nodes, 'parte1', 'epilogo', 'after')).toEqual({ parentId: null, index: 3 });
  });

  it('ninguém entra em si mesmo', () => {
    expect(dropTarget(nodes, 'parte1', 'c1', 'after')).toBeNull();
    expect(dropTarget(nodes, 'cap1', 'c1', 'after')).toBeNull();
    expect(dropTarget(nodes, 'cap1', 'cap1', 'before')).toBeNull();
  });

  it('reconhece quando o lugar é o mesmo de antes', () => {
    expect(isSamePlace(nodes, 'c2', { parentId: 'cap1', index: 1 })).toBe(true);
    expect(isSamePlace(nodes, 'c2', { parentId: 'cap1', index: 0 })).toBe(false);
    expect(isSamePlace(nodes, 'c2', { parentId: 'cap2', index: 1 })).toBe(false);
    // Soltar a cena logo depois da vizinha de cima não muda nada.
    const same = dropTarget(nodes, 'c2', 'c1', 'after');
    expect(same && isSamePlace(nodes, 'c2', same)).toBe(true);
  });
});

describe('texto e contagens', () => {
  it('só cenas e capítulos sem cenas guardam texto', () => {
    const byId = new Map(nodes.map((item) => [item.id, item]));
    const holds = (id: string) => {
      const item = byId.get(id);
      if (!item) throw new Error(id);
      return holdsText(nodes, item);
    };
    expect(holds('c1')).toBe(true);
    expect(holds('cap3')).toBe(true);
    expect(holds('epilogo')).toBe(true);
    expect(holds('cap1')).toBe(false);
    expect(holds('parte1')).toBe(false);
    expect(holds('parte2')).toBe(false);
  });

  it('soma as palavras de cada item com as dos itens dentro dele', () => {
    const counted = nodes.map((item) => ({
      ...item,
      wordCount: { c1: 100, c2: 50, c3: 7, cap3: 20, epilogo: 3 }[item.id] ?? 0,
    }));
    const totals = wordTotals(counted);
    expect(totals.get('cap1')).toBe(150);
    expect(totals.get('parte1')).toBe(157);
    expect(totals.get('parte2')).toBe(20);
    expect(totals.get('epilogo')).toBe(3);
    expect(totals.get('prologo')).toBe(0);
  });
});
