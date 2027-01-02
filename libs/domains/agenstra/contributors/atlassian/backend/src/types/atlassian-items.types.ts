export interface JiraIssueFields {
  summary?: string;
  description?: unknown;
  status?: { name?: string; statusCategory?: { name?: string } };
  priority?: { name?: string };
  parent?: { key?: string; id?: string };
}

export interface JiraIssue {
  id: string;
  key: string;
  fields?: JiraIssueFields;
}

export interface ConfluencePage {
  id: string;
  type?: string;
  title?: string;
  body?: { storage?: { value?: string }; view?: { value?: string } };
  ancestors?: Array<{ id?: string; type?: string; title?: string }>;
}

/** Items of a search, or why there are none. */
export type AtlassianSearchResult<T> = { items: T[]; truncated: boolean } | { errorMessage: string };
