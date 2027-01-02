import type { DocumentLinkEntity } from '../entities/document-link.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';

/** Optional preloaded data (avoids reloading inside one request). */
export interface DocumentVariableContext {
  parties?: DocumentPartyEntity[];
  links?: DocumentLinkEntity[];
  /** Document date (default: sent date, else today). */
  date?: Date;
}
