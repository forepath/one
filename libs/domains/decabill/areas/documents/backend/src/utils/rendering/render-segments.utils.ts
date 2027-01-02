import { type DocumentBlock, DocumentBlockType } from '@decabill/documents-api';

import type { HtmlSegment, PdfSegment } from '../../types/document-render.types';

/** Splits the blocks into HTML runs and uploaded PDF blocks (each run starts on a new page). */
export function splitRenderSegments(blocks: DocumentBlock[]): Array<HtmlSegment | PdfSegment> {
  const segments: Array<HtmlSegment | PdfSegment> = [];
  let current: HtmlSegment | null = null;

  for (const block of blocks) {
    if (block.type === DocumentBlockType.PDF) {
      current = null;
      segments.push({ kind: 'pdf', block });
      continue;
    }

    if (!current) {
      current = { kind: 'html', blocks: [] };
      segments.push(current);
    }

    current.blocks.push(block);
  }

  for (const segment of segments) {
    if (segment.kind !== 'html') continue;

    // Segments start on a new page anyway: leading / trailing page breaks would only add blank pages.
    while (segment.blocks[0]?.type === DocumentBlockType.PAGE_BREAK) segment.blocks.shift();

    while (segment.blocks[segment.blocks.length - 1]?.type === DocumentBlockType.PAGE_BREAK) segment.blocks.pop();
  }

  return segments.filter((segment) => segment.kind === 'pdf' || segment.blocks.length > 0);
}

/** Plain text as markdown (placeholders like `[Building block ...]` must not become links). */
export function escapeMarkdownLiteral(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, (char) => `\\${char}`);
}
