import type { ExtensionClass } from '@forepath/shared/shared/util-contributor-contract';

import type { SpoolJobKind } from '../constants/spool-jobs.constants';

/** What handlers and permissions know of a job. */
export interface SpooledJob {
  readonly id: string;
  readonly tenantId: string;
  readonly kind: SpoolJobKind;
  readonly documentType?: string | null;
  readonly documentId?: string | null;
  readonly payload: Record<string, unknown>;
}

/** A created file. On the server `Content` is `Buffer`. */
export interface SpoolOutput<Content extends Uint8Array = Uint8Array> {
  content: Content;
  fileName: string;
  contentType: string;
}

export interface SpoolRunResult<Content extends Uint8Array = Uint8Array> {
  output?: SpoolOutput<Content> | null;
  /** Added to the stored input, for example the number of a letter. */
  payload?: Record<string, unknown>;
}

/**
 * Creates or sends something in the tenant of the job. `permanentSpoolError` and answers with 4xx end the job, all
 * other errors are tried again.
 */
export interface SpoolKindHandler<Content extends Uint8Array = Uint8Array> {
  run(job: SpooledJob): Promise<SpoolRunResult<Content>>;
  /** After the last failure, or when somebody cancels the job before it runs. */
  onAbandoned?(job: SpooledJob, reason: 'failed' | 'cancelled'): Promise<void>;
  /** Before a failed job runs again. May refuse, or change the input. */
  prepareRetry?(job: SpooledJob): Promise<Record<string, unknown>>;
}

export interface SpoolKind {
  readonly kind: SpoolJobKind;
  /** The permissions of the route that creates the job. Tokens need them to see the job and its file. */
  readonly scopes: readonly string[];
  /** Taken from the application when a job runs. Its area provides it. */
  readonly handler: ExtensionClass<SpoolKindHandler>;
}

/** Where the signed copy of an export is. */
export interface ArchivedExport {
  storedFileId: string;
  storageKey: string;
}
