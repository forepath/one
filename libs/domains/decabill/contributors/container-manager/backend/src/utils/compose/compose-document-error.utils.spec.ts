import { ComposeDocumentError } from './compose-document-error.utils';

describe('ComposeDocumentError', () => {
  it('has a message for the customer', () => {
    expect(new ComposeDocumentError('The compose file is not valid YAML')).toMatchObject({
      message: 'The compose file is not valid YAML',
    });
  });
});
