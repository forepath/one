import { Injectable } from '@angular/core';
import { marked } from 'marked';

import { extractHeadings, extractSummary, extractTitle, stripHtmlComments } from '../docs-markdown';
import { DocMetadata } from '../interfaces';

/**
 * Service for parsing markdown files and extracting metadata
 */
@Injectable({
  providedIn: 'root',
})
export class MarkdownParserService {
  private markedInstance: typeof marked | null = null;

  /**
   * Initialize marked parser
   */
  private async initMarked(): Promise<typeof marked> {
    if (this.markedInstance) {
      return this.markedInstance;
    }

    // Dynamic import for marked
    const markedModule = await import('marked');

    this.markedInstance = markedModule.marked;

    // Configure marked with GitHub Flavored Markdown
    this.markedInstance.setOptions({
      breaks: true,
      gfm: true,
    });

    return this.markedInstance;
  }

  /**
   * Parse markdown content and extract metadata (title, summary and heading ids follow `docs-markdown`, the rules the
   * docs generator uses for navigation, search index and link checks).
   */
  async parseMarkdown(content: string, filePath: string): Promise<DocMetadata> {
    const marked = await this.initMarked();
    // HTML comments (the `<!-- nav: … -->` sidebar label) are build metadata, not page content.
    const html = marked.parse(stripHtmlComments(content)) as string;

    return {
      path: filePath,
      title: extractTitle(content, filePath),
      summary: extractSummary(content),
      headings: extractHeadings(content),
      content,
      html,
    };
  }

  /**
   * Check if content contains Mermaid diagrams
   */
  hasMermaidDiagram(content: string): boolean {
    return /```mermaid[\s\S]*?```/i.test(content);
  }

  /**
   * Extract Mermaid diagram code from content
   */
  extractMermaidDiagrams(content: string): string[] {
    const diagrams: string[] = [];
    const mermaidRegex = /```mermaid\s*([\s\S]*?)```/gi;
    let match;

    while ((match = mermaidRegex.exec(content)) !== null) {
      diagrams.push(match[1].trim());
    }

    return diagrams;
  }
}
