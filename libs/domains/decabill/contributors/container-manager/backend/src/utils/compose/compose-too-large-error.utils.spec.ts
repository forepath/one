import { ComposeDocumentError } from './compose-document-error.utils';
import { ComposeTooLargeError } from './compose-too-large-error.utils';

describe('ComposeTooLargeError', () => {
  it('is a problem of the file and names the limit', () => {
    const error = new ComposeTooLargeError();

    expect(error).toBeInstanceOf(ComposeDocumentError);
    expect(error.message).toBe('The compose file is larger than 128 KiB');
  });
});
