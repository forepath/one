import { ComposeDocumentError } from './compose-document-error.utils';
import { TooManyPortsError } from './too-many-ports-error.utils';

describe('TooManyPortsError', () => {
  it('is a problem of the file', () => {
    expect(new TooManyPortsError('Too many')).toBeInstanceOf(ComposeDocumentError);
  });
});
