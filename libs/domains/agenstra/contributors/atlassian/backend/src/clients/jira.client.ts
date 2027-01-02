import { Injectable } from '@nestjs/common';

import type { AtlassianRequestContext } from '../types/atlassian-auth.types';
import type { AtlassianSearchResult, JiraIssue } from '../types/atlassian-items.types';
import { atlassianFetchJson } from '../utils/atlassian-rest.utils';
import { buildJiraIssueSearchJql } from '../utils/jira-import-jql.utils';

const PAGE_SIZE = 100;

/** Reads issues of Jira, page after page. */
@Injectable()
export class JiraClient {
  async listBoardIssues(
    { jiraApiBase, authorizationHeader }: AtlassianRequestContext,
    agileBoardId: number,
    jql: string,
  ): Promise<AtlassianSearchResult<JiraIssue>> {
    const issues: JiraIssue[] = [];
    let startAt = 0;

    while (true) {
      const url = new URL(`${jiraApiBase}/rest/agile/1.0/board/${agileBoardId}/issue`);

      url.searchParams.set('startAt', String(startAt));
      url.searchParams.set('maxResults', String(PAGE_SIZE));
      url.searchParams.set('fields', 'summary,description,status,priority,parent,issuetype');
      // Board scope is the URL path; omit injected ORDER BY so Jira can use board rank by default.
      url.searchParams.set('jql', jql);

      const res = await atlassianFetchJson(url.toString(), {
        method: 'GET',
        headers: { Authorization: authorizationHeader },
      });

      if (!res.ok) {
        return { errorMessage: `Jira board issues HTTP ${res.status}` };
      }

      const body = res.json as { issues?: JiraIssue[]; total?: number; startAt?: number; maxResults?: number };
      const batch = body.issues ?? [];

      issues.push(...batch);

      if (batch.length === 0) {
        break;
      }

      const nextStart = (body.startAt ?? startAt) + batch.length;
      const total = body.total;

      if (typeof total === 'number' && nextStart >= total) {
        break;
      }

      if (typeof total !== 'number' && batch.length < PAGE_SIZE) {
        break;
      }

      startAt = nextStart;
    }

    return { items: issues, truncated: false };
  }

  async listIssues(
    { jiraApiBase, authorizationHeader }: AtlassianRequestContext,
    jql: string,
  ): Promise<AtlassianSearchResult<JiraIssue>> {
    const issues: JiraIssue[] = [];
    let startAt = 0;

    while (true) {
      const res = await atlassianFetchJson(`${jiraApiBase}/rest/api/3/search`, {
        method: 'POST',
        headers: { Authorization: authorizationHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jql: buildJiraIssueSearchJql(jql),
          startAt,
          maxResults: PAGE_SIZE,
          fields: ['summary', 'description', 'status', 'priority', 'parent', 'issuetype'],
        }),
      });

      if (!res.ok) {
        return { errorMessage: `Jira search HTTP ${res.status}` };
      }

      const body = res.json as { issues?: JiraIssue[]; total?: number; startAt?: number; maxResults?: number };
      const batch = body.issues ?? [];

      issues.push(...batch);

      if (batch.length === 0) {
        break;
      }

      const nextStart = (body.startAt ?? startAt) + batch.length;
      const total = body.total;

      if (typeof total === 'number' && nextStart >= total) {
        break;
      }

      if (typeof total !== 'number' && batch.length < PAGE_SIZE) {
        break;
      }

      startAt = nextStart;
    }

    return { items: issues, truncated: false };
  }
}
