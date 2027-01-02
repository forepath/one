import { ComposeDocumentError } from './compose-document-error.utils';

/** The file may be valid, but takes too long to read or becomes too large once its references are resolved. */
export class ComposeTooComplexError extends ComposeDocumentError {
  constructor(message = 'The compose file is too complex') {
    super(message);
  }
}
