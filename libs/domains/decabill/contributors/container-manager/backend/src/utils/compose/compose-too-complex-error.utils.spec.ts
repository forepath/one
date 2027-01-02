import { ComposeDocumentError } from './compose-document-error.utils';
import { ComposeTooComplexError } from './compose-too-complex-error.utils';

describe('ComposeTooComplexError', () => {
  it('is a problem of the file, with a more exact message when there is one', () => {
    expect(new ComposeTooComplexError()).toBeInstanceOf(ComposeDocumentError);
    expect(new ComposeTooComplexError().message).toBe('The compose file is too complex');
    expect(new ComposeTooComplexError('Too many services').message).toBe('Too many services');
  });
});
