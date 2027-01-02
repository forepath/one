import { ComposeDocumentError } from './compose-document-error.utils';

export class ComposeTooLargeError extends ComposeDocumentError {
  constructor(message = 'The compose file is larger than 128 KiB') {
    super(message);
  }
}
