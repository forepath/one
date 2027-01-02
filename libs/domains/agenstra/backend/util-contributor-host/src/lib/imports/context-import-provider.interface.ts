import type { ProviderNotifySink } from '../notices/provider-notice.types';

import type { ContextImportConfigRecord } from './context-import.types';

export interface ExternalContextImportRunContext {
  config: ContextImportConfigRecord;
  /** Max external items to process in this invocation (pagination budget). */
  itemBudget: number;
  /**
   * Optional notice sink (`provider.notice`, code `<providerKey>.<code>`, delivered to the workspace of the config).
   * Ids, names and counts only, never credentials or raw provider errors. `notify.resolve({ code })` resolves an
   * earlier warning / error notice once its condition cleared.
   */
  notify?: ProviderNotifySink;
}

export interface ExternalContextImportRunResult {
  processedCount: number;
  hasMore: boolean;
  errorMessage?: string;
}

/** Source of tickets and knowledge outside of Agenstra. */
export interface ExternalContextImportProvider {
  /**
   * Get the unique type identifier for this provider.
   * It is stored with each import, so it never changes.
   * @returns The provider type string (e.g., 'atlassian')
   */
  getType(): string;

  /**
   * Run the import for the given context.
   * @param ctx - The import context
   * @returns The import result
   */
  runImport(ctx: ExternalContextImportRunContext): Promise<ExternalContextImportRunResult>;

  /**
   * Test the connection to the external source.
   * @param connectionId - The connection identifier
   * @returns The connection result
   */
  testConnection?(connectionId: string): Promise<{ ok: boolean; message?: string }>;

  /**
   * Drops what is kept in memory for a connection, such as access tokens. Called after it was changed or deleted.
   * @param connectionId - The connection identifier
   */
  forgetConnection?(connectionId: string): void;
}
