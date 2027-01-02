import { ComposeDocumentError } from './compose-document-error.utils';
import { ComposeUnavailableError } from './compose-unavailable-error.utils';

describe('ComposeUnavailableError', () => {
  it('is not a problem of the file', () => {
    expect(new ComposeUnavailableError()).not.toBeInstanceOf(ComposeDocumentError);
    expect(new ComposeUnavailableError().message).toBe('Compose files cannot be read at the moment');
  });
});
