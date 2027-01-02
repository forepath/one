import { ComposeDocumentError } from './compose-document-error.utils';

/** More published ports than a swarm may have (counted without expanding ranges). */
export class TooManyPortsError extends ComposeDocumentError {}
