interface AdfNode {
  type?: unknown;
  text?: unknown;
  attrs?: Record<string, unknown>;
  content?: unknown;
}

const BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'decisionItem', 'taskItem',
  'tableCell', 'tableHeader', 'tableRow', 'panel', 'expand', 'rule', 'hardBreak',
]);

function isNode(value: unknown): value is AdfNode {
  return typeof value === 'object' && value !== null;
}

function children(node: AdfNode): AdfNode[] {
  return Array.isArray(node.content) ? node.content.filter(isNode) : [];
}

function inlineText(node: AdfNode): string {
  if (node.type === 'text' && typeof node.text === 'string') return node.text;
  if (node.type === 'mention' && typeof node.attrs?.text === 'string') return node.attrs.text;
  if (node.type === 'hardBreak') return '\n';
  return children(node).map(inlineText).join('');
}

function collect(node: AdfNode, out: string[]): void {
  if (BLOCK_TYPES.has(node.type as string) && node.type !== 'tableRow') {
    const hasBlockChildren = children(node).some((c) => BLOCK_TYPES.has(c.type as string));
    if (!hasBlockChildren) {
      const text = inlineText(node).trim();
      if (text) out.push(text);
      return;
    }
  }
  for (const child of children(node)) collect(child, out);
}

export function adfToText(adf: unknown): string {
  if (!isNode(adf)) return '';
  const out: string[] = [];
  collect(adf, out);
  return out.join('\n');
}

export function extractNativeDecisions(adf: unknown): Array<{ statement: string; excerpt: string }> {
  if (!isNode(adf)) return [];
  const found: Array<{ statement: string; excerpt: string }> = [];
  const walk = (node: AdfNode): void => {
    if (node.type === 'decisionItem' && node.attrs?.state === 'DECIDED') {
      const text = inlineText(node).trim();
      if (text) found.push({ statement: text, excerpt: text });
      return;
    }
    children(node).forEach(walk);
  };
  walk(adf);
  return found;
}
