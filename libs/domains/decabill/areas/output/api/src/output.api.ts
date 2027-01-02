import type { SpoolJobStatus } from './constants/spool-jobs.constants';
import type { PostalAvailability, PreferredLetterRequest, SendDocumentRequest } from './types/letters.types';
import type { NewSpoolJob, SpoolJob } from './types/spool-jobs.types';
import type { ArchivedExport, SpoolOutput } from './types/spool-kinds.types';

/** Creates, prints and sends documents in the background. All answers are for the current tenant. */
export interface OutputApi<Content extends Uint8Array = Uint8Array> {
  createJob(job: NewSpoolJob): Promise<SpoolJob>;
  /** Marks the document as sent and sends it with a job. When the job fails, the document is open again. */
  sendDocument(request: SendDocumentRequest): Promise<SpoolJob>;
  /**
   * After an email: posts the document as well when the customer prefers letters. Never throws. Returns the id of the
   * job, or `null` when nothing is posted.
   */
  sendPreferredLetter(request: PreferredLetterRequest): Promise<string | null>;
  getPostalAvailability(): PostalAvailability;
  /** Keeps a signed copy of an export in the file explorer. Afterwards `output` has the signed content. */
  archiveExport(scope: string, ownerTenantId: string, output: SpoolOutput<Content>): Promise<ArchivedExport>;
  countJobs(): Promise<Partial<Record<SpoolJobStatus, number>>>;
  /** Letters per state at the postal service. */
  countLetters(): Promise<Record<string, number>>;
}

/** Services that post letters. On the server `Provider` is `PostalProvider`. */
export interface PostalProvidersApi<Provider = unknown> {
  /** From a contributor. Does not replace a service with the same type. */
  contribute(provider: Provider): void;
  /** From an installed package. Replaces a service with the same type. */
  register(provider: Provider): void;
  list(): Provider[];
}
