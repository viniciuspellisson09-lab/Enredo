/** Texto corrido de um conteúdo do editor, com uma linha em branco entre blocos. */
export function plainText(content: unknown): string {
  const blocks: string[] = [];

  const inline = (node: unknown): string => {
    if (!isRecord(node)) return '';
    if (node.type === 'text' && typeof node.text === 'string') return node.text;
    if (node.type === 'hardBreak') return '\n';
    return children(node).map(inline).join('');
  };

  const visit = (node: unknown): void => {
    if (!isRecord(node)) return;
    if (node.type === 'paragraph' || node.type === 'heading') {
      blocks.push(inline(node));
      return;
    }
    if (node.type === 'sceneBreak') {
      blocks.push('* * *');
      return;
    }
    for (const child of children(node)) visit(child);
  };

  visit(content);
  return blocks.join('\n\n').trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function children(node: Record<string, unknown>): unknown[] {
  return Array.isArray(node.content) ? node.content : [];
}
