/** What an import reads. Stored in the database. */
export const ExternalImportKind = {
  JIRA: 'jira',
  CONFLUENCE: 'confluence',
} as const;
export type ExternalImportKind = (typeof ExternalImportKind)[keyof typeof ExternalImportKind];

/** What a sync marker points to. Stored in the database. */
export const ExternalImportMarkerType = {
  JIRA_ISSUE: 'jira_issue',
  CONFLUENCE_PAGE: 'confluence_page',
  /** Wrapper folder for a Confluence page (holds the page node + child pages). */
  CONFLUENCE_PAGE_FOLDER: 'confluence_page_folder',
  /** Confluence native folder content type in the ancestor chain. */
  CONFLUENCE_NATIVE_FOLDER: 'confluence_native_folder',
} as const;
export type ExternalImportMarkerType = (typeof ExternalImportMarkerType)[keyof typeof ExternalImportMarkerType];
