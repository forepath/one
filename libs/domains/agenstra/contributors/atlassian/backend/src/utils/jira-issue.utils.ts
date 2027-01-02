import { TicketPriority } from '@forepath/agenstra/backend/util-contributor-host';

import type { JiraIssueFields } from '../types/atlassian-items.types';

import { isJiraAdfDocument, jiraAdfToMarkdown } from './atlassian-format-to-markdown.utils';
import { atlassianWikiMarkupToMarkdown, looksLikeAtlassianWikiMarkup } from './atlassian-wiki-markup-to-markdown.utils';

export function extractJiraDescription(desc: unknown): string | null {
  if (desc == null) {
    return null;
  }

  if (typeof desc === 'string') {
    const t = desc.trim();

    if (!t.length) {
      return null;
    }

    const out = looksLikeAtlassianWikiMarkup(t) ? atlassianWikiMarkupToMarkdown(t) : t;

    return out.length ? out : null;
  }

  if (isJiraAdfDocument(desc)) {
    const md = jiraAdfToMarkdown(desc);

    return md.length ? md : null;
  }

  try {
    return JSON.stringify(desc);
  } catch {
    return String(desc);
  }
}

export function mapJiraPriority(fields?: JiraIssueFields): TicketPriority {
  const name = String(fields?.priority?.name ?? '').toLowerCase();

  if (name.includes('highest') || name.includes('blocker')) {
    return TicketPriority.CRITICAL;
  }

  if (name.includes('high')) {
    return TicketPriority.HIGH;
  }

  if (name.includes('low') || name.includes('lowest') || name.includes('minor')) {
    return TicketPriority.LOW;
  }

  return TicketPriority.MEDIUM;
}
